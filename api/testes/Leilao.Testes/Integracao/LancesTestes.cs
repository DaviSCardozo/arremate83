using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Dapper;
using Npgsql;

namespace Leilao.Testes.Integracao;

[Collection(ColecaoDaApi.Nome)]
public class LancesTestes(ApiFixture api)
{
    [Fact]
    public async Task Registra_lances_e_lista_do_mais_recente_ao_mais_antigo()
    {
        var lote = await api.CriarLoteAsync();
        var ana = await api.CriarArrematanteAsync();
        var bruno = await api.CriarArrematanteAsync();

        var primeiro = await LerAsync(await api.DarLanceAsync(lote, ana, 30_000), HttpStatusCode.Created);
        var segundo = await LerAsync(await api.DarLanceAsync(lote, bruno, 30_500), HttpStatusCode.Created);

        Assert.Equal(30_000m, primeiro.GetProperty("valor").GetDecimal());
        var resumo = await api.Cliente.GetFromJsonAsync<JsonElement>($"/lotes/{lote}");
        Assert.Equal(30_500m, resumo.GetProperty("maiorLance").GetDecimal());
        Assert.Equal(
            resumo.GetProperty("encerramentoOriginal").GetDateTimeOffset(),
            segundo.GetProperty("encerramento").GetDateTimeOffset());

        var historico = await api.Cliente.GetFromJsonAsync<JsonElement>($"/lotes/{lote}/lances");
        Assert.Equal(
            [segundo.GetProperty("id").GetInt64(), primeiro.GetProperty("id").GetInt64()],
            historico.EnumerateArray().Select(l => l.GetProperty("id").GetInt64()));
        Assert.Equal(primeiro.GetProperty("dataHora").GetDateTimeOffset(), historico[1].GetProperty("dataHora").GetDateTimeOffset());
    }

    [Fact]
    public async Task Lance_na_janela_final_prorroga_o_lote()
    {
        var lote = await api.CriarLoteAsync(encerraEm: 60);

        var lance = await LerAsync(
            await api.DarLanceAsync(lote, await api.CriarArrematanteAsync(), 30_000), HttpStatusCode.Created);

        var resumo = await api.Cliente.GetFromJsonAsync<JsonElement>($"/lotes/{lote}");
        var novo = resumo.GetProperty("encerramento").GetDateTimeOffset();
        Assert.Equal(resumo.GetProperty("encerramentoOriginal").GetDateTimeOffset().AddSeconds(120), novo);
        Assert.Equal(novo, lance.GetProperty("encerramento").GetDateTimeOffset());
    }

    [Fact]
    public async Task Recusa_pelas_regras_com_422()
    {
        var aberto = await api.CriarLoteAsync();
        var agendado = await api.CriarLoteAsync(abreEm: 3600, encerraEm: 7200);
        var encerrado = await api.CriarLoteAsync(abreEm: -7200, encerraEm: -3600);
        var ana = await api.CriarArrematanteAsync();
        await LerAsync(await api.DarLanceAsync(aberto, ana, 30_000), HttpStatusCode.Created);

        async Task Recusa(long lote, long arrematante, decimal valor, string codigo, decimal lanceMinimo) =>
            await ApiFixture.ConferirErroAsync(
                await api.DarLanceAsync(lote, arrematante, valor),
                HttpStatusCode.UnprocessableEntity, codigo, lanceMinimo);

        await Recusa(aberto, ana, 31_000, "JaTemOMaiorLance", 30_500);
        await Recusa(aberto, await api.CriarArrematanteAsync(), 30_100, "ValorAbaixoDoMinimo", 30_500);
        await Recusa(agendado, ana, 30_000, "LoteAindaNaoAberto", 30_000);
        await Recusa(encerrado, ana, 30_000, "LoteEncerrado", 30_000);
        await Recusa(aberto, 999_999, 40_000, "ArrematanteNaoEncontrado", 30_500);
    }

    [Theory]
    [InlineData("""{"arrematanteId":1,"valor":0}""")]
    [InlineData("""{"arrematanteId":1,"valor":-10}""")]
    [InlineData("""{"arrematanteId":1,"valor":30000.001}""")]
    [InlineData("""{"arrematanteId":1,"valor":1000000000000}""")]
    [InlineData("""{"valor":30000}""")]
    [InlineData("""{"arrematanteId":1,"valor":"muito"}""")]
    public async Task Recusa_lance_malformado_com_400(string corpo)
    {
        var lote = await api.CriarLoteAsync();

        var resposta = await api.Cliente.PostAsync(
            $"/lotes/{lote}/lances", new StringContent(corpo, Encoding.UTF8, "application/json"));

        await ApiFixture.ConferirErroAsync(resposta, HttpStatusCode.BadRequest, "EntradaInvalida");
    }

    [Fact]
    public async Task Lote_inexistente_devolve_404()
    {
        await ApiFixture.ConferirErroAsync(
            await api.DarLanceAsync(999_999, 1, 30_000), HttpStatusCode.NotFound, "LoteNaoEncontrado");
        await ApiFixture.ConferirErroAsync(
            await api.Cliente.GetAsync("/lotes/999999/lances"), HttpStatusCode.NotFound, "LoteNaoEncontrado");
    }

    [Fact]
    public async Task Valor_repetido_barrado_pelo_banco_devolve_409()
    {
        // Com a trava, a restrição não dispara pela API. O gatilho simula a violação.
        await using (var conexao = await api.Banco.OpenConnectionAsync())
            await conexao.ExecuteAsync(
                """
                CREATE OR REPLACE FUNCTION simular_valor_repetido() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN RAISE unique_violation USING CONSTRAINT = 'uq_lances_lote_valor'; END $$;
                CREATE OR REPLACE TRIGGER tg_simular_valor_repetido BEFORE INSERT ON lances
                FOR EACH ROW WHEN (NEW.valor = 31234.56) EXECUTE FUNCTION simular_valor_repetido();
                """);

        var resposta = await api.DarLanceAsync(
            await api.CriarLoteAsync(), await api.CriarArrematanteAsync(), 31_234.56m);

        await ApiFixture.ConferirErroAsync(resposta, HttpStatusCode.Conflict, "SuperadoPorOutroLance", 30_000);
    }

    [Fact]
    public async Task O_banco_recusa_o_mesmo_valor_duas_vezes_no_lote()
    {
        const string inserir = "INSERT INTO lances (lote_id, arrematante_id, valor) VALUES (@lote, @pessoa, 30000)";
        var parametros = new { lote = await api.CriarLoteAsync(), pessoa = await api.CriarArrematanteAsync() };
        await using var conexao = await api.Banco.OpenConnectionAsync();
        await conexao.ExecuteAsync(inserir, parametros);

        var erro = await Assert.ThrowsAsync<PostgresException>(() => conexao.ExecuteAsync(inserir, parametros));

        Assert.Equal(PostgresErrorCodes.UniqueViolation, erro.SqlState);
        Assert.Equal("uq_lances_lote_valor", erro.ConstraintName);
    }

    [Theory]
    [InlineData("UPDATE lances SET valor = valor + 1 WHERE lote_id = @lote")]
    [InlineData("DELETE FROM lances WHERE lote_id = @lote")]
    public async Task O_banco_nao_deixa_alterar_nem_apagar_lance(string comando)
    {
        var lote = await api.CriarLoteAsync();
        await LerAsync(
            await api.DarLanceAsync(lote, await api.CriarArrematanteAsync(), 30_000), HttpStatusCode.Created);
        await using var conexao = await api.Banco.OpenConnectionAsync();

        var erro = await Assert.ThrowsAsync<PostgresException>(() => conexao.ExecuteAsync(comando, new { lote }));

        Assert.Equal("Lances não podem ser alterados nem apagados.", erro.MessageText);
    }

    [Fact]
    public async Task Clique_duplo_registra_um_so_lance()
    {
        var lote = await api.CriarLoteAsync();
        var ana = await api.CriarArrematanteAsync();

        var respostas = await api.EnfileirarAsync(lote, [(ana, 30_000), (ana, 30_000)]);

        var ordenadas = respostas.OrderBy(r => r.StatusCode).ToArray();
        Assert.Equal(HttpStatusCode.Created, ordenadas[0].StatusCode);
        await ApiFixture.ConferirErroAsync(
            ordenadas[1], HttpStatusCode.UnprocessableEntity, "JaTemOMaiorLance", 30_500);
    }

    [Fact]
    public async Task Lance_que_espera_na_fila_enquanto_o_lote_encerra_e_recusado()
    {
        var lote = await api.CriarLoteAsync(encerraEm: 5);
        var ana = await api.CriarArrematanteAsync();

        var respostas = await api.EnfileirarAsync(lote, [(ana, 30_000)], antesDeSoltar: async () =>
        {
            await using var conexao = await api.Banco.OpenConnectionAsync();
            // O pedido tem de estar na fila com o lote ainda aberto, senão o teste não prova nada.
            Assert.True(await conexao.ExecuteScalarAsync<bool>(
                "SELECT clock_timestamp() < encerramento FROM lotes WHERE id = @lote", new { lote }));
            await conexao.ExecuteAsync(
                "SELECT pg_sleep(EXTRACT(EPOCH FROM encerramento - clock_timestamp())::float8 + 0.1) FROM lotes WHERE id = @lote",
                new { lote });
        });

        await ApiFixture.ConferirErroAsync(
            respostas.Single(), HttpStatusCode.UnprocessableEntity, "LoteEncerrado", 30_000);
    }

    private static async Task<JsonElement> LerAsync(HttpResponseMessage resposta, HttpStatusCode esperado)
    {
        Assert.Equal(esperado, resposta.StatusCode);
        return await resposta.Content.ReadFromJsonAsync<JsonElement>();
    }
}

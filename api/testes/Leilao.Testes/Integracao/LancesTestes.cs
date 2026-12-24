using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Dapper;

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

        HttpResponseMessage[] recusas =
        [
            await api.DarLanceAsync(aberto, ana, 31_000),
            await api.DarLanceAsync(aberto, await api.CriarArrematanteAsync(), 30_100),
            await api.DarLanceAsync(agendado, ana, 30_000),
            await api.DarLanceAsync(encerrado, ana, 30_000),
            await api.DarLanceAsync(aberto, 999_999, 40_000),
        ];

        Assert.All(recusas, r => Assert.Equal(HttpStatusCode.UnprocessableEntity, r.StatusCode));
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

        Assert.Equal(HttpStatusCode.BadRequest, resposta.StatusCode);
    }

    [Fact]
    public async Task Lote_inexistente_devolve_404()
    {
        Assert.Equal(HttpStatusCode.NotFound, (await api.DarLanceAsync(999_999, 1, 30_000)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await api.Cliente.GetAsync("/lotes/999999/lances")).StatusCode);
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

        Assert.Equal(HttpStatusCode.Conflict, resposta.StatusCode);
    }

    [Fact]
    public async Task Clique_duplo_registra_um_so_lance()
    {
        var lote = await api.CriarLoteAsync();
        var ana = await api.CriarArrematanteAsync();

        var respostas = await api.EnfileirarAsync(lote, [(ana, 30_000), (ana, 30_000)]);

        Assert.Equal(
            [HttpStatusCode.Created, HttpStatusCode.UnprocessableEntity],
            respostas.Select(r => r.StatusCode).Order());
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

        Assert.Equal(HttpStatusCode.UnprocessableEntity, respostas.Single().StatusCode);
    }

    private static async Task<JsonElement> LerAsync(HttpResponseMessage resposta, HttpStatusCode esperado)
    {
        Assert.Equal(esperado, resposta.StatusCode);
        return await resposta.Content.ReadFromJsonAsync<JsonElement>();
    }
}

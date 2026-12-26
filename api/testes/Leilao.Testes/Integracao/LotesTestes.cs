using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dapper;

namespace Leilao.Testes.Integracao;

[Collection(ColecaoDaApi.Nome)]
public class LotesTestes(ApiFixture api)
{
    [Fact]
    public async Task Cria_lote_e_devolve_o_endereco_dele()
    {
        var abertura = new DateTimeOffset(2030, 1, 1, 10, 0, 0, TimeSpan.FromHours(-3));
        var resposta = await api.Cliente.PostAsJsonAsync("/lotes", new
        {
            tipo = "IMOVEL",
            titulo = "Apartamento",
            valorInicial = 150_000.50m,
            incrementoMinimo = 1_000,
            abertura,
            encerramento = abertura.AddDays(1),
        });

        Assert.Equal(HttpStatusCode.Created, resposta.StatusCode);
        var lote = await api.Cliente.GetFromJsonAsync<JsonElement>(resposta.Headers.Location);
        Assert.Equal(150_000.50m, lote.GetProperty("valorInicial").GetDecimal());
        Assert.Equal(abertura, lote.GetProperty("abertura").GetDateTimeOffset());
        Assert.Equal("AGENDADO", lote.GetProperty("situacao").GetString());
        Assert.True(lote.GetProperty("horaServidor").GetDateTimeOffset() > DateTimeOffset.UtcNow.AddMinutes(-5));
    }

    [Theory]
    [InlineData("""{"tipo":"BARCO","titulo":"x","valorInicial":1,"incrementoMinimo":1,"abertura":"2030-01-01T10:00:00Z","encerramento":"2030-01-02T10:00:00Z"}""")]
    [InlineData("""{"tipo":"VEICULO","titulo":"x","valorInicial":1.001,"incrementoMinimo":1,"abertura":"2030-01-01T10:00:00Z","encerramento":"2030-01-02T10:00:00Z"}""")]
    [InlineData("""{"tipo":"VEICULO","titulo":"x","valorInicial":1,"incrementoMinimo":0,"abertura":"2030-01-01T10:00:00Z","encerramento":"2030-01-02T10:00:00Z"}""")]
    [InlineData("""{"tipo":"VEICULO","titulo":"x","valorInicial":1,"incrementoMinimo":1,"abertura":"2030-01-02T10:00:00Z","encerramento":"2030-01-01T10:00:00Z"}""")]
    [InlineData("""{"tipo":"VEICULO","titulo":"x","valorInicial":1,"incrementoMinimo":1}""")]
    [InlineData("""{"tipo":"VEICULO","titulo":"a\u0000b","valorInicial":1,"incrementoMinimo":1,"abertura":"2030-01-01T10:00:00Z","encerramento":"2030-01-02T10:00:00Z"}""")]
    [InlineData("""{"tipo":"VEICULO","titulo":"x","descricao":"\u0000","valorInicial":1,"incrementoMinimo":1,"abertura":"2030-01-01T10:00:00Z","encerramento":"2030-01-02T10:00:00Z"}""")]
    [InlineData("""{"tipo":"VEICULO","titulo":"x","valorInicial":1,"incrementoMinimo":1,"abertura":"2030-01-01T10:00:00.0000000Z","encerramento":"2030-01-01T10:00:00.0000001Z"}""")]
    [InlineData("""{"tipo":"VEICULO","titulo":"x","valorInicial":"1","incrementoMinimo":1,"abertura":"2030-01-01T10:00:00Z","encerramento":"2030-01-02T10:00:00Z"}""")]
    [InlineData("""{"tipo":"VEICULO","titulo":"x","valorInicial":999999999999.99,"incrementoMinimo":0.01,"abertura":"2030-01-01T10:00:00Z","encerramento":"2030-01-02T10:00:00Z"}""")]
    [InlineData("""{"tipo":"VEICULO","titulo":"x","valorInicial":79228162514264337593543950335,"incrementoMinimo":79228162514264337593543950335,"abertura":"2030-01-01T10:00:00Z","encerramento":"2030-01-02T10:00:00Z"}""")]
    [InlineData("""{"tipo":"VEICULO","titulo":"x","valorInicial":1,"incrementoMinimo":1,"abertura":"0001-01-01T00:00:00Z","encerramento":"2030-01-02T10:00:00Z"}""")]
    [InlineData("isto não é JSON")]
    public async Task Recusa_lote_malformado(string corpo)
    {
        var resposta = await api.Cliente.PostAsync(
            "/lotes", new StringContent(corpo, System.Text.Encoding.UTF8, "application/json"));

        await ApiFixture.ConferirErroAsync(resposta, HttpStatusCode.BadRequest, "EntradaInvalida");

        // Nem o texto padrão em inglês nem o nome de classes da API.
        var texto = await resposta.Content.ReadAsStringAsync();
        Assert.DoesNotContain("Leilao.", texto);
        Assert.DoesNotContain("The ", texto);
    }

    [Theory]
    [InlineData("abertura", "2030-01-01T10:00:00", "2030-01-02T10:00:00Z")]
    [InlineData("encerramento", "2030-01-01T10:00:00-03:00", "2030-01-02T10:00:00")]
    public async Task Recusa_data_sem_fuso_e_diz_como_informar(string campo, string abertura, string encerramento)
    {
        var problema = await ApiFixture.ConferirErroAsync(
            await CriarPelaApiAsync(abertura, encerramento), HttpStatusCode.BadRequest, "EntradaInvalida");

        Assert.Contains("2026-12-31T18:00:00-03:00",
            problema.GetProperty("errors").GetProperty($"$.{campo}")[0].GetString());
    }

    [Fact]
    public async Task Recusa_encerramento_que_ja_passou()
    {
        var problema = await ApiFixture.ConferirErroAsync(
            await CriarPelaApiAsync("2020-01-01T10:00:00Z", "2020-01-02T10:00:00Z"),
            HttpStatusCode.BadRequest, "EntradaInvalida");

        Assert.Contains("futuro", problema.GetProperty("errors").GetProperty("Encerramento")[0].GetString());
    }

    [Theory]
    [InlineData(2000, HttpStatusCode.Created)]
    [InlineData(2001, HttpStatusCode.BadRequest)]
    public async Task Limita_a_descricao_a_2000_caracteres(int tamanho, HttpStatusCode esperado)
    {
        var agora = DateTimeOffset.UtcNow;
        var resposta = await api.Cliente.PostAsJsonAsync("/lotes", new
        {
            tipo = "VEICULO",
            titulo = "Sedan",
            descricao = new string('a', tamanho),
            valorInicial = 1,
            incrementoMinimo = 1,
            abertura = agora,
            encerramento = agora.AddDays(1),
        });

        await ConferirLimiteAsync(resposta, esperado, "Descricao");
    }

    // O "agora" do servidor é posterior ao daqui: 5 anos exatos ficam dentro do limite.
    [Theory]
    [InlineData(0, HttpStatusCode.Created)]
    [InlineData(1, HttpStatusCode.BadRequest)]
    public async Task Limita_o_encerramento_a_5_anos(int minutosAlem, HttpStatusCode esperado)
    {
        var agora = DateTimeOffset.UtcNow;
        var resposta = await CriarPelaApiAsync(
            agora.ToString("O"), agora.AddYears(5).AddMinutes(minutosAlem).ToString("O"));

        await ConferirLimiteAsync(resposta, esperado, "Encerramento");
    }

    private static async Task ConferirLimiteAsync(HttpResponseMessage resposta, HttpStatusCode esperado, string campo)
    {
        if (esperado == HttpStatusCode.Created)
        {
            Assert.Equal(esperado, resposta.StatusCode);
            return;
        }

        var problema = await ApiFixture.ConferirErroAsync(resposta, esperado, "EntradaInvalida");
        Assert.True(problema.GetProperty("errors").TryGetProperty(campo, out _));
    }

    [Fact]
    public async Task Informa_o_lance_minimo_na_lista_e_no_detalhe()
    {
        var lote = await api.CriarLoteAsync();
        async Task Confere(decimal esperado)
        {
            var detalhe = await api.Cliente.GetFromJsonAsync<JsonElement>($"/lotes/{lote}");
            var lista = await api.Cliente.GetFromJsonAsync<JsonElement>("/lotes");
            var naLista = lista.EnumerateArray().Single(l => l.GetProperty("id").GetInt64() == lote);
            Assert.Equal(esperado, detalhe.GetProperty("lanceMinimo").GetDecimal());
            Assert.Equal(esperado, naLista.GetProperty("lanceMinimo").GetDecimal());
        }

        await Confere(30_000);
        var resposta = await api.DarLanceAsync(lote, await api.CriarArrematanteAsync(), 30_000);
        Assert.Equal(HttpStatusCode.Created, resposta.StatusCode);
        await Confere(30_500);
    }

    [Fact]
    public async Task Conta_os_lances_de_cada_lote_na_lista()
    {
        var disputado = await api.CriarLoteAsync();
        var semLance = await api.CriarLoteAsync();
        var ana = await api.CriarArrematanteAsync();
        var bruno = await api.CriarArrematanteAsync();
        foreach (var (pessoa, valor) in new[] { (ana, 30_000m), (bruno, 30_500m), (ana, 31_000m) })
            Assert.Equal(HttpStatusCode.Created, (await api.DarLanceAsync(disputado, pessoa, valor)).StatusCode);

        var lista = await api.Cliente.GetFromJsonAsync<JsonElement>("/lotes");

        long Quantidade(long id) => lista.EnumerateArray()
            .Single(l => l.GetProperty("id").GetInt64() == id).GetProperty("quantidadeLances").GetInt64();
        Assert.Equal(3, Quantidade(disputado));
        Assert.Equal(0, Quantidade(semLance));
    }

    [Fact]
    public async Task Devolve_a_imagem_na_lista_e_no_detalhe()
    {
        var comFoto = await api.CriarLoteAsync();
        var semFoto = await api.CriarLoteAsync();
        await using (var conexao = await api.Banco.OpenConnectionAsync())
            await conexao.ExecuteAsync("UPDATE lotes SET imagem = 'hatch-prata.webp' WHERE id = @comFoto", new { comFoto });

        var lista = await api.Cliente.GetFromJsonAsync<JsonElement>("/lotes");
        async Task Confere(long id, string? esperado)
        {
            var detalhe = await api.Cliente.GetFromJsonAsync<JsonElement>($"/lotes/{id}");
            var naLista = lista.EnumerateArray().Single(l => l.GetProperty("id").GetInt64() == id);
            Assert.Equal(esperado, detalhe.GetProperty("imagem").GetString());
            Assert.Equal(esperado, naLista.GetProperty("imagem").GetString());
        }

        await Confere(comFoto, "hatch-prata.webp");
        await Confere(semFoto, null);
    }

    private Task<HttpResponseMessage> CriarPelaApiAsync(string abertura, string encerramento) =>
        api.Cliente.PostAsJsonAsync("/lotes", new
        {
            tipo = "VEICULO",
            titulo = "Sedan",
            valorInicial = 1,
            incrementoMinimo = 1,
            abertura,
            encerramento,
        });

    [Fact]
    public async Task Calcula_a_situacao_e_filtra_por_ela_e_pelo_tipo()
    {
        var agendado = await api.CriarLoteAsync(abreEm: 3600, encerraEm: 7200, tipo: "IMOVEL");
        var aberto = await api.CriarLoteAsync();
        var arrematado = await api.CriarLoteAsync(abreEm: -7200, encerraEm: -3600);
        var semArrematante = await api.CriarLoteAsync(abreEm: -7200, encerraEm: -3600);
        var arrematante = await api.CriarArrematanteAsync();
        await using (var conexao = await api.Banco.OpenConnectionAsync())
            await conexao.ExecuteAsync(
                "INSERT INTO lances (lote_id, arrematante_id, valor) VALUES (@arrematado, @arrematante, 30000)",
                new { arrematado, arrematante });

        long[] todos = [agendado, aberto, arrematado, semArrematante];
        async Task Filtra(string filtro, params long[] esperados)
        {
            var lista = await api.Cliente.GetFromJsonAsync<JsonElement>($"/lotes?{filtro}");
            var ids = lista.EnumerateArray().Select(l => l.GetProperty("id").GetInt64());
            Assert.Equal(esperados.Order(), ids.Intersect(todos).Order());
        }

        await Filtra("situacao=AGENDADO", agendado);
        await Filtra("situacao=ABERTO", aberto);
        await Filtra("situacao=ARREMATADO", arrematado);
        await Filtra("situacao=SEM_ARREMATANTE", semArrematante);
        await Filtra("situacao=ENCERRADO", arrematado, semArrematante);
        await Filtra("tipo=IMOVEL", agendado);
        await Filtra("tipo=VEICULO&situacao=ABERTO", aberto);

        var vencido = await api.Cliente.GetFromJsonAsync<JsonElement>($"/lotes/{arrematado}");
        Assert.Equal("ARREMATADO", vencido.GetProperty("situacao").GetString());
        Assert.Equal(arrematante, vencido.GetProperty("liderId").GetInt64());
    }

    [Fact]
    public async Task Lista_abertos_depois_agendados_depois_encerrados()
    {
        var encerradoAntigo = await api.CriarLoteAsync(abreEm: -9000, encerraEm: -7200);
        var encerradoRecente = await api.CriarLoteAsync(abreEm: -9000, encerraEm: -3600);
        var agendadoLonge = await api.CriarLoteAsync(abreEm: 60, encerraEm: 9000);
        // Encerra antes dos abertos: a situação vem antes do horário.
        var agendadoPerto = await api.CriarLoteAsync(abreEm: 60, encerraEm: 1800);
        var abertoLonge = await api.CriarLoteAsync(encerraEm: 7200);
        var abertoPerto = await api.CriarLoteAsync(encerraEm: 3600);
        long[] esperados = [abertoPerto, abertoLonge, agendadoPerto, agendadoLonge, encerradoRecente, encerradoAntigo];

        var lista = await api.Cliente.GetFromJsonAsync<JsonElement>("/lotes");

        // O banco dos testes é compartilhado: confere só a ordem relativa destes lotes.
        Assert.Equal(esperados, lista.EnumerateArray().Select(l => l.GetProperty("id").GetInt64()).Where(esperados.Contains));
    }

    [Theory]
    [InlineData("/lotes?tipo=BARCO", HttpStatusCode.BadRequest, "EntradaInvalida")]
    [InlineData("/lotes?situacao=aberto", HttpStatusCode.BadRequest, "EntradaInvalida")]
    [InlineData("/lotes/abc", HttpStatusCode.BadRequest, "EntradaInvalida")]
    [InlineData("/lotes/999999", HttpStatusCode.NotFound, "LoteNaoEncontrado")]
    [InlineData("/rota-que-nao-existe", HttpStatusCode.NotFound, "NaoEncontrado")]
    public async Task Recusa_consulta_invalida(string endereco, HttpStatusCode status, string codigo) =>
        await ApiFixture.ConferirErroAsync(await api.Cliente.GetAsync(endereco), status, codigo);

    [Fact]
    public async Task Lista_arrematantes_so_com_id_e_nome()
    {
        var id = await api.CriarArrematanteAsync("Ana de Teste");

        var lista = await api.Cliente.GetFromJsonAsync<JsonElement>("/arrematantes");

        var ana = lista.EnumerateArray().Single(a => a.GetProperty("id").GetInt64() == id);
        Assert.Equal(["id", "nome"], ana.EnumerateObject().Select(p => p.Name));
    }
}

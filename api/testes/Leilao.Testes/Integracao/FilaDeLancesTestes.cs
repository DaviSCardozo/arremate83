using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dapper;

namespace Leilao.Testes.Integracao;

/// <summary>Dez pessoas presas na trava do mesmo lote, soltas de uma vez.</summary>
[Collection(ColecaoDaApi.Nome)]
public class FilaDeLancesTestes(ApiFixture api)
{
    [Fact]
    public async Task Dez_lances_do_mesmo_valor_so_um_entra()
    {
        var lote = await api.CriarLoteAsync();
        var lances = await DezPessoasAsync(_ => 30_000m);

        var respostas = await api.EnfileirarAsync(lote, lances);

        Assert.Single(respostas, r => r.StatusCode == HttpStatusCode.Created);
        var recusadas = respostas.Where(r => r.StatusCode != HttpStatusCode.Created).ToList();
        Assert.Equal(9, recusadas.Count);
        foreach (var recusada in recusadas)
            await ApiFixture.ConferirErroAsync(recusada, HttpStatusCode.Conflict, "SuperadoPorOutroLance", 30_500);

        await using var conexao = await api.Banco.OpenConnectionAsync();
        Assert.Equal(1, await conexao.ExecuteScalarAsync<long>(
            "SELECT count(*) FROM lances WHERE lote_id = @lote", new { lote }));
    }

    [Fact]
    public async Task Dez_lances_diferentes_o_maior_sempre_entra_e_o_historico_respeita_as_regras()
    {
        var lote = await api.CriarLoteAsync();
        var lances = await DezPessoasAsync(posicao => 30_000m + 500 * posicao);

        var respostas = await api.EnfileirarAsync(lote, lances);

        // A ordem da fila não é garantida, mas o maior valor entra em qualquer ordem.
        Assert.Equal(HttpStatusCode.Created, respostas[^1].StatusCode);
        Assert.All(respostas, r => Assert.Contains(r.StatusCode, new[] { HttpStatusCode.Created, HttpStatusCode.Conflict }));

        var historico = await api.Cliente.GetFromJsonAsync<JsonElement>($"/lotes/{lote}/lances");
        var emOrdem = historico.EnumerateArray()
            .Reverse()
            .Select(l => (Pessoa: l.GetProperty("arrematanteId").GetInt64(), Valor: l.GetProperty("valor").GetDecimal()))
            .ToList();
        Assert.Equal(respostas.Count(r => r.StatusCode == HttpStatusCode.Created), emOrdem.Count);
        Assert.Equal(34_500m, emOrdem[^1].Valor);
        Assert.All(emOrdem.Zip(emOrdem.Skip(1)), par =>
        {
            Assert.True(par.Second.Valor >= par.First.Valor + 500, $"{par.Second.Valor} depois de {par.First.Valor}");
            Assert.NotEqual(par.First.Pessoa, par.Second.Pessoa);
        });
    }

    private async Task<List<(long, decimal)>> DezPessoasAsync(Func<int, decimal> valor)
    {
        var lances = new List<(long, decimal)>();
        for (var posicao = 0; posicao < 10; posicao++)
            lances.Add((await api.CriarArrematanteAsync(), valor(posicao)));
        return lances;
    }
}

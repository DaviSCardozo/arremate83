using System.Net;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Leilao.Testes.Integracao;

[Collection(ColecaoDaApi.Nome)]
public class CorsTestes(ApiFixture api)
{
    private const string Front = "https://front.example.com";
    private const string Cabecalho = "Access-Control-Allow-Origin";

    [Fact]
    public async Task Sem_a_variavel_a_resposta_nao_libera_outra_origem()
    {
        var resposta = await PedirAsync(api.Cliente, HttpMethod.Get, "/arrematantes", Front);

        Assert.Equal(HttpStatusCode.OK, resposta.StatusCode);
        Assert.False(resposta.Headers.Contains(Cabecalho));
    }

    [Fact]
    public async Task Com_a_variavel_libera_so_a_origem_definida_mesmo_escrita_com_barra_no_fim()
    {
        using var servidor = api.Api.WithWebHostBuilder(host => host.UseSetting("CORS_ORIGEM", Front + "/"));
        var cliente = servidor.CreateClient();
        var lote = await api.CriarLoteAsync();

        var preflight = await PedirAsync(cliente, HttpMethod.Options, $"/lotes/{lote}/lances", Front);
        Assert.Equal(HttpStatusCode.NoContent, preflight.StatusCode);
        Assert.Equal(Front, Assert.Single(preflight.Headers.GetValues(Cabecalho)));
        Assert.Contains("content-type", preflight.Headers.GetValues("Access-Control-Allow-Headers").Single());

        // O front precisa ler o corpo do erro para mostrar o motivo.
        var erro = await PedirAsync(cliente, HttpMethod.Get, "/lotes/999999", Front);
        Assert.Equal(HttpStatusCode.NotFound, erro.StatusCode);
        Assert.Equal(Front, Assert.Single(erro.Headers.GetValues(Cabecalho)));

        const string outra = "https://outra.example.com";
        Assert.False((await PedirAsync(cliente, HttpMethod.Options, $"/lotes/{lote}/lances", outra)).Headers.Contains(Cabecalho));
        Assert.False((await PedirAsync(cliente, HttpMethod.Get, "/arrematantes", outra)).Headers.Contains(Cabecalho));
    }

    private static Task<HttpResponseMessage> PedirAsync(HttpClient cliente, HttpMethod metodo, string rota, string origem)
    {
        var pedido = new HttpRequestMessage(metodo, rota);
        pedido.Headers.Add("Origin", origem);
        if (metodo == HttpMethod.Options)
        {
            pedido.Headers.Add("Access-Control-Request-Method", "POST");
            pedido.Headers.Add("Access-Control-Request-Headers", "content-type");
        }
        return cliente.SendAsync(pedido);
    }
}

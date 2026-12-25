using System.Net;
using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Leilao.Api;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Leilao.Testes.Integracao;

[Collection(ColecaoDaApi.Nome)]
public class TempoRealTestes(ApiFixture api)
{
    [Fact]
    public async Task Quem_entra_no_grupo_recebe_so_o_id_do_seu_lote()
    {
        var lote = await api.CriarLoteAsync();
        var outro = await api.CriarLoteAsync();
        var ana = await api.CriarArrematanteAsync();
        using var limite = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        // Protocolo JSON do SignalR direto no WebSocket, sem o pacote do cliente.
        using var conexao = await api.Api.Server.CreateWebSocketClient()
            .ConnectAsync(new Uri("ws://localhost/hubs/lotes"), limite.Token);
        await EnviarAsync("""{"protocol":"json","version":1}""");
        await ReceberAsync();
        await EnviarAsync($$"""{"type":1,"invocationId":"1","target":"Entrar","arguments":[{{lote}}]}""");
        Assert.Contains("\"type\":3", await ReceberAsync());

        Assert.Equal(HttpStatusCode.Created, (await api.DarLanceAsync(outro, ana, 30_000)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await api.DarLanceAsync(lote, ana, 30_000)).StatusCode);

        var aviso = JsonDocument.Parse(await ReceberAsync()).RootElement;
        Assert.Equal("LoteAtualizado", aviso.GetProperty("target").GetString());
        Assert.Equal([lote], aviso.GetProperty("arguments").EnumerateArray().Select(a => a.GetInt64()));

        Task EnviarAsync(string mensagem) => conexao.SendAsync(
            Encoding.UTF8.GetBytes(mensagem + '\u001e'), WebSocketMessageType.Text, true, limite.Token);

        // Uma resposta por mensagem: cada leitura acontece depois de um único envio ou aviso.
        async Task<string> ReceberAsync()
        {
            var buffer = new byte[1024];
            var recebido = await conexao.ReceiveAsync(buffer, limite.Token);
            return Encoding.UTF8.GetString(buffer, 0, recebido.Count).TrimEnd('\u001e');
        }
    }

    [Fact]
    public async Task Avisa_o_lance_aceito_depois_do_commit_e_nao_avisa_o_recusado()
    {
        var lote = await api.CriarLoteAsync();
        var avisos = new List<(string Grupo, object? LoteId, long Gravados)>();
        using var servidor = Espiando((grupo, argumentos) =>
        {
            // Outra conexão só enxerga o lance se o COMMIT já aconteceu.
            using var contagem = api.Banco.CreateCommand($"SELECT count(*) FROM lances WHERE lote_id = {lote}");
            avisos.Add((grupo, argumentos.Single(), (long)contagem.ExecuteScalar()!));
        });
        var cliente = servidor.CreateClient();

        async Task<HttpStatusCode> Lance(long arrematante, decimal valor) =>
            (await cliente.PostAsJsonAsync($"/lotes/{lote}/lances", new { arrematanteId = arrematante, valor })).StatusCode;

        var ana = await api.CriarArrematanteAsync();
        Assert.Equal(HttpStatusCode.Created, await Lance(ana, 30_000));
        Assert.Equal((LotesHub.Grupo(lote), (object?)lote, 1L), Assert.Single(avisos));

        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Lance(ana, 31_000));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Lance(await api.CriarArrematanteAsync(), 30_100));
        Assert.Single(avisos);
    }

    [Fact]
    public async Task Falha_no_aviso_nao_derruba_o_lance()
    {
        var lote = await api.CriarLoteAsync();
        var tentativas = 0;
        using var servidor = Espiando((_, _) =>
        {
            tentativas++;
            throw new InvalidOperationException("Aviso fora do ar.");
        });

        var resposta = await servidor.CreateClient().PostAsJsonAsync(
            $"/lotes/{lote}/lances", new { arrematanteId = await api.CriarArrematanteAsync(), valor = 30_000 });

        Assert.Equal(HttpStatusCode.Created, resposta.StatusCode);
        Assert.Equal(1, tentativas);
        var resumo = await api.Cliente.GetFromJsonAsync<JsonElement>($"/lotes/{lote}");
        Assert.Equal(30_000m, resumo.GetProperty("maiorLance").GetDecimal());
    }

    private WebApplicationFactory<Program> Espiando(Action<string, object?[]> aoAvisar) =>
        api.Api.WithWebHostBuilder(host => host.ConfigureTestServices(servicos =>
            servicos.AddSingleton<HubLifetimeManager<LotesHub>>(provedor => new AvisosEspiados(
                provedor.GetRequiredService<ILogger<DefaultHubLifetimeManager<LotesHub>>>(), aoAvisar))));

    private sealed class AvisosEspiados(
        ILogger<DefaultHubLifetimeManager<LotesHub>> log, Action<string, object?[]> aoAvisar)
        : DefaultHubLifetimeManager<LotesHub>(log)
    {
        public override Task SendGroupAsync(
            string groupName, string methodName, object?[] args, CancellationToken cancellationToken = default)
        {
            aoAvisar(groupName, args);
            return Task.CompletedTask;
        }
    }
}

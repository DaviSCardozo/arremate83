using Microsoft.AspNetCore.SignalR;

namespace Leilao.Api;

/// <summary>Um grupo por lote. O aviso leva só o id do lote: os dados continuam vindo da API.</summary>
public sealed class LotesHub : Hub
{
    public const string Aviso = "LoteAtualizado";

    public static string Grupo(long loteId) => $"lote-{loteId}";

    // Um grupo por conexão: sem isso, um cliente em laço criaria grupos sem limite na memória.
    public async Task Entrar(long loteId)
    {
        if (loteId <= 0) return;
        if (Context.Items["lote"] is long anterior) await Groups.RemoveFromGroupAsync(Context.ConnectionId, Grupo(anterior));
        Context.Items["lote"] = loteId;
        await Groups.AddToGroupAsync(Context.ConnectionId, Grupo(loteId));
    }
}

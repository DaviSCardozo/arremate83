using Microsoft.AspNetCore.SignalR;

namespace Leilao.Api;

/// <summary>Um grupo por lote. O aviso leva só o id do lote: os dados continuam vindo da API.</summary>
public sealed class LotesHub : Hub
{
    public const string Aviso = "LoteAtualizado";

    public static string Grupo(long loteId) => $"lote-{loteId}";

    public Task Entrar(long loteId) => Groups.AddToGroupAsync(Context.ConnectionId, Grupo(loteId));
}

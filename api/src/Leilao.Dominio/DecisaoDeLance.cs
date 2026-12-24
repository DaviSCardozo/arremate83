namespace Leilao.Dominio;

public enum MotivoDaRecusa
{
    LoteAindaNaoAberto,
    LoteEncerrado,
    JaTemOMaiorLance,
    ValorAbaixoDoMinimo,

    /// <summary>Era válido ao chegar, mas outro lance entrou primeiro.</summary>
    SuperadoPorOutroLance,
}

/// <param name="Motivo">Nulo quando o lance foi aceito.</param>
/// <param name="LanceMinimo">Menor valor aceito no momento da avaliação.</param>
/// <param name="Encerramento">Encerramento do lote depois da decisão, já com a prorrogação.</param>
public sealed record DecisaoDeLance(
    MotivoDaRecusa? Motivo,
    decimal LanceMinimo,
    DateTimeOffset Encerramento)
{
    public bool Aceito => Motivo is null;
}

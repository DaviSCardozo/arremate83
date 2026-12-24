namespace Leilao.Dominio;

/// <summary>O que as regras precisam saber sobre o lote.</summary>
public sealed record Lote(
    decimal ValorInicial,
    decimal IncrementoMinimo,
    DateTimeOffset Abertura,
    DateTimeOffset Encerramento);

/// <summary>O maior lance do lote e quem o deu.</summary>
public sealed record MaiorLance(long ArrematanteId, decimal Valor);

/// <summary>O lance que alguém está tentando dar.</summary>
public sealed record Oferta(long ArrematanteId, decimal Valor);

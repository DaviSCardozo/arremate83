using Dapper;
using Leilao.Dominio;
using Npgsql;

namespace Leilao.Dados;

public sealed record NovoLote(
    string Tipo,
    string Titulo,
    string Descricao,
    decimal ValorInicial,
    decimal IncrementoMinimo,
    DateTimeOffset Abertura,
    DateTimeOffset Encerramento);

public sealed record LoteResumo
{
    public long Id { get; init; }
    public string Tipo { get; init; } = "";
    public string Titulo { get; init; } = "";
    public string Descricao { get; init; } = "";
    public string? Imagem { get; init; }
    public decimal ValorInicial { get; init; }
    public decimal IncrementoMinimo { get; init; }
    public DateTimeOffset Abertura { get; init; }
    public DateTimeOffset Encerramento { get; init; }
    public DateTimeOffset EncerramentoOriginal { get; init; }
    public string Situacao { get; init; } = "";
    public decimal? MaiorLance { get; init; }
    public long? LiderId { get; init; }
    public long QuantidadeLances { get; init; }
    public DateTimeOffset HoraServidor { get; init; }

    public decimal LanceMinimo => RegrasDeLance.LanceMinimo(
        new Lote(ValorInicial, IncrementoMinimo, Abertura, Encerramento),
        MaiorLance is { } valor ? new Dominio.MaiorLance(LiderId!.Value, valor) : null);
}

public sealed class LotesDados(NpgsqlDataSource banco)
{
    private const string Consulta = "SELECT *, clock_timestamp() AS hora_servidor FROM lotes_resumo";

    public async Task<long> CriarAsync(NovoLote lote)
    {
        await using var conexao = await banco.OpenConnectionAsync();
        return await conexao.ExecuteScalarAsync<long>(
            """
            INSERT INTO lotes (tipo, titulo, descricao, valor_inicial, incremento_minimo,
                               abertura, encerramento, encerramento_original)
            VALUES (@Tipo, @Titulo, @Descricao, @ValorInicial, @IncrementoMinimo,
                    @Abertura, @Encerramento, @Encerramento)
            RETURNING id
            """,
            lote);
    }

    public async Task<IEnumerable<LoteResumo>> ListarAsync(string? tipo, string? situacao)
    {
        await using var conexao = await banco.OpenConnectionAsync();
        return await conexao.QueryAsync<LoteResumo>(
            $"""
            {Consulta}
            WHERE (@tipo::text IS NULL OR tipo = @tipo)
              AND (@situacao::text IS NULL OR situacao = @situacao
                   OR (@situacao = 'ENCERRADO' AND situacao IN ('ARREMATADO', 'SEM_ARREMATANTE')))
            -- Abertos, agendados e encerrados. Nos dois primeiros, o encerramento mais próximo
            -- vem antes; nos encerrados (segunda chave nula), o mais recente.
            ORDER BY CASE situacao WHEN 'ABERTO' THEN 1 WHEN 'AGENDADO' THEN 2 ELSE 3 END,
                     CASE WHEN situacao IN ('ABERTO', 'AGENDADO') THEN encerramento END,
                     encerramento DESC, id
            """,
            new { tipo, situacao });
    }

    public async Task<LoteResumo?> ObterAsync(long id)
    {
        await using var conexao = await banco.OpenConnectionAsync();
        return await conexao.QuerySingleOrDefaultAsync<LoteResumo>($"{Consulta} WHERE id = @id", new { id });
    }
}

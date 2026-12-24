using System.Data;
using Dapper;
using Leilao.Dominio;
using Npgsql;

namespace Leilao.Dados;

public sealed record Lance
{
    public long Id { get; init; }
    public long ArrematanteId { get; init; }
    public decimal Valor { get; init; }
    public DateTimeOffset DataHora { get; init; }
}

public abstract record ResultadoDoLance;

/// <param name="Encerramento">Encerramento do lote depois deste lance.</param>
public sealed record LanceAceito(long Id, decimal Valor, DateTimeOffset DataHora, DateTimeOffset Encerramento)
    : ResultadoDoLance;

public sealed record LanceRecusado(MotivoDaRecusa Motivo, decimal LanceMinimo) : ResultadoDoLance;

public sealed record ArrematanteInexistente(decimal LanceMinimo) : ResultadoDoLance;

public sealed record LoteInexistente : ResultadoDoLance;

public sealed class LancesDados(NpgsqlDataSource banco, TimeSpan prorrogacao)
{
    private const string ConsultaDoMaiorLance = """
        SELECT arrematante_id AS ArrematanteId, valor AS Valor
        FROM lances WHERE lote_id = @loteId ORDER BY valor DESC LIMIT 1
        """;

    public async Task<ResultadoDoLance> RegistrarAsync(long loteId, Oferta oferta)
    {
        await using var conexao = await banco.OpenConnectionAsync();
        await using var transacao = await conexao.BeginTransactionAsync(IsolationLevel.ReadCommitted);

        // Lido antes da fila: separa "o valor não servia" de "passaram na minha frente".
        var maiorAoChegar = await conexao.QuerySingleOrDefaultAsync<MaiorLance>(
            ConsultaDoMaiorLance, new { loteId }, transacao);

        // A trava põe os lances do mesmo lote em fila, um de cada vez.
        var lote = await conexao.QuerySingleOrDefaultAsync<Lote>(
            """
            SELECT valor_inicial AS ValorInicial, incremento_minimo AS IncrementoMinimo,
                   abertura AS Abertura, encerramento AS Encerramento
            FROM lotes WHERE id = @loteId FOR UPDATE
            """,
            new { loteId }, transacao);
        if (lote is null) return new LoteInexistente();

        // Em outra consulta, depois da trava: a mesma consulta da trava enxergaria os
        // lances de antes da espera. E now() daria a hora em que a transação começou.
        var maiorAtual = await conexao.QuerySingleOrDefaultAsync<MaiorLance>(
            ConsultaDoMaiorLance, new { loteId }, transacao);
        var agora = new DateTimeOffset(
            await conexao.ExecuteScalarAsync<DateTime>("SELECT clock_timestamp()", transaction: transacao));

        var decisao = RegrasDeLance.Avaliar(lote, maiorAoChegar, maiorAtual, oferta, agora, prorrogacao);
        if (decisao.Motivo is { } motivo) return new LanceRecusado(motivo, decisao.LanceMinimo);

        long id;
        try
        {
            id = await conexao.ExecuteScalarAsync<long>(
                """
                INSERT INTO lances (lote_id, arrematante_id, valor, data_hora)
                VALUES (@loteId, @ArrematanteId, @Valor, @agora)
                RETURNING id
                """,
                new { loteId, oferta.ArrematanteId, oferta.Valor, agora }, transacao);
        }
        catch (PostgresException erro) when (erro.ConstraintName == "lances_arrematante_id_fkey")
        {
            return new ArrematanteInexistente(decisao.LanceMinimo);
        }
        catch (PostgresException erro) when (erro.ConstraintName == "uq_lances_lote_valor")
        {
            await transacao.RollbackAsync();
            var maior = await conexao.QuerySingleOrDefaultAsync<MaiorLance>(ConsultaDoMaiorLance, new { loteId });
            return new LanceRecusado(
                MotivoDaRecusa.SuperadoPorOutroLance, RegrasDeLance.LanceMinimo(lote, maior));
        }

        if (decisao.Encerramento != lote.Encerramento)
            await conexao.ExecuteAsync(
                "UPDATE lotes SET encerramento = @Encerramento WHERE id = @loteId",
                new { loteId, decisao.Encerramento }, transacao);

        await transacao.CommitAsync();
        return new LanceAceito(id, oferta.Valor, agora, decisao.Encerramento);
    }

    /// <returns>Do mais recente ao mais antigo, ou nulo se o lote não existe.</returns>
    public async Task<IEnumerable<Lance>?> ListarAsync(long loteId)
    {
        await using var conexao = await banco.OpenConnectionAsync();
        var existe = await conexao.ExecuteScalarAsync<bool>(
            "SELECT EXISTS (SELECT 1 FROM lotes WHERE id = @loteId)", new { loteId });
        if (!existe) return null;

        return await conexao.QueryAsync<Lance>(
            """
            SELECT id, arrematante_id, valor, data_hora FROM lances
            WHERE lote_id = @loteId ORDER BY data_hora DESC, id DESC
            """,
            new { loteId });
    }
}

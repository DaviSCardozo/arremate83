using Dapper;
using Npgsql;

namespace Leilao.Dados;

/// <summary>Só o que pode sair pela API: e-mail e documento nunca são lidos.</summary>
public sealed record Arrematante
{
    public long Id { get; init; }
    public string Nome { get; init; } = "";
}

public sealed class ArrematantesDados(NpgsqlDataSource banco)
{
    public async Task<IEnumerable<Arrematante>> ListarAsync()
    {
        await using var conexao = await banco.OpenConnectionAsync();
        return await conexao.QueryAsync<Arrematante>("SELECT id, nome FROM arrematantes ORDER BY nome, id");
    }
}

using Dapper;
using Microsoft.AspNetCore.Mvc.Testing;
using Npgsql;

namespace Leilao.Testes.Integracao;

[CollectionDefinition(Nome)]
public sealed class ColecaoDaApi : ICollectionFixture<ApiFixture>
{
    public const string Nome = "api";
}

/// <summary>Cria um banco temporário, aplica o schema, sobe a API sobre ele e o apaga no fim.</summary>
public sealed class ApiFixture : IAsyncLifetime
{
    private readonly string _servidor = Environment.GetEnvironmentVariable("ConnectionStrings__Leilao")
        ?? throw new InvalidOperationException("Os testes de integração precisam de ConnectionStrings__Leilao.");

    private readonly string _nomeDoBanco = $"teste_{Guid.NewGuid():N}";
    private WebApplicationFactory<Program>? _api;
    private long _documentos;

    public NpgsqlDataSource Banco { get; private set; } = null!;
    public HttpClient Cliente { get; private set; } = null!;

    public async Task InitializeAsync()
    {
        await ExecutarNoServidorAsync($"CREATE DATABASE {_nomeDoBanco}");

        var conexao = new NpgsqlConnectionStringBuilder(_servidor) { Database = _nomeDoBanco }.ConnectionString;
        Banco = NpgsqlDataSource.Create(conexao);
        await using (var comando = Banco.CreateCommand(await File.ReadAllTextAsync(CaminhoDoSchema())))
            await comando.ExecuteNonQueryAsync();

        _api = new WebApplicationFactory<Program>()
            .WithWebHostBuilder(host => host.UseSetting("ConnectionStrings:Leilao", conexao));
        Cliente = _api.CreateClient();
    }

    public async Task DisposeAsync()
    {
        if (_api is not null) await _api.DisposeAsync();
        if (Banco is not null) await Banco.DisposeAsync();
        await ExecutarNoServidorAsync($"DROP DATABASE IF EXISTS {_nomeDoBanco} WITH (FORCE)");
    }

    public async Task<long> CriarArrematanteAsync(string nome = "Pessoa de Teste")
    {
        var documento = Interlocked.Increment(ref _documentos).ToString("D11");
        await using var conexao = await Banco.OpenConnectionAsync();
        return await conexao.ExecuteScalarAsync<long>(
            "INSERT INTO arrematantes (nome, email, documento) VALUES (@nome, @email, @documento) RETURNING id",
            new { nome, email = $"pessoa{documento}@exemplo.test", documento });
    }

    /// <summary>Abertura e encerramento em segundos a partir da hora do banco.</summary>
    public async Task<long> CriarLoteAsync(double abreEm = -3600, double encerraEm = 3600, string tipo = "VEICULO")
    {
        await using var conexao = await Banco.OpenConnectionAsync();
        return await conexao.ExecuteScalarAsync<long>(
            """
            INSERT INTO lotes (tipo, titulo, valor_inicial, incremento_minimo,
                               abertura, encerramento, encerramento_original)
            VALUES (@tipo, 'Lote de teste', 30000, 500, now() + make_interval(secs => @abreEm),
                    now() + make_interval(secs => @encerraEm), now() + make_interval(secs => @encerraEm))
            RETURNING id
            """,
            new { tipo, abreEm, encerraEm });
    }

    private async Task ExecutarNoServidorAsync(string sql)
    {
        await using var conexao = new NpgsqlConnection(_servidor);
        await conexao.OpenAsync();
        await conexao.ExecuteAsync(sql);
    }

    private static string CaminhoDoSchema()
    {
        for (var pasta = new DirectoryInfo(AppContext.BaseDirectory); pasta is not null; pasta = pasta.Parent)
        {
            var arquivo = Path.Combine(pasta.FullName, "db", "01_schema.sql");
            if (File.Exists(arquivo)) return arquivo;
        }

        throw new FileNotFoundException("Não encontrei db/01_schema.sql acima da pasta dos testes.");
    }
}

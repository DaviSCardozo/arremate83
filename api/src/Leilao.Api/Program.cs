using Leilao.Api;
using Leilao.Dados;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);

var conexao = builder.Configuration.GetConnectionString("Leilao")
    ?? throw new InvalidOperationException("Defina a variável de ambiente ConnectionStrings__Leilao.");

var prorrogacao = builder.Configuration.GetValue("Leilao:ProrrogacaoSegundos", 120);
if (prorrogacao < 0)
    throw new InvalidOperationException("Leilao__ProrrogacaoSegundos não pode ser negativo.");

ConfiguracaoDoDapper.Aplicar();
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(conexao));
builder.Services.AddSingleton<LotesDados>();
builder.Services.AddSingleton<ArrematantesDados>();
builder.Services.AddSingleton(servicos => new LancesDados(
    servicos.GetRequiredService<NpgsqlDataSource>(), TimeSpan.FromSeconds(prorrogacao)));

builder.Services.AddControllers();
builder.Services.AddProblemDetails(opcoes => opcoes.CustomizeProblemDetails = Erros.CompletarCodigo);
builder.Services.AddSwaggerGen();

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();

// Documentação da API em /swagger.
app.UseSwagger();
app.UseSwaggerUI();

app.MapControllers();
app.Run();

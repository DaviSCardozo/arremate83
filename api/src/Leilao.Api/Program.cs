using Leilao.Dados;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);

var conexao = builder.Configuration.GetConnectionString("Leilao")
    ?? throw new InvalidOperationException("Defina a variável de ambiente ConnectionStrings__Leilao.");

ConfiguracaoDoDapper.Aplicar();
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(conexao));
builder.Services.AddSingleton<LotesDados>();
builder.Services.AddSingleton<ArrematantesDados>();

builder.Services.AddControllers();
builder.Services.AddProblemDetails();
builder.Services.AddSwaggerGen();

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();

// Documentação da API em /swagger.
app.UseSwagger();
app.UseSwaggerUI();

app.MapControllers();
app.Run();

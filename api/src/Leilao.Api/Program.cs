using Leilao.Api;
using Leilao.Dados;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);

var conexao = builder.Configuration.GetConnectionString("Leilao")
    ?? throw new InvalidOperationException("Defina a variável de ambiente ConnectionStrings__Leilao.");

var prorrogacao = builder.Configuration.GetValue("Leilao:ProrrogacaoSegundos", 120);
if (prorrogacao < 0)
    throw new InvalidOperationException("Leilao__ProrrogacaoSegundos não pode ser negativo.");

// CORS só para o front hospedado em outro endereço. Sem a variável, fica desligado.
// O header Origin não tem barra no fim.
var corsOrigem = builder.Configuration["CORS_ORIGEM"]?.Trim().TrimEnd('/');
if (!string.IsNullOrEmpty(corsOrigem))
    builder.Services.AddCors(opcoes => opcoes.AddDefaultPolicy(politica =>
        politica.WithOrigins(corsOrigem).AllowAnyMethod().AllowAnyHeader()));

ConfiguracaoDoDapper.Aplicar();
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(conexao));
builder.Services.AddSingleton<LotesDados>();
builder.Services.AddSingleton<ArrematantesDados>();
builder.Services.AddSingleton(servicos => new LancesDados(
    servicos.GetRequiredService<NpgsqlDataSource>(), TimeSpan.FromSeconds(prorrogacao)));

builder.Services.AddControllers();
builder.Services.AddSignalR();
builder.Services.AddProblemDetails(opcoes => opcoes.CustomizeProblemDetails = Erros.CompletarCodigo);
builder.Services.AddSwaggerGen();

var app = builder.Build();

// Antes de tudo, para as respostas de erro também saírem com o cabeçalho.
if (!string.IsNullOrEmpty(corsOrigem)) app.UseCors();

// Pedido recusado pelo servidor (corpo grande demais, por exemplo) não é erro interno.
app.UseExceptionHandler(new ExceptionHandlerOptions
{
    StatusCodeSelector = erro => erro is BadHttpRequestException recusado ? recusado.StatusCode : 500,
});
app.UseStatusCodePages();

// Documentação da API em /swagger.
app.UseSwagger();
app.UseSwaggerUI();

app.MapControllers();
app.MapHub<LotesHub>("/hubs/lotes");
app.Run();

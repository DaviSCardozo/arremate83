using System.Text.Json.Serialization;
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

builder.Services
    .AddControllers(opcoes =>
    {
        var mensagens = opcoes.ModelBindingMessageProvider;
        mensagens.SetMissingRequestBodyRequiredValueAccessor(() => "Envie os dados em JSON no corpo do pedido.");
        mensagens.SetAttemptedValueIsInvalidAccessor((valor, campo) => $"O valor '{valor}' não é válido para {campo}.");
        mensagens.SetNonPropertyAttemptedValueIsInvalidAccessor(valor => $"O valor '{valor}' não é válido.");
    })
    // Número é número: "1000", entre aspas, é recusado.
    .AddJsonOptions(opcoes => opcoes.JsonSerializerOptions.NumberHandling = JsonNumberHandling.Strict);
builder.Services.AddSignalR();
builder.Services.AddProblemDetails(opcoes => opcoes.CustomizeProblemDetails = Erros.CompletarCodigo);
builder.Services.AddSwaggerGen();

var app = builder.Build();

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

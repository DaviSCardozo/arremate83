using Microsoft.AspNetCore.Mvc;

namespace Leilao.Api;

/// <summary>Erros no formato Problem Details, sempre com "codigo" para o front decidir o que fazer.</summary>
public static class Erros
{
    public static ObjectResult Erro(
        this ControllerBase controller, int status, string codigo, string detalhe, decimal? lanceMinimo = null)
    {
        var resultado = controller.Problem(detail: detalhe, statusCode: status);
        var problema = (ProblemDetails)resultado.Value!;
        problema.Extensions["codigo"] = codigo;
        if (lanceMinimo is not null) problema.Extensions["lanceMinimo"] = lanceMinimo;
        return resultado;
    }

    public static ObjectResult LoteNaoEncontrado(this ControllerBase controller) =>
        controller.Erro(StatusCodes.Status404NotFound, "LoteNaoEncontrado", "Lote não encontrado.");

    /// <summary>Código dos erros que o próprio ASP.NET gera: validação, rota e falha inesperada.</summary>
    public static void CompletarCodigo(ProblemDetailsContext contexto)
    {
        if (contexto.ProblemDetails is HttpValidationProblemDetails validacao) Traduzir(validacao);

        contexto.ProblemDetails.Extensions.TryAdd("codigo", contexto.ProblemDetails.Status switch
        {
            400 => "EntradaInvalida",
            404 => "NaoEncontrado",
            >= 500 => "ErroInterno",
            _ => "RequisicaoRecusada",
        });
    }

    // O texto padrão do leitor de JSON vem em inglês e cita classes internas da API.
    private static void Traduzir(HttpValidationProblemDetails validacao)
    {
        validacao.Title = "Há dados inválidos no pedido.";

        // Se o JSON não pôde ser lido, "requisicao" (o corpo inteiro) só repete o erro do campo.
        if (validacao.Errors.Count > 1) validacao.Errors.Remove("requisicao");

        foreach (var (campo, mensagens) in validacao.Errors.ToList())
            if (mensagens.Any(m => m.Contains("Path: $")))
                validacao.Errors[campo] = ["Valor ausente ou em formato inválido."];
    }
}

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
    public static void CompletarCodigo(ProblemDetailsContext contexto) =>
        contexto.ProblemDetails.Extensions.TryAdd("codigo", contexto.ProblemDetails.Status switch
        {
            400 => "EntradaInvalida",
            404 => "NaoEncontrado",
            >= 500 => "ErroInterno",
            _ => "RequisicaoRecusada",
        });
}

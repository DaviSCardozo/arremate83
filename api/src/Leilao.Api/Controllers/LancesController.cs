using System.ComponentModel.DataAnnotations;
using Leilao.Api;
using Leilao.Dados;
using Leilao.Dominio;
using Microsoft.AspNetCore.Mvc;

namespace Leilao.Api.Controllers;

public sealed record NovoLanceRequisicao(
    [Required] long? ArrematanteId,
    [ValorMonetario] decimal Valor);

[ApiController]
[Route("lotes/{id}/lances")]
public sealed class LancesController(LancesDados lances) : ControllerBase
{
    [HttpPost]
    [ProducesResponseType<LanceAceito>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Registrar(long id, NovoLanceRequisicao requisicao)
    {
        var resultado = await lances.RegistrarAsync(id, new Oferta(requisicao.ArrematanteId!.Value, requisicao.Valor));

        return resultado switch
        {
            LanceAceito aceito => StatusCode(StatusCodes.Status201Created, aceito),
            LoteInexistente => this.LoteNaoEncontrado(),
            ArrematanteInexistente inexistente => this.Erro(
                StatusCodes.Status422UnprocessableEntity,
                "ArrematanteNaoEncontrado",
                "Arrematante não encontrado.",
                inexistente.LanceMinimo),
            // 409 só para quem perdeu a vez na fila. As demais recusas das regras são 422.
            LanceRecusado recusado => this.Erro(
                recusado.Motivo == MotivoDaRecusa.SuperadoPorOutroLance
                    ? StatusCodes.Status409Conflict
                    : StatusCodes.Status422UnprocessableEntity,
                recusado.Motivo.ToString(),
                Explicacao(recusado.Motivo),
                recusado.LanceMinimo),
            _ => throw new InvalidOperationException($"Resultado de lance sem tratamento: {resultado}"),
        };
    }

    [HttpGet]
    public async Task<ActionResult<IEnumerable<Lance>>> Listar(long id)
    {
        var historico = await lances.ListarAsync(id);
        return historico is null ? this.LoteNaoEncontrado() : Ok(historico);
    }

    private static string Explicacao(MotivoDaRecusa motivo) => motivo switch
    {
        MotivoDaRecusa.LoteAindaNaoAberto => "O lote ainda não abriu.",
        MotivoDaRecusa.LoteEncerrado => "O lote já encerrou.",
        MotivoDaRecusa.JaTemOMaiorLance => "O maior lance já é seu.",
        MotivoDaRecusa.ValorAbaixoDoMinimo => "O valor está abaixo do lance mínimo.",
        MotivoDaRecusa.SuperadoPorOutroLance => "Outro lance entrou antes do seu.",
        _ => throw new ArgumentOutOfRangeException(nameof(motivo), motivo, null),
    };
}

using System.ComponentModel.DataAnnotations;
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
            LoteInexistente => Problem(detail: "Lote não encontrado.", statusCode: 404),
            ArrematanteInexistente => Problem(detail: "Arrematante não encontrado.", statusCode: 422),
            LanceRecusado recusado => Problem(
                detail: Explicacao(recusado.Motivo),
                statusCode: recusado.Motivo == MotivoDaRecusa.SuperadoPorOutroLance ? 409 : 422),
            _ => throw new InvalidOperationException($"Resultado de lance sem tratamento: {resultado}"),
        };
    }

    [HttpGet]
    public async Task<ActionResult<IEnumerable<Lance>>> Listar(long id)
    {
        var historico = await lances.ListarAsync(id);
        return historico is null ? Problem(detail: "Lote não encontrado.", statusCode: 404) : Ok(historico);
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

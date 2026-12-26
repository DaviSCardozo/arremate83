using System.ComponentModel.DataAnnotations;
using Leilao.Dados;
using Leilao.Dominio;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;

namespace Leilao.Api.Controllers;

public sealed record NovoLanceRequisicao(
    [Required(ErrorMessage = Mensagens.Obrigatorio)] long? ArrematanteId,
    [ValorMonetario] decimal Valor);

[ApiController]
[Route("lotes/{id}/lances")]
public sealed class LancesController(
    LancesDados lances, IHubContext<LotesHub> hub, ILogger<LancesController> log) : ControllerBase
{
    [HttpPost]
    [ProducesResponseType<LanceAceito>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> Registrar(long id, NovoLanceRequisicao requisicao)
    {
        var resultado = await lances.RegistrarAsync(id, new Oferta(requisicao.ArrematanteId!.Value, requisicao.Valor));

        // Aqui o COMMIT já aconteceu. Sem await: o aviso não atrasa nem derruba a resposta.
        if (resultado is LanceAceito) _ = AvisarAsync(id);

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
    [ProducesResponseType<IEnumerable<Lance>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IEnumerable<Lance>>> Listar(long id)
    {
        var historico = await lances.ListarAsync(id);
        return historico is null ? this.LoteNaoEncontrado() : Ok(historico);
    }

    // Sem o cancelamento da requisição: quem deu o lance pode ter saído, os outros não.
    private async Task AvisarAsync(long loteId)
    {
        try
        {
            await hub.Clients.Group(LotesHub.Grupo(loteId)).SendAsync(LotesHub.Aviso, loteId);
        }
        catch (Exception erro)
        {
            log.LogWarning(erro, "Falha ao avisar o lance do lote {LoteId}.", loteId);
        }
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

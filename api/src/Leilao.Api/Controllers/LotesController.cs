using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Leilao.Dados;
using Microsoft.AspNetCore.Mvc;

namespace Leilao.Api.Controllers;

public sealed record NovoLoteRequisicao(
    [Required(ErrorMessage = Mensagens.Obrigatorio)]
    [AllowedValues("VEICULO", "IMOVEL", ErrorMessage = "{0} deve ser VEICULO ou IMOVEL.")]
    string Tipo,
    [Required(ErrorMessage = Mensagens.Obrigatorio), StringLength(150, ErrorMessage = Mensagens.TextoLongo)] string Titulo,
    [StringLength(2000, ErrorMessage = Mensagens.TextoLongo)] string? Descricao,
    [ValorMonetario] decimal ValorInicial,
    [ValorMonetario] decimal IncrementoMinimo,
    [Required(ErrorMessage = Mensagens.Obrigatorio)]
    [property: JsonConverter(typeof(DataHoraComFusoConverter))] DateTimeOffset? Abertura,
    [Required(ErrorMessage = Mensagens.Obrigatorio)]
    [property: JsonConverter(typeof(DataHoraComFusoConverter))] DateTimeOffset? Encerramento) : IValidatableObject
{
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        // O banco grava microssegundos: uma diferença menor viraria datas iguais.
        if (Encerramento - Abertura < TimeSpan.FromSeconds(1))
            yield return new ValidationResult(
                "O encerramento deve ser pelo menos 1 segundo depois da abertura.", [nameof(Encerramento)]);

        if (Encerramento <= DateTimeOffset.UtcNow)
            yield return new ValidationResult(
                "O encerramento deve estar no futuro.", [nameof(Encerramento)]);

        if (Encerramento > DateTimeOffset.UtcNow.AddYears(5))
            yield return new ValidationResult(
                "O encerramento deve ser em no máximo 5 anos.", [nameof(Encerramento)]);

        if (Abertura < DateTimeOffset.UtcNow.AddYears(-5))
            yield return new ValidationResult(
                "A abertura deve ser há no máximo 5 anos.", [nameof(Abertura)]);

        // Acima do teto, o lote aceitaria o primeiro lance e nenhum outro.
        if (!new ValorMonetarioAttribute().IsValid(ValorInicial + IncrementoMinimo))
            yield return new ValidationResult(
                "O valor inicial somado ao incremento deve ser menor que um trilhão.", [nameof(ValorInicial)]);

        // O PostgreSQL não aceita o caractere nulo em texto.
        if (Titulo.Contains('\0') || Descricao?.Contains('\0') == true)
            yield return new ValidationResult(
                "O texto não pode conter o caractere nulo.", [nameof(Titulo), nameof(Descricao)]);
    }
}

[ApiController]
[Route("lotes")]
public sealed class LotesController(LotesDados lotes) : ControllerBase
{
    [HttpPost]
    [ProducesResponseType<LoteResumo>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> Criar(NovoLoteRequisicao requisicao)
    {
        var id = await lotes.CriarAsync(new NovoLote(
            requisicao.Tipo,
            requisicao.Titulo,
            requisicao.Descricao ?? "",
            requisicao.ValorInicial,
            requisicao.IncrementoMinimo,
            requisicao.Abertura!.Value,
            requisicao.Encerramento!.Value));

        return CreatedAtAction(nameof(Obter), new { id }, await lotes.ObterAsync(id));
    }

    [HttpGet]
    [ProducesResponseType<IEnumerable<LoteResumo>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<IEnumerable<LoteResumo>>> Listar(
        [AllowedValues(null, "VEICULO", "IMOVEL", ErrorMessage = "Tipo deve ser VEICULO ou IMOVEL.")] string? tipo,
        [AllowedValues(null, "AGENDADO", "ABERTO", "ARREMATADO", "SEM_ARREMATANTE", "ENCERRADO",
            ErrorMessage = "Situação desconhecida.")] string? situacao) =>
        Ok(await lotes.ListarAsync(tipo, situacao));

    [HttpGet("{id}")]
    [ProducesResponseType<LoteResumo>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LoteResumo>> Obter(long id)
    {
        var lote = await lotes.ObterAsync(id);
        return lote is null ? this.LoteNaoEncontrado() : lote;
    }
}

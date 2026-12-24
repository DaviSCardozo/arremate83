using System.ComponentModel.DataAnnotations;

namespace Leilao.Api;

/// <summary>
/// Maior que zero, com até 2 casas e dentro do NUMERIC(14,2). Com mais casas,
/// o banco arredondaria em silêncio.
/// </summary>
public sealed class ValorMonetarioAttribute : ValidationAttribute
{
    public ValorMonetarioAttribute()
        : base("{0} deve ser maior que zero, menor que um trilhão e ter no máximo 2 casas decimais.")
    {
    }

    public override bool IsValid(object? value) =>
        value is decimal valor && valor > 0 && valor < 1_000_000_000_000m && decimal.Round(valor, 2) == valor;
}

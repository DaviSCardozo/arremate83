using System.Text.Json;
using System.Text.Json.Serialization;

namespace Leilao.Api;

/// <summary>Só aceita data e hora com fuso: sem ele, o .NET assumiria o fuso do servidor.</summary>
public sealed class DataHoraComFusoConverter : JsonConverter<DateTimeOffset>
{
    public override DateTimeOffset Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) =>
        // Kind "Unspecified" é como o leitor marca o texto sem Z nem deslocamento.
        reader.TokenType == JsonTokenType.String
        && reader.TryGetDateTime(out var lida) && lida.Kind != DateTimeKind.Unspecified
            ? reader.GetDateTimeOffset()
            : throw new JsonException(
                "Informe a data e a hora com o fuso: 2026-12-31T18:00:00-03:00 (ou Z no final, para UTC).");

    public override void Write(Utf8JsonWriter writer, DateTimeOffset value, JsonSerializerOptions options) =>
        writer.WriteStringValue(value);
}

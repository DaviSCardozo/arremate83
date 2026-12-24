using System.Data;
using Dapper;

namespace Leilao.Dados;

public static class ConfiguracaoDoDapper
{
    public static void Aplicar()
    {
        DefaultTypeMap.MatchNamesWithUnderscores = true;

        // O Npgsql devolve timestamptz como DateTime. Sem tirar o mapeamento padrão,
        // o Dapper ignora o conversor abaixo nos parâmetros.
        SqlMapper.RemoveTypeMap(typeof(DateTimeOffset));
        SqlMapper.RemoveTypeMap(typeof(DateTimeOffset?));
        SqlMapper.AddTypeHandler(new ConversorDeDataHora());
    }

    private sealed class ConversorDeDataHora : SqlMapper.TypeHandler<DateTimeOffset>
    {
        public override DateTimeOffset Parse(object value) =>
            value is DateTimeOffset dataHora
                ? dataHora
                : new DateTimeOffset(DateTime.SpecifyKind((DateTime)value, DateTimeKind.Utc));

        // O Npgsql só grava timestamptz com deslocamento zero.
        public override void SetValue(IDbDataParameter parameter, DateTimeOffset value) =>
            parameter.Value = value.ToUniversalTime();
    }
}

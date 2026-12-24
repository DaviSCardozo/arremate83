namespace Leilao.Dominio;

/// <summary>
/// Todas as regras de um lance, em um só lugar. Não acessa banco nem relógio:
/// recebe tudo por parâmetro, então cada regra pode ser testada em memória.
/// </summary>
public static class RegrasDeLance
{
    /// <param name="lote">Condições do lote.</param>
    /// <param name="maiorAoChegar">Maior lance quando o pedido chegou, antes da fila.</param>
    /// <param name="maiorAtual">Maior lance agora, com o lote travado.</param>
    /// <param name="oferta">Quem está dando o lance e de quanto.</param>
    /// <param name="agora">Hora lida depois da trava, nunca antes.</param>
    /// <param name="prorrogacao">Janela final do lote e tempo somado ao encerramento.</param>
    public static DecisaoDeLance Avaliar(
        Lote lote,
        MaiorLance? maiorAoChegar,
        MaiorLance? maiorAtual,
        Oferta oferta,
        DateTimeOffset agora,
        TimeSpan prorrogacao)
    {
        var minimo = LanceMinimo(lote, maiorAtual);

        // Regra 1: só entre a abertura (inclusive) e o encerramento (exclusive).
        if (agora < lote.Abertura) return Recusar(MotivoDaRecusa.LoteAindaNaoAberto);
        if (agora >= lote.Encerramento) return Recusar(MotivoDaRecusa.LoteEncerrado);

        // Regra 3: quem lidera não cobre o próprio lance.
        if (maiorAtual?.ArrematanteId == oferta.ArrematanteId)
            return Recusar(MotivoDaRecusa.JaTemOMaiorLance);

        // Regras 2 e 4: abaixo do mínimo é recusa. Se o valor servia quando chegou,
        // alguém passou na frente enquanto ele esperava: é conflito, não erro de quem ofertou.
        if (oferta.Valor < minimo)
        {
            var serviaAoChegar = oferta.Valor >= LanceMinimo(lote, maiorAoChegar);
            return Recusar(serviaAoChegar
                ? MotivoDaRecusa.SuperadoPorOutroLance
                : MotivoDaRecusa.ValorAbaixoDoMinimo);
        }

        // Diferencial: lance na janela final soma tempo ao encerramento.
        var naJanelaFinal = lote.Encerramento - agora <= prorrogacao;
        var encerramento = naJanelaFinal ? lote.Encerramento + prorrogacao : lote.Encerramento;

        return new DecisaoDeLance(Motivo: null, minimo, encerramento);

        DecisaoDeLance Recusar(MotivoDaRecusa motivo) => new(motivo, minimo, lote.Encerramento);
    }

    /// <summary>Sem lances, vale o valor inicial. Depois, o maior lance mais o incremento.</summary>
    public static decimal LanceMinimo(Lote lote, MaiorLance? maior) =>
        maior is null ? lote.ValorInicial : maior.Valor + lote.IncrementoMinimo;
}

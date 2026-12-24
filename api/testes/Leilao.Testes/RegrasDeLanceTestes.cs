using Leilao.Dominio;
using static Leilao.Dominio.MotivoDaRecusa;

namespace Leilao.Testes;

public class RegrasDeLanceTestes
{
    private const long Maria = 1;
    private const long Joao = 2;

    private static readonly DateTimeOffset Abertura = new(2026, 12, 1, 10, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Encerramento = Abertura.AddHours(5);
    private static readonly DateTimeOffset NoMeio = Abertura.AddHours(1);
    private static readonly TimeSpan UmInstante = TimeSpan.FromTicks(1);
    private static readonly TimeSpan DoisMinutos = TimeSpan.FromMinutes(2);

    private static readonly Lote Lote = new(
        ValorInicial: 30_000m, IncrementoMinimo: 500m, Abertura, Encerramento);

    // ---------- Regra 1: só entre a abertura e o encerramento ----------

    [Fact]
    public void Recusa_lance_um_instante_antes_da_abertura() =>
        Assert.Equal(LoteAindaNaoAberto, Avaliar(30_000m, agora: Abertura - UmInstante).Motivo);

    [Fact]
    public void Aceita_lance_no_instante_da_abertura() =>
        Assert.True(Avaliar(30_000m, agora: Abertura).Aceito);

    [Fact]
    public void Aceita_lance_um_instante_antes_do_encerramento() =>
        Assert.True(Avaliar(30_000m, agora: Encerramento - UmInstante).Aceito);

    [Fact]
    public void Recusa_lance_no_instante_do_encerramento() =>
        Assert.Equal(LoteEncerrado, Avaliar(30_000m, agora: Encerramento).Motivo);

    // ---------- Regra 2: valor inicial e incremento ----------

    [Fact]
    public void Primeiro_lance_pode_ser_igual_ao_valor_inicial() =>
        Assert.True(Avaliar(30_000m).Aceito);

    [Fact]
    public void Recusa_primeiro_lance_um_centavo_abaixo_do_valor_inicial() =>
        Assert.Equal(ValorAbaixoDoMinimo, Avaliar(29_999.99m).Motivo);

    [Fact]
    public void Aceita_lance_igual_ao_maior_mais_o_incremento() =>
        Assert.True(Avaliar(31_500m, maior: new(Joao, 31_000m)).Aceito);

    [Fact]
    public void Recusa_lance_um_centavo_abaixo_do_incremento_e_informa_o_minimo()
    {
        var decisao = Avaliar(31_499.99m, maior: new(Joao, 31_000m));

        Assert.Equal(ValorAbaixoDoMinimo, decisao.Motivo);
        Assert.Equal(31_500m, decisao.LanceMinimo);
    }

    // ---------- Regra 3: quem lidera não cobre o próprio lance ----------

    [Fact]
    public void Recusa_lance_de_quem_ja_tem_o_maior() =>
        Assert.Equal(JaTemOMaiorLance, Avaliar(40_000m, maior: new(Maria, 31_000m)).Motivo);

    [Fact]
    public void Clique_duplo_nao_gera_segundo_lance() =>
        // Os dois cliques chegaram sem lances no lote. O primeiro entrou, e Maria passou a liderar.
        Assert.Equal(JaTemOMaiorLance,
            Avaliar(30_000m, maiorAoChegar: null, maiorAtual: new(Maria, 30_000m)).Motivo);

    // ---------- Regra 4: lances simultâneos ----------

    [Fact]
    public void Lance_superado_enquanto_esperava_na_fila_e_conflito()
    {
        var decisao = Avaliar(30_000m, maiorAoChegar: null, maiorAtual: new(Joao, 30_000m));

        Assert.Equal(SuperadoPorOutroLance, decisao.Motivo);
        Assert.Equal(30_500m, decisao.LanceMinimo);
    }

    [Fact]
    public void Lance_que_ja_chegou_abaixo_do_minimo_nao_e_conflito() =>
        // O maior mudou durante a espera, mas a oferta de Maria já não servia antes.
        Assert.Equal(ValorAbaixoDoMinimo,
            Avaliar(30_200m, maiorAoChegar: new(Joao, 30_000m), maiorAtual: new(Joao, 31_000m)).Motivo);

    [Fact]
    public void Lance_que_ainda_supera_o_novo_maior_e_aceito_depois_da_fila() =>
        Assert.True(Avaliar(35_000m, maiorAoChegar: null, maiorAtual: new(Joao, 30_000m)).Aceito);

    // ---------- Diferencial: prorrogação ----------

    [Fact]
    public void Lance_com_exatamente_dois_minutos_restantes_soma_dois_minutos() =>
        Assert.Equal(Encerramento + DoisMinutos,
            Avaliar(30_000m, agora: Encerramento - DoisMinutos).Encerramento);

    [Fact]
    public void Lance_antes_dos_dois_minutos_finais_nao_prorroga() =>
        Assert.Equal(Encerramento,
            Avaliar(30_000m, agora: Encerramento - DoisMinutos - UmInstante).Encerramento);

    [Fact]
    public void Lance_recusado_nao_prorroga() =>
        Assert.Equal(Encerramento,
            Avaliar(1m, agora: Encerramento - UmInstante).Encerramento);

    [Fact]
    public void Tempo_de_prorrogacao_pode_ser_outro()
    {
        var trintaSegundos = TimeSpan.FromSeconds(30);

        var decisao = RegrasDeLance.Avaliar(
            Lote, null, null, new(Maria, 30_000m), Encerramento - trintaSegundos, trintaSegundos);

        Assert.Equal(Encerramento + trintaSegundos, decisao.Encerramento);
    }

    // ---------- Apoio: Maria sempre dá o lance; sem hora informada, o lote está no meio do prazo ----------

    private static DecisaoDeLance Avaliar(decimal valor, MaiorLance? maior = null, DateTimeOffset? agora = null) =>
        RegrasDeLance.Avaliar(Lote, maior, maior, new(Maria, valor), agora ?? NoMeio, DoisMinutos);

    private static DecisaoDeLance Avaliar(decimal valor, MaiorLance? maiorAoChegar, MaiorLance? maiorAtual) =>
        RegrasDeLance.Avaliar(Lote, maiorAoChegar, maiorAtual, new(Maria, valor), NoMeio, DoisMinutos);
}

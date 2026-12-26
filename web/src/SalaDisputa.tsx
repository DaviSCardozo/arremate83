import { useEffect, useRef } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { agoraNoServidor, ErroApi, listarLances, obterLote } from './api'
import { Cabecalho, Cronometro, Imagem, SeloHoje, type Selecao } from './componentes'
import { FormularioLance } from './FormularioLance'
import { useAvisoDoLote, useConsulta, useRelogio } from './ganchos'
import { agio, contagem, dataHora, NOME_DO_TIPO, reais, rotuloDoValor } from './util'

// Não adianta consultar de novo: o lote não existe.
const loteInexistente = (erro: unknown) =>
  erro instanceof ErroApi && ['LoteNaoEncontrado', 'NaoEncontrado', 'EntradaInvalida'].includes(erro.codigo)

export function SalaDisputa({ selecao }: { selecao: Selecao }) {
  const id = useParams().id!
  const filtros: string = useLocation().state?.filtros ?? ''
  const conectado = useRef(false)
  const { dados, erro, atualizar, avisar } = useConsulta(
    id,
    async (signal) => {
      const [lote, lances] = await Promise.all([obterLote(id, signal), listarLances(id, signal)])
      return { lote, lances }
    },
    false,
    // Conectado, o lance chega por aviso. O encerramento não gera aviso: no zero, volta aos 3 s.
    ({ lote }) => {
      const { correndo, zerado } = contagem(lote)
      // Um lance do último instante ainda pode reabrir o lote. Depois de 1 min, o resultado não muda mais.
      if (!correndo && agoraNoServidor() - Date.parse(lote.encerramento) > 60_000) return 60_000
      return conectado.current && !zerado ? 15_000 : 3000
    },
    loteInexistente,
  )
  // Ao conectar (ou reconectar) e ao cair, consulta na hora.
  useAvisoDoLote(dados?.lote.id, avisar, (agora) => {
    conectado.current = agora
    void atualizar()
  })
  useRelogio()

  const zerado = dados ? contagem(dados.lote).zerado : false
  useEffect(() => {
    if (zerado) void atualizar()
  }, [zerado, atualizar])

  const titulo = dados?.lote.titulo
  useEffect(() => {
    if (titulo) document.title = `${titulo} | Arremate83`
    return () => {
      document.title = 'Arremate83'
    }
  }, [titulo])

  const nomeDe = (arrematanteId: number | null) =>
    selecao.arrematantes.find((a) => a.id === arrematanteId)?.nome ?? `arrematante ${arrematanteId}`
  const inexistente = loteInexistente(erro)

  const voltar = `/${filtros}`

  if (!dados)
    return (
      <>
        <Cabecalho {...selecao} voltar={voltar} />
        <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
          {erro == null ? (
            <div role="status" className="cartao h-72 motion-safe:animate-pulse">
              <span className="sr-only">Carregando o lote</span>
            </div>
          ) : (
            <div role="alert" className="cartao space-y-3 p-4">
              <p>{inexistente ? 'Lote não encontrado.' : 'Não foi possível carregar o lote.'}</p>
              {!inexistente && (
                <button type="button" className="botao-secundario" onClick={() => void atualizar()}>
                  Tentar novamente
                </button>
              )}
            </div>
          )}
        </main>
      </>
    )

  const { lote, lances } = dados
  const liderando = selecao.arrematante !== undefined && selecao.arrematante.id === lote.liderId
  const prorrogado = Date.parse(lote.encerramento) > Date.parse(lote.encerramentoOriginal)
  const encerrado = !contagem(lote).correndo

  return (
    <>
      <Cabecalho {...selecao} voltar={voltar} lote={lote} />
      {/* A ordem do HTML é a do celular; no desktop a grade monta as duas colunas. */}
      <main className="mx-auto flex max-w-6xl flex-col gap-2 px-4 lg:grid lg:grid-cols-2 lg:grid-rows-[auto_auto_auto_1fr] lg:items-start lg:gap-4 lg:py-4">
        <div className="min-w-0 space-y-2 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <div className="-mx-4 overflow-hidden lg:mx-0 lg:rounded-xl">
            <Imagem lote={lote} className="h-36 sm:h-56 lg:aspect-video lg:h-auto" />
          </div>
          <h1 className="text-xl font-bold break-words lg:text-2xl">{lote.titulo}</h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
            {NOME_DO_TIPO[lote.tipo]}
            <SeloHoje lote={lote} />
          </p>
        </div>

        <section
          aria-label="Status da disputa"
          className="cartao min-w-0 space-y-2 border-brand-gold p-3 lg:col-start-2 lg:row-start-1 lg:p-4"
        >
          {erro != null && (
            <p role="alert" className="text-sm">
              Sem atualização no momento. Os dados podem estar desatualizados.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p aria-live="polite" aria-atomic="true">
              <span className="block text-xs text-text-muted uppercase">
                {rotuloDoValor(lote)}
              </span>
              <span className="text-2xl font-bold text-brand-gold tabular-nums sm:text-3xl">
                {reais(lote.maiorLance ?? lote.valorInicial)}
              </span>
            </p>
            <Cronometro lote={lote} nomeDe={nomeDe} grande />
          </div>
          <p className="text-sm text-text-secondary">
            {lote.quantidadeLances} {lote.quantidadeLances === 1 ? 'lance' : 'lances'} · Incremento:{' '}
            {reais(lote.incrementoMinimo)}
            {agio(lote) && <> · {agio(lote)}</>}
          </p>
          {prorrogado && lote.situacao === 'ABERTO' && (
            <p role="status" className="rounded-lg border border-brand-gold px-3 py-1 text-sm">
              Tempo prorrogado por lance no fim do prazo.
            </p>
          )}
          {liderando && lote.situacao === 'ABERTO' && (
            <p className="inline-block rounded-lg bg-status-success px-3 py-1 text-sm font-semibold">
              Você está liderando
            </p>
          )}
        </section>

        <section aria-labelledby="titulo-historico" className="cartao min-w-0 p-3 lg:col-start-1 lg:row-start-3">
          <h2 id="titulo-historico" className="mb-1 font-semibold">
            Histórico de lances
          </h2>
          {lances.length === 0 ? (
            <p className="text-text-secondary">
              {lote.situacao === 'AGENDADO'
                ? 'Os lances começam na abertura do lote.'
                : lote.situacao === 'SEM_ARREMATANTE'
                  ? 'Lote encerrado sem lances.'
                  : 'Nenhum lance registrado ainda. Seja o primeiro a ofertar.'}
            </p>
          ) : (
            <ol className="space-y-1">
              {lances.map((lance, posicao) => (
                <li
                  key={lance.id}
                  className={`flex flex-wrap items-baseline gap-x-2 border-l-4 py-0.5 pl-2 text-sm text-text-secondary ${
                    posicao === 0 ? 'border-brand-gold' : 'border-border-subtle'
                  }`}
                >
                  <span className="font-semibold text-text-primary tabular-nums">{reais(lance.valor)}</span>
                  <span className={posicao === 0 ? 'font-semibold text-brand-gold' : ''}>
                    {nomeDe(lance.arrematanteId)} {posicao === 0 && (encerrado ? '(Vencedor)' : '(Líder)')}
                  </span>
                  <span className="text-xs text-text-muted tabular-nums">{dataHora(lance.dataHora)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="min-w-0 space-y-1 py-2 lg:col-start-1 lg:row-start-4">
          <p className="break-words text-text-secondary">{lote.descricao}</p>
          <p className="text-sm text-text-muted">
            Valor inicial {reais(lote.valorInicial)}. Abertura {dataHora(lote.abertura)}. Encerramento{' '}
            {dataHora(lote.encerramento)}.
          </p>
        </div>

        {/* Fica montado no encerramento, para não perder o resultado de um lance em andamento. */}
        <FormularioLance
          key={lote.id}
          lote={lote}
          arrematante={selecao.arrematante}
          atualizar={atualizar}
          className="-mx-4 lg:col-start-2 lg:row-span-3 lg:row-start-2 lg:mx-0"
        />
      </main>
    </>
  )
}

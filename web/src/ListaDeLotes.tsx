import { useEffect } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { listarLotes, type Lote } from './api'
import { Cabecalho, Cronometro, Imagem, SeloHoje, SeloSituacao, type Selecao } from './componentes'
import { useConsulta, useRelogio } from './ganchos'
import { agio, contagem, NOME_DO_TIPO, reais } from './util'

const FILTROS = {
  tipo: { rotulo: 'Tipo', opcoes: { '': 'Todos', VEICULO: 'Veículo', IMOVEL: 'Imóvel' } },
  situacao: {
    rotulo: 'Situação',
    opcoes: { '': 'Todos', ABERTO: 'Aberto', AGENDADO: 'Agendado', ENCERRADO: 'Encerrado' },
  },
}

export function ListaDeLotes({ selecao }: { selecao: Selecao }) {
  const [parametros, setParametros] = useSearchParams()
  // Só o que está na lista de opções vai para a API: a URL pode ter qualquer coisa.
  const filtros = new URLSearchParams()
  for (const [nome, { opcoes }] of Object.entries(FILTROS)) {
    const valor = parametros.get(nome)
    if (valor && Object.hasOwn(opcoes, valor)) filtros.set(nome, valor)
  }

  const { dados: lotes, erro, atualizar } = useConsulta(String(filtros), (signal) => listarLotes(filtros, signal))
  useRelogio()

  const zerados = lotes?.filter((l) => contagem(l).zerado).map((l) => l.id).join() ?? ''
  useEffect(() => {
    if (zerados) void atualizar()
  }, [zerados, atualizar])

  // A API manda os abertos primeiro, do encerramento mais próximo ao mais distante.
  const destaque = lotes?.find((l) => l.situacao === 'ABERTO' && !contagem(l).zerado)
  const nomeDe = (id: number | null) => selecao.arrematantes.find((a) => a.id === id)?.nome ?? `arrematante ${id}`

  function filtrar(nome: string, valor: string) {
    const novos = new URLSearchParams(filtros)
    if (valor) novos.set(nome, valor)
    else novos.delete(nome)
    setParametros(novos)
  }

  return (
    <>
      <Cabecalho {...selecao} />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        <div className={destaque ? 'grid items-center gap-6 lg:grid-cols-2' : ''}>
          <div className="space-y-3">
            <h1 className="text-3xl font-bold sm:text-5xl">
              O seu próximo <span className="text-brand-gold">arremate</span> começa aqui.
            </h1>
            <p className="text-text-secondary">Veículos e imóveis fictícios, em um projeto de teste.</p>
          </div>

          {destaque && (
            <section aria-label="Lote que encerra primeiro" className="cartao min-w-0 overflow-hidden border-brand-gold">
              <div className="flex flex-wrap items-center gap-2 border-b border-border-subtle px-4 py-2">
                <SeloSituacao lote={destaque} />
                <SeloHoje lote={destaque} />
                <span className="ml-auto text-sm text-text-secondary">
                  Lote #{destaque.id} · {NOME_DO_TIPO[destaque.tipo]}
                </span>
              </div>
              <div className="grid gap-4 p-4 sm:grid-cols-2">
                <Imagem tipo={destaque.tipo} className="aspect-video rounded-lg sm:aspect-auto sm:h-full" />
                <div className="min-w-0 space-y-3">
                  <h2 className="text-xl font-bold break-words">{destaque.titulo}</h2>
                  <div>
                    <span className="block text-xs text-text-muted uppercase">
                      {destaque.maiorLance === null ? 'Valor inicial' : 'Lance atual'}
                    </span>
                    <span className="text-3xl font-bold break-words text-brand-gold tabular-nums">
                      {reais(destaque.maiorLance ?? destaque.valorInicial)}
                    </span>
                    <p className="text-sm text-text-secondary">{agio(destaque)}</p>
                    <p className="text-sm text-text-muted">
                      {quantosLances(destaque)} · Incremento: {reais(destaque.incrementoMinimo)}
                    </p>
                  </div>
                  <Caixas lote={destaque} />
                  <Entrar lote={destaque} />
                </div>
              </div>
            </section>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <h2 className="text-xl font-bold">Lotes em leilão</h2>
          {Object.entries(FILTROS).map(([nome, { rotulo, opcoes }]) => (
            <div key={nome} role="group" aria-labelledby={`filtro-${nome}`} className="flex flex-wrap items-center gap-2">
              <span id={`filtro-${nome}`} className="text-sm text-text-muted">
                {rotulo}
              </span>
              {Object.entries(opcoes).map(([valor, texto]) => {
                const ativo = (filtros.get(nome) ?? '') === valor
                return (
                  <button
                    key={valor}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => filtrar(nome, valor)}
                    className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${
                      ativo
                        ? 'border-brand-gold bg-brand-gold/10 text-brand-gold'
                        : 'border-border-subtle bg-surface hover:border-brand-gold'
                    }`}
                  >
                    {texto}
                  </button>
                )
              })}
            </div>
          ))}
        </div>

        <div aria-live="polite">
          {erro != null && (
            <div className="cartao flex flex-wrap items-center gap-3 p-4">
              <p>
                {lotes
                  ? 'Sem atualização no momento. Os dados podem estar desatualizados.'
                  : 'Não foi possível carregar os lotes.'}
              </p>
              <button type="button" className="botao-secundario" onClick={() => void atualizar()}>
                Tentar novamente
              </button>
            </div>
          )}
        </div>

        {!lotes && erro == null && (
          <div role="status" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <span className="sr-only">Carregando lotes</span>
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="cartao h-72 motion-safe:animate-pulse" />
            ))}
          </div>
        )}

        {lotes?.length === 0 && (
          <div className="cartao space-y-3 p-8 text-center">
            <p>Nenhum lote encontrado para os filtros selecionados</p>
            <button type="button" className="botao-secundario" onClick={() => setParametros({})}>
              Limpar filtros
            </button>
          </div>
        )}

        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {lotes?.map((lote) => (
            <li key={lote.id} className="cartao flex min-w-0 flex-col overflow-hidden">
              <div className="relative">
                <Imagem tipo={lote.tipo} />
                <div className="absolute inset-x-2 top-2 flex flex-wrap items-start justify-between gap-1 [&_[role=timer]]:px-2 [&_[role=timer]]:text-xs">
                  <span className="rounded-lg bg-canvas/90 px-2 py-1 text-xs font-semibold">Lote #{lote.id}</span>
                  {contagem(lote).correndo && <Cronometro lote={lote} nomeDe={nomeDe} />}
                </div>
              </div>
              <div className="flex flex-1 flex-col items-start gap-2 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-text-secondary">{NOME_DO_TIPO[lote.tipo]}</span>
                  <SeloSituacao lote={lote} />
                  <SeloHoje lote={lote} />
                </div>
                <h3 className="font-semibold break-words">{lote.titulo}</h3>
                {!contagem(lote).correndo && <Cronometro lote={lote} nomeDe={nomeDe} />}
                <div className="mt-auto w-full space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
                    <p>
                      <span className="text-text-muted">
                        {lote.maiorLance === null ? 'Valor inicial' : 'Lance atual'}:
                      </span>{' '}
                      <span className="text-base font-bold tabular-nums">{reais(lote.maiorLance ?? lote.valorInicial)}</span>
                    </p>
                    <p className="ml-auto text-text-muted">{quantosLances(lote)}</p>
                  </div>
                  <p className="text-sm text-text-secondary">{agio(lote)}</p>
                  <Entrar lote={lote} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      </main>
      <footer className="px-4 py-6 text-center text-sm text-text-muted">
        Arremate83 — Projeto de teste técnico, com dados fictícios.
      </footer>
    </>
  )
}

const quantosLances = (lote: Lote) => `${lote.quantidadeLances} ${lote.quantidadeLances === 1 ? 'lance' : 'lances'}`

/** Cronômetro do destaque em caixas. Só é usado em lote aberto e ainda não zerado. */
function Caixas({ lote }: { lote: Lote }) {
  const total = Math.ceil(contagem(lote).restante / 1000)
  const partes = { Horas: Math.floor(total / 3600), Min: Math.floor(total / 60) % 60, Seg: total % 60 }
  return (
    <div role="timer" aria-label="Tempo para encerrar" className="flex gap-2 text-center tabular-nums">
      {Object.entries(partes).map(([nome, parte]) => (
        <div
          key={nome}
          className={`min-w-16 rounded-lg px-2 py-1 ${total < 3600 ? 'bg-status-urgent' : 'bg-surface-hover'}`}
        >
          <span className="block text-2xl font-bold">{String(parte).padStart(2, '0')}</span>
          <span className="text-xs">{nome}</span>
        </div>
      ))}
    </div>
  )
}

function Entrar({ lote }: { lote: Lote }) {
  const { search } = useLocation()
  const texto =
    lote.situacao === 'ABERTO' ? 'Entrar na disputa' : lote.situacao === 'AGENDADO' ? 'Ver lote' : 'Ver resultado'
  return (
    <Link
      to={`/lotes/${lote.id}`}
      state={{ filtros: search }}
      aria-label={`${texto}: ${lote.titulo}`}
      className="botao-primario flex w-full items-center justify-center"
    >
      {texto}
    </Link>
  )
}

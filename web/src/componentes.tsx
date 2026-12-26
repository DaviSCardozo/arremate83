import { ArrowLeft } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { assinarDemora, estaDemorando, type Arrematante, type Lote } from './api'
import imovel from './assets/imovel.svg'
import logo from './assets/logo.webp'
import veiculo from './assets/veiculo.svg'
import { contagem, duracao, encerraHoje, NOME_DA_SITUACAO, reais } from './util'

export interface Selecao {
  arrematantes: Arrematante[]
  arrematante: Arrematante | undefined
  escolher: (id: string) => void
  falhou: boolean
}

// Na sala de disputa a barra também traz o "voltar" e o número do lote (voltar definido).
export function Cabecalho({ arrematantes, arrematante, escolher, falhou, voltar, lote }: Selecao & { voltar?: string; lote?: Lote }) {
  const naSala = voltar !== undefined
  return (
    <header className="sticky top-0 z-10 border-b border-border-subtle bg-canvas">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-1.5 sm:py-3">
        {naSala && (
          <Link to={voltar} aria-label="Voltar" className="-ml-2 flex size-11 items-center justify-center rounded-lg">
            <ArrowLeft aria-hidden className="size-5" />
          </Link>
        )}
        <Link to="/" className={`items-center gap-2 text-xl font-bold ${naSala ? 'hidden sm:flex' : 'flex'}`}>
          <img src={logo} alt="" width={202} height={168} className="h-10 w-auto" />
          <span className="leading-none">
            Arremate<span className="text-brand-gold">83</span>
            <span className="mt-1 block text-[10px] font-normal tracking-widest text-text-secondary uppercase">
              Leilões online
            </span>
          </span>
        </Link>
        {lote && (
          <span className="flex items-center gap-2 font-bold sm:ml-4">
            Lote #{lote.id}
            <SeloSituacao lote={lote} />
          </span>
        )}
        <label className="ml-auto flex flex-col text-xs text-text-secondary sm:flex-row sm:items-center sm:gap-2 sm:text-sm">
          Dar lances como:
          <select
            className="min-h-11 w-36 rounded-lg border border-border-subtle bg-surface px-2 text-sm text-text-primary sm:w-44"
            value={arrematante?.id ?? ''}
            name="arrematante"
            onChange={(e) => escolher(e.target.value)}
          >
            <option value="">{falhou && !arrematantes.length ? 'Falha ao carregar' : 'Escolha...'}</option>
            {arrematantes.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nome}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Acordando />
    </header>
  )
}

/** No cabeçalho e na janela de confirmação, que encobre o cabeçalho. */
export function Acordando() {
  return (
    useSyncExternalStore(assinarDemora, estaDemorando) && (
      <p role="status" className="px-4 pb-2 text-center text-sm font-semibold text-brand-gold">
        O servidor está acordando. Pode levar cerca de um minuto.
      </p>
    )
  )
}

export function Imagem({ lote, className = 'aspect-video' }: { lote: Pick<Lote, 'tipo' | 'imagem'>; className?: string }) {
  // Guarda qual arquivo falhou, e não só que falhou: a foto de outro lote é tentada de novo.
  const [falhou, setFalhou] = useState<string | null>(null)
  const foto = lote.imagem !== falhou ? lote.imagem : null
  return (
    <figure className="relative">
      <img
        // Elemento novo a cada foto: um erro atrasado da anterior não vale para esta.
        key={foto}
        src={foto ? `/lotes/${foto}` : lote.tipo === 'VEICULO' ? veiculo : imovel}
        onError={() => foto && setFalhou(foto)}
        alt=""
        width={320}
        height={180}
        // cover: a imagem preenche a moldura e pode perder as bordas. O destaque usa lg:object-contain
        // (sem prefixo, o cover vence) e, nas faixas que sobram, o fundo repete o do SVG.
        className={`w-full bg-surface-hover object-cover ${className}`}
      />
      <figcaption className="absolute right-2 bottom-2 rounded bg-canvas/90 px-2 py-0.5 text-xs text-text-secondary">
        {foto ? 'Imagem meramente ilustrativa' : 'Imagem ilustrativa'}
      </figcaption>
    </figure>
  )
}

const selo = 'inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold'

export function SeloSituacao({ lote }: { lote: Lote }) {
  return (
    <span className={`${selo} ${lote.situacao === 'ABERTO' ? 'border border-brand-gold text-brand-gold' : 'bg-status-neutral'}`}>
      {NOME_DA_SITUACAO[lote.situacao]}
    </span>
  )
}

export const SeloHoje = ({ lote }: { lote: Lote }) =>
  encerraHoje(lote) && <span className={`${selo} bg-status-urgent`}>Encerra hoje</span>

/** Com "grande", o rótulo fica em cima e o tempo em destaque. */
export function Cronometro({ lote, nomeDe, grande }: { lote: Lote; nomeDe: (id: number | null) => string; grande?: boolean }) {
  const { restante, correndo, zerado } = contagem(lote)
  const urgente = lote.situacao === 'ABERTO' && restante < 3_600_000
  let rotulo = ''
  let texto: string
  if (!correndo)
    texto =
      lote.situacao === 'ARREMATADO'
        ? `Arrematado por ${nomeDe(lote.liderId)}, ${reais(lote.maiorLance!)}`
        : 'Sem arrematante'
  else if (zerado) texto = lote.situacao === 'ABERTO' ? 'Verificando resultado' : 'Abrindo o lote'
  else {
    rotulo = lote.situacao === 'AGENDADO' ? 'Abre em' : 'Encerra em'
    texto = duracao(restante)
  }

  return (
    <span
      role="timer"
      className={`inline-block rounded-lg px-3 py-1 text-sm font-semibold tabular-nums ${
        !urgente ? 'bg-status-neutral' : grande ? 'bg-status-urgent/30' : 'bg-status-urgent'
      } ${grande ? `border text-center ${urgente ? 'border-red-500' : 'border-transparent'}` : ''}`}
    >
      {rotulo && <span className={grande ? 'block text-xs font-normal' : ''}>{rotulo} </span>}
      <span className={grande && rotulo ? 'text-lg' : ''}>{texto}</span>
    </span>
  )
}

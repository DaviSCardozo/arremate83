import { Gavel } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { darLance, ErroApi, type Arrematante, type LanceAceito, type Lote } from './api'
import { centavos, contagem, dataHora, escreverValor, lerValor, reais, somarIncrementos } from './util'

interface Propriedades {
  lote: Lote
  arrematante: Arrematante | undefined
  atualizar: () => Promise<void>
  className?: string
}

const FALTA_ARREMATANTE = 'Escolha quem vai dar o lance antes de continuar.'

type Pedido = { arrematante: Arrematante; valor: number }

// Erros cuja mensagem pede outro lance: com o lote encerrado, não há onde fazê-lo.
const PEDEM_NOVO_LANCE = [
  'SuperadoPorOutroLance',
  'ValorAbaixoDoMinimo',
  'ArrematanteNaoEncontrado',
  'EntradaInvalida',
  'RequisicaoRecusada',
]

// A decisão é sempre pelo "codigo" do Problem Details, nunca pelo texto.
// "minimo" é o do lote agora: a disputa continua enquanto a mensagem está na tela.
function mensagemDoErro(erro: unknown, minimo: number) {
  const { codigo, lanceMinimo = minimo } = erro instanceof ErroApi ? erro : { codigo: '' }
  switch (codigo) {
    // Nos dois casos, para quem ofertou, a notícia é a mesma: o valor mudou.
    case 'SuperadoPorOutroLance':
    case 'ValorAbaixoDoMinimo':
      return `O valor mudou. Próximo lance: ${reais(Math.max(lanceMinimo, minimo))}. Confira e confirme de novo.`
    case 'JaTemOMaiorLance':
      // Mínimo maior que o da resposta: alguém já cobriu, e a frase deixou de valer.
      return minimo > lanceMinimo ? '' : 'O maior lance já é seu.'
    case 'LoteEncerrado':
      return 'O lote já encerrou.'
    case 'LoteAindaNaoAberto':
      return 'O lote ainda não abriu.'
    case 'LoteNaoEncontrado':
      return 'Lote não encontrado.'
    case 'ArrematanteNaoEncontrado':
      return 'Arrematante não encontrado. Escolha outro.'
    case 'EntradaInvalida':
    case 'RequisicaoRecusada':
      return 'O lance foi recusado. Confira o valor.'
    default:
      // Falha de rede ou erro 500: não dá para saber se o lance entrou.
      return 'Não foi possível confirmar se o lance foi registrado. Seu valor foi mantido: confira o histórico antes de tentar de novo.'
  }
}

export function FormularioLance({ lote, arrematante, atualizar, className = '' }: Propriedades) {
  const [texto, setTexto] = useState('')
  const [erroDoValor, setErroDoValor] = useState('')
  const [falha, setFalha] = useState<unknown>(null)
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [recibo, setRecibo] = useState<(LanceAceito & { nome: string }) | null>(null)
  // Maior valor com que o arrematante escolhido sabidamente liderou, pelo recibo ou pela consulta.
  const [lideranca, setLideranca] = useState<{ arrematanteId: number; valor: number } | null>(null)
  const quadroDoRecibo = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (recibo) quadroDoRecibo.current?.focus()
  }, [recibo])

  const minimo = lote.lanceMinimo
  const erroDaApi = falha === null ? '' : mensagemDoErro(falha, minimo)
  const pedeNovoLance = falha instanceof ErroApi && PEDEM_NOVO_LANCE.includes(falha.codigo)
  const valor = lerValor(texto)
  const { zerado, correndo } = contagem(lote)
  const aberto = lote.situacao === 'ABERTO' && !zerado
  const liderando = arrematante !== undefined && arrematante.id === lote.liderId

  // Só um lance maior que o dele supera: dado anterior ao próprio lance não acusa nada.
  const superado = !liderando && lideranca !== null && (lote.maiorLance ?? 0) > lideranca.valor

  if (lideranca && lideranca.arrematanteId !== arrematante?.id) {
    setLideranca(null)
    setRecibo(null)
  } else if (liderando && lote.maiorLance! > (lideranca?.valor ?? 0)) {
    setLideranca({ arrematanteId: arrematante.id, valor: lote.maiorLance! })
  }
  // Encerrado, o recibo fica: o alerta de superado não aparece para substituí-lo.
  if (superado && recibo && correndo) setRecibo(null)

  const erroDoCampo = erroDoValor === FALTA_ARREMATANTE && arrematante ? '' : erroDoValor

  let aviso = ''
  if (lote.situacao === 'AGENDADO') aviso = 'Os lances começam na abertura do lote.'
  else if (zerado) aviso = 'Verificando resultado. Aguarde.'
  else if (!arrematante) aviso = 'Escolha em "Dar lances como" quem vai ofertar.'
  else if (liderando) aviso = 'O maior lance já é seu. Aguarde outro lance para ofertar de novo.'

  function preencher(novo: string) {
    setTexto(novo)
    setErroDoValor('')
    setFalha(null)
  }

  function revisar(evento: FormEvent) {
    evento.preventDefault()
    setFalha(null)
    if (!aberto || liderando) return
    if (!arrematante) return setErroDoValor(FALTA_ARREMATANTE)
    if (valor === null) return setErroDoValor('Digite um valor em reais, como 30500 ou 30.500,00.')
    if (centavos(valor) < centavos(minimo)) return setErroDoValor(`O lance mínimo é ${reais(minimo)}.`)
    setErroDoValor('')
    setRecibo(null)
    setPedido({ arrematante, valor })
  }

  async function confirmar() {
    if (!pedido) return
    setEnviando(true)
    try {
      const aceito = await darLance(lote.id, pedido.arrematante.id, pedido.valor)
      setTexto('')
      setRecibo({ ...aceito, nome: pedido.arrematante.nome })
      setLideranca({ arrematanteId: pedido.arrematante.id, valor: aceito.valor })
    } catch (erro) {
      const porValor =
        erro instanceof ErroApi && ['SuperadoPorOutroLance', 'ValorAbaixoDoMinimo'].includes(erro.codigo)
      // Só preenche o campo: o novo lance sempre depende de outra confirmação da pessoa.
      if (porValor && erro.lanceMinimo !== undefined) setTexto(escreverValor(erro.lanceMinimo))
      setFalha(erro)
    }
    setPedido(null)
    setEnviando(false)
    void atualizar()
  }

  // Lote encerrado: só o que ficou por mostrar de um lance (recibo, erro ou confirmação aberta).
  if (!correndo && !recibo && !erroDaApi && !pedido) return null

  return (
    <div
      className={`z-10 space-y-2 ${aberto || !correndo ? 'sticky bottom-0 max-h-[75dvh] overflow-y-auto tela-baixa:static tela-baixa:max-h-none lg:static lg:max-h-none' : ''} ${className}`}
    >
      {superado && correndo && (
        <p role="alert" className="rounded-xl border border-red-500 bg-status-urgent/30 p-3 text-sm font-bold">
          Seu lance foi superado
        </p>
      )}

      {recibo && (
        <div ref={quadroDoRecibo} tabIndex={-1} role="status" className="rounded-xl bg-status-success p-3 text-sm">
          <p className="font-bold">Lance registrado</p>
          <p className="tabular-nums">
            Lance nº {recibo.id}, {reais(recibo.valor)}, de {recibo.nome}, em {dataHora(recibo.dataHora)}.
          </p>
        </div>
      )}

      {!correndo && erroDaApi && (
        <p role="alert" className="rounded-xl border border-red-500 bg-surface p-3 text-sm font-semibold text-red-300">
          {pedeNovoLance ? 'O lote encerrou e seu lance não foi registrado.' : erroDaApi}
        </p>
      )}

      {correndo && <form
        onSubmit={revisar}
        noValidate
        aria-label="Dar lance"
        className="space-y-1.5 border-t-2 border-brand-gold bg-surface px-4 py-2 lg:rounded-xl lg:border lg:border-border-subtle lg:p-4"
      >
        {aviso && <p className="text-sm text-text-secondary">{aviso}</p>}
        <fieldset disabled={!aberto} className="min-w-0 space-y-1.5">
          <p className="flex flex-wrap justify-between gap-x-2 text-sm">
            <span className="text-text-secondary">Incremento rápido</span>
            <span className="font-semibold text-brand-gold tabular-nums">Próximo: {reais(minimo)}</span>
          </p>
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 4].map((vezes) => {
              const sugestao = somarIncrementos(minimo, lote.incrementoMinimo, vezes)
              const escolhido = valor !== null && centavos(valor) === centavos(sugestao)
              return (
                <button
                  key={vezes}
                  type="button"
                  aria-pressed={escolhido}
                  className={`botao-secundario min-w-0 px-0.5! text-xs tabular-nums sm:text-sm ${
                    escolhido ? 'border-brand-gold! bg-brand-gold/15! text-brand-gold!' : ''
                  }`}
                  onClick={() => preencher(escreverValor(sugestao))}
                >
                  {/* Espaço comum: em tela estreita o "R$" desce para outra linha. */}
                  {reais(sugestao).replace(/\s/, ' ')}
                </button>
              )
            })}
          </div>
          <label htmlFor="valor" className="block text-sm text-text-secondary">
            Valor do lance <span className="sr-only">(mínimo {reais(minimo)})</span>
          </label>
          <input
            id="valor"
            inputMode="decimal"
            autoComplete="off"
            value={texto}
            onChange={(e) => preencher(e.target.value)}
            aria-invalid={erroDoCampo !== ''}
            aria-describedby="erros-do-lance"
            className="min-h-11 w-full rounded-lg border border-border-field bg-canvas px-3 tabular-nums disabled:opacity-50"
          />
        </fieldset>
        <div id="erros-do-lance" role="alert" className="text-sm font-semibold text-red-300">
          {erroDoCampo || erroDaApi}
        </div>
        <button type="submit" disabled={!aberto || liderando} className="botao-primario flex w-full items-center justify-center gap-2 tabular-nums">
          <Gavel aria-hidden className="size-5 shrink-0" />
          {valor === null ? 'DAR LANCE' : `DAR LANCE DE ${reais(valor)}`}
        </button>
        <p className="text-center text-xs text-text-muted">Confirmação obrigatória antes de registrar o lance</p>
      </form>}

      {pedido && (
        <Confirmacao
          titulo={lote.titulo}
          pedido={pedido}
          minimo={minimo}
          encerrado={!correndo}
          enviando={enviando}
          cancelar={() => setPedido(null)}
          confirmar={confirmar}
        />
      )}
    </div>
  )
}

function Confirmacao({ titulo, pedido, minimo, encerrado, enviando, cancelar, confirmar }: {
  titulo: string
  pedido: Pedido
  minimo: number
  encerrado: boolean
  enviando: boolean
  cancelar: () => void
  confirmar: () => void
}) {
  const janela = useRef<HTMLDialogElement>(null)
  // Só avisa: quem decide é a API, que pode ter prorrogado o lote.
  const mudanca = encerrado
    ? 'O lote já encerrou.'
    : centavos(pedido.valor) < centavos(minimo)
      ? `O valor mudou. O lance mínimo agora é ${reais(minimo)}.`
      : ''

  // <dialog> modal: o navegador prende o foco, fecha com Esc e devolve o foco no close().
  // De layout: o close() precisa rodar antes de o React tirar a janela da página.
  useLayoutEffect(() => {
    const atual = janela.current!
    atual.showModal()
    return () => atual.close()
  }, [])

  return (
    <dialog
      ref={janela}
      aria-labelledby="titulo-confirmacao"
      onCancel={(e) => {
        e.preventDefault()
        if (!enviando) cancelar()
      }}
      // Com Esc repetido o navegador fecha mesmo assim; durante o envio a janela volta.
      onClose={(e) => {
        const atual = e.currentTarget
        if (atual.open || !atual.isConnected) return
        if (enviando) atual.showModal()
        else cancelar()
      }}
      className="cartao m-auto w-[min(28rem,calc(100%-2rem))] space-y-3 p-5 text-text-primary backdrop:bg-black/70"
    >
      <h2 id="titulo-confirmacao" className="text-lg font-bold">
        Confirmar lance
      </h2>
      <dl className="space-y-1 break-words">
        <dt className="text-xs text-text-muted">Lote</dt>
        <dd>{titulo}</dd>
        <dt className="text-xs text-text-muted">Arrematante</dt>
        <dd>{pedido.arrematante.nome}</dd>
        <dt className="text-xs text-text-muted">Valor do lance</dt>
        <dd className="text-2xl font-bold text-brand-gold tabular-nums">{reais(pedido.valor)}</dd>
      </dl>
      {centavos(pedido.valor) * 2 > centavos(minimo) * 3 && (
        <p className="rounded-lg border border-brand-gold p-3 text-sm">
          Atenção: este valor passa de 1,5 vez o lance mínimo ({reais(minimo)}). Confira se não há erro de digitação.
        </p>
      )}
      {mudanca && !enviando && (
        <p role="alert" className="rounded-lg border border-red-500 p-3 text-sm font-semibold text-red-300">
          {mudanca}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="botao-secundario" onClick={cancelar} disabled={enviando}>
          Cancelar
        </button>
        <button type="button" className="botao-primario" onClick={confirmar} disabled={enviando}>
          {enviando ? 'Enviando...' : 'Confirmar lance'}
        </button>
      </div>
    </dialog>
  )
}

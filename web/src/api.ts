// Contrato da API (api/src/Leilao.Api). Valores em reais, datas em ISO 8601.
export type Tipo = 'VEICULO' | 'IMOVEL'
export type Situacao = 'AGENDADO' | 'ABERTO' | 'ARREMATADO' | 'SEM_ARREMATANTE'

export interface Lote {
  id: number
  tipo: Tipo
  titulo: string
  descricao: string
  /** Nome do arquivo em /lotes/, quando o lote tem foto. */
  imagem: string | null
  valorInicial: number
  incrementoMinimo: number
  abertura: string
  encerramento: string
  encerramentoOriginal: string
  situacao: Situacao
  maiorLance: number | null
  liderId: number | null
  quantidadeLances: number
  lanceMinimo: number
  horaServidor: string
}

export interface Lance {
  id: number
  arrematanteId: number
  valor: number
  dataHora: string
}

export interface Arrematante {
  id: number
  nome: string
}

export type LanceAceito = Pick<Lance, 'id' | 'valor' | 'dataHora'>

// No Compose fica /api (o nginx repassa sem o prefixo). Com a API em outro endereço, vem de VITE_API_URL.
export const URL_DA_API = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '')
// API em outro endereço é hospedagem que dorme: a primeira resposta leva cerca de 1 min.
export const API_EXTERNA = URL_DA_API !== '/api'
export const ESPERA_LONGA = 70_000

export class ErroApi extends Error {
  constructor(
    readonly codigo: string,
    readonly detalhe?: string,
    readonly lanceMinimo?: number,
  ) {
    super(codigo)
  }
}

// Diferença entre o relógio do servidor e o desta máquina, medida a cada resposta com horaServidor.
let diferenca = 0
export const agoraNoServidor = () => Date.now() + diferenca
const sincronizar = (lote?: Lote) => {
  if (lote) diferenca = Date.parse(lote.horaServidor) - Date.now()
}

// Demora, só com API externa: ela não responde há 4 s. Pedido abortado, sem conexão ou 502/503/504 (hospedagem
// acordando) não contam como resposta, então as novas tentativas não zeram a contagem.
const DEMORA = 4000
let espera: ReturnType<typeof setTimeout> | undefined
let demorando = false
const ouvintes = new Set<() => void>()

export const estaDemorando = () => demorando
export function assinarDemora(ouvinte: () => void) {
  ouvintes.add(ouvinte)
  return () => void ouvintes.delete(ouvinte)
}
function mostrarDemora(valor: boolean) {
  demorando = valor
  ouvintes.forEach((ouvinte) => ouvinte())
}
export function esquecerEspera() {
  clearTimeout(espera)
  espera = undefined
  mostrarDemora(false)
}

async function pedir<T>(caminho: string, opcoes?: RequestInit): Promise<T> {
  if (API_EXTERNA) espera ??= setTimeout(() => mostrarDemora(true), DEMORA)
  let resposta: Response
  try {
    resposta = await fetch(URL_DA_API + caminho, opcoes)
  } catch {
    throw new ErroApi('SemConexao')
  }
  if (![502, 503, 504].includes(resposta.status)) esquecerEspera()
  const corpo = await resposta.json().catch(() => null)
  if (!resposta.ok) throw new ErroApi(corpo?.codigo ?? 'ErroInterno', corpo?.detail, corpo?.lanceMinimo)
  if (corpo === null) throw new ErroApi('ErroInterno')
  return corpo as T
}

export async function listarLotes(filtros: URLSearchParams, signal: AbortSignal) {
  const lotes = await pedir<Lote[]>(`/lotes?${filtros}`, { signal })
  sincronizar(lotes[0])
  return lotes
}

export async function obterLote(id: string, signal: AbortSignal) {
  const lote = await pedir<Lote>(`/lotes/${encodeURIComponent(id)}`, { signal })
  sincronizar(lote)
  return lote
}

export const listarLances = (id: string, signal: AbortSignal) =>
  pedir<Lance[]>(`/lotes/${encodeURIComponent(id)}/lances`, { signal })

export const listarArrematantes = (signal: AbortSignal) => pedir<Arrematante[]>('/arrematantes', { signal })

export const darLance = (loteId: number, arrematanteId: number, valor: number) =>
  pedir<LanceAceito>(`/lotes/${loteId}/lances`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ arrematanteId, valor }),
    // Sem resposta, o botão não pode ficar travado para sempre. Com API externa, abortar cedo
    // não impede a hospedagem de registrar o lance depois que acordar.
    signal: AbortSignal.timeout(API_EXTERNA ? ESPERA_LONGA : 15_000),
  })

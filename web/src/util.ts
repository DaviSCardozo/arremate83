import { agoraNoServidor, type Lote, type Situacao, type Tipo } from './api'

export const NOME_DO_TIPO: Record<Tipo, string> = { VEICULO: 'Veículo', IMOVEL: 'Imóvel' }
export const NOME_DA_SITUACAO: Record<Situacao, string> = {
  AGENDADO: 'Agendado',
  ABERTO: 'Aberto',
  // O resultado aparece no cronômetro; o selo não o repete.
  ARREMATADO: 'Encerrado',
  SEM_ARREMATANTE: 'Encerrado',
}

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const reais = (valor: number) => moeda.format(valor)

const fusoDeSaoPaulo = 'America/Sao_Paulo'
export const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: fusoDeSaoPaulo, dateStyle: 'short', timeStyle: 'medium' })
const dia = (instante: number) => new Date(instante).toLocaleDateString('pt-BR', { timeZone: fusoDeSaoPaulo })

// Contas em centavos inteiros: 0.1 + 0.2 não pode virar lance recusado.
export const centavos = (valor: number) => Math.round(valor * 100)

/** Mesma regra de RegrasDeLance.LanceMinimo. */
export const lanceMinimo = (lote: Lote) =>
  lote.maiorLance === null
    ? lote.valorInicial
    : (centavos(lote.maiorLance) + centavos(lote.incrementoMinimo)) / 100

export const somarIncrementos = (minimo: number, incremento: number, vezes: number) =>
  (centavos(minimo) + centavos(incremento) * vezes) / 100

/** Aceita "30500", "30.500" e "30.500,50". Devolve null para qualquer outra coisa. */
export function lerValor(texto: string): number | null {
  const limpo = texto.replace(/R\$|\s/g, '')
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(limpo)) return null
  return Number(limpo.replace(/\./g, '').replace(',', '.'))
}

export const escreverValor = (valor: number) => valor.toFixed(2).replace('.', ',')

export function agio(lote: Lote) {
  if (lote.maiorLance === null) return null
  const percentual = Math.round((lote.maiorLance / lote.valorInicial - 1) * 100)
  return `+${percentual}% sobre o inicial`
}

export const encerraHoje = (lote: Lote) =>
  lote.situacao === 'ABERTO' && dia(Date.parse(lote.encerramento)) === dia(agoraNoServidor())

/** Cronômetro pela hora do servidor: até a abertura (agendado) ou até o encerramento (aberto). */
export function contagem(lote: Lote) {
  const alvo = lote.situacao === 'AGENDADO' ? lote.abertura : lote.encerramento
  const restante = Math.max(0, Date.parse(alvo) - agoraNoServidor())
  const correndo = lote.situacao === 'AGENDADO' || lote.situacao === 'ABERTO'
  return { restante, correndo, zerado: correndo && restante === 0 }
}

export function duracao(milissegundos: number) {
  const total = Math.ceil(milissegundos / 1000)
  const dias = Math.floor(total / 86400)
  const relogio = [Math.floor(total / 3600) % 24, Math.floor(total / 60) % 60, total % 60]
    .map((parte) => String(parte).padStart(2, '0'))
    .join(':')
  return dias ? `${dias}d ${relogio}` : relogio
}

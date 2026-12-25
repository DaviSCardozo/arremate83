// Substitui @microsoft/signalr nos testes (vi.mock em preparacao-testes.ts).
export const HttpTransportType = { WebSockets: 1 }
export const LogLevel = { Warning: 3 }

/** noAr indefinido: a conexão nunca termina, e as telas ficam só na consulta periódica. */
export const hub = { noAr: undefined as boolean | undefined, tentativas: 0, grupos: [] as number[], url: '' }
let aberta: ConexaoFalsa | undefined

export function reiniciarHub() {
  Object.assign(hub, { noAr: undefined, tentativas: 0, grupos: [], url: '' })
  aberta = undefined
}

/** O servidor avisa um lance. */
export const avisarLance = () => aberta?.aoReceber()

export function derrubarHub() {
  hub.noAr = false
  void aberta?.stop()
}

class ConexaoFalsa {
  aoReceber = () => {}
  private aoFechar = () => {}

  on(_: string, acao: () => void) {
    this.aoReceber = acao
  }

  onclose(acao: () => void) {
    this.aoFechar = acao
  }

  start() {
    hub.tentativas++
    if (hub.noAr === undefined) return new Promise<void>(() => {})
    if (!hub.noAr) return Promise.reject(new Error('sem conexão'))
    aberta = this
    return Promise.resolve()
  }

  async invoke(_: string, loteId: number) {
    hub.grupos.push(loteId)
  }

  async stop() {
    if (aberta !== this) return
    aberta = undefined
    this.aoFechar()
  }
}

export class HubConnectionBuilder {
  withUrl(url: string) {
    hub.url = url
    return this
  }

  configureLogging() {
    return this
  }

  build() {
    return new ConexaoFalsa()
  }
}

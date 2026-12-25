import { HttpTransportType, HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import { useCallback, useEffect, useRef, useState } from 'react'
import { esquecerEspera, URL_DA_API } from './api'

const INTERVALO = 3000
// API em outro endereço é hospedagem que dorme: a primeira resposta leva cerca de 1 min, e abortar
// em 10 s mostraria erro enquanto ela acorda.
const LIMITE = URL_DA_API === '/api' ? 10_000 : 70_000

/**
 * Consulta agora e de novo depois de cada resposta (3 s, ou o que intervaloDe disser). Para com a aba oculta.
 * Cada consulta cancela a anterior, então resposta antiga não sobrescreve a nova.
 * avisar() não cancela: se há consulta em andamento, faz outra logo depois dela. Assim uma
 * rajada de avisos não fica cancelando consultas sem nunca atualizar a tela.
 */
export function useConsulta<T>(
  chave: string,
  buscar: (signal: AbortSignal) => Promise<T>,
  soAteConseguir = false,
  intervaloDe: (dados: T) => number = () => INTERVALO,
) {
  const [estado, setEstado] = useState<{ chave: string; dados?: T; erro?: unknown }>({ chave })
  const buscarAtual = useRef(buscar)
  buscarAtual.current = buscar
  const intervaloAtual = useRef(intervaloDe)
  intervaloAtual.current = intervaloDe
  const consultarAtual = useRef<() => Promise<void>>(async () => {})
  const avisarAtual = useRef(() => {})

  useEffect(() => {
    let controle: AbortController | undefined
    let proxima: ReturnType<typeof setTimeout>
    let encerrado = false
    let emAndamento = false
    let pendente = false

    async function consultar() {
      clearTimeout(proxima)
      controle?.abort()
      // Sem controle, o cancelamento não é tratado como falha.
      controle = undefined
      emAndamento = pendente = false
      // Aba oculta não consulta: a espera em aberto não pode virar aviso.
      if (document.hidden) esquecerEspera()
      if (encerrado || document.hidden) return
      emAndamento = true
      let intervalo = INTERVALO
      const atual = (controle = new AbortController())
      const limite = setTimeout(() => atual.abort(), LIMITE)
      try {
        const dados = await buscarAtual.current(atual.signal)
        if (atual !== controle || encerrado) return
        setEstado({ chave, dados })
        if (soAteConseguir) return
        intervalo = intervaloAtual.current(dados)
      } catch (erro) {
        if (atual !== controle || encerrado) return
        setEstado((anterior) => ({ chave, erro, dados: anterior.chave === chave ? anterior.dados : undefined }))
      } finally {
        clearTimeout(limite)
      }
      emAndamento = false
      if (pendente) return consultar()
      proxima = setTimeout(consultar, intervalo)
    }

    consultarAtual.current = consultar
    avisarAtual.current = () => {
      if (emAndamento) pendente = true
      else void consultar()
    }
    document.addEventListener('visibilitychange', consultar)
    void consultar()
    return () => {
      encerrado = true
      clearTimeout(proxima)
      controle?.abort()
      document.removeEventListener('visibilitychange', consultar)
    }
  }, [chave, soAteConseguir])

  const atualizar = useCallback(() => consultarAtual.current(), [])
  const avisar = useCallback(() => avisarAtual.current(), [])
  const vale = estado.chave === chave
  return { dados: vale ? estado.dados : undefined, erro: vale ? estado.erro : undefined, atualizar, avisar }
}

/**
 * Entra no grupo do lote e chama aoAvisar a cada lance. Tenta conectar para sempre, de 3 em 3 s:
 * o withAutomaticReconnect desiste depois de algumas tentativas e não cobre a primeira conexão.
 */
export function useAvisoDoLote(
  loteId: number | undefined,
  aoAvisar: () => void,
  aoMudarConexao: (conectado: boolean) => void,
) {
  const avisar = useRef(aoAvisar)
  avisar.current = aoAvisar
  const mudar = useRef(aoMudarConexao)
  mudar.current = aoMudarConexao

  useEffect(() => {
    if (loteId === undefined) return
    let proxima: ReturnType<typeof setTimeout>
    let encerrado = false
    // Só WebSocket: se ele não passar, a consulta de 3 s já é o plano B.
    const conexao = new HubConnectionBuilder()
      .withUrl(`${URL_DA_API}/hubs/lotes`, {
        transport: HttpTransportType.WebSockets,
        skipNegotiation: true,
        // Não há login: sem credenciais, o CORS não precisa liberá-las.
        withCredentials: false,
      })
      .configureLogging(LogLevel.Warning)
      .build()

    function tentarDeNovo() {
      clearTimeout(proxima)
      if (!encerrado) proxima = setTimeout(conectar, INTERVALO)
    }

    async function conectar() {
      try {
        await conexao.start()
        await conexao.invoke('Entrar', loteId)
        if (!encerrado) mudar.current(true)
      } catch {
        // Conectou e não entrou no grupo: derruba para recomeçar do zero.
        await conexao.stop()
        tentarDeNovo()
      }
    }

    conexao.on('LoteAtualizado', () => avisar.current())
    conexao.onclose(() => {
      if (encerrado) return
      mudar.current(false)
      tentarDeNovo()
    })
    void conectar()
    return () => {
      encerrado = true
      clearTimeout(proxima)
      mudar.current(false)
      void conexao.stop()
    }
  }, [loteId])
}

/** Redesenha a tela para os cronômetros andarem. */
export function useRelogio() {
  const [, setInstante] = useState(0)
  useEffect(() => {
    const intervalo = setInterval(() => setInstante(Date.now()), 500)
    return () => clearInterval(intervalo)
  }, [])
}

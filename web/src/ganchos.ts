import { useCallback, useEffect, useRef, useState } from 'react'

const INTERVALO = 3000
const LIMITE = 10_000

/**
 * Consulta agora e de novo 3 s depois de cada resposta. Para com a aba oculta.
 * Cada consulta cancela a anterior, então resposta antiga não sobrescreve a nova.
 */
export function useConsulta<T>(chave: string, buscar: (signal: AbortSignal) => Promise<T>, soAteConseguir = false) {
  const [estado, setEstado] = useState<{ chave: string; dados?: T; erro?: unknown }>({ chave })
  const buscarAtual = useRef(buscar)
  buscarAtual.current = buscar
  const consultarAtual = useRef<() => Promise<void>>(async () => {})

  useEffect(() => {
    let controle: AbortController | undefined
    let proxima: ReturnType<typeof setTimeout>
    let encerrado = false

    async function consultar() {
      clearTimeout(proxima)
      controle?.abort()
      // Sem controle, o cancelamento não é tratado como falha.
      controle = undefined
      if (encerrado || document.hidden) return
      const atual = (controle = new AbortController())
      const limite = setTimeout(() => atual.abort(), LIMITE)
      try {
        const dados = await buscarAtual.current(atual.signal)
        if (atual !== controle || encerrado) return
        setEstado({ chave, dados })
        if (soAteConseguir) return
      } catch (erro) {
        if (atual !== controle || encerrado) return
        setEstado((anterior) => ({ chave, erro, dados: anterior.chave === chave ? anterior.dados : undefined }))
      } finally {
        clearTimeout(limite)
      }
      proxima = setTimeout(consultar, INTERVALO)
    }

    consultarAtual.current = consultar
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
  const vale = estado.chave === chave
  return { dados: vale ? estado.dados : undefined, erro: vale ? estado.erro : undefined, atualizar }
}

/** Redesenha a tela para os cronômetros andarem. */
export function useRelogio() {
  const [, setInstante] = useState(0)
  useEffect(() => {
    const intervalo = setInterval(() => setInstante(Date.now()), 500)
    return () => clearInterval(intervalo)
  }, [])
}

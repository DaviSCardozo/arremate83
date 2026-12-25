import { act, render } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom'
import { vi } from 'vitest'
import type { Lote } from './api'
import { App } from './App'

export const MARINA = { id: 1, nome: 'Marina Alencar' }
export const CAIO = { id: 2, nome: 'Caio Furtado' }

export const umLote = (dados: Partial<Lote> = {}): Lote => ({
  id: 7,
  tipo: 'VEICULO',
  titulo: 'Sedan 2.0 2018 preto',
  descricao: 'Motor funcionando.',
  imagem: null,
  valorInicial: 1000,
  incrementoMinimo: 100,
  abertura: new Date(Date.now() - 86_400_000).toISOString(),
  encerramento: new Date(Date.now() + 7_200_000).toISOString(),
  encerramentoOriginal: new Date(Date.now() + 7_200_000).toISOString(),
  situacao: 'ABERTO',
  maiorLance: null,
  liderId: null,
  quantidadeLances: 0,
  lanceMinimo: 1000,
  horaServidor: new Date().toISOString(),
  ...dados,
})

export const resposta = (corpo: unknown, status = 200) => Response.json(corpo, { status })

let navegar: NavigateFunction

/** Muda de rota sem passar por nenhum link da tela, como o avançar e o voltar do navegador. */
export const irPara = (rota: string) => act(async () => void navegar(rota))

function Endereco() {
  navegar = useNavigate()
  return <output data-testid="endereco">{useLocation().search}</output>
}

/** Troca o fetch por respostas em memória e abre o app na rota pedida. */
export function abrir(
  rota: string,
  responder: (url: URL, opcoes?: RequestInit) => Response | Promise<Response>,
  // Falso: os arrematantes passam pelo responder, como o resto. Serve para a API inteira fora do ar.
  arrematantesProntos = true,
) {
  const api = vi.fn(async (caminho: string, opcoes?: RequestInit) => {
    const url = new URL(caminho, 'http://teste')
    return arrematantesProntos && url.pathname === '/api/arrematantes' ? resposta([CAIO, MARINA]) : responder(url, opcoes)
  })
  vi.stubGlobal('fetch', api)
  render(
    <MemoryRouter initialEntries={[rota]}>
      <App />
      <Endereco />
    </MemoryRouter>,
  )
  return api
}

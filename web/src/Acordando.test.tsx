import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { esquecerEspera } from './api'
import { abrir, resposta, umLote } from './apoio-testes'

// O aviso só existe com API externa. O /api no fim mantém os caminhos que os testes conferem.
vi.hoisted(() => void vi.stubEnv('VITE_API_URL', 'https://api.example.com/api'))

const AVISO = 'O servidor está acordando. Pode levar cerca de um minuto.'

beforeEach(() => void vi.useFakeTimers())
afterEach(esquecerEspera)

const passar = (milissegundos: number) => act(() => vi.advanceTimersByTimeAsync(milissegundos))

/** Nunca responde: só termina se for abortado, como o fetch de verdade. */
function preso(opcoes: RequestInit | undefined) {
  return new Promise<Response>((_, rejeitar) => {
    opcoes?.signal?.addEventListener('abort', () => rejeitar(new Error('abortado')))
  })
}

test('lista: avisa depois de 4 s, continua avisando entre as tentativas e some na resposta', async () => {
  let dormindo = true
  abrir('/', (_, opcoes) => (dormindo ? preso(opcoes) : resposta([])), false)

  await passar(3_900)
  expect(screen.queryByText(AVISO)).toBeNull()
  await passar(200)
  expect(screen.getByText(AVISO).getAttribute('role')).toBe('status')

  // O primeiro pedido é abortado aos 70 s e outro começa aos 73 s: o aviso não pisca.
  await passar(67_000)
  expect(screen.getByText(AVISO)).toBeTruthy()

  dormindo = false
  await passar(3_000)
  expect(screen.queryByText(AVISO)).toBeNull()
})

test('502 e 503 enquanto a hospedagem acorda: avisa e se recupera sozinho', async () => {
  let status = 502
  abrir('/', () => (status === 200 ? resposta([]) : new Response('<html></html>', { status })), false)

  await passar(4_100)
  expect(screen.getByText(AVISO)).toBeTruthy()

  status = 503
  await passar(3_000)
  expect(screen.getByText(AVISO)).toBeTruthy()

  status = 200
  await passar(3_000)
  expect(screen.queryByText(AVISO)).toBeNull()
  expect(screen.getByText('Nenhum lote encontrado para os filtros selecionados')).toBeTruthy()
})

test('envio de lance demorado: o aviso aparece também na janela de confirmação', async () => {
  localStorage.setItem('arremate83.arrematante', '1')
  let dormindo = false
  abrir('/lotes/7', (url, opcoes) => {
    const corpo = () => resposta(url.pathname.endsWith('/lances') ? [] : umLote())
    return dormindo ? preso(opcoes) : corpo()
  })
  await passar(0)

  dormindo = true
  fireEvent.change(screen.getByLabelText(/Valor do lance/), { target: { value: '1000' } })
  fireEvent.click(screen.getByRole('button', { name: /DAR LANCE/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar lance' }))
  await passar(4_100)

  expect(within(screen.getByRole('dialog')).getByText(AVISO)).toBeTruthy()
})

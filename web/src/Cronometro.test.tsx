import { act, fireEvent, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { abrir, resposta, umLote } from './apoio-testes'

test('com o relógio local 10 minutos adiantado, a contagem continua certa e zera em "Verificando resultado"', async () => {
  const DEZ_MINUTOS = 600_000
  const horaDoServidor = () => Date.now() - DEZ_MINUTOS
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(new Date('2026-03-10T12:10:00Z'))
  const fim = horaDoServidor() + 64_500
  const encerramento = new Date(fim).toISOString()
  const consultas: number[] = []
  abrir('/lotes/7', (url) => {
    if (url.pathname === '/api/lotes/7') consultas.push(horaDoServidor())
    return resposta(
      url.pathname.endsWith('/lances')
        ? []
        : umLote({ encerramento, encerramentoOriginal: encerramento, horaServidor: new Date(horaDoServidor()).toISOString() }),
    )
  })

  expect((await screen.findByRole('timer')).textContent).toMatch(/^Encerra em 00:01:0[45]$/)
  // Em passos, um act por vez: o React só redesenha quando o act termina.
  for (let i = 0; i < 132; i++) await act(() => vi.advanceTimersByTimeAsync(500))
  expect(screen.getByRole('timer').textContent).toBe('Verificando resultado')
  expect(screen.getByRole('button', { name: 'DAR LANCE' })).toHaveProperty('disabled', true)
  // As consultas periódicas caem perto de 63 s e 66 s: só a imediata cai logo depois do zero.
  expect(consultas.some((instante) => instante >= fim && instante < fim + 1200)).toBe(true)
})

test('com a aba oculta para de consultar e, ao voltar, consulta sem acusar falha', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  let oculta = false
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => oculta)
  const mudar = (valor: boolean) => {
    oculta = valor
    fireEvent(document, new Event('visibilitychange'))
  }
  let pendurar = false
  const api = abrir('/lotes/7', (url, opcoes) => {
    // Resposta que só termina se for cancelada, como um fetch de verdade.
    if (pendurar)
      return new Promise<Response>((_, falhar) => opcoes!.signal!.addEventListener('abort', () => falhar(new Error())))
    return resposta(url.pathname.endsWith('/lances') ? [] : umLote())
  })
  const chamadas = (caminho: string) => api.mock.calls.filter(([c]) => c === caminho).length
  await screen.findByRole('timer')

  pendurar = true
  await act(() => vi.advanceTimersByTimeAsync(3_100))
  await act(async () => mudar(true))
  const antes = chamadas('/api/lotes/7')
  await act(() => vi.advanceTimersByTimeAsync(10_000))
  expect(chamadas('/api/lotes/7')).toBe(antes)
  expect(screen.queryByText(/Sem atualização/)).toBeNull()

  pendurar = false
  await act(async () => mudar(false))
  expect(chamadas('/api/lotes/7')).toBe(antes + 1)
  // Os arrematantes só são consultados de novo ao voltar, não a cada 3 s.
  expect(chamadas('/api/arrematantes')).toBeLessThanOrEqual(2)
  vi.restoreAllMocks()
})

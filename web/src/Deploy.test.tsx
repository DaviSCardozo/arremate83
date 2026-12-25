import { act, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { abrir } from './apoio-testes'

test.each([
  [undefined, '/api'],
  ['', '/api'],
  ['https://api.example.com', 'https://api.example.com'],
  ['https://api.example.com/', 'https://api.example.com'],
])('VITE_API_URL %j: a consulta vai para %s', async (variavel, base) => {
  vi.resetModules()
  vi.stubEnv('VITE_API_URL', variavel)
  const busca = vi.fn(async (_: string) => Response.json([]))
  vi.stubGlobal('fetch', busca)

  const { listarArrematantes } = await import('./api')
  await listarArrematantes(new AbortController().signal)

  expect(busca.mock.calls[0][0]).toBe(`${base}/arrematantes`)
  vi.unstubAllEnvs()
})

test.each([
  [undefined, true],
  ['https://api.example.com', false],
])('VITE_API_URL %j: em 30 s sem resposta, mostra erro? %s', async (variavel, mostraErro) => {
  vi.useFakeTimers()
  vi.resetModules()
  vi.stubEnv('VITE_API_URL', variavel)
  const { renderHook } = await import('@testing-library/react')
  const { useConsulta } = await import('./ganchos')
  const { result, unmount } = renderHook(() =>
    useConsulta('x', (signal) => new Promise<never>((_, rejeitar) => signal.addEventListener('abort', rejeitar))),
  )

  await act(() => vi.advanceTimersByTimeAsync(30_000))

  expect(result.current.erro !== undefined).toBe(mostraErro)
  unmount()
  vi.unstubAllEnvs()
})

test.each([
  ['sem resposta', () => new Promise<Response>(() => {})],
  ['502', () => new Response('<html></html>', { status: 502 })],
])('no padrão /api o servidor nunca aparece como acordando: %s', async (_, responder) => {
  vi.useFakeTimers()
  abrir('/', responder, false)

  await act(() => vi.advanceTimersByTimeAsync(60_000))

  expect(screen.queryByText(/está acordando/)).toBeNull()
})

test.each([
  [undefined, 15_000],
  ['https://api.example.com', 70_000],
])('VITE_API_URL %j: o envio do lance espera %i ms', async (variavel, espera) => {
  vi.resetModules()
  vi.stubEnv('VITE_API_URL', variavel)
  vi.stubGlobal('fetch', async () => Response.json({}))
  const limite = vi.spyOn(AbortSignal, 'timeout')

  const { darLance } = await import('./api')
  await darLance(1, 1, 1000)

  expect(limite).toHaveBeenCalledWith(espera)
  limite.mockRestore()
  vi.unstubAllEnvs()
})

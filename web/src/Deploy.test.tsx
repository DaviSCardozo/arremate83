import { expect, test, vi } from 'vitest'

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
  const { renderHook, act } = await import('@testing-library/react')
  const { useConsulta } = await import('./ganchos')
  const { result, unmount } = renderHook(() =>
    useConsulta('x', (signal) => new Promise<never>((_, rejeitar) => signal.addEventListener('abort', rejeitar))),
  )

  await act(() => vi.advanceTimersByTimeAsync(30_000))

  expect(result.current.erro !== undefined).toBe(mostraErro)
  unmount()
  vi.unstubAllEnvs()
})

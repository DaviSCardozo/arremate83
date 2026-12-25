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

import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { abrir, resposta, umLote } from './apoio-testes'

test('no conflito (409) atualiza o lote, preenche o novo mínimo e não reenvia sozinho', async () => {
  let conflito = false
  sessionStorage.setItem('arremate83.arrematante', '1')
  const api = abrir('/lotes/7', (url, opcoes) => {
    if (opcoes?.method === 'POST') {
      conflito = true
      // O texto não importa: a tela decide pelo "codigo".
      return resposta({ codigo: 'SuperadoPorOutroLance', detail: 'texto qualquer', lanceMinimo: 1300.3 }, 409)
    }
    if (url.pathname.endsWith('/lances')) return resposta([])
    return resposta(umLote(conflito ? { maiorLance: 1200.3, lanceMinimo: 1300.3, liderId: 2, quantidadeLances: 1 } : {}))
  })
  const pessoa = userEvent.setup()
  const campo = await screen.findByLabelText<HTMLInputElement>(/Valor do lance/)

  await pessoa.type(campo, '1000')
  await pessoa.click(screen.getByRole('button', { name: /^DAR LANCE/ }))
  await pessoa.click(screen.getByRole('button', { name: 'Confirmar lance' }))

  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toMatch(
      /^O valor mudou\. Próximo lance: R\$\s1\.300,30\. Confira e confirme de novo\.$/,
    ),
  )
  expect(campo.value).toBe('1300,30')
  expect(await screen.findByText(/^R\$\s1\.200,30$/)).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(api.mock.calls.filter(([, opcoes]) => opcoes?.method === 'POST')).toHaveLength(1)
})

test('no 422 por valor preenche o campo com o mínimo informado pela API', async () => {
  sessionStorage.setItem('arremate83.arrematante', '1')
  abrir('/lotes/7', (url, opcoes) => {
    if (opcoes?.method === 'POST')
      return resposta({ codigo: 'ValorAbaixoDoMinimo', detail: 'texto qualquer', lanceMinimo: 1500 }, 422)
    return resposta(url.pathname.endsWith('/lances') ? [] : umLote())
  })
  const pessoa = userEvent.setup()
  const campo = await screen.findByLabelText<HTMLInputElement>(/Valor do lance/)

  await pessoa.type(campo, '1000')
  await pessoa.click(screen.getByRole('button', { name: /^DAR LANCE/ }))
  await pessoa.click(screen.getByRole('button', { name: 'Confirmar lance' }))

  await waitFor(() => expect(campo.value).toBe('1500,00'))
  expect(screen.getByRole('alert').textContent).toMatch(
    /^O valor mudou\. Próximo lance: R\$\s1\.500,00\. Confira e confirme de novo\.$/,
  )
})

test.each([
  ['JaTemOMaiorLance', 1, /^O maior lance já é seu\.$/, null],
  ['SuperadoPorOutroLance', 2, /Próximo lance: R\$\s1\.200,00/, /Próximo lance: R\$\s1\.300,00/],
])('%s: a mensagem acompanha os lances seguintes', async (codigo, lider, antes, depois) => {
  sessionStorage.setItem('arremate83.arrematante', '1')
  let lote = umLote()
  abrir('/lotes/7', (url, opcoes) => {
    if (opcoes?.method !== 'POST') return resposta(url.pathname.endsWith('/lances') ? [] : lote)
    lote = umLote({ maiorLance: 1100, liderId: lider, quantidadeLances: 1, lanceMinimo: 1200 })
    return resposta({ codigo, lanceMinimo: 1200 }, 422)
  })
  const pessoa = userEvent.setup()
  await pessoa.type(await screen.findByLabelText(/Valor do lance/), '1000')
  await pessoa.click(screen.getByRole('button', { name: /^DAR LANCE/ }))
  await pessoa.click(screen.getByRole('button', { name: 'Confirmar lance' }))
  expect(await screen.findByText(antes)).toBeTruthy()

  // Outra pessoa dá mais um lance com a mensagem na tela.
  lote = umLote({ maiorLance: 1200, liderId: 2, quantidadeLances: 2, lanceMinimo: 1300 })
  fireEvent(document, new Event('visibilitychange'))
  await waitFor(() => expect(screen.queryByText(antes)).toBeNull())
  if (depois) expect(screen.getByText(depois)).toBeTruthy()
})

test('envio sem resposta: mostra a mensagem, mantém o valor e não repete', async () => {
  vi.useFakeTimers()
  const passar = (milissegundos: number) => act(() => vi.advanceTimersByTimeAsync(milissegundos))
  // O prazo do envio vence quando o teste mandar.
  const prazo = new AbortController()
  const limite = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(prazo.signal)
  sessionStorage.setItem('arremate83.arrematante', '1')
  let envios = 0
  abrir('/lotes/7', (url, opcoes) => {
    if (opcoes?.method === 'POST') {
      envios++
      return new Promise<Response>((_, rejeitar) =>
        opcoes.signal?.addEventListener('abort', () => rejeitar(opcoes.signal!.reason)),
      )
    }
    return resposta(url.pathname.endsWith('/lances') ? [] : umLote())
  })
  await passar(0)

  const campo = screen.getByLabelText<HTMLInputElement>(/Valor do lance/)
  fireEvent.change(campo, { target: { value: '1.000' } })
  fireEvent.click(screen.getByRole('button', { name: /^DAR LANCE/ }))
  const confirmar = screen.getByRole('button', { name: 'Confirmar lance' })
  fireEvent.click(confirmar)
  fireEvent.click(confirmar)
  fireEvent.click(confirmar)
  expect(limite).toHaveBeenCalledWith(15_000)

  prazo.abort()
  await passar(60_000)
  expect(screen.getByRole('alert').textContent).toMatch(/^Não foi possível confirmar se o lance foi registrado\./)
  expect(campo.value).toBe('1.000')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(envios).toBe(1)
  limite.mockRestore()
})

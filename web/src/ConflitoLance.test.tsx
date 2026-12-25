import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { abrir, resposta, umLote } from './apoio-testes'

test('no conflito (409) atualiza o lote, preenche o novo mínimo e não reenvia sozinho', async () => {
  let conflito = false
  localStorage.setItem('arremate83.arrematante', '1')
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
  localStorage.setItem('arremate83.arrematante', '1')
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

import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import type { Lote } from './api'
import { abrir, irPara, resposta, umLote } from './apoio-testes'

const AVISO = 'Seu lance foi superado'
const semLances = { maiorLance: null, liderId: null, lanceMinimo: 1000 }
const lideradoPor = (liderId: number, maiorLance: number) => ({
  maiorLance,
  liderId,
  quantidadeLances: 1,
  lanceMinimo: maiorLance + 100,
})

// Marina (1) é quem está escolhida; o Caio (2) disputa com ela.
beforeEach(() => sessionStorage.setItem('arremate83.arrematante', '1'))

// Voltar para a aba faz a consulta na hora, sem esperar os 3 s.
const consultar = () => fireEvent(document, new Event('visibilitychange'))
const telaMostra = (valor: string) => screen.findByText(new RegExp(`^R\\$\\s${valor}$`), { selector: 'p > span' })

test('lance superado antes de a liderança aparecer: o recibo some e avisa até voltar a liderar', async () => {
  let estado: Partial<Lote> = semLances
  const api = abrir('/lotes/7', (url, opcoes) => {
    if (opcoes?.method === 'POST') return resposta({ id: 321, valor: 1000, dataHora: '2026-01-02T15:04:05Z' }, 201)
    return resposta(url.pathname.endsWith('/lances') ? [] : umLote(estado))
  })
  const pessoa = userEvent.setup()
  await pessoa.type(await screen.findByLabelText(/Valor do lance/), '1000')
  await pessoa.click(screen.getByRole('button', { name: /^DAR LANCE/ }))
  const consultasAntes = api.mock.calls.length
  await pessoa.click(screen.getByRole('button', { name: 'Confirmar lance' }))

  // A consulta logo após o envio ainda traz o dado de antes do lance: não é superação.
  await waitFor(() => expect(api.mock.calls.length).toBeGreaterThanOrEqual(consultasAntes + 3))
  expect(screen.getByText(/Lance nº 321/)).toBeTruthy()
  expect(screen.queryByText(AVISO)).toBeNull()

  estado = lideradoPor(2, 1100)
  consultar()
  expect((await screen.findByText(AVISO)).getAttribute('role')).toBe('alert')
  expect(screen.queryByText(/Lance nº 321/)).toBeNull()

  estado = lideradoPor(1, 1200)
  consultar()
  expect(await screen.findByText('Você está liderando')).toBeTruthy()
  expect(screen.queryByText(AVISO)).toBeNull()
  expect(screen.queryByText(/Lance nº 321/)).toBeNull()
})

test('quem já liderava ao abrir a página é avisado; trocar de arrematante não dispara', async () => {
  let estado: Partial<Lote> = lideradoPor(1, 1000)
  abrir('/lotes/7', (url) => resposta(url.pathname.endsWith('/lances') ? [] : umLote(estado)))
  const pessoa = userEvent.setup()
  expect(await screen.findByText('Você está liderando')).toBeTruthy()

  estado = lideradoPor(2, 1100)
  consultar()
  expect(await screen.findByText(AVISO)).toBeTruthy()

  const quem = screen.getByLabelText('Dar lances como:')
  await pessoa.selectOptions(quem, '2')
  expect(screen.queryByText(AVISO)).toBeNull()
  await pessoa.selectOptions(quem, '1')
  expect(screen.queryByText(AVISO)).toBeNull()

  // Perde a frente com outra pessoa escolhida: o aviso não aparece para quem não liderava.
  estado = lideradoPor(1, 1200)
  consultar()
  expect(await screen.findByText('Você está liderando')).toBeTruthy()
  await pessoa.selectOptions(quem, '2')
  estado = lideradoPor(3, 1300)
  consultar()
  expect(await telaMostra('1\\.300,00')).toBeTruthy()
  expect(screen.queryByText(AVISO)).toBeNull()
})

test('trocar de lote não dispara o aviso', async () => {
  const hatch = umLote({ id: 8, titulo: 'Hatch 1.0 2019 prata', ...lideradoPor(2, 5000) })
  let entregarHatch = () => {}
  const hatchPedido = new Promise<void>((entregar) => (entregarHatch = entregar))
  abrir('/lotes/7', async (url) => {
    if (url.pathname.endsWith('/lances')) return resposta([])
    if (url.pathname !== '/api/lotes/8') return resposta(umLote(lideradoPor(1, 1000)))
    await hatchPedido
    return resposta(hatch)
  })
  expect(await screen.findByText('Você está liderando')).toBeTruthy()

  // Direto de um lote para o outro: a sala continua montada.
  await irPara('/lotes/8')
  // Enquanto o outro lote não chega, nada do anterior fica na tela.
  expect(screen.queryByText('Sedan 2.0 2018 preto')).toBeNull()
  expect(screen.queryByText('Você está liderando')).toBeNull()

  entregarHatch()
  expect(await telaMostra('5\\.000,00')).toBeTruthy()
  // A liderança no lote 7 (R$ 1.000) não vale no lote 8: ninguém foi superado aqui.
  expect(screen.queryByText(AVISO)).toBeNull()
})

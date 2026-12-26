import { act, fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { abrir, resposta, umLote } from './apoio-testes'
import { lerValor } from './util'

test('lê valores em reais e recusa formatos ambíguos', () => {
  expect(lerValor('30.500,50')).toBe(30500.5)
  expect(lerValor('R$ 1000')).toBe(1000)
  for (const invalido of ['', 'abc', '30.5', '10,005', '-5', '1e3']) expect(lerValor(invalido)).toBeNull()
})

test('valida o mínimo, exige confirmação e mostra o recibo', async () => {
  const envios: unknown[] = []
  let responderEnvio = () => {}
  abrir('/lotes/7', (url, opcoes) => {
    if (opcoes?.method === 'POST') {
      envios.push(JSON.parse(String(opcoes.body)))
      // O valor difere do digitado de propósito: o recibo mostra o que a API devolveu.
      return new Promise<Response>((resolver) => {
        responderEnvio = () => resolver(resposta({ id: 321, valor: 1600.01, dataHora: '2026-01-02T15:04:05Z' }, 201))
      })
    }
    return resposta(url.pathname.endsWith('/lances') ? [] : umLote())
  })
  const pessoa = userEvent.setup()
  const campo = await screen.findByLabelText(/Valor do lance/)
  const enviar = screen.getByRole('button', { name: /^DAR LANCE/ })

  // Sem arrematante escolhido, ninguém é selecionado por conta própria.
  await pessoa.type(campo, '1000')
  await pessoa.click(enviar)
  expect(screen.getByRole('alert').textContent).toContain('Escolha quem vai dar o lance')
  await pessoa.selectOptions(screen.getByLabelText('Dar lances como:'), '1')
  expect(screen.getByRole('alert').textContent).toBe('')
  expect(campo.getAttribute('aria-invalid')).toBe('false')

  await pessoa.clear(campo)
  await pessoa.type(campo, '999,99')
  await pessoa.click(enviar)
  expect(screen.getByRole('alert').textContent).toMatch(/O lance mínimo é R\$\s1\.000,00/)
  expect(screen.queryByRole('dialog')).toBeNull()

  // Os três atalhos: mínimo, mínimo + 1 e mínimo + 4 incrementos.
  expect(screen.getByRole('button', { name: /^R\$\s1\.000,00$/ })).toBeTruthy()
  expect(screen.getByRole('button', { name: /^R\$\s1\.100,00$/ })).toBeTruthy()
  await pessoa.click(screen.getByRole('button', { name: /^R\$\s1\.400,00$/ }))
  await pessoa.click(enviar)
  expect(within(screen.getByRole('dialog')).queryByText(/1,5 vez/)).toBeNull()
  await pessoa.click(screen.getByRole('button', { name: 'Cancelar' }))

  await pessoa.clear(campo)
  await pessoa.type(campo, '1600')
  await pessoa.click(enviar)
  expect(within(screen.getByRole('dialog')).getByText(/1,5 vez/)).toBeTruthy()
  expect(envios).toEqual([])

  await pessoa.click(screen.getByRole('button', { name: 'Confirmar lance' }))
  const enviando = screen.getByRole('button', { name: 'Enviando...' })
  expect(enviando).toHaveProperty('disabled', true)
  expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveProperty('disabled', true)
  await pessoa.click(enviando)

  // Fechamento forçado pelo navegador (Esc repetido): a janela volta enquanto envia.
  const janela = screen.getByRole<HTMLDialogElement>('dialog')
  janela.open = false
  fireEvent(janela, new Event('close'))
  expect(janela.open).toBe(true)

  await act(async () => responderEnvio())
  expect((await screen.findByText(/Lance nº 321/)).textContent).toMatch(/R\$\s1\.600,01.*02\/01\/2026.*12:04:05/)
  expect(envios).toEqual([{ arrematanteId: 1, valor: 1600 }])
})

test.each([
  ['ABERTO', 'Nenhum lance registrado ainda. Seja o primeiro a ofertar.'],
  ['AGENDADO', 'Os lances começam na abertura do lote.'],
  ['SEM_ARREMATANTE', 'Lote encerrado sem lances.'],
] as const)('lote %s sem lances: o histórico explica a situação', async (situacao, texto) => {
  abrir('/lotes/7', (url) => resposta(url.pathname.endsWith('/lances') ? [] : umLote({ situacao })))
  const historico = (await screen.findByRole('heading', { name: 'Histórico de lances' })).parentElement!
  expect(within(historico).getByText(texto)).toBeTruthy()
})

test('lote agendado mostra quando abre e desabilita o formulário', async () => {
  const abertura = new Date(Date.now() + 3_600_000).toISOString()
  abrir('/lotes/7', (url) =>
    resposta(url.pathname.endsWith('/lances') ? [] : umLote({ situacao: 'AGENDADO', abertura })),
  )
  expect(await screen.findByText(/^Abre em/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'DAR LANCE' })).toHaveProperty('disabled', true)
})

test('usa o lanceMinimo da API, sem somar o incremento por conta própria', async () => {
  sessionStorage.setItem('arremate83.arrematante', '1')
  // De propósito diferente de maiorLance + incremento (1300).
  abrir('/lotes/7', (url) =>
    resposta(url.pathname.endsWith('/lances') ? [] : umLote({ maiorLance: 1200, liderId: 2, lanceMinimo: 1550 })),
  )
  const pessoa = userEvent.setup()
  const campo = await screen.findByLabelText(/Valor do lance/)
  const enviar = screen.getByRole('button', { name: /^DAR LANCE/ })

  for (const atalho of [/^R\$\s1\.550,00$/, /^R\$\s1\.650,00$/, /^R\$\s1\.950,00$/])
    expect(screen.getByRole('button', { name: atalho })).toBeTruthy()
  await pessoa.type(campo, '1300')
  await pessoa.click(enviar)
  expect(screen.getByRole('alert').textContent).toMatch(/O lance mínimo é R\$\s1\.550,00/)

  await pessoa.clear(campo)
  await pessoa.type(campo, '2000')
  await pessoa.click(enviar)
  expect(within(screen.getByRole('dialog')).queryByText(/1,5 vez/)).toBeNull()
})

test('lote arrematado mostra "Valor final" na lista e na sala', async () => {
  const lote = umLote({ situacao: 'ARREMATADO', maiorLance: 1200, liderId: 1, quantidadeLances: 1 })
  abrir('/', (url) => resposta(url.pathname === '/api/lotes' ? [lote] : url.pathname.endsWith('/lances') ? [] : lote))

  expect(await screen.findByText('Valor final:')).toBeTruthy()
  await userEvent.click(screen.getByRole('link', { name: /^Ver resultado/ }))
  expect(await screen.findByText('Valor final')).toBeTruthy()
  expect(screen.queryByText(/Lance atual/)).toBeNull()
})

test('lote encerrado mostra só o resultado, com o vencedor no histórico', async () => {
  sessionStorage.setItem('arremate83.arrematante', '1')
  let lote = umLote({ maiorLance: 1000, liderId: 1, quantidadeLances: 1, lanceMinimo: 1100 })
  const lances = [{ id: 1, arrematanteId: 1, valor: 1000, dataHora: '2026-01-02T15:04:05Z' }]
  abrir('/lotes/7', (url) => resposta(url.pathname.endsWith('/lances') ? lances : lote))
  expect(await screen.findByText(/\(Líder\)/)).toBeTruthy()
  expect(screen.getByRole('form', { name: 'Dar lance' })).toBeTruthy()

  // Superado por outra pessoa no último instante e o lote já veio encerrado.
  lote = { ...lote, situacao: 'ARREMATADO', maiorLance: 1100, liderId: 2 }
  lances.unshift({ id: 2, arrematanteId: 2, valor: 1100, dataHora: '2026-01-02T15:05:00Z' })
  fireEvent(document, new Event('visibilitychange'))

  expect(await screen.findByText(/\(Vencedor\)/)).toBeTruthy()
  expect(screen.queryByText(/\(Líder\)/)).toBeNull()
  expect(screen.getByText(/^Arrematado por Caio Furtado/)).toBeTruthy()
  expect(screen.queryByRole('form', { name: 'Dar lance' })).toBeNull()
  expect(screen.queryByText('Seu lance foi superado')).toBeNull()
})

/** Sala do lote 7 com a confirmação aberta. encerrar() faz a consulta trazer o lote arrematado por outra pessoa. */
async function confirmarAntesDoFim(envio: () => Response | Promise<Response>) {
  sessionStorage.setItem('arremate83.arrematante', '1')
  let lote = umLote()
  abrir('/lotes/7', (url, opcoes) => {
    if (opcoes?.method === 'POST') return envio()
    return resposta(url.pathname.endsWith('/lances') ? [] : lote)
  })
  const pessoa = userEvent.setup()
  await pessoa.type(await screen.findByLabelText(/Valor do lance/), '1000')
  await pessoa.click(screen.getByRole('button', { name: /^DAR LANCE/ }))
  return {
    pessoa,
    encerrar: async () => {
      lote = umLote({ situacao: 'ARREMATADO', maiorLance: 1100, liderId: 2, quantidadeLances: 2 })
      fireEvent(document, new Event('visibilitychange'))
      await screen.findByText(/^Arrematado por Caio Furtado/)
    },
  }
}

test('lote encerra com a confirmação aberta: confirmar mostra o erro', async () => {
  const { pessoa, encerrar } = await confirmarAntesDoFim(() => resposta({ codigo: 'LoteEncerrado' }, 422))
  await encerrar()
  expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe('O lote já encerrou.')

  await pessoa.click(screen.getByRole('button', { name: 'Confirmar lance' }))
  expect((await screen.findByRole('alert')).textContent).toBe('O lote já encerrou.')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('form', { name: 'Dar lance' })).toBeNull()
})

test('outro lance chega com a confirmação aberta: a janela avisa o novo mínimo', async () => {
  sessionStorage.setItem('arremate83.arrematante', '1')
  let lote = umLote()
  abrir('/lotes/7', (url) => resposta(url.pathname.endsWith('/lances') ? [] : lote))
  const pessoa = userEvent.setup()
  await pessoa.type(await screen.findByLabelText(/Valor do lance/), '1000')
  await pessoa.click(screen.getByRole('button', { name: /^DAR LANCE/ }))
  const janela = within(screen.getByRole('dialog'))
  expect(janela.queryByRole('alert')).toBeNull()

  lote = umLote({ maiorLance: 1000, liderId: 2, quantidadeLances: 1, lanceMinimo: 1100 })
  fireEvent(document, new Event('visibilitychange'))
  expect((await janela.findByRole('alert')).textContent).toMatch(/O lance mínimo agora é R\$\s1\.100,00/)
})

test('o título da página mostra o lote e volta ao sair', async () => {
  abrir('/lotes/7', (url) => resposta(url.pathname.endsWith('/7') ? umLote() : []))
  await screen.findByLabelText(/Valor do lance/)
  expect(document.title).toBe(`${umLote().titulo} | Arremate83`)
  await userEvent.click(screen.getByRole('link', { name: 'Voltar' }))
  expect(document.title).toBe('Arremate83')
})

test('lote encerra com o lance em envio: o recibo do lance aceito aparece', async () => {
  let aceitar = () => {}
  const { pessoa, encerrar } = await confirmarAntesDoFim(
    () =>
      new Promise<Response>((resolver) => {
        aceitar = () => resolver(resposta({ id: 321, valor: 1000, dataHora: '2026-01-02T15:04:05Z' }, 201))
      }),
  )
  await pessoa.click(screen.getByRole('button', { name: 'Confirmar lance' }))
  await encerrar()

  await act(async () => aceitar())
  expect(await screen.findByText(/Lance nº 321/)).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('form', { name: 'Dar lance' })).toBeNull()
})

test.each([
  ['SuperadoPorOutroLance', 'antes'],
  ['SuperadoPorOutroLance', 'depois'],
  ['ValorAbaixoDoMinimo', 'antes'],
  ['ArrematanteNaoEncontrado', 'antes'],
  ['EntradaInvalida', 'antes'],
  ['RequisicaoRecusada', 'antes'],
])('%s recebido %s do fim: lote encerrado não pede outro lance', async (codigo, quando) => {
  const { pessoa, encerrar } = await confirmarAntesDoFim(() => resposta({ codigo, lanceMinimo: 1100 }, 409))
  if (quando === 'depois') await encerrar()
  await pessoa.click(screen.getByRole('button', { name: 'Confirmar lance' }))
  if (quando === 'antes') await encerrar()

  expect((await screen.findByRole('alert')).textContent).toBe('O lote encerrou e seu lance não foi registrado.')
})

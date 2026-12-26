import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { abrir, resposta, umLote } from './apoio-testes'

test('carrega, filtra pela URL e mostra a lista vazia', async () => {
  const lotes = [
    umLote(),
    umLote({ id: 8, tipo: 'IMOVEL', titulo: 'Casa em Santos', maiorLance: 1120, lanceMinimo: 1220, liderId: 1, quantidadeLances: 1 }),
  ]
  const api = abrir('/', (url) => {
    const tipo = url.searchParams.get('tipo')
    const situacao = url.searchParams.get('situacao')
    return resposta(situacao === 'ENCERRADO' ? [] : lotes.filter((l) => !tipo || l.tipo === tipo))
  })
  const pessoa = userEvent.setup()

  expect(screen.getByText('Carregando lotes')).toBeTruthy()
  expect(await screen.findByRole('heading', { level: 3, name: 'Casa em Santos' })).toBeTruthy()
  // Sem lances é "Valor inicial"; com lances, "Lance atual" e o ágio.
  expect(screen.getAllByText('Valor inicial').length).toBeGreaterThan(0)
  expect(screen.getByText('Lance atual:')).toBeTruthy()
  expect(screen.getByText('+12% sobre o inicial')).toBeTruthy()

  const endereco = () => screen.getByTestId('endereco').textContent
  await pessoa.click(screen.getByRole('button', { name: 'Imóvel' }))
  expect(endereco()).toBe('?tipo=IMOVEL')
  await waitFor(() => expect(screen.queryByText('Sedan 2.0 2018 preto')).toBeNull())
  expect(api).toHaveBeenCalledWith('/api/lotes?tipo=IMOVEL', expect.anything())

  await pessoa.click(screen.getByRole('button', { name: 'Encerrado' }))
  expect(await screen.findByText('Nenhum lote encontrado para os filtros selecionados')).toBeTruthy()
  expect(api).toHaveBeenCalledWith('/api/lotes?tipo=IMOVEL&situacao=ENCERRADO', expect.anything())

  expect(endereco()).toBe('?tipo=IMOVEL&situacao=ENCERRADO')

  await pessoa.click(screen.getByRole('button', { name: 'Limpar filtros' }))
  expect(endereco()).toBe('')
  expect((await screen.findAllByText('Sedan 2.0 2018 preto')).length).toBeGreaterThan(0)
})

test('lê os filtros da URL e ignora valor que não é opção', async () => {
  const api = abrir('/?situacao=AGENDADO&tipo=toString', () => resposta([]))
  expect(await screen.findByText('Nenhum lote encontrado para os filtros selecionados')).toBeTruthy()
  expect(api).toHaveBeenCalledWith('/api/lotes?situacao=AGENDADO', expect.anything())
  expect(screen.getByRole('button', { name: 'Agendado' }).getAttribute('aria-pressed')).toBe('true')
})

test('lance igual ao valor inicial não mostra "+0%"', async () => {
  abrir('/', () => resposta([umLote({ maiorLance: 1000, liderId: 1, quantidadeLances: 1 })]))
  expect(await screen.findByRole('heading', { level: 3 })).toBeTruthy()
  expect(screen.queryByText(/sobre o inicial/)).toBeNull()
})

// Roda antes do afterEach global, que ainda usa o armazenamento.
afterEach(() => void vi.restoreAllMocks())

const bloqueado = () => {
  throw new DOMException('bloqueado', 'SecurityError')
}

test.each([
  ['o acesso a window.sessionStorage', () => [vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(bloqueado)]],
  [
    'getItem e setItem',
    () => [
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(bloqueado),
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(bloqueado),
    ],
  ],
])('armazenamento bloqueado (%s): a tela abre e a escolha vale', async (_, bloquear) => {
  bloquear()
  abrir('/', () => resposta([umLote()]))
  expect(await screen.findByRole('heading', { level: 3 })).toBeTruthy()

  const escolha = screen.getByLabelText<HTMLSelectElement>('Dar lances como:')
  await screen.findByRole('option', { name: 'Marina Alencar' })
  await userEvent.selectOptions(escolha, '1')
  expect(escolha.value).toBe('1')
})

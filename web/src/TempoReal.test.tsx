import { act, screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import type { Lote } from './api'
import { abrir, resposta, umLote } from './apoio-testes'
import { avisarLance, derrubarHub, hub } from './signalr-falso'

beforeEach(() => void vi.useFakeTimers())

const passar = (milissegundos: number) => act(() => vi.advanceTimersByTimeAsync(milissegundos))
const mostra = (valor: number) =>
  screen.queryByText(new RegExp(`^R\\$\\s${valor.toLocaleString('pt-BR')},00$`), { selector: 'p > span' }) !== null

/** Sala do lote 7. "consultas" conta as buscas do lote; "segurar" prende as próximas respostas. */
async function abrirSala(dados: Partial<Lote> = {}) {
  const servidor = {
    maiorLance: 1000,
    liderId: 2,
    consultas: 0,
    segurar: false,
    soltar: () => {},
  }
  abrir('/lotes/7', (url) => {
    if (url.pathname.endsWith('/lances')) return resposta([])
    servidor.consultas++
    // O corpo é montado na chegada do pedido: uma resposta presa fica com o dado antigo.
    const corpo = resposta(umLote({ maiorLance: servidor.maiorLance, liderId: servidor.liderId, ...dados }))
    if (!servidor.segurar) return corpo
    return new Promise<Response>((resolver) => (servidor.soltar = () => resolver(corpo)))
  })
  await passar(0)
  return servidor
}

test('conectado: entra no grupo, consulta devagar e atualiza a cada aviso', async () => {
  hub.noAr = true
  const servidor = await abrirSala()
  expect(hub.grupos).toEqual([7])
  // Uma ao abrir e outra assim que entrou no grupo.
  expect(servidor.consultas).toBe(2)

  await passar(14_000)
  expect(servidor.consultas).toBe(2)
  await passar(1_000)
  expect(servidor.consultas).toBe(3)

  servidor.maiorLance = 1100
  act(avisarLance)
  await passar(0)
  expect(mostra(1100)).toBe(true)
})

test('quem liderava e foi superado é avisado assim que o lance chega', async () => {
  sessionStorage.setItem('arremate83.arrematante', '1')
  hub.noAr = true
  const servidor = await abrirSala()
  servidor.liderId = 1
  act(avisarLance)
  await passar(0)

  Object.assign(servidor, { liderId: 2, maiorLance: 1100 })
  act(avisarLance)
  await passar(0)
  expect(screen.getByText('Seu lance foi superado')).toBeTruthy()
})

test('aviso durante uma consulta faz outra depois dela, sem cancelar', async () => {
  hub.noAr = true
  const servidor = await abrirSala()

  servidor.segurar = true
  act(avisarLance)
  servidor.maiorLance = 1100
  act(avisarLance)
  act(avisarLance)
  await passar(0)
  expect(servidor.consultas).toBe(3)

  servidor.segurar = false
  servidor.soltar()
  await passar(0)
  expect(servidor.consultas).toBe(4)
  expect(mostra(1100)).toBe(true)
})

test('queda volta aos 3 s; ao reconectar entra no grupo e consulta na hora', async () => {
  hub.noAr = true
  const servidor = await abrirSala()

  act(derrubarHub)
  await passar(0)
  const naQueda = servidor.consultas
  await passar(30_000)
  expect(servidor.consultas).toBe(naQueda + 10)
  // Não desiste depois de algumas tentativas.
  expect(hub.tentativas).toBeGreaterThan(10)

  hub.noAr = true
  servidor.maiorLance = 1100
  await passar(3_000)
  expect(hub.grupos).toEqual([7, 7])
  expect(mostra(1100)).toBe(true)
  const naVolta = servidor.consultas
  await passar(9_000)
  expect(servidor.consultas).toBe(naVolta)
})

test('primeira conexão falha: consulta de 3 s e novas tentativas até conectar', async () => {
  hub.noAr = false
  const servidor = await abrirSala()
  await passar(30_000)
  expect(servidor.consultas).toBe(11)

  hub.noAr = true
  await passar(3_000)
  expect(hub.grupos).toEqual([7])
})

test('conectado e com o cronômetro zerado, volta aos 3 s: o encerramento não gera aviso', async () => {
  hub.noAr = true
  const fim = new Date(Date.now() + 5_000).toISOString()
  const servidor = await abrirSala({ encerramento: fim })

  await passar(5_500)
  const noZero = servidor.consultas
  await passar(6_000)
  expect(servidor.consultas).toBeGreaterThanOrEqual(noZero + 2)
})

test.each([
  ['LoteNaoEncontrado', 404, 1],
  ['ErroInterno', 500, 11],
])('%s (%i): em 30 s o lote é consultado %i vez(es)', async (codigo, status, esperadas) => {
  let consultas = 0
  abrir('/lotes/7', (url) => {
    if (!url.pathname.endsWith('/lances')) consultas++
    return resposta({ codigo }, status)
  })
  await passar(30_000)
  expect(consultas).toBe(esperadas)
})

test('lote encerrado há mais de 1 min é consultado a cada minuto', async () => {
  const servidor = await abrirSala({ situacao: 'ARREMATADO', encerramento: new Date(Date.now() - 61_000).toISOString() })
  const aoAbrir = servidor.consultas
  await passar(59_000)
  expect(servidor.consultas).toBe(aoAbrir)
  await passar(1_000)
  expect(servidor.consultas).toBe(aoAbrir + 1)
})

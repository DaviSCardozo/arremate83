// Disputa simulada: docker compose run --rm disputa
// Cria um lote próprio pela API, espera a tela ser aberta e dispara 50 lances ao mesmo tempo.
const API = 'http://api:8080'
const LANCES = 50
const VALOR_INICIAL = 10_000
const INCREMENTO = 100

async function pedir(caminho, corpo) {
  const resposta = await fetch(API + caminho, corpo && {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  })
  if (!resposta.ok) throw new Error(`${caminho}: ${resposta.status} ${await resposta.text()}`)
  return resposta.json()
}

const arrematantes = await pedir('/arrematantes')
const lote = await pedir('/lotes', {
  tipo: 'VEICULO',
  titulo: `Disputa simulada ${new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`,
  descricao: 'Lote criado pela disputa simulada.',
  valorInicial: VALOR_INICIAL,
  incrementoMinimo: INCREMENTO,
  abertura: new Date(Date.now() - 60_000).toISOString(),
  encerramento: new Date(Date.now() + 600_000).toISOString(),
})

console.log(`\nAbra a sala: http://localhost:${process.env.WEB_PORT}/lotes/${lote.id}`)
console.log('Os lances começam em 10 s...\n')
await new Promise((resolver) => setTimeout(resolver, 10_000))

// Cada lance vale um incremento a mais que o anterior: quem chega na ordem é aceito,
// quem é ultrapassado na fila é recusado. Os arrematantes se revezam (a carga tem 12).
const contagem = { 201: 0, 409: 0, 422: 0, 500: 0 }
await Promise.all(
  Array.from({ length: LANCES }, async (_, i) => {
    const status = await fetch(`${API}/lotes/${lote.id}/lances`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        arrematanteId: arrematantes[i % arrematantes.length].id,
        valor: VALOR_INICIAL + i * INCREMENTO,
      }),
    }).then((resposta) => resposta.status, () => 'sem resposta')
    contagem[status] = (contagem[status] ?? 0) + 1
  }),
)

const { 201: aceitos, 409: conflitos, 422: recusados, 500: erros, ...outros } = contagem
const { maiorLance } = await pedir(`/lotes/${lote.id}`)
console.log(`Lances enviados:   ${LANCES}`)
console.log(`Aceitos (201):     ${aceitos}`)
console.log(`Conflitos (409):   ${conflitos}`)
console.log(`Recusados (422):   ${recusados}`)
console.log(`Erros (500):       ${erros}`)
console.log(`Outros:            ${JSON.stringify(outros)}`)
console.log(`Maior lance final: ${maiorLance?.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`)
if (erros || Object.keys(outros).length) process.exitCode = 1

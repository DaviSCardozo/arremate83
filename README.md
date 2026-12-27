# Arremate83

Leilão online de veículos e imóveis, com dados fictícios: API em .NET 10, PostgreSQL 16 e front em React.

![Sala de disputa](docs/sala-de-disputa.png)

Fotos ilustrativas do Pexels; autores e licença em [CREDITOS.md](CREDITOS.md).

## Como rodar

Você precisa só do Docker com o Compose.

```bash
# bash
cp .env.example .env
docker compose up -d --build --wait
```

```powershell
# PowerShell
Copy-Item .env.example .env
docker compose up -d --build --wait
```

| O quê | Endereço |
|---|---|
| Web | http://127.0.0.1:8083 |
| API (documentação em `/swagger`) | http://127.0.0.1:5080/swagger |
| Banco (PostgreSQL) | `127.0.0.1:54320` |

Variáveis do `.env`:

| Variável | Para que serve | Padrão |
|---|---|---|
| `POSTGRES_DB` | Nome do banco (obrigatória) | `arremate83` |
| `POSTGRES_USER` | Usuário do banco (obrigatória) | `leilao` |
| `POSTGRES_PASSWORD` | Senha do banco (obrigatória, sem `;`); troque | `troque-esta-senha` |
| `POSTGRES_PORT` | Porta do banco nesta máquina | `54320` |
| `API_PORT` | Porta da API nesta máquina | `5080` |
| `WEB_PORT` | Porta do front nesta máquina | `8083` |
| `PRORROGACAO_SEGUNDOS` | Janela final e tempo somado ao encerramento | `120` |

O banco, o usuário e a senha são gravados na primeira subida. Para trocá-los, ou para recarregar os dados, rode
`docker compose down -v` (apaga o banco) e suba de novo.

## Roteiro de 5 minutos

Com o projeto no ar:

1. Abra http://127.0.0.1:8083/lotes/1 em duas janelas, escolha um arrematante diferente em cada uma e dê um lance em
   cada: a primeira mostra "Seu lance foi superado" sem recarregar.
2. Digite um valor abaixo do próximo lance: a tela recusa e informa o mínimo.
3. Rode `docker compose run --rm disputa` e abra o link que ele mostra: são 50 lances ao mesmo tempo.
4. Abra http://127.0.0.1:8083/lotes/2, que encerra 10 minutos depois da primeira subida. Um lance nos 2 minutos finais
   soma 2 minutos ao prazo.
5. Na lista, filtre por "Encerrado": há lotes com vencedor e lotes sem arrematante.

## Testes

Os mesmos comandos em bash e PowerShell, sem .NET nem Node na máquina:

```bash
docker compose run --rm --build testes-api
docker compose run --rm --build testes-web
```

Os testes da API usam um banco temporário no PostgreSQL do Compose.

Sobre o teste de lances simultâneos
([FilaDeLancesTestes](api/testes/Leilao.Testes/Integracao/FilaDeLancesTestes.cs)):
O teste segura a trava do lote até os 10 lances estarem na fila e só então a solta. Sem isso, um lance que chegasse após o primeiro commit receberia 422, e o teste falharia às vezes sem haver erro no código.

## Tempo real e disputa simulada

**SignalR.** Há um grupo por lote. Depois do COMMIT, a API envia ao grupo só o id do lote, e a tela busca os dados pela
API. Falha no aviso não derruba o lance. Conectada, a sala ainda consulta a cada 15 s, porque o encerramento não gera
aviso. Se a conexão cair, volta a consultar a cada 3 s; ao reconectar, entra no grupo e consulta na hora. Uma queda de
rede sem encerramento da conexão pode levar cerca de 30 s para ser percebida.

**Disputa simulada.** Com o projeto no ar:

```bash
docker compose run --rm disputa
```

O comando cria um lote próprio pela API, mostra o link da sala, espera 10 s e dispara 50 lances simultâneos, revezando
os 12 arrematantes da carga. No fim mostra os aceitos, os `409`, os `422`, os erros `500` e o maior lance. A quantidade
de aceitos muda a cada execução, conforme a ordem de chegada.

## Requisitos e provas

Os nomes de teste abaixo rodam com os dois comandos acima. Os comandos `psql` usam o banco e o usuário padrão.

| Requisito | Onde está | Teste ou comando que prova |
|---|---|---|
| Regra 1: lance só entre a abertura e o encerramento | [RegrasDeLance.cs](api/src/Leilao.Dominio/RegrasDeLance.cs) | [`Aceita_lance_no_instante_da_abertura`, `Recusa_lance_no_instante_do_encerramento`](api/testes/Leilao.Testes/RegrasDeLanceTestes.cs) |
| Regra 2: valor inicial e incremento | [RegrasDeLance.cs](api/src/Leilao.Dominio/RegrasDeLance.cs) | [`Primeiro_lance_pode_ser_igual_ao_valor_inicial`, `Recusa_lance_um_centavo_abaixo_do_incremento_e_informa_o_minimo`](api/testes/Leilao.Testes/RegrasDeLanceTestes.cs) |
| Regra 3: o líder não cobre o próprio lance | [RegrasDeLance.cs](api/src/Leilao.Dominio/RegrasDeLance.cs) | `Recusa_lance_de_quem_ja_tem_o_maior`, [`Clique_duplo_registra_um_so_lance`](api/testes/Leilao.Testes/Integracao/LancesTestes.cs) |
| Regra 4: lances simultâneos | [LancesDados.cs](api/src/Leilao.Dados/LancesDados.cs) | [`Dez_lances_diferentes_o_maior_sempre_entra_e_o_historico_respeita_as_regras`](api/testes/Leilao.Testes/Integracao/FilaDeLancesTestes.cs) |
| Regra 5: vencedor ou sem arrematante | [view `lotes_resumo`](db/01_schema.sql) | [`Calcula_a_situacao_e_filtra_por_ela_e_pelo_tipo`](api/testes/Leilao.Testes/Integracao/LotesTestes.cs). Na tela, sem formulário e com "(Vencedor)": [`lote encerrado mostra só o resultado, com o vencedor no histórico`](web/src/SalaDisputa.test.tsx) |
| Regra 6: prorrogação de 2 minutos (além do obrigatório) | [RegrasDeLance.cs](api/src/Leilao.Dominio/RegrasDeLance.cs) | `Lance_com_exatamente_dois_minutos_restantes_soma_dois_minutos`, [`Lance_na_janela_final_prorroga_o_lote`](api/testes/Leilao.Testes/Integracao/LancesTestes.cs) |
| Cinco endpoints, mais `GET /arrematantes` (só id e nome) | [Controllers](api/src/Leilao.Api/Controllers) | `/swagger` e [requisicoes.http](api/requisicoes.http) |
| Erros em Problem Details, com `codigo` | [Erros.cs](api/src/Leilao.Api/Erros.cs) | [`Recusa_pelas_regras_com_422`](api/testes/Leilao.Testes/Integracao/LancesTestes.cs), [`Recusa_consulta_invalida`](api/testes/Leilao.Testes/Integracao/LotesTestes.cs) |
| Controllers, regras e dados separados | [Api](api/src/Leilao.Api), [Dominio](api/src/Leilao.Dominio), [Dados](api/src/Leilao.Dados) | [Leilao.Dominio.csproj](api/src/Leilao.Dominio/Leilao.Dominio.csproj) não tem dependências |
| Tabelas, restrições e índices | [01_schema.sql](db/01_schema.sql) | `docker compose exec db psql -U leilao -d arremate83 -c "\d lances"` |
| Carga com pelo menos 15 lotes e 80 lances, conferida pelas regras | [02_carga.sql](db/02_carga.sql) | `docker compose exec db psql -U leilao -d arremate83 -c "SELECT (SELECT count(*) FROM lotes) AS lotes, (SELECT count(*) FROM lances) AS lances" -c "SELECT situacao, count(*) FROM lotes_resumo GROUP BY situacao"` |
| Seis consultas em SQL | [consultas.sql](consultas.sql) | Comandos logo abaixo da tabela |
| Índices e `EXPLAIN` | [docs/sql.md](docs/sql.md) | `docker compose exec db psql -U leilao -d arremate83 -c "EXPLAIN ANALYZE SELECT * FROM lances WHERE lote_id = 6 ORDER BY data_hora DESC"` |
| Lista com filtros, guardados no endereço | [ListaDeLotes.tsx](web/src/ListaDeLotes.tsx) | [`lê os filtros da URL e ignora valor que não é opção`](web/src/LotesList.test.tsx) |
| Detalhe: maior lance, contagem, histórico e formulário | [SalaDisputa.tsx](web/src/SalaDisputa.tsx) | [`valida o mínimo, exige confirmação e mostra o recibo`](web/src/SalaDisputa.test.tsx) |
| Validação e mensagens de erro | [FormularioLance.tsx](web/src/FormularioLance.tsx) | [`no conflito (409) atualiza o lote, preenche o novo mínimo e não reenvia sozinho`, `no 422 por valor preenche o campo com o mínimo informado pela API`](web/src/ConflitoLance.test.tsx) |
| Estados de carregando, vazio e erro | [ListaDeLotes.tsx](web/src/ListaDeLotes.tsx), [SalaDisputa.tsx](web/src/SalaDisputa.tsx) | Carregando e vazio: [`carrega, filtra pela URL e mostra a lista vazia`](web/src/LotesList.test.tsx). Erro: `docker compose stop api`, recarregue a página e depois `docker compose start api` |
| Atualização sem recarregar (SignalR, além do obrigatório; consulta periódica como reserva) | [ganchos.ts](web/src/ganchos.ts), [LotesHub.cs](api/src/Leilao.Api/LotesHub.cs) | [`queda volta aos 3 s; ao reconectar entra no grupo e consulta na hora`](web/src/TempoReal.test.tsx), [`Avisa_o_lance_aceito_depois_do_commit_e_nao_avisa_o_recusado`](api/testes/Leilao.Testes/Integracao/TempoRealTestes.cs). Na tela: abra o mesmo lote em duas janelas, escolha um arrematante diferente em cada uma e dê um lance em cada; a primeira mostra "Seu lance foi superado" |
| Disputa simulada (além do obrigatório) | [disputa.mjs](scripts/disputa.mjs) | `docker compose run --rm disputa` |
| Testes das regras 1 a 4 | [RegrasDeLanceTestes.cs](api/testes/Leilao.Testes/RegrasDeLanceTestes.cs) | `docker compose run --rm --build testes-api` |
| Teste de concorrência | [FilaDeLancesTestes.cs](api/testes/Leilao.Testes/Integracao/FilaDeLancesTestes.cs) | `Dez_lances_do_mesmo_valor_so_um_entra`: 1 aceito e 9 com 409 |
| Testes do front: conflito, valor mínimo, contagem e lista vazia | [web/src](web/src) (`*.test.tsx`) | `docker compose run --rm --build testes-web` |
| Banco, API e front no Compose | [docker-compose.yml](docker-compose.yml) | `docker compose up -d --build --wait` |
| Nenhum segredo no repositório | [.env.example](.env.example), [.gitignore](.gitignore) | `git ls-files .env` não devolve nada |

As seis consultas:

```bash
# bash
docker compose exec -T db psql -U leilao -d arremate83 < consultas.sql
```

```powershell
# PowerShell
Get-Content consultas.sql -Raw | docker compose exec -T db psql -U leilao -d arremate83
```

## Decisões

- **Tecnologias.**
  - .NET 10: versão com suporte.
  - Dapper: SQL visível, inclusive a trava.
  - React com TypeScript: os dados da API têm tipo no front.
  - SignalR: já faz parte do ASP.NET Core.
- **Trava `FOR UPDATE` no lote.** Cada lance abre uma transação, trava a linha do lote e só então lê o maior lance e a
  hora (`clock_timestamp()`), valida, grava e, se for o caso, prorroga. Lotes diferentes não esperam um pelo outro. A
  restrição única `(lote_id, valor)` é a segunda proteção.
- **Por que não controle otimista.** Com uma versão no lote, quem perde a corrida tem de tentar de novo. No experimento
  fora do repositório, em 400 rodadas de 10 lances simultâneos e crescentes, a maior oferta foi recusada em 362 sem
  repetir e em 27 repetindo até 3 vezes. Repetindo até 10, em nenhuma, mas com 2,3 vezes as transações da trava. Com a
  trava, em nenhuma, e cada lance usa uma transação. O custo é a fila, descrita em Limitações.
- **Regra 4 como fila.** O enunciado diz que apenas um é aceito. Interpretei assim: entre lances que disputam o mesmo
  valor, só um entra. Lances do mesmo lote são avaliados um de cada vez, sobre o resultado do anterior. O segundo é
  aceito se ainda alcançar o novo maior lance mais o incremento; assim, uma oferta maior que respeite o incremento não se perde.

  Exemplo com maior lance de R$ 50.000 e incremento de R$ 1.000:

  ```mermaid
  sequenceDiagram
      actor M as Maria
      actor J as João
      participant A as API
      participant B as PostgreSQL
      participant T as Telas do lote

      par ao mesmo tempo
          M->>A: POST lance de R$ 51.000
      and
          J->>A: POST lance de R$ 51.000
      end
      Note over A,B: Cada pedido abre a sua transação e<br/>lê o maior lance ao chegar (R$ 50.000)
      A->>B: Maria - SELECT do lote FOR UPDATE
      B-->>A: trava concedida
      A->>B: João - SELECT do lote FOR UPDATE
      Note over A,B: João espera na fila
      A->>B: Maria - lê o maior lance e a hora, e valida
      A->>B: Maria - INSERT do lance e COMMIT
      B-->>A: trava liberada para João
      A-->>M: 201 aceito
      A-)T: SignalR - o lote mudou (só o id)
      A->>B: João - lê o maior lance (R$ 51.000) e a hora
      Note over A: Mínimo agora é R$ 52.000.<br/>Os R$ 51.000 serviam na chegada
      A-->>J: 409 SuperadoPorOutroLance, lanceMinimo 52000
  ```

- **409 e 422.** `409` é só para quem perdeu a vez: o valor servia quando o pedido chegou e deixou de servir na fila
  (ou o banco barrou um valor repetido). `422` é recusa pelas regras: lote não aberto ou encerrado, o maior lance já é
  da pessoa, valor que já chegou abaixo do mínimo ou arrematante inexistente. As duas respostas trazem `codigo` e
  `lanceMinimo`. Entrada malformada é `400` e lote inexistente é `404`. Na tela, o `409` e o valor abaixo do mínimo
  mostram a mesma mensagem ("O valor mudou"), com o próximo lance.
- **Critérios das consultas.** No ranking (2), empate no total é desfeito por quem levou mais lotes e depois pelo nome. Na
  média por mês (6), vale o mês do encerramento, no horário de São Paulo.
- **Situação calculada, não gravada.** A view `lotes_resumo` compara as datas com o relógio do banco: não há coluna
  para ficar desatualizada nem rotina para encerrar lotes.
- **Prorrogação de 2 minutos (implementada).** Um lance aceito quando faltam 2 minutos ou menos soma 2 minutos ao
  encerramento. `encerramento_original` não muda. O tempo vem de `PRORROGACAO_SEGUNDOS`.

## Limitações

- Não há login: o `arrematanteId` enviado é aceito como verdadeiro, e qualquer pessoa também pode criar lotes.
- Arrematantes só entram pela carga.
- Foi feito para rodar na própria máquina: não há HTTPS, limite de requisições nem cabeçalhos de segurança, como CSP e
  `X-Frame-Options`.
- A API exige encerramento pelo menos 1 segundo depois da abertura.
- Os avisos do SignalR ficam na memória de uma instância; com várias, seria preciso um backplane (Redis, por exemplo).
  Sem ele, a sala pode levar até 15 s para mostrar um lance recebido por outra instância.
- Os lotes dividem o mesmo pool de conexões (30 na API do Compose). Se uma transação prender a trava de um lote, os
  lances na fila seguram conexões; com o pool cheio, lances e leituras de outros lotes também param. Quem espera conexão
  desiste em 15 s e quem espera a trava, em 30 s, ambos com erro `500`.
- Lance não pode ser alterado nem apagado: um lance absurdo (um zero a mais, por exemplo) não tem como ser anulado.
- Um lance dado no último instante pode ainda não estar gravado quando a tela consulta: o lote aparece encerrado e
  depois volta, prorrogado.
- Um empate que chega logo depois de o primeiro lance ser gravado recebe `422`, não `409`: o valor já chegou abaixo do
  mínimo. Com mais de 30 lances ao mesmo tempo, quem espera uma conexão do pool também cai nesse caso.
- Os nomes dos arrematantes são públicos: `GET /arrematantes` lista todos, e o histórico mostra quem deu cada lance.
- A API conecta no banco como superusuário. O gatilho que protege os lances cobre só `UPDATE` e `DELETE`:
  `TRUNCATE lances` passa, e um superusuário pode desativar o gatilho.
- Os prazos da carga contam a partir da primeira subida, e com o tempo os lotes abertos encerram. `docker compose down -v`
  recarrega, mas apaga os lances feitos.

## O que eu faria diferente com mais tempo

- Migrations: hoje o schema só roda na criação do banco, e mudar uma coluna exige recriá-lo ou rodar `ALTER TABLE` à mão.
- Login, com o arrematante vindo da sessão e não do corpo do pedido.
- `lock_timeout`, para a fila do lote não ficar esperando uma transação presa.
- Paginação em `GET /lotes` e no histórico, que hoje devolvem tudo.
- Teste de ponta a ponta no navegador e a comparação de concorrência dentro do repositório.

## Próximos passos

- Lance automático até um limite definido pela pessoa.
- `Idempotency-Key`. Hoje um lance repetido é recusado e não duplica. Com a chave, a API devolveria o resultado original.
- Pós-arremate.
- Custo total com taxas.

## Uso de IA

Usei o Claude para analisar o enunciado, comparar soluções e escrever a maior parte do código, dos testes e da
documentação. Também pedi auditorias a outras sessões de IA e corrigi ou registrei nas limitações o que considerei
mais importante.

Meu papel foi definir o escopo e o layout, decidir o que entrava e o que ficava de fora e cobrar a conferência de
cada etapa contra o enunciado.

Em um experimento fora do repositório, a IA comparou trava, restrição única e controle otimista. Com base nos
resultados, escolhi a trava.

Conferi o resultado com testes em um PostgreSQL real e com o projeto rodando a partir de uma cópia limpa.

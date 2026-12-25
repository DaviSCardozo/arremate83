# Índices e planos de execução

## Índices

| Índice | Para que serve |
|---|---|
| `lotes_pkey`, `lances_pkey`, `arrematantes_pkey` | Criados pelas chaves primárias. O de lotes acha o lote a detalhar ou travar. |
| `uq_lances_lote_valor (lote_id, valor)` | Impede dois lances iguais no lote e acha o maior lance lendo o índice de trás para frente. |
| `ix_lances_lote_data (lote_id, data_hora DESC)` | Histórico do lote e contagem de lances. |
| `ix_lances_arrematante_lote_data (arrematante_id, lote_id, data_hora)` | Consulta de suspeitos: já entrega as linhas na ordem da janela. Também cobre a chave estrangeira. |
| `uq_arrematantes_documento`, `uq_arrematantes_email` | Unicidade de documento e de e-mail (sem diferenciar maiúsculas). |

### Por que `encerramento` não tem índice

O índice `ix_lotes_encerramento` saiu porque a lista de lotes passou a ordenar primeiro pela situação, calculada na view,
e nenhum plano da API nem de `consultas.sql` o usava, com a carga ou com o volume abaixo.

### Por que `tipo` não tem índice

Só existem dois valores, `VEICULO` e `IMOVEL`. Um filtro por tipo devolve boa parte da tabela, e nesse caso ler a
tabela direto tende a custar menos do que passar por um índice e depois buscar cada linha.

## EXPLAIN (ANALYZE): o histórico de um lote

```sql
SELECT id, arrematante_id, valor, data_hora FROM lances WHERE lote_id = 6 ORDER BY data_hora DESC, id DESC;
```

Medido no PostgreSQL 16 do Docker Compose, em banco temporário, depois de `VACUUM ANALYZE`. Os tempos são da segunda
execução, com os dados já em memória.

| Volume | Páginas de `lances` | Plano | Páginas lidas | Tempo |
|---|---|---|---|---|
| Carga: 96 lances | 1 | `Seq Scan` (escolhido) | 1 | 0,106 ms |
| Carga: 96 lances | 1 | `Index Scan` em `ix_lances_lote_data` (com `enable_seqscan = off`) | 2 | 0,130 ms |
| 300.096 lances | 2.501 | `Bitmap Index Scan` em `ix_lances_lote_data` (escolhido) | 4 | 0,112 ms |
| 300.096 lances | 2.501 | `Parallel Seq Scan` (índices desligados) | 2.545 | 17,819 ms |

### Por que o índice é ignorado na tabela pequena

Os 96 lances cabem em uma página. Ler essa página e filtrar é o mínimo possível; pelo índice seriam duas, a do índice
e a da tabela. O PostgreSQL escolhe pelo custo estimado, que foi 2,39 sem o índice e 8,77 com ele. A diferença de
tempo medida, de centésimos de milissegundo, é do tamanho da variação entre execuções. Com 2.501 páginas a conta se inverte.

O lote 6 é da carga: tem 10 lances, gravados juntos. Um lote com os lances espalhados pela tabela leria mais páginas.

## Outras consultas com 300 mil lances e 3.020 lotes

| Consulta | Índice usado | Tempo |
|---|---|---|
| Maior lance do lote (caminho do lance, uma execução) | `uq_lances_lote_valor` | 0,061 ms |
| Suspeitos (consulta 5) | `ix_lances_arrematante_lote_data`, sem ler a tabela `lances` | 260,584 ms |
| Lotes abertos (consulta 1) | `uq_lances_lote_valor` e `ix_lances_lote_data` | 79,514 ms |
| Lista de lotes da API, sem filtro | `uq_lances_lote_valor` e `ix_lances_lote_data`; a ordenação é feita em memória | 87,084 ms |

O filtro por situação é calculado na view, linha a linha, então não usa índice. Na consulta 1 e na lista da API o
PostgreSQL leu a tabela `lotes` inteira e ordenou depois. A consulta 5 lê todos os lances por natureza: o índice evita
a ordenação, não a leitura.

## Como o volume foi gerado

Sobre o schema e a carga, 1.000 arrematantes e 3.000 lotes a mais, com 100 lances cada, intercalados como em leilões
simultâneos:

```sql
INSERT INTO arrematantes (nome, email, documento)
SELECT 'Volume ' || n, 'volume' || n || '@example.com', lpad(n::text, 11, '0')
FROM generate_series(1, 1000) n;

INSERT INTO lotes (tipo, titulo, valor_inicial, incremento_minimo, abertura, encerramento, encerramento_original)
SELECT 'VEICULO', 'Volume ' || n, 1000, 100, now() - interval '10 days',
       now() + n * interval '1 minute', now() + n * interval '1 minute'
FROM generate_series(1, 3000) n;

INSERT INTO lances (lote_id, arrematante_id, valor, data_hora)
SELECT 20 + lote, 13 + (lote * 7 + n) % 1000, 1000 + n * 100, now() - (101 - n) * interval '1 hour'
FROM generate_series(1, 3000) lote, generate_series(1, 100) n
ORDER BY n, lote;

VACUUM ANALYZE;
```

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

## EXPLAIN (ANALYZE, BUFFERS): consulta 5 (suspeitos)

Saída num banco recém-carregado, antes de qualquer `ANALYZE`:

```text
                                                                                         QUERY PLAN                                                                                          
---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
 Sort  (cost=143.37..143.55 rows=75 width=608) (actual time=1.692..1.695 rows=1 loops=1)
   Sort Key: (((janelas.inicio AT TIME ZONE 'America/Sao_Paulo'::text))::timestamp(0) without time zone)
   Sort Method: quicksort  Memory: 25kB
   Buffers: shared hit=14 read=4 dirtied=3
   ->  Hash Join  (cost=25.91..141.03 rows=75 width=608) (actual time=1.638..1.643 rows=1 loops=1)
         Hash Cond: (janelas.arrematante_id = a.id)
         Buffers: shared hit=11 read=4 dirtied=3
         ->  Hash Join  (cost=13.21..127.09 rows=110 width=342) (actual time=1.303..1.306 rows=1 loops=1)
               Hash Cond: (janelas.lote_id = l.id)
               Buffers: shared hit=11 read=3 dirtied=2
               ->  Unique  (cost=0.74..112.38 rows=176 width=48) (actual time=1.196..1.198 rows=1 loops=1)
                     Buffers: shared hit=11 read=2 dirtied=1
                     ->  Incremental Sort  (cost=0.74..110.65 rows=347 width=48) (actual time=1.195..1.197 rows=1 loops=1)
                           Sort Key: janelas.arrematante_id, janelas.lote_id, ((janelas.fim - janelas.inicio)), janelas.fim
                           Presorted Key: janelas.arrematante_id, janelas.lote_id
                           Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 25kB  Peak Memory: 25kB
                           Buffers: shared hit=11 read=2 dirtied=1
                           ->  Subquery Scan on janelas  (cost=0.15..101.02 rows=347 width=48) (actual time=0.705..1.058 rows=1 loops=1)
                                 Filter: ((janelas.fim - janelas.inicio) < '00:01:00'::interval)
                                 Rows Removed by Filter: 95
                                 Buffers: shared read=2 dirtied=1
                                 ->  WindowAgg  (cost=0.15..84.55 rows=1040 width=32) (actual time=0.123..1.044 rows=96 loops=1)
                                       Buffers: shared read=2 dirtied=1
                                       ->  Index Only Scan using ix_lances_arrematante_lote_data on lances  (cost=0.15..63.75 rows=1040 width=24) (actual time=0.089..0.141 rows=96 loops=1)
                                             Heap Fetches: 96
                                             Buffers: shared read=2 dirtied=1
               ->  Hash  (cost=11.10..11.10 rows=110 width=326) (actual time=0.072..0.072 rows=20 loops=1)
                     Buckets: 1024  Batches: 1  Memory Usage: 10kB
                     Buffers: shared read=1 dirtied=1
                     ->  Seq Scan on lotes l  (cost=0.00..11.10 rows=110 width=326) (actual time=0.054..0.057 rows=20 loops=1)
                           Buffers: shared read=1 dirtied=1
         ->  Hash  (cost=11.20..11.20 rows=120 width=266) (actual time=0.051..0.051 rows=12 loops=1)
               Buckets: 1024  Batches: 1  Memory Usage: 9kB
               Buffers: shared read=1 dirtied=1
               ->  Seq Scan on arrematantes a  (cost=0.00..11.20 rows=120 width=266) (actual time=0.033..0.035 rows=12 loops=1)
                     Buffers: shared read=1 dirtied=1
 Planning:
   Buffers: shared hit=258 read=29
 Planning Time: 4.135 ms
 Execution Time: 2.083 ms
(40 rows)
```

- `Index Only Scan` em `ix_lances_arrematante_lote_data`: já entrega a ordem da janela, e o filtro de 1 min deixa 1 de 96.
- Sem estatísticas (estima 1.040 lances, são 96) e sem `VACUUM`: `Heap Fetches: 96` mostra que a tabela foi lida.
- Após `VACUUM ANALYZE`, os 96 lances de uma página viram `Seq Scan` + `Sort`; com volume, usa o índice (tabela abaixo).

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

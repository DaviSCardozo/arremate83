-- Arremate 83: seis consultas de negócio.
-- Rodar no bash:    docker compose exec -T db psql -U leilao -d arremate83 < consultas.sql
-- No PowerShell:    Get-Content consultas.sql -Raw | docker compose exec -T db psql -U leilao -d arremate83
-- A view lotes_resumo calcula situação, maior lance, líder e quantidade de lances.

-- 1. Lotes abertos, do encerramento mais próximo ao mais distante.
-- Lote sem lance aparece com o maior lance vazio: o valor inicial não é um lance.
SELECT titulo, maior_lance, quantidade_lances,
       date_trunc('second', encerramento - now()) AS tempo_restante
FROM lotes_resumo
WHERE situacao = 'ABERTO'
ORDER BY encerramento, id;

-- 2. Os 5 arrematantes com maior total arrematado em lotes encerrados.
-- Arrematou quem deu o maior lance. Empate no total: quem levou mais lotes, depois o nome.
SELECT a.nome, sum(r.maior_lance) AS total_arrematado, count(*) AS lotes_arrematados
FROM lotes_resumo r
JOIN arrematantes a ON a.id = r.lider_id
WHERE r.situacao = 'ARREMATADO'
GROUP BY a.id, a.nome
ORDER BY total_arrematado DESC, lotes_arrematados DESC, a.nome, a.id
LIMIT 5;

-- 3. Lotes encerrados sem nenhum lance, do encerramento mais recente ao mais antigo.
SELECT titulo, tipo, valor_inicial,
       (encerramento AT TIME ZONE 'America/Sao_Paulo')::timestamp(0) AS encerrou_em
FROM lotes_resumo
WHERE situacao = 'SEM_ARREMATANTE'
ORDER BY encerramento DESC, id;

-- 4. Ágio dos encerrados com vencedor: quanto o valor final passou do inicial, em %.
SELECT titulo, valor_inicial, maior_lance AS valor_final,
       round((maior_lance - valor_inicial) / valor_inicial * 100, 2) AS agio_percentual
FROM lotes_resumo
WHERE situacao = 'ARREMATADO'
ORDER BY agio_percentual DESC, titulo;

-- 5. Suspeitos: a mesma pessoa com 5 ou mais lances no mesmo lote em menos de 1 minuto.
-- Janela deslizante: compara cada lance com o 4º anterior da mesma pessoa no lote, então
-- pega a rajada que atravessa a virada do minuto. Exatamente 60 segundos não conta.
-- Uma linha por pessoa e lote, com os 5 lances mais rápidos dela.
WITH janelas AS (
    SELECT lote_id, arrematante_id, data_hora AS fim,
           lag(data_hora, 4) OVER (PARTITION BY arrematante_id, lote_id ORDER BY data_hora) AS inicio
    FROM lances
),
mais_rapidas AS (
    SELECT DISTINCT ON (arrematante_id, lote_id) *
    FROM janelas
    WHERE fim - inicio < interval '1 minute'
    ORDER BY arrematante_id, lote_id, fim - inicio, fim
)
SELECT l.titulo, a.nome,
       (j.inicio AT TIME ZONE 'America/Sao_Paulo')::timestamp(0) AS primeiro_lance,
       (j.fim AT TIME ZONE 'America/Sao_Paulo')::timestamp(0) AS ultimo_lance,
       j.fim - j.inicio AS cinco_lances_em
FROM mais_rapidas j
JOIN lotes l ON l.id = j.lote_id
JOIN arrematantes a ON a.id = j.arrematante_id
ORDER BY primeiro_lance;

-- 6. Valor médio arrematado por tipo e mês do encerramento, no horário de São Paulo.
-- Média dos valores finais. Encerrado sem lance não entra (não foi arrematado).
SELECT to_char(encerramento AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') AS mes, tipo,
       round(avg(maior_lance), 2) AS valor_medio, count(*) AS lotes
FROM lotes_resumo
WHERE situacao = 'ARREMATADO'
GROUP BY mes, tipo
ORDER BY mes, tipo;

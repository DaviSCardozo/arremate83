-- Arremate 83: estrutura do banco (PostgreSQL 16)
-- Executado automaticamente pelo container na primeira subida do banco.

-- ---------------------------------------------------------------------------
-- Arrematantes: quem dá lances
-- ---------------------------------------------------------------------------
CREATE TABLE arrematantes (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome       VARCHAR(120) NOT NULL,
    email      VARCHAR(160) NOT NULL,
    -- Sem pontuação: CPF (11 dígitos) ou CNPJ (14 posições, aceita o formato alfanumérico).
    documento  VARCHAR(14)  NOT NULL,

    CONSTRAINT ck_arrematantes_nome      CHECK (btrim(nome) <> ''),
    CONSTRAINT ck_arrematantes_email     CHECK (email LIKE '%_@_%'),
    CONSTRAINT ck_arrematantes_documento CHECK (documento ~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$'),
    CONSTRAINT uq_arrematantes_documento UNIQUE (documento)
);

-- Impede o mesmo e-mail com maiúsculas e minúsculas diferentes.
CREATE UNIQUE INDEX uq_arrematantes_email ON arrematantes (lower(email));

-- ---------------------------------------------------------------------------
-- Lotes: o que está sendo leiloado
-- ---------------------------------------------------------------------------
CREATE TABLE lotes (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo                  VARCHAR(10)    NOT NULL,
    titulo                VARCHAR(150)   NOT NULL,
    descricao             TEXT           NOT NULL DEFAULT '',
    -- Nome do arquivo da foto em web/public/lotes. Sem foto, o front mostra um desenho.
    imagem                VARCHAR(100),
    valor_inicial         NUMERIC(14, 2) NOT NULL,
    incremento_minimo     NUMERIC(14, 2) NOT NULL,
    abertura              TIMESTAMPTZ    NOT NULL,
    -- Muda quando um lance nos últimos 2 minutos prorroga o lote.
    encerramento          TIMESTAMPTZ    NOT NULL,
    -- Nunca muda. A diferença entre os dois mostra que houve prorrogação.
    encerramento_original TIMESTAMPTZ    NOT NULL,

    CONSTRAINT ck_lotes_tipo              CHECK (tipo IN ('VEICULO', 'IMOVEL')),
    CONSTRAINT ck_lotes_titulo            CHECK (btrim(titulo) <> ''),
    CONSTRAINT ck_lotes_valor_inicial     CHECK (valor_inicial > 0),
    CONSTRAINT ck_lotes_incremento_minimo CHECK (incremento_minimo > 0),
    CONSTRAINT ck_lotes_periodo           CHECK (encerramento_original > abertura),
    CONSTRAINT ck_lotes_prorrogacao       CHECK (encerramento >= encerramento_original)
);

-- ---------------------------------------------------------------------------
-- Lances: histórico imutável das ofertas
-- ---------------------------------------------------------------------------
CREATE TABLE lances (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    lote_id        BIGINT         NOT NULL REFERENCES lotes (id),
    arrematante_id BIGINT         NOT NULL REFERENCES arrematantes (id),
    valor          NUMERIC(14, 2) NOT NULL,
    -- clock_timestamp() é a hora real. now() seria a hora em que a transação começou.
    data_hora      TIMESTAMPTZ    NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT ck_lances_valor      CHECK (valor > 0),
    -- Segunda proteção contra lances simultâneos iguais. O índice criado por esta
    -- restrição também é usado para achar o maior lance do lote.
    CONSTRAINT uq_lances_lote_valor UNIQUE (lote_id, valor)
);

-- Histórico do lote, do mais recente ao mais antigo.
CREATE INDEX ix_lances_lote_data ON lances (lote_id, data_hora DESC);

-- Lances de um arrematante em cada lote, por hora: atende a chave estrangeira e a
-- busca por arrematantes suspeitos sem precisar ordenar a tabela.
CREATE INDEX ix_lances_arrematante_lote_data ON lances (arrematante_id, lote_id, data_hora);

-- Um lance registrado não pode ser alterado nem apagado.
CREATE FUNCTION impedir_alteracao_de_lance() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Lances não podem ser alterados nem apagados.';
END;
$$;

CREATE TRIGGER tg_lances_imutaveis
BEFORE UPDATE OR DELETE ON lances
FOR EACH ROW EXECUTE FUNCTION impedir_alteracao_de_lance();

-- ---------------------------------------------------------------------------
-- Situação do lote: calculada, nunca gravada
-- ---------------------------------------------------------------------------
-- A situação depende do relógio. Gravada em coluna, ficaria errada até que
-- alguma rotina a atualizasse. Calculada aqui, está sempre correta.
CREATE VIEW lotes_resumo AS
SELECT l.*,
       maior.valor          AS maior_lance,
       maior.arrematante_id AS lider_id,
       total.quantidade     AS quantidade_lances,
       CASE
           WHEN now() < l.abertura      THEN 'AGENDADO'
           WHEN now() < l.encerramento  THEN 'ABERTO'
           WHEN maior.valor IS NOT NULL THEN 'ARREMATADO'
           ELSE 'SEM_ARREMATANTE'
       END AS situacao
FROM lotes l
LEFT JOIN LATERAL (
    SELECT valor, arrematante_id
    FROM lances
    WHERE lote_id = l.id
    ORDER BY valor DESC
    LIMIT 1
) maior ON TRUE
CROSS JOIN LATERAL (
    SELECT count(*) AS quantidade
    FROM lances
    WHERE lote_id = l.id
) total;

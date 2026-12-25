-- Carga fictícia do Arremate 83. Nomes, lotes e valores são inventados.
-- Os CPFs têm dígito verificador errado de propósito, para não coincidir com o de ninguém.
-- Uma transação só: now() é o mesmo no arquivo inteiro e as datas ficam coerentes entre si.
BEGIN;

INSERT INTO arrematantes (nome, email, documento) VALUES
    ('Marina Alencar',   'marina.alencar@example.com',   '11122200111'),
    ('Caio Furtado',     'caio.furtado@example.com',     '11122203803'),
    ('Helena Prado',     'helena.prado@example.com',     '11122207558'),
    ('Otávio Lemos',     'otavio.lemos@example.com',     '11122211237'),
    ('Bianca Torres',    'bianca.torres@example.com',    '11122214929'),
    ('Rodrigo Sales',    'rodrigo.sales@example.com',    '11122218673'),
    ('Larissa Monteiro', 'larissa.monteiro@example.com', '11122222352'),
    ('Fábio Queiroz',    'fabio.queiroz@example.com',    '11122226005'),
    ('Júlia Barreto',    'julia.barreto@example.com',    '11122229799'),
    ('Diego Amaral',     'diego.amaral@example.com',     '11122233478'),
    ('Patrícia Nunes',   'patricia.nunes@example.com',   '11122237112'),
    ('Vinícius Rocha',   'vinicius.rocha@example.com',   '11122240849');

-- ---------------------------------------------------------------------------
-- Lotes. "abre" e "fecha" são a distância até agora (negativa = já passou).
-- "hoje" é quanto falta para a meia-noite em São Paulo.
-- ---------------------------------------------------------------------------
WITH relogio AS (
    SELECT (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') + interval '1 day')
           AT TIME ZONE 'America/Sao_Paulo' - now() AS hoje
)
INSERT INTO lotes (tipo, titulo, descricao, valor_inicial, incremento_minimo,
                   abertura, encerramento, encerramento_original)
SELECT v.tipo, v.titulo, v.descricao, v.valor_inicial, v.incremento,
       now() + v.abre, now() + v.fecha + v.prorrogado, now() + v.fecha
FROM relogio, LATERAL (VALUES
    -- Abertos
    ('VEICULO', 'Hatch 1.0 2019 prata',
     'Funciona. Pintura com riscos na lateral direita. Sem estepe e sem manual.',
     30000, 500, interval '-1 day', interval '90 days', interval '0'),
    ('VEICULO', 'Sedan 2.0 2018 preto',
     'Motor e câmbio funcionando. Para-choque traseiro trincado. Falta a chave reserva.',
     42000, 500, '-3 days', '10 minutes', '0'),
    ('IMOVEL', 'Apartamento 58 m² na Vila Mariana',
     'Dois quartos, uma vaga. Desocupado. Precisa de pintura e revisão elétrica.',
     210000, 2000, '-7 days', GREATEST(interval '15 minutes', LEAST(interval '3 hours', hoje - interval '1 minute')), '0'),
    ('VEICULO', 'Picape diesel cabine dupla 2017',
     'Em funcionamento. Pneus gastos e caçamba amassada. Sem capota e sem macaco.',
     85000, 1000, '-5 days', GREATEST(interval '20 minutes', LEAST(interval '6 hours', hoje - interval '1 second')), '0'),
    ('IMOVEL', 'Casa térrea de 3 quartos em Campinas',
     'Ocupada pelo antigo proprietário. Desocupação por conta do arrematante. Quintal nos fundos.',
     320000, 5000, '-6 days', '2 days', '0'),
    ('VEICULO', 'Hatch 1.0 2008 vermelho',
     'Funciona. Para-choque dianteiro quebrado. Sem retrovisor direito.',
     12000, 200, '-3 days', '5 days', '0'),
    ('VEICULO', 'Furgão utilitário 2016 branco',
     'Motor com vazamento de óleo. Sem o banco do passageiro e sem som.',
     38000, 500, '-3 days', '4 days', '0'),
    ('IMOVEL', 'Sala comercial 40 m² no Centro',
     'Desocupada. Piso e forro em bom estado. Condomínio sem débitos informados.',
     150000, 2000, '-2 days', '90 days', '0'),
    -- Agendados
    ('IMOVEL', 'Terreno 300 m² em Sorocaba',
     'Desocupado, plano, em loteamento com asfalto. Sem construção.',
     95000, 2000, '2 days', '9 days', '0'),
    ('VEICULO', 'SUV compacto automático 2020 cinza',
     'Em funcionamento. Vidro do porta-malas trocado. Sem tampão do porta-malas.',
     68000, 1000, '5 days', '12 days', '0'),
    -- Encerrados sem lance
    ('IMOVEL', 'Galpão industrial 500 m² em Guarulhos',
     'Ocupado por terceiros. Telhado com infiltração.',
     900000, 10000, '-27 days', '-20 days', '0'),
    ('VEICULO', 'Caminhão leve 2012 azul',
     'Não liga. Sem bateria e sem tacógrafo. Cabine com ferrugem.',
     55000, 1000, '-67 days', '-60 days', '0'),
    -- Encerrados com vencedor
    ('VEICULO', 'Sedan 1.6 2019 branco',
     'Funciona. Pequenas avarias na porta traseira. Acompanha manual.',
     45000, 1000, '-10 days', '-3 days', '0'),
    ('IMOVEL', 'Apartamento 92 m² em Santos',
     'Três quartos, duas vagas. Desocupado. Cozinha sem armários.',
     380000, 5000, interval '-1 month -7 days', interval '-1 month', '0'),
    ('VEICULO', 'Hatch turbo 2018 vermelho',
     'Em funcionamento. Rodas não originais. Sem estepe.',
     55000, 1000, interval '-1 month -9 days', interval '-1 month -2 days', '0'),
    ('IMOVEL', 'Casa 70 m² em Ribeirão Preto',
     'Dois quartos. Ocupada por locatário. Muro lateral precisa de reparo.',
     220000, 5000, interval '-2 months -7 days', interval '-2 months', '0'),
    ('VEICULO', 'Picape leve 1.4 2020 prata',
     'Funciona. Caçamba riscada. Falta o protetor de cárter.',
     40000, 1000, interval '-3 months -7 days', interval '-3 months', '0'),
    ('IMOVEL', 'Kitnet 28 m² em São Carlos',
     'Próxima à universidade. Desocupada. Sem chuveiro e sem luminárias.',
     80000, 2000, interval '-3 months -12 days', interval '-3 months -5 days', '0'),
    -- Prorrogado: lance nos 2 minutos finais, encerramento 2 minutos depois do original
    ('VEICULO', 'Van 16 lugares 2015',
     'Funciona. Dois bancos rasgados. Sem ar-condicionado e sem triângulo.',
     50000, 1000, '-17 days', '-10 days', '2 minutes'),
    ('VEICULO', 'Sedan 1.0 2004 preto',
     'Liga com dificuldade. Escapamento amassado. Sem estepe.',
     7000, 200, interval '-2 months -7 days', interval '-2 months -1 day', '0')
) AS v (tipo, titulo, descricao, valor_inicial, incremento, abre, fecha, prorrogado);

-- Fotos ilustrativas, por tipo e cor: lotes parecidos repetem a foto.
UPDATE lotes SET imagem = f.nome || '.webp'
FROM (VALUES
    ('Hatch%prata',     'hatch-prata'),
    ('Hatch%vermelho',  'hatch-vermelho'),
    ('Sedan%preto',     'sedan-preto'),
    ('Sedan%branco',    'sedan-branco'),
    ('Picape diesel%',  'picape-cinza'), -- o título não diz a cor
    ('Picape%prata',    'picape-prata'),
    ('Furgão%branco',   'furgao-branco'),
    ('SUV%cinza',       'suv-cinza'),
    ('Caminhão%azul',   'caminhao-azul'),
    ('Apartamento%',    'apartamento'),
    ('Casa%',           'casa'),
    ('Sala comercial%', 'sala-comercial'),
    ('Galpão%',         'galpao'),
    ('Terreno%',        'terreno'),
    ('Van%',            'furgao-branco'),
    ('Kitnet%',         'apartamento')
) AS f (titulo, nome)
WHERE lotes.titulo LIKE f.titulo;

-- ---------------------------------------------------------------------------
-- Lances: lote (título), arrematante (documento), valor e há quanto tempo foi dado.
-- LEFT JOIN de propósito: título ou documento errado vira NULL e a carga falha.
-- ---------------------------------------------------------------------------
INSERT INTO lances (lote_id, arrematante_id, valor, data_hora)
SELECT l.id, a.id, v.valor, now() - v.antes
FROM (VALUES
    ('Sedan 2.0 2018 preto', '11122200111', 42000, interval '2 days'),
    ('Sedan 2.0 2018 preto', '11122203803', 42500, '40 hours'),
    ('Sedan 2.0 2018 preto', '11122207558', 43000, '30 hours'),
    ('Sedan 2.0 2018 preto', '11122200111', 44000, '22 hours'),
    ('Sedan 2.0 2018 preto', '11122211237', 44500, '10 hours'),
    ('Sedan 2.0 2018 preto', '11122203803', 45000, '5 hours'),
    ('Sedan 2.0 2018 preto', '11122207558', 46000, '2 hours'),
    ('Sedan 2.0 2018 preto', '11122211237', 46500, '20 minutes'),

    ('Apartamento 58 m² na Vila Mariana', '11122214929', 210000, '6 days'),
    ('Apartamento 58 m² na Vila Mariana', '11122218673', 214000, '5 days'),
    ('Apartamento 58 m² na Vila Mariana', '11122222352', 216000, '4 days'),
    ('Apartamento 58 m² na Vila Mariana', '11122214929', 220000, '3 days'),
    ('Apartamento 58 m² na Vila Mariana', '11122237112', 224000, '2 days'),
    ('Apartamento 58 m² na Vila Mariana', '11122218673', 228000, '1 day'),
    ('Apartamento 58 m² na Vila Mariana', '11122222352', 232000, '3 hours'),

    ('Picape diesel cabine dupla 2017', '11122240849', 85000, '4 days'),
    ('Picape diesel cabine dupla 2017', '11122237112', 86000, '3 days'),
    ('Picape diesel cabine dupla 2017', '11122200111', 88000, '2 days'),
    ('Picape diesel cabine dupla 2017', '11122240849', 89000, '1 day'),
    ('Picape diesel cabine dupla 2017', '11122203803', 90000, '8 hours'),
    ('Picape diesel cabine dupla 2017', '11122237112', 92000, '1 hour'),

    ('Casa térrea de 3 quartos em Campinas', '11122207558', 320000, '5 days'),
    ('Casa térrea de 3 quartos em Campinas', '11122211237', 325000, '4 days'),
    ('Casa térrea de 3 quartos em Campinas', '11122214929', 330000, '3 days'),
    ('Casa térrea de 3 quartos em Campinas', '11122207558', 340000, '2 days'),
    ('Casa térrea de 3 quartos em Campinas', '11122218673', 345000, '1 day'),
    ('Casa térrea de 3 quartos em Campinas', '11122211237', 350000, '6 hours'),

    -- Suspeito: 5 lances da mesma pessoa (11122226005) em 50 segundos, com outra no meio.
    ('Hatch 1.0 2008 vermelho', '11122240849', 12000, '2 days'),
    ('Hatch 1.0 2008 vermelho', '11122226005', 12200, '26 hours 50 seconds'),
    ('Hatch 1.0 2008 vermelho', '11122229799', 12400, '26 hours 44 seconds'),
    ('Hatch 1.0 2008 vermelho', '11122226005', 12600, '26 hours 38 seconds'),
    ('Hatch 1.0 2008 vermelho', '11122229799', 12800, '26 hours 32 seconds'),
    ('Hatch 1.0 2008 vermelho', '11122226005', 13000, '26 hours 26 seconds'),
    ('Hatch 1.0 2008 vermelho', '11122229799', 13200, '26 hours 20 seconds'),
    ('Hatch 1.0 2008 vermelho', '11122226005', 13400, '26 hours 14 seconds'),
    ('Hatch 1.0 2008 vermelho', '11122229799', 13600, '26 hours 8 seconds'),
    ('Hatch 1.0 2008 vermelho', '11122226005', 13800, '26 hours'),

    -- Quase suspeito: 5 lances da mesma pessoa (11122233478) em 65 segundos. Não pode aparecer.
    ('Furgão utilitário 2016 branco', '11122233478', 38000, '30 hours 65 seconds'),
    ('Furgão utilitário 2016 branco', '11122237112', 38500, '30 hours 57 seconds'),
    ('Furgão utilitário 2016 branco', '11122233478', 39000, '30 hours 49 seconds'),
    ('Furgão utilitário 2016 branco', '11122240849', 39500, '30 hours 41 seconds'),
    ('Furgão utilitário 2016 branco', '11122233478', 40000, '30 hours 32 seconds'),
    ('Furgão utilitário 2016 branco', '11122237112', 40500, '30 hours 24 seconds'),
    ('Furgão utilitário 2016 branco', '11122233478', 41000, '30 hours 16 seconds'),
    ('Furgão utilitário 2016 branco', '11122240849', 41500, '30 hours 8 seconds'),
    ('Furgão utilitário 2016 branco', '11122233478', 42000, '30 hours'),

    ('Sala comercial 40 m² no Centro', '11122222352', 150000, '40 hours'),
    ('Sala comercial 40 m² no Centro', '11122200111', 152000, '30 hours'),
    ('Sala comercial 40 m² no Centro', '11122229799', 156000, '15 hours'),
    ('Sala comercial 40 m² no Centro', '11122222352', 158000, '4 hours'),

    ('Sedan 1.6 2019 branco', '11122218673', 45000, '9 days'),
    ('Sedan 1.6 2019 branco', '11122214929', 47000, '8 days'),
    ('Sedan 1.6 2019 branco', '11122233478', 50000, '7 days'),
    ('Sedan 1.6 2019 branco', '11122214929', 52000, '6 days'),
    ('Sedan 1.6 2019 branco', '11122218673', 55000, '5 days'),
    ('Sedan 1.6 2019 branco', '11122233478', 58000, '4 days'),
    ('Sedan 1.6 2019 branco', '11122214929', 61000, '3 days 2 hours'),

    ('Apartamento 92 m² em Santos', '11122200111', 380000, interval '1 month 6 days'),
    ('Apartamento 92 m² em Santos', '11122203803', 390000, interval '1 month 5 days'),
    ('Apartamento 92 m² em Santos', '11122207558', 400000, interval '1 month 4 days'),
    ('Apartamento 92 m² em Santos', '11122200111', 415000, interval '1 month 3 days'),
    ('Apartamento 92 m² em Santos', '11122203803', 425000, interval '1 month 2 days'),
    ('Apartamento 92 m² em Santos', '11122207558', 435000, interval '1 month 1 day'),
    ('Apartamento 92 m² em Santos', '11122200111', 450000, interval '1 month 1 hour'),

    ('Hatch turbo 2018 vermelho', '11122229799', 55000, interval '1 month 8 days'),
    ('Hatch turbo 2018 vermelho', '11122211237', 58000, interval '1 month 7 days'),
    ('Hatch turbo 2018 vermelho', '11122237112', 61000, interval '1 month 6 days'),
    ('Hatch turbo 2018 vermelho', '11122211237', 64000, interval '1 month 5 days'),
    ('Hatch turbo 2018 vermelho', '11122229799', 68000, interval '1 month 4 days'),
    ('Hatch turbo 2018 vermelho', '11122211237', 71000, interval '1 month 3 days'),

    ('Casa 70 m² em Ribeirão Preto', '11122203803', 220000, interval '2 months 6 days'),
    ('Casa 70 m² em Ribeirão Preto', '11122222352', 230000, interval '2 months 5 days'),
    ('Casa 70 m² em Ribeirão Preto', '11122203803', 235000, interval '2 months 4 days'),
    ('Casa 70 m² em Ribeirão Preto', '11122240849', 245000, interval '2 months 3 days'),
    ('Casa 70 m² em Ribeirão Preto', '11122222352', 250000, interval '2 months 2 days'),
    ('Casa 70 m² em Ribeirão Preto', '11122203803', 260000, interval '2 months 1 day'),

    ('Picape leve 1.4 2020 prata', '11122226005', 40000, interval '3 months 6 days'),
    ('Picape leve 1.4 2020 prata', '11122218673', 43000, interval '3 months 5 days'),
    ('Picape leve 1.4 2020 prata', '11122226005', 45000, interval '3 months 4 days'),
    ('Picape leve 1.4 2020 prata', '11122229799', 48000, interval '3 months 3 days'),
    ('Picape leve 1.4 2020 prata', '11122218673', 52000, interval '3 months 2 days'),

    ('Kitnet 28 m² em São Carlos', '11122233478', 80000, interval '3 months 11 days'),
    ('Kitnet 28 m² em São Carlos', '11122207558', 84000, interval '3 months 10 days'),
    ('Kitnet 28 m² em São Carlos', '11122237112', 88000, interval '3 months 9 days'),
    ('Kitnet 28 m² em São Carlos', '11122233478', 92000, interval '3 months 8 days'),
    ('Kitnet 28 m² em São Carlos', '11122207558', 98000, interval '3 months 7 days'),

    ('Van 16 lugares 2015', '11122240849', 50000, '16 days'),
    ('Van 16 lugares 2015', '11122222352', 51000, '14 days'),
    ('Van 16 lugares 2015', '11122240849', 53000, '12 days'),
    ('Van 16 lugares 2015', '11122222352', 54000, '11 days'),
    ('Van 16 lugares 2015', '11122240849', 56000, '10 days 1 hour'),
    ('Van 16 lugares 2015', '11122222352', 58000, '10 days 30 seconds'),

    ('Sedan 1.0 2004 preto', '11122229799', 7000, interval '2 months 6 days'),
    ('Sedan 1.0 2004 preto', '11122218673', 7600, interval '2 months 5 days'),
    ('Sedan 1.0 2004 preto', '11122237112', 8200, interval '2 months 4 days'),
    ('Sedan 1.0 2004 preto', '11122218673', 9000, interval '2 months 3 days')
) AS v (titulo, documento, valor, antes)
LEFT JOIN lotes l ON l.titulo = v.titulo
LEFT JOIN arrematantes a ON a.documento = v.documento
ORDER BY v.antes DESC;

-- ---------------------------------------------------------------------------
-- Confere a carga pelas regras: prazo, valor inicial, incremento e líder.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    violacoes BIGINT;
BEGIN
    WITH em_ordem AS (
        SELECT lances.*,
               lag(valor)          OVER anterior AS valor_anterior,
               lag(arrematante_id) OVER anterior AS lider_anterior
        FROM lances
        WINDOW anterior AS (PARTITION BY lote_id ORDER BY data_hora, id)
    )
    SELECT count(*) INTO violacoes
    FROM em_ordem x
    JOIN lotes l ON l.id = x.lote_id
    WHERE x.data_hora < l.abertura
       OR x.data_hora >= l.encerramento
       OR x.data_hora > now()
       OR (x.valor_anterior IS NULL AND x.valor < l.valor_inicial)
       OR x.valor < x.valor_anterior + l.incremento_minimo
       OR x.arrematante_id = x.lider_anterior;

    IF violacoes > 0 THEN
        RAISE EXCEPTION 'Carga inválida: % lance(s) violam as regras.', violacoes;
    END IF;
END $$;

COMMIT;

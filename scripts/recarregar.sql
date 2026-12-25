-- Apaga todos os dados e reinicia os ids. Depois rode db/02_carga.sql.
-- O TRUNCATE não dispara o gatilho que impede apagar lances (ele só vale para UPDATE e DELETE).
TRUNCATE TABLE lances, lotes, arrematantes RESTART IDENTITY;

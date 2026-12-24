-- A agenda da loja: é ela que manda. O aplicativo da dona (agenda.html) lê e altera; o Google recebe uma cópia.
CREATE TABLE IF NOT EXISTS itens (
  id TEXT PRIMARY KEY,
  dia TEXT NOT NULL,
  hora TEXT NOT NULL,               -- '' = dia inteiro (só para "fechado")
  fim TEXT NOT NULL DEFAULT '',     -- previsão de término, se a loja souber
  taxi INTEGER NOT NULL DEFAULT 0,
  tipo TEXT NOT NULL,               -- banho, tosa, unha, fechado
  estado TEXT NOT NULL,             -- pedido (a confirmar), confirmado, cancelado
  pet TEXT, tutor TEXT, tel TEXT, texto TEXT,
  entrada INTEGER NOT NULL DEFAULT 0, -- centavos já pagos por Pix
  codigo TEXT,
  sinal_id TEXT,
  segura INTEGER NOT NULL DEFAULT 0,-- 1 = a loja propôs este horário: a vaga espera a resposta do cliente
  no_bp INTEGER NOT NULL DEFAULT 0, -- já passado para o Bem Prático
  google INTEGER NOT NULL DEFAULT 0,-- 1 = a cópia no Google está em dia
  criado_em INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS itens_dia ON itens (dia, hora);
CREATE INDEX IF NOT EXISTS itens_sinal ON itens (sinal_id);

CREATE TABLE IF NOT EXISTS sinais (
  id TEXT PRIMARY KEY,              -- sorteado no celular do cliente; só ele conhece
  codigo TEXT NOT NULL UNIQUE,      -- FA-XXXXX, aparece no Mercado Pago e na agenda
  dia TEXT NOT NULL,
  hora TEXT NOT NULL,
  centavos INTEGER NOT NULL,
  mp_id TEXT UNIQUE,
  copia TEXT,
  situacao TEXT NOT NULL DEFAULT 'aguardando', -- aguardando, pago, expirado, devolvido, contestado
  expira_em INTEGER NOT NULL,
  ficha TEXT,                       -- respostas do cliente; apagada quando vira item da agenda ou vence
  conferido_em INTEGER NOT NULL DEFAULT 0,
  criado_em INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS vagas (  -- vagas seguradas enquanto o Pix não é pago
  sinal_id TEXT NOT NULL,
  dia TEXT NOT NULL,
  hora TEXT NOT NULL,
  tosa INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS vagas_dia ON vagas (dia, hora);
CREATE INDEX IF NOT EXISTS vagas_sinal ON vagas (sinal_id);

-- Tudo o que ocupa horário, num lugar só. `ate` = até quando vale.
CREATE VIEW IF NOT EXISTS ocupacao AS
  SELECT v.dia, v.hora, 1 AS caes, v.tosa AS tosas, s.expira_em AS ate
    FROM vagas v JOIN sinais s ON s.id = v.sinal_id WHERE s.situacao = 'aguardando'
  UNION ALL
  -- a dona pode marcar em qualquer minuto; aqui 14:15 conta como 14:00
  SELECT dia, CASE WHEN hora='' THEN '' WHEN substr(hora,4,2)<'30' THEN substr(hora,1,3)||'00' ELSE substr(hora,1,3)||'30' END, CASE tipo WHEN 'fechado' THEN 99 ELSE 1 END, tipo = 'tosa', 9000000000000000
    FROM itens WHERE (estado = 'confirmado' OR (estado = 'pedido' AND segura = 1)) AND tipo <> 'unha';

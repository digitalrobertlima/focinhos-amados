CREATE TABLE IF NOT EXISTS sinais (
  id TEXT PRIMARY KEY,              -- sorteado no celular do cliente; só ele conhece
  codigo TEXT NOT NULL UNIQUE,      -- FA-XXXXX, aparece no Mercado Pago e no WhatsApp
  dia TEXT NOT NULL,
  hora TEXT NOT NULL,
  centavos INTEGER NOT NULL,
  mp_id TEXT UNIQUE,
  copia TEXT,
  situacao TEXT NOT NULL DEFAULT 'aguardando', -- aguardando, pago, expirado, devolvido, contestado
  expira_em INTEGER NOT NULL,
  ficha TEXT,                       -- pets, tutor, telefone e respostas; apagada assim que vai para a agenda
  agendado_em INTEGER,              -- quando virou evento na agenda da loja
  conferido_em INTEGER NOT NULL DEFAULT 0,
  criado_em INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS vagas (
  sinal_id TEXT NOT NULL,
  dia TEXT NOT NULL,
  hora TEXT NOT NULL,
  tosa INTEGER NOT NULL DEFAULT 0
);
-- Pedidos sem entrada vão direto para a agenda; aqui fica só a hora, para frear abuso.
CREATE TABLE IF NOT EXISTS pedidos (id TEXT PRIMARY KEY, criado_em INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS vagas_dia ON vagas (dia, hora);
CREATE INDEX IF NOT EXISTS vagas_sinal ON vagas (sinal_id);

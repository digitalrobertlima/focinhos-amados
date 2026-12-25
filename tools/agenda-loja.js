#!/usr/bin/env node
/* Liga ou desliga, no site, os pedidos direto na agenda da loja.
   node tools/agenda-loja.js ligar CODIGO-PUBLICO            (o aplicativo mostra em "Ajustes e segurança")
   node tools/agenda-loja.js pix celular "31 99999-9999" "NOME DE QUEM RECEBE" 35
   node tools/agenda-loja.js servidores wss://a wss://b wss://c
   node tools/agenda-loja.js desligar */
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const raiz = process.env.RAIZ ? path.resolve(process.env.RAIZ) : path.resolve(__dirname, '..');
const arq = (n) => path.join(raiz, n); const sair = (m) => { console.error(m); process.exit(1); };
const [acao, ...args] = process.argv.slice(2);
(async () => {
  const { chavePix } = await import('../assets/js/loja-nucleo.mjs');
  let texto = fs.readFileSync(arq('config.json'), 'utf8'); const c = JSON.parse(texto).agendaLoja;
  if (acao === 'ligar') {
    if (args[0]) c.chave = args[0].trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(c.chave)) sair('Informe o código público da loja (64 letras e números).');
    c.ativo = true; c.aviso = c.aviso || `https://ntfy.sh/focinhos-${crypto.randomBytes(8).toString('hex')}`;
  } else if (acao === 'desligar') c.ativo = false;
  else if (acao === 'pix') {
    const [tipo, chave, nome, valor] = args;
    if (!chavePix(chave, tipo)) sair('Chave Pix inválida para esse tipo. Tipos: celular, cpf, cnpj, email, aleatoria.');
    if (!nome) sair('Informe o nome de quem recebe, igual ao do banco.');
    c.pix = { chave, tipo, nome }; if (valor) c.entrada = Number(valor.replace(',', '.')); if (!(c.entrada >= 1)) sair('Valor inválido.');
  } else if (acao === 'servidores') { if (args.length < 3 || args.some((u) => !/^wss:\/\/[a-z0-9.-]+(:\d+)?(\/\S*)?$/.test(u))) sair('Informe pelo menos 3 endereços wss://'); c.relays = args; c.reservas = (c.reservas || []).filter((u) => !args.includes(u)); }
  else sair('Use: ligar CODIGO | desligar | pix TIPO CHAVE NOME [VALOR] | servidores wss://...');
  const bloco = texto.match(/ {2}"agendaLoja": \{[\s\S]*?\n {2}\},\n/)[0];
  texto = texto.replace(bloco, () => `  "agendaLoja": ${JSON.stringify(c, null, 2).replace(/\n/g, '\n  ')},\n`); JSON.parse(texto);
  fs.writeFileSync(arq('config.json'), texto);
  // O navegador só deixa cada página falar com os endereços liberados nela. A agenda da dona fica sempre liberada.
  for (const [pag, liberar] of [['agenda.html', [...c.relays, ...(c.reservas || [])]], ['agendar.html', c.ativo ? [...c.relays, ...(c.aviso ? [new URL(c.aviso).origin] : [])] : []], ['pix/index.html', c.ativo ? c.relays : []]]) {
    if (!fs.existsSync(arq(pag))) continue;
    let h = fs.readFileSync(arq(pag), 'utf8');
    h = h.replace(/connect-src 'self'[^;]*/, (x) => ["connect-src 'self'", ...liberar, ...x.split(' ').slice(2).filter((u) => !/^wss?:|ntfy\.sh/.test(u))].join(' '));
    fs.writeFileSync(arq(pag), h);
  }
  console.log(`${c.ativo ? 'LIGADA' : 'DESLIGADA'} · Pix ${c.pix.chave ? `de R$ ${c.entrada} para ${c.pix.nome}` : 'sem chave (só pedidos)'}\nAvisos no celular (aplicativo ntfy): ${c.aviso || 'criado ao ligar'}`);
})();

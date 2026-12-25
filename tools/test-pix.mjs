#!/usr/bin/env node
/* Testes do Pix pelo Mercado Pago: serviço e página /pix, com um Mercado Pago de mentira neste computador. Nenhum dinheiro e nenhuma chave real.
   Uso: npm run test:pix   (Node 22+; PUPPETEER_EXECUTABLE_PATH se o Chrome não estiver no padrão; FOTOS=pasta guarda as telas; SO="parte do nome" roda só esse teste) */
import crypto from 'node:crypto'; import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path';
import { execFileSync } from 'node:child_process'; import assert from 'node:assert/strict';
import { main } from '../servidor-pix/packages/pix/loja/index.js';

const raiz = path.resolve(import.meta.dirname, '..'); let falhas = 0; let total = 0;
const caso = async (nome, fn) => { if (process.env.SO && !nome.includes(process.env.SO)) return; total++; try { await fn(); console.log(`[OK] ${nome}`); } catch (e) { falhas++; console.error(`[FALHOU] ${nome}\n`, e); } };
const ENV = { PIX_LIGADO: 'sim', MP_ACCESS_TOKEN: 'chave-falsa', MP_WEBHOOK_SECRET: 'segredo-falso', PUBLIC_URL: 'https://loja.teste', ENTRADA_CENTAVOS: '3000', AVISO_URL: 'https://aviso.teste/x' };
const ambiente = (x = {}) => Object.assign(process.env, ENV, x);
ambiente();
const futuro = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const DADOS = { nome: 'Ana', tel: '31988887777', pet: 'Thor', dia: futuro(5), hora: '14:00' };

/* Mercado Pago de mentira */
const MP = { pagos: new Map(), n: 1000, fora: false, avisos: [], pedidos: 0 };
globalThis.fetch = async (url, o = {}) => {
  const json = (status, corpo) => new Response(JSON.stringify(corpo), { status });
  if (url === ENV.AVISO_URL) { MP.avisos.push(o.body); if (MP.avisoFora) throw new Error('fora'); return json(200, {}); }
  assert.ok(url.startsWith('https://api.mercadopago.com/v1/payments'), url); MP.pedidos++;
  if (MP.fora) throw new Error('fora do ar'); if (o.headers.Authorization !== 'Bearer chave-falsa') return json(401, {});
  if (o.method === 'POST') {
    const b = JSON.parse(o.body); assert.ok(o.headers['X-Idempotency-Key']); const id = ++MP.n;
    const p = { id, status: 'pending', ...b, point_of_interaction: { transaction_data: { qr_code: `00020126COPIA${id}` } } }; MP.pagos.set(String(id), p); return json(201, p);
  }
  const p = MP.pagos.get(url.split('/').pop()); return p ? json(200, p) : json(404, {});
};
const erroOriginal = console.error; const logOriginal = console.log;
const calado = async (fn) => { console.error = () => {}; console.log = () => {}; try { return await fn(); } finally { console.error = erroOriginal; console.log = logOriginal; } };
const chamar = async (corpo, extra = {}) => { const r = await calado(() => main({ http: { method: 'POST', path: '', headers: {}, queryString: '', body: JSON.stringify(corpo), ...extra } })); return { http: r.statusCode, ...JSON.parse(r.body) }; };
const avisar = (id, { segredo = ENV.MP_WEBHOOK_SECRET, idAssinado = id } = {}) => {
  const ts = Date.now(); const v1 = crypto.createHmac('sha256', segredo).update(`id:${idAssinado};request-id:r1;ts:${ts};`).digest('hex');
  return chamar({}, { path: '/aviso', queryString: `source_news=webhooks&data.id=${id}&type=payment`, headers: { 'X-Signature': `ts=${ts},v1=${v1}`, 'X-Request-Id': 'r1' } });
};

await caso('desligado: sem interruptor, chave, segredo ou site, não cobra e não chama o Mercado Pago', async () => {
  for (const x of [{ PIX_LIGADO: '' }, { PIX_LIGADO: '${PIX_LIGADO}' }, { MP_ACCESS_TOKEN: '' }, { MP_WEBHOOK_SECRET: '' }, { PUBLIC_URL: 'http://x' }, { ENTRADA_CENTAVOS: '30,5' }]) { ambiente(x); assert.equal((await chamar({ acao: 'cobrar', ...DADOS })).http, 503, JSON.stringify(x)); }
  assert.equal(MP.pedidos, 0); ambiente();
});
await caso('cobrança: o valor é o do servidor, mesmo que o site mande outro', async () => {
  const r = await chamar({ acao: 'cobrar', ...DADOS, centavos: 1, valor: 0.01, transaction_amount: 0.01 }); const p = MP.pagos.get(r.id);
  assert.equal(r.http, 200); assert.equal(r.centavos, 3000); assert.equal(p.transaction_amount, 30); assert.equal(p.external_reference, `focinhos-${r.codigo}-3000`);
  assert.equal(p.notification_url, 'https://loja.teste/api/pix/loja/aviso?source_news=webhooks'); assert.match(p.date_of_expiration, /-03:00$/);
  const min = (Date.parse(p.date_of_expiration) - Date.now()) / 60000; assert.ok(min > 34 && min < 36, `validade: ${min}`); assert.ok(!JSON.stringify(r).includes('chave-falsa'));
});
await caso('dados ruins não viram cobrança', async () => {
  const antes = MP.pedidos;
  for (const x of [{ nome: '' }, { nome: '<>' }, { pet: '' }, { tel: '123' }, { dia: '2020-01-01' }, { dia: '2027-02-31' }, { dia: futuro(400) }, { hora: '25:00' }, { hora: '' }]) assert.equal((await chamar({ acao: 'cobrar', ...DADOS, ...x })).http, 400, JSON.stringify(x));
  assert.equal((await chamar(null)).http, 400); assert.equal((await chamar({ acao: 'x' })).http, 400); assert.equal((await chamar({}, { method: 'GET' })).http, 405); assert.equal(MP.pedidos, antes);
});
await caso('estado: esperando, pago, vencido e devolvido; valor diferente nunca vira pago', async () => {
  const r = await chamar({ acao: 'cobrar', ...DADOS }); const p = MP.pagos.get(r.id); const ver = async () => (await chamar({ acao: 'estado', id: r.id, senha: r.senha })).estado;
  for (const [s, e] of [['pending', 'esperando'], ['approved', 'pago'], ['cancelled', 'vencido'], ['refunded', 'devolvido'], ['novidade', 'esperando']]) { p.status = s; assert.equal(await ver(), e, s); }
  p.status = 'approved'; p.transaction_amount = 0.3; assert.equal(await ver(), 'conferir'); p.transaction_amount = 30;
  process.env.ENTRADA_CENTAVOS = '4000'; assert.equal(await ver(), 'pago'); ambiente(); // mudar o preço não estraga um Pix em aberto
});
await caso('estado: sem a senha certa não responde; pagamento de outro projeto não aparece', async () => {
  const r = await chamar({ acao: 'cobrar', ...DADOS });
  assert.equal((await chamar({ acao: 'estado', id: r.id, senha: 'x' })).http, 403); assert.equal((await chamar({ acao: 'estado', id: r.id })).http, 403); assert.equal((await chamar({ acao: 'estado', id: '../x', senha: r.senha })).http, 403);
  MP.pagos.get(r.id).external_reference = 'aposta-123'; assert.equal((await chamar({ acao: 'estado', id: r.id, senha: r.senha })).http, 404);
});
await caso('aviso: só com assinatura válida, só avisa a loja se o Mercado Pago confirmar, sem dado do cliente', async () => {
  const r = await chamar({ acao: 'cobrar', ...DADOS }); MP.avisos = [];
  assert.equal((await avisar(r.id, { segredo: 'errado' })).http, 401); assert.equal((await avisar(r.id, { idAssinado: '999' })).http, 401); assert.equal((await chamar({}, { path: '/aviso', queryString: `data.id=${r.id}` })).http, 401);
  assert.equal((await avisar(r.id)).http, 200); assert.equal(MP.avisos.length, 0); // ainda não pagou
  MP.pagos.get(r.id).status = 'approved'; assert.equal((await avisar(r.id)).http, 200); assert.equal(MP.avisos.length, 1); assert.match(MP.avisos[0], /R\$ 30,00/); assert.ok(!/Ana|Thor|8888/.test(MP.avisos[0]));
  MP.avisoFora = true; assert.equal((await avisar(r.id)).http, 200); MP.avisoFora = false;
  assert.equal((await avisar('123456')).http, 200); // o teste do painel usa um número que não existe
});
await caso('Mercado Pago fora do ar: erro claro, e o aviso pede para tentar de novo', async () => {
  const r = await chamar({ acao: 'cobrar', ...DADOS }); MP.fora = true;
  assert.equal((await chamar({ acao: 'cobrar', ...DADOS })).http, 502); assert.equal((await chamar({ acao: 'estado', id: r.id, senha: r.senha })).http, 502); assert.equal((await avisar(r.id)).http, 502); MP.fora = false;
});

/* ---------- Página ---------- */
const { default: puppeteer } = await import('puppeteer'); const FOTOS = process.env.FOTOS;
const copia = fs.mkdtempSync(path.join(os.tmpdir(), 'fa-pix-')); execFileSync('cp', ['-r', ...fs.readdirSync(raiz).filter((f) => !/^(node_modules|dist|\.git|android)$/.test(f)).map((f) => path.join(raiz, f)), copia]);
const teste = fs.mkdtempSync(path.join(os.tmpdir(), 'fa-pixt-')); execFileSync('cp', ['-r', `${copia}/.`, teste]); execFileSync('node', [path.join(raiz, 'tools/versao-teste.js')], { env: { ...process.env, RAIZ: teste } });
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const servir = async (pasta, api) => {
  const s = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname.startsWith('/api/pix/loja')) {
      let b = ''; for await (const x of q) b += x; const o = await main({ http: { method: q.method, path: u.pathname.slice(13), headers: q.headers, queryString: u.search.slice(1), body: b } }); r.writeHead(o.statusCode, o.headers); return r.end(o.body);
    }
    if (u.pathname === '/pix') { r.writeHead(301, { Location: '/pix/' }); return r.end(); }
    const f = path.join(pasta, u.pathname.endsWith('/') ? `${u.pathname}index.html` : u.pathname); if (!f.startsWith(pasta) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' }); if (u.pathname !== '/config.json' || api === undefined) return r.end(fs.readFileSync(f));
    const c = JSON.parse(fs.readFileSync(f)); c.pixSite.api = api; return r.end(JSON.stringify(c));
  }).listen(0); await new Promise((ok) => { s.on('listening', ok); }); return s;
};
const S = await servir(copia, '/api/pix/loja'); const D = await servir(copia); const T = await servir(teste);
const base = (s) => `http://localhost:${s.address().port}`;
const nav = await puppeteer.launch({ args: ['--no-sandbox'], headless: true });
async function abrir(s, caminho = '/pix', largura = 390) {
  const c = await nav.createBrowserContext(); const p = await c.newPage(); p.erros = []; await p.setViewport({ width: largura, height: 844, isMobile: true, hasTouch: true }); await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  p.on('pageerror', (e) => p.erros.push(String(e))); p.on('console', (m) => { if (/Content Security Policy/.test(m.text())) p.erros.push(m.text()); });
  await p.evaluateOnNewDocument(() => { ServiceWorkerContainer.prototype.register = async () => {}; }); await p.goto(base(s) + caminho); return p;
}
const texto = (p, t, ms = 15000) => p.waitForFunction((x) => document.querySelector('#pix-conteudo').innerText.includes(x), { timeout: ms }, t);
const foto = async (p, n) => { if (FOTOS) { await p.evaluate(() => document.activeElement?.blur()); await p.screenshot({ path: path.join(FOTOS, `${n}.png`), fullPage: true }); } };
const preencher = async (p) => { await p.waitForSelector('form'); await p.type('#p-nome', 'Ana'); await p.type('#p-tel', '(31) 98888-7777'); await p.type('#p-pet', 'Thor'); };
const enviar = (p) => p.click('form button');
const ultimo = () => [...MP.pagos.values()].at(-1); const LINK = `/pix/?dia=${futuro(5)}&hora=14:00`;
const semSobra = async (p) => { assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'a página passa da largura'); assert.deepEqual(p.erros, []); };

await caso('página desligada (como vai para o site): não mostra formulário e não chama o serviço', async () => {
  const antes = MP.pedidos; const p = await abrir(D); await texto(p, 'não está disponível'); assert.equal(await p.$('form'), null); assert.equal(MP.pedidos, antes); await semSobra(p);
});
await caso('página: pagar com a tela aberta confirma sozinho; recarregar mantém o Pix e depois o recibo', async () => {
  const p = await abrir(S, LINK); await preencher(p); await texto(p, 'R$ 30,00'.replace(' ', '\u00a0')); assert.equal(await p.$eval('#p-hora', (e) => e.value), '14:00'); await semSobra(p); await foto(p, '1-formulario');
  await enviar(p); await texto(p, 'Esperando o pagamento'); const n = MP.pagos.size; await foto(p, '2-pagar'); await semSobra(p);
  await p.reload(); await texto(p, 'Esperando o pagamento'); assert.equal(MP.pagos.size, n);
  ultimo().status = 'approved'; await texto(p, 'Pagamento confirmado!'); await foto(p, '3-confirmado'); await semSobra(p);
  assert.match(decodeURIComponent(await p.$eval('[data-zap-pix]', (a) => a.href)), /Paguei a entrada.*Thor.*Código FA/); await p.reload(); await texto(p, 'Pagamento confirmado!');
});
await caso('página: pagou com a tela fechada, ao voltar já aparece confirmado', async () => {
  const p = await abrir(S, LINK); await preencher(p); await enviar(p); await texto(p, 'Esperando o pagamento'); await p.goto('about:blank'); ultimo().status = 'approved'; await p.goto(`${base(S)}/pix`); await texto(p, 'Pagamento confirmado!');
});
await caso('página: Pix vencido avisa e gera outro; valor diferente manda falar com a loja', async () => {
  const p = await abrir(S, LINK, 320); await preencher(p); await semSobra(p); await enviar(p); await texto(p, 'Esperando o pagamento'); await semSobra(p); ultimo().status = 'cancelled'; await texto(p, 'Este Pix venceu'); await foto(p, '4-vencido');
  await p.click('#p-novo'); assert.equal(await p.$eval('#p-pet', (e) => e.value), 'Thor'); await enviar(p); await texto(p, 'Esperando o pagamento'); Object.assign(ultimo(), { status: 'approved', transaction_amount: 1 }); await texto(p, 'precisa conferir'); await semSobra(p);
});
await caso('página: dado faltando, servidor fora do ar e toque duplo', async () => {
  const p = await abrir(S, '/pix/'); await p.waitForSelector('form'); const n = MP.pagos.size; await enviar(p); await texto(p, 'Escreva o seu nome.'); assert.equal(MP.pagos.size, n);
  const q = await abrir(S, LINK); await preencher(q); MP.fora = true; await calado(async () => { await enviar(q); await texto(q, 'Tente de novo'); }); MP.fora = false; await foto(q, '5-fora-do-ar');
  await q.evaluate(() => { const b = document.querySelector('form button'); b.click(); b.click(); }); await texto(q, 'Esperando o pagamento'); assert.equal(MP.pagos.size, n + 1);
  MP.fora = true; await calado(() => texto(q, 'Sem conexão')); MP.fora = false; ultimo().status = 'approved'; await texto(q, 'Pagamento confirmado!');
});
await caso('versão de teste: faixa, Pix de mentira e nenhuma chamada ao serviço', async () => {
  const antes = MP.pedidos; const p = await abrir(T, LINK); await preencher(p); assert.ok(await p.$('#faixa-teste')); await enviar(p); await p.waitForSelector('[data-simular="pago"]'); await p.click('[data-simular="pago"]'); await texto(p, 'Pagamento confirmado!'); assert.equal(MP.pedidos, antes);
  assert.match(decodeURIComponent(await p.$eval('[data-zap-pix]', (a) => a.href)), /\[TESTE\]/); await semSobra(p);
});
await nav.close(); [S, D, T].forEach((s) => s.close()); [copia, teste].forEach((d) => fs.rmSync(d, { recursive: true, force: true }));
console.log(falhas ? `\n${falhas} de ${total} testes falharam.` : `\nTodos os ${total} testes passaram.`); process.exit(falhas ? 1 : 0);

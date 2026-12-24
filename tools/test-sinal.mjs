#!/usr/bin/env node
/* Testes da agenda da loja e da entrada por Pix: serviço (pix-sinal/worker.js) e telas. Mercado Pago e Google simulados.
   Uso: npm run test:sinal   (Node 22.13+; PUPPETEER_EXECUTABLE_PATH se o Chrome não estiver no padrão) */
import { DatabaseSync } from 'node:sqlite';
import { createHmac, generateKeyPairSync, createVerify } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path';
import assert from 'node:assert/strict';
import worker from '../pix-sinal/worker.js';

const raiz = path.resolve(import.meta.dirname, '..');
const PIX = 'https://pix.teste';
let falhas = 0;
const caso = async (nome, fn) => { try { await fn(); console.log(`[OK] ${nome}`); } catch (e) { falhas++; console.error(`[FALHOU] ${nome}\n`, e); } };

/* D1 de mentira, em cima do SQLite do Node */
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(path.join(raiz, 'pix-sinal/schema.sql'), 'utf8'));
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => db.prepare(sql).run(...args), _sync: () => db.prepare(sql).run(...args),
  });
  return { prepare, db, batch: async (l) => { db.exec('BEGIN'); try { l.forEach((s) => s._sync()); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
let google; const CODIGO = 'c'.repeat(40);
let ORIGEM = 'https://site.teste'; let cfg; let mp; let env;
const proximo = (dias) => { const d = new Date(Date.now() + dias * 864e5); while (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const DIA = proximo(9);
function zerar() {
  cfg = JSON.parse(fs.readFileSync(path.join(raiz, 'config.json'), 'utf8'));
  cfg.booking.closedDates = []; cfg.booking.tosaVolta = '';
  Object.assign(cfg.payments.sinalOnline, { ativo: true, servidor: PIX, valor: 35 });
  mp = { pag: new Map(), chamadas: 0, fora: false };
  google = { eventos: new Map(), fora: false };
  env = { LOJA_CHAVE: CODIGO, GOOGLE_AGENDA_ID: 'loja@group.calendar.google.com', GOOGLE_CREDENCIAL: JSON.stringify({ client_email: 'robo@t.iam', private_key: rsa.privateKey }), ORIGEM, DB: d1(), MP_ACCESS_TOKEN: 't', PAGADOR_EMAIL: 'p@t.com', MP_API: 'https://mp.teste' };
}
const redeReal = globalThis.fetch;
globalThis.fetch = async (u, o = {}) => {
  const url = String(u);
  if (url === `${ORIGEM}/config.json`) return Response.json(cfg);
  if (url === 'https://oauth2.googleapis.com/token') {
    const [c, p, a] = o.body.get('assertion').split('.');
    assert.ok(createVerify('RSA-SHA256').update(`${c}.${p}`).verify(rsa.publicKey, a, 'base64url'), 'assinatura do Google');
    return Response.json({ access_token: 'g', expires_in: 3600 });
  }
  if (url.startsWith('https://www.googleapis.com/calendar/')) {
    if (google.fora) return Response.json({}, { status: 500 });
    const corpo = o.body && JSON.parse(o.body); const id = url.split('/events')[1].slice(1);
    if (o.method === 'POST') { if (google.eventos.has(corpo.id)) return Response.json({}, { status: 409 }); google.eventos.set(corpo.id, corpo); return Response.json(corpo); }
    google.eventos.set(id, corpo); return Response.json({}); // PUT
  }
  if (!url.startsWith('https://mp.teste')) return redeReal(u, o);
  mp.chamadas++;
  if (mp.fora) return Response.json({ message: 'fora' }, { status: 500 });
  if (o.method === 'POST') {
    const id = 900 + mp.pag.size; const p = { id, status: 'pending', ...JSON.parse(o.body), chave: o.headers['X-Idempotency-Key'] };
    mp.pag.set(String(id), p);
    return Response.json({ ...p, point_of_interaction: { transaction_data: { qr_code: 'PIXCOPIA' + id } } }, { status: 201 });
  }
  const p = mp.pag.get(url.split('/').pop());
  return Response.json(p || {}, { status: p ? 200 : 404 });
};
const chamar = async (metodo, caminho, corpo, h = {}) => {
  const espera = []; const r = await worker.fetch(new Request(PIX + caminho, { method: metodo, headers: { Origin: ORIGEM, ...h }, body: corpo && JSON.stringify(corpo) }), env, { waitUntil: (x) => espera.push(x) });
  await Promise.all(espera);
  return { status: r.status, ...(await r.json()) };
};
let k = 0; const uid = () => `00000000-0000-4000-8000-${String(++k).padStart(12, '0')}`;
const pedir = (vagas = [{ hora: '14:00', tosa: false }], dia = DIA) => chamar('POST', '/sinal', { id: uid(), dia, vagas });
const loja = (metodo, caminho, corpo, cod = CODIGO) => chamar(metodo, `/loja/${caminho}`, corpo, { Authorization: `Bearer ${cod}` });
const itens = () => env.DB.db.prepare('SELECT * FROM itens ORDER BY dia, hora, id').all();
const ultimo = () => [...mp.pag.values()].pop();

await caso('desligado: não cria cobrança nem fala com o Mercado Pago', async () => {
  zerar(); cfg.payments.sinalOnline.ativo = false;
  assert.equal((await pedir()).status, 503); assert.equal(mp.chamadas, 0);
});
await caso('cobra só o valor da loja e confirma pelo aviso', async () => {
  zerar();
  const s = await chamar('POST', '/sinal', { id: uid(), dia: DIA, vagas: [{ hora: '14:00' }], valor: 1 });
  assert.equal(s.valor, 35); assert.equal(s.situacao, 'aguardando');
  assert.equal(ultimo().transaction_amount, 35); assert.equal(ultimo().external_reference, s.codigo);
  await chamar('POST', '/aviso?data.id=900'); // aviso sem pagamento: não confirma
  assert.equal((await chamar('GET', `/sinal/${s.id}`)).situacao, 'aguardando');
  ultimo().status = 'approved';
  await chamar('POST', '/aviso?data.id=900');
  assert.equal(env.DB.db.prepare('SELECT situacao FROM sinais').get().situacao, 'pago');
  const de_novo = await chamar('POST', '/sinal', { id: s.id, dia: DIA, vagas: [{ hora: '14:00' }] });
  assert.equal(de_novo.situacao, 'pago'); assert.equal(mp.pag.size, 1);
});
await caso('aviso com assinatura errada é recusado', async () => {
  zerar(); env.MP_WEBHOOK_SECRET = 'seg'; await pedir(); ultimo().status = 'approved';
  assert.equal((await chamar('POST', '/aviso?data.id=900', null, { 'x-signature': 'ts=1,v1=00' })).status, 401);
  const v1 = createHmac('sha256', 'seg').update('id:900;request-id:r;ts:1;').digest('hex');
  assert.equal((await chamar('POST', '/aviso?data.id=900', null, { 'x-signature': `ts=1,v1=${v1}`, 'x-request-id': 'r' })).status, 200);
});
await caso('vagas: 2 pets e 1 tosa por horário; vencido e devolvido soltam a vaga', async () => {
  zerar(); const tosa = [{ hora: '14:00', tosa: true }];
  assert.equal((await pedir(tosa)).status, 200);
  assert.equal((await pedir(tosa)).status, 409);
  assert.equal((await pedir([{ hora: '14:00' }, { hora: '14:00' }])).status, 409);
  const b = await pedir(); assert.equal(b.status, 200);
  assert.equal((await pedir()).status, 409);
  assert.deepEqual((await chamar('GET', '/vagas')).busy[DIA], { '14:00': { caes: 2, tosas: 1 } });
  mp.pag.get('901').status = 'approved'; await chamar('GET', `/sinal/${b.id}`);
  env.DB.db.exec("UPDATE sinais SET expira_em=1 WHERE situacao='aguardando'");
  assert.deepEqual((await chamar('GET', '/vagas')).busy[DIA], { '14:00': { caes: 1, tosas: 0 } });
  mp.pag.get('901').status = 'refunded'; await worker.scheduled({}, env);
  assert.equal(itens()[0].estado, 'cancelado'); assert.match([...google.eventos.values()][0].summary, /^CANCELADO/);
  assert.deepEqual((await chamar('GET', '/vagas')).busy, {});
});
await caso('conferência acha Pix pago sem aviso; valor diferente não confirma', async () => {
  zerar(); await pedir(); await pedir([{ hora: '15:00' }]);
  for (const p of mp.pag.values()) p.status = 'approved';
  mp.pag.get('901').transaction_amount = 1;
  await worker.scheduled({}, env);
  assert.deepEqual(env.DB.db.prepare('SELECT situacao FROM sinais ORDER BY mp_id').all().map((x) => x.situacao), ['pago', 'aguardando']);
});
await caso('loja: sem o código certo, ninguém lê nem muda nada', async () => {
  zerar(); await chamar('POST', '/pedido', { id: uid(), dia: DIA, vagas: [{ hora: '14:00', pet: 'Thor' }], tutor: 'Ana', tel: '1' });
  for (const c of ['', 'errado', 'c'.repeat(39)]) { assert.equal((await loja('GET', 'agenda', null, c)).status, 401); assert.equal((await loja('POST', 'mudar', { id: itens()[0].id, acao: 'cancelar' }, c)).status, 401); }
  env.LOJA_CHAVE = 'curta'; assert.equal((await loja('GET', 'agenda', null, 'curta')).status, 503);
  env.LOJA_CHAVE = CODIGO; assert.equal(itens()[0].estado, 'pedido');
  assert.ok(!/Thor|Ana/.test(JSON.stringify(await chamar('GET', '/vagas'))));
});
await caso('loja: pedido não segura vaga; passar para o Bem Prático segura; cancelar solta', async () => {
  zerar(); const p = () => chamar('POST', '/pedido', { id: uid(), dia: DIA, vagas: [{ hora: '14:00', pet: 'Thor' }, { hora: '14:00', pet: 'Mel' }], tutor: 'Ana' });
  assert.equal((await p()).status, 200); assert.deepEqual((await chamar('GET', '/vagas')).busy, {});
  for (const i of itens()) assert.equal((await loja('POST', 'mudar', { id: i.id, acao: 'bp' })).status, 200);
  assert.equal((await chamar('GET', '/vagas')).busy[DIA]['14:00'].caes, 2);
  assert.equal((await p()).status, 409); assert.equal((await pedir()).status, 409); assert.equal(mp.chamadas, 0);
  await loja('POST', 'mudar', { id: itens()[0].id, acao: 'cancelar' }); assert.equal((await pedir()).status, 200);
  assert.equal((await loja('POST', 'mudar', { id: itens()[0].id, acao: 'bp' })).status, 404); // cancelado não volta por engano
  for (const acao of ['x', '__proto__', 'constructor', 'confirmar']) assert.equal((await loja('POST', 'mudar', { id: itens()[1].id, acao })).status, 400);
});
await caso('loja: marcar pelo telefone e fechar horário ou dia somem do site; unha não ocupa', async () => {
  zerar(); const m = (x) => loja('POST', 'marcar', { id: uid(), dia: DIA, hora: '14:00', tipo: 'banho', pet: 'Rex', ...x });
  const id = uid(); await m({ id, tipo: 'tosa' }); await m({ id, tipo: 'tosa' }); assert.equal(itens().length, 1);
  assert.equal((await pedir([{ hora: '14:00', tosa: true }])).status, 409);
  await m({ tipo: 'unha', hora: '15:00' }); assert.ok(!(await chamar('GET', '/vagas')).busy[DIA]['15:00']);
  await m({ tipo: 'fechado', hora: '16:00' }); assert.equal((await pedir([{ hora: '16:00' }])).status, 409);
  const outro = proximo(12); await m({ tipo: 'fechado', hora: '', dia: outro });
  assert.equal((await pedir(undefined, outro)).status, 409); assert.equal((await chamar('POST', '/pedido', { id: uid(), dia: outro, vagas: [{ hora: '14:00', unha: true, pet: 'Bob' }] })).status, 409);
  assert.equal((await chamar('GET', '/vagas')).busy[outro]['18:00'].caes, 99);
  for (const x of [{ fim: '13:00' }, { fim: 'x' }, { hora: '99:99' }, { tipo: 'x' }, { tipo: 'toString' }, { pet: '' }, { dia: 'ontem' }]) assert.equal((await m(x)).status, 400);
});
await caso('loja: mudar o horário segura a nova vaga, solta a antiga e volta para "falta passar"', async () => {
  zerar(); const id = uid(); await chamar('POST', '/pedido', { id, dia: DIA, vagas: [{ hora: '14:00', pet: 'Thor', tosa: true }], tutor: 'Ana' });
  await loja('POST', 'mudar', { id: `${id}-0`, acao: 'bp' });
  assert.equal((await loja('POST', 'mudar', { id: `${id}-0`, acao: 'horario', dia: DIA, hora: '15:15' })).status, 200);
  assert.deepEqual((await chamar('GET', '/vagas')).busy[DIA], { '15:00': { caes: 1, tosas: 1 } }); assert.equal(itens()[0].no_bp, 0); // 15:15 ocupa a vaga das 15:00
  const p = uid(); await chamar('POST', '/pedido', { id: p, dia: DIA, vagas: [{ hora: '16:00', pet: 'Mel' }] });
  await loja('POST', 'mudar', { id: `${p}-0`, acao: 'horario', dia: DIA, hora: '17:00' });
  assert.equal(itens()[1].estado, 'pedido'); assert.equal((await chamar('GET', '/vagas')).busy[DIA]['17:00'].caes, 1); // espera a resposta com a vaga segura
  for (const x of [{ dia: 'x', hora: '14:00' }, { dia: DIA, hora: '25:00' }, { dia: DIA, hora: '' }]) assert.equal((await loja('POST', 'mudar', { id: `${p}-0`, acao: 'horario', ...x })).status, 400);
});
await caso('entrada paga vira item da agenda na hora, com a entrada uma vez só, e a cópia vai ao Google', async () => {
  zerar(); const id = uid(); google.fora = true;
  await chamar('POST', '/sinal', { id, dia: DIA, vagas: [{ hora: '15:00', pet: 'Thor' }, { hora: '15:00', pet: 'Mel' }], tutor: 'Ana <b>', tel: '(31) 98888-7777' });
  assert.equal(itens().length, 0); ultimo().status = 'approved';
  await Promise.all([chamar('GET', `/sinal/${id}`), chamar('POST', '/aviso?data.id=900')]);
  assert.deepEqual(itens().map((i) => [i.pet, i.estado, i.entrada, i.no_bp]), [['Thor', 'confirmado', 3500, 0], ['Mel', 'confirmado', 0, 0]]); // Google fora do ar não atrapalha
  assert.equal(env.DB.db.prepare('SELECT ficha FROM sinais').get().ficha, null); assert.equal((await chamar('GET', '/vagas')).busy[DIA]['15:00'].caes, 2);
  assert.equal(google.eventos.size, 0); google.fora = false; await worker.scheduled({}, env); await worker.scheduled({}, env);
  assert.equal(google.eventos.size, 2); const [e] = google.eventos.values();
  assert.equal(e.summary, 'Thor • Banho • entrada paga R$ 35,00'); assert.match(e.id, /^[a-v0-9]+$/); assert.equal(Date.parse(e.start.dateTime), Date.parse(`${DIA}T15:00:00-03:00`));
  delete env.GOOGLE_AGENDA_ID; assert.equal((await pedir([{ hora: '17:00' }])).status, 200); // sem Google, tudo funciona
});
await caso('pedidos inválidos, outra origem e Mercado Pago fora do ar', async () => {
  zerar(); const dom = new Date(`${DIA}T12:00:00Z`); while (dom.getUTCDay()) dom.setUTCDate(dom.getUTCDate() + 1);
  assert.equal((await pedir(undefined, dom.toISOString().slice(0, 10))).status, 409);
  assert.equal((await pedir(undefined, '2020-01-02')).status, 409);
  assert.equal((await pedir([{ hora: '03:00' }])).status, 400);
  assert.equal((await pedir([])).status, 400);
  cfg.booking.closedDates = [DIA]; assert.equal((await pedir()).status, 409); cfg.booking.closedDates = [];
  assert.equal((await chamar('POST', '/sinal', { id: uid(), dia: DIA, vagas: [{ hora: '14:00' }] }, { Origin: 'https://outro' })).status, 403);
  mp.fora = true; assert.equal((await pedir()).status, 502); mp.fora = false;
  assert.deepEqual((await chamar('GET', '/vagas')).busy, {}); // falhou = vaga solta
});

/* ---------- Tela ---------- */
const { default: puppeteer } = await import('puppeteer');
const copia = fs.mkdtempSync(path.join(os.tmpdir(), 'fa-'));
for (const f of ['agendar.html', 'agenda.html', 'agenda.webmanifest', 'index.html', 'config.json', 'sw.js', 'manifest.webmanifest', 'assets']) fs.cpSync(path.join(raiz, f), path.join(copia, f), { recursive: true });
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const site = http.createServer((q, r) => {
  const f = path.join(copia, q.url.split('?')[0]);
  if (!f.startsWith(copia) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  r.end(q.url.startsWith('/config.json') ? JSON.stringify(Object.assign(JSON.parse(fs.readFileSync(f)), { booking: { ...cfg.booking } })) : fs.readFileSync(f));
}).listen(0);
await new Promise((ok) => site.on('listening', ok));
const BASE = `http://localhost:${site.address().port}`;
const nav = await puppeteer.launch({ args: ['--no-sandbox'], headless: true });
async function abrir() {
  const ctx = await nav.createBrowserContext(); const p = await ctx.newPage(); p.pix = []; p.erros = [];
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  p.on('pageerror', (e) => p.erros.push(String(e)));
  p.on('console', (m) => { if (/Content Security Policy/.test(m.text())) p.erros.push(m.text()); });
  await p.setRequestInterception(true);
  p.on('request', async (q) => {
    const u = q.url();
    if (u.startsWith(PIX)) {
      if (p.semRede) return q.abort();
      p.pix.push(`${q.method()} ${u.slice(PIX.length)}`);
      const r = await worker.fetch(new Request(u, { method: q.method(), headers: { ...q.headers(), origin: BASE }, body: q.postData() }), env, { waitUntil() {} });
      return q.respond({ status: r.status, headers: Object.fromEntries(r.headers), body: await r.text() });
    }
    return u.startsWith(BASE) ? q.continue() : q.abort();
  });
  await p.evaluateOnNewDocument(() => { ServiceWorkerContainer.prototype.register = async () => {}; }); // sem cache entre os casos
  p.espera = (id) => p.waitForFunction((x) => window.__faAgendar && window.__faAgendar.tela() === x && document.querySelector(`.wz-tela[data-tela="${x}"]`), { timeout: 8000 }, id);
  p.toca = (t) => p.evaluate((t) => { const tl = [...document.querySelectorAll('.wz-tela')].pop(); [...tl.querySelectorAll('button')].find((b) => b.textContent.includes(t)).click(); }, t);
  return p;
}
async function ateRevisao(p, hora) {
  await p.evaluateOnNewDocument((dia) => {
    if (localStorage.getItem('fa:rascunho:v1')) return;
    const pet = { nome: 'Thor', especie: 'Cachorro', porte: 'Médio', pelo: 'Curto', temperamento: 'Manso', servico: 'Banho', extras: [], perfume: 'Suave', acessorio: 'Nenhum', temSaude: false, saude: '', maisUm: false };
    localStorage.setItem('fa:rascunho:v1', JSON.stringify({ t: Date.now(), pilha: [{ id: 'hora', i: 0 }], S: { pets: [pet], dia, hora: '', vem: '', tutor: { nome: '', tel: '' } } }));
  }, DIA);
  await p.goto(`${BASE}/agendar.html`); await p.espera('hora');
  await p.click(`[data-hora="${hora}"]`); await p.espera('vem'); await p.toca('Eu levo');
  await p.espera('tutorNome'); await p.type('#f-tutor', 'Ana'); await p.click('#wz-continuar');
  await p.espera('tutorTel'); await p.type('#f-tel', '31988887777'); await p.click('#wz-continuar');
  await p.espera('revisao'); await p.click('#wz-continuar');
}
const zap = (p) => p.$eval('#btn-zap', (a) => decodeURIComponent(a.href));

await caso('tela desligada: revisão vai direto ao final, sem nenhum pedido a mais', async () => {
  ORIGEM = BASE; zerar(); const p = await abrir(); const pedidos = []; p.on('request', (q) => pedidos.push(q.url()));
  await ateRevisao(p, '14:00'); await p.espera('final');
  assert.deepEqual(p.pix, []); assert.ok(!pedidos.some((u) => /sinal\.js|qrcode/.test(u)));
  assert.ok(!/sinal|entrada/i.test(await zap(p))); assert.ok(!(await p.$('.pix'))); assert.deepEqual(p.erros, []);
});
execFileSync('node', [path.join(raiz, 'tools/sinal.js'), 'ligar', PIX, '35'], { env: { ...process.env, RAIZ: copia } });
await caso('tela ligada: paga, recarrega no meio, reserva e avisa no WhatsApp', async () => {
  zerar(); const p = await abrir(); await ateRevisao(p, '14:00'); await p.espera('sinal');
  if (process.env.FOTOS) await p.screenshot({ fullPage: true, path: `${process.env.FOTOS}/1-escolha.png` });
  assert.match(await p.$eval('.wz-tela:last-child', (e) => e.innerText), /só a entrada, não é o preço do serviço[\s\S]*fechado no fim do serviço[\s\S]*Pagar entrada/); // aviso vem antes do botão
  assert.equal(mp.pag.size, 0); await p.toca('Pagar entrada'); await p.waitForSelector('.sinal-qr svg');
  assert.ok(await p.$('.entrada-aviso'));
  if (process.env.FOTOS) await p.screenshot({ fullPage: true, path: `${process.env.FOTOS}/2-pix.png` });
  await p.reload(); await p.espera('sinal'); await p.waitForSelector('.sinal-qr svg'); assert.equal(mp.pag.size, 1);
  ultimo().status = 'approved'; await p.espera('final');
  const m = await zap(p); assert.match(m, /Entrada paga pelo site\*\nR\$\s35,00 • código FA-.+\n.*não é o valor total/);
  if (process.env.FOTOS) await p.screenshot({ fullPage: true, path: `${process.env.FOTOS}/3-final.png` });
  assert.deepEqual(p.erros, []);
});
await caso('tela ligada: pedido sem entrada cai na agenda sozinho, sem WhatsApp e sem Pix', async () => {
  zerar(); const p = await abrir(); await ateRevisao(p, '14:00'); await p.espera('sinal'); await p.toca('Pedir sem entrada'); await p.espera('final');
  if (process.env.FOTOS) await p.screenshot({ fullPage: true, path: `${process.env.FOTOS}/4-pedido.png` });
  assert.equal(mp.pag.size, 0); assert.ok(!/Entrada paga/.test(await zap(p)));
  const [i] = itens(); assert.equal(itens().length, 1);
  assert.deepEqual([i.pet, i.tipo, i.estado, i.tutor, i.tel], ['Thor', 'banho', 'pedido', 'Ana', '(31) 98888-7777']); assert.match(i.texto, /curto/i);
  assert.match(await p.$eval('.final', (x) => x.innerText), /Pedido recebido![\s\S]*já está com a loja[\s\S]*fora do ar, ligue/);
  assert.ok(await p.evaluate(() => FA.agenda.proximo())); assert.deepEqual(p.erros, []);
  assert.equal((await pedir([{ hora: '14:00' }, { hora: '14:00' }])).status, 200); // sem confirmar, não segura vaga
});
await caso('tela ligada sem Pix (valor 0): só o pedido na agenda', async () => {
  zerar(); const arq = path.join(copia, 'config.json'); const antes = fs.readFileSync(arq);
  execFileSync('node', [path.join(raiz, 'tools/sinal.js'), 'ligar', PIX, '0'], { env: { ...process.env, RAIZ: copia } }); cfg.payments.sinalOnline.valor = 0;
  const p = await abrir(); await ateRevisao(p, '14:00'); await p.espera('sinal');
  assert.ok(!(await p.$('#sinal-pix')) && !(await p.$('.entrada-aviso'))); await p.toca('Enviar pedido'); await p.espera('final');
  assert.equal(itens().length, 1); assert.equal((await pedir()).status, 503); fs.writeFileSync(arq, antes);
});
await caso('tela ligada: tudo fora do ar cai no caminho do WhatsApp de hoje', async () => {
  zerar(); const p = await abrir(); p.semRede = true; await ateRevisao(p, '14:00'); await p.espera('sinal'); await p.toca('Pedir sem entrada'); await p.espera('final');
  assert.match(await p.$eval('.final', (x) => x.innerText), /Agora é só confirmar no WhatsApp![\s\S]*Enviar no WhatsApp/); assert.equal(await p.evaluate(() => FA.agenda.proximo()), null);
});
await caso('tela ligada: horário cheio some e Pix fora do ar não trava o cliente', async () => {
  zerar(); await pedir([{ hora: '14:00' }, { hora: '14:00' }]);
  const p = await abrir(); await ateRevisao(p, '15:00'); await p.espera('sinal');
  assert.ok(!(await p.evaluate((d) => window.__faAgendar.horariosDo(d), DIA)).includes('14:00'));
  mp.fora = true; await p.toca('Pagar entrada'); await p.waitForSelector('#sinal-area .vazio');
  await p.toca('Pedir sem entrada'); await p.espera('final'); assert.deepEqual(p.erros, []);
});
await caso('aplicativo da dona: vê o pedido, copia a ficha, passa para o Bem Prático e abre sem internet', async () => {
  zerar(); await chamar('POST', '/pedido', { id: uid(), dia: DIA, vagas: [{ hora: '14:00', pet: 'Thor' }], tutor: 'Ana', tel: '(31) 98888-7777', texto: 'Pelo curto' });
  env.DB.db.exec(`UPDATE itens SET texto=texto||'<img src=x onerror="window.xss=1">'`); // mesmo gravado, código não roda
  await chamar('POST', '/sinal', { id: uid(), dia: DIA, vagas: [{ hora: '15:00', pet: 'Mel' }], tutor: 'Bia', tel: '3133223070' }); ultimo().status = 'approved'; await worker.scheduled({}, env);
  const p = await abrir(); await p.browserContext().overridePermissions(BASE, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']); await p.bringToFront();
  await p.goto(`${BASE}/agenda.html`); await p.waitForSelector('#entrar:not([hidden])'); await p.type('#codigo', 'errado'); await p.click('#entrar button');
  await p.waitForFunction(() => /incorreto/.test(document.getElementById('aviso').textContent));
  await p.goto(`${BASE}/agenda.html?2#codigo=${CODIGO}`); await p.waitForSelector('#falta .ag-item'); assert.ok(!p.url().includes(CODIGO));
  const t = () => p.$eval('#tudo', (e) => e.innerText); const clica = (sel, txt) => p.evaluate((sel, txt) => [...document.querySelectorAll(`${sel} button`)].find((b) => b.textContent.includes(txt)).click(), sel, txt);
  assert.match(await t(), /Falta passar para o Bem Prático: 2[\s\S]*Thor[\s\S]*A confirmar[\s\S]*Mel[\s\S]*Entrada paga: R\$\s35,00/);
  if (process.env.FOTOS) await p.screenshot({ fullPage: true, path: `${process.env.FOTOS}/5-agenda.png` });
  const zapDe = await p.$eval('#falta .ag-item .btn-zap', (a) => a.href);
  assert.ok(zapDe.startsWith('https://wa.me/5531988887777?text=')); assert.match(new URL(zapDe).searchParams.get('text'), /^Oi, Ana! Aqui é da Focinhos Amados 🐾\nÉ sobre o banho de Thor, .+, às 14:00\.$/);
  await clica('#falta .ag-item', 'Mudar horário'); await p.$eval('#falta .ag-mudar input[name=hora]', (e) => { e.value = '16:30'; });
  if (process.env.FOTOS) await p.screenshot({ fullPage: true, path: `${process.env.FOTOS}/7-mudar.png` });
  await clica('#falta .ag-mudar', 'Salvar'); await p.waitForSelector('#avisar:not([hidden])'); assert.equal(itens().find((x) => x.pet === 'Thor').hora, '16:30');
  assert.match(new URL(await p.$eval('#avisar-zap', (a) => a.href)).searchParams.get('text'), /Sobre o banho de Thor: conseguimos .+, às 16:30\. Pode ser\?/);
  if (process.env.FOTOS) await p.screenshot({ fullPage: true, path: `${process.env.FOTOS}/8-avisar.png` });
  await p.click('#avisar-nao'); await loja('POST', 'mudar', { id: itens().find((x) => x.pet === 'Thor').id, acao: 'horario', dia: DIA, hora: '14:00' }); await p.click('#atualizar'); await p.waitForFunction(() => /14:00/.test(document.querySelector('#falta .ag-item').innerText));
  await clica('#falta', 'Copiar ficha'); await p.waitForFunction(() => /Copiada/.test(document.getElementById('falta').textContent));
  assert.match(await p.evaluate(() => navigator.clipboard.readText()), /Serviço: Banho[\s\S]*Telefone: \(31\) 98888-7777[\s\S]*Pelo curto/);
  await clica('#falta', 'Já passei'); await p.waitForFunction(() => /: 1$/.test(document.getElementById('falta-t').textContent)); assert.deepEqual([itens()[0].no_bp, itens()[0].estado], [1, 'confirmado']); assert.ok(!(await p.evaluate(() => window.xss)) && !(await p.$('.ag-item img')));
  await p.evaluate((d) => { document.getElementById('d-marcar').open = true; document.getElementById('m-dia').value = d; document.getElementById('m-hora').value = '13:30'; }, DIA); await p.type('#m-pet', 'Rex'); await p.click('#marcar button');
  await p.waitForFunction(() => /rex/i.test(document.getElementById('lista').innerText)); assert.equal(itens().length, 3);
  await p.evaluate(() => window.scrollTo(0, 0));
  if (process.env.FOTOS) { await p.screenshot({ fullPage: true, path: `${process.env.FOTOS}/6-dia.png` }); }
  p.semRede = true; await p.reload(); await p.waitForFunction(() => /última cópia/.test(document.getElementById('aviso').textContent));
  assert.match(await t(), /Mel/); assert.ok(await p.$eval('#marcar button', (b) => b.disabled)); assert.deepEqual(p.erros, []);
});
await nav.close(); site.close(); fs.rmSync(copia, { recursive: true });
console.log(falhas ? `${falhas} falha(s)` : 'Tudo certo'); process.exit(falhas ? 1 : 0);

#!/usr/bin/env node
/* Testes do sinal por Pix: serviço (pix-sinal/worker.js) e tela. Mercado Pago simulado.
   Uso: npm run test:sinal   (Node 22.13+; PUPPETEER_EXECUTABLE_PATH se o Chrome não estiver no padrão) */
import { DatabaseSync } from 'node:sqlite';
import { createHmac } from 'node:crypto';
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
let ORIGEM = 'https://site.teste'; let cfg; let mp; let env;
const proximo = (dias) => { const d = new Date(Date.now() + dias * 864e5); while (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const DIA = proximo(9);
function zerar() {
  cfg = JSON.parse(fs.readFileSync(path.join(raiz, 'config.json'), 'utf8'));
  cfg.booking.closedDates = []; cfg.booking.tosaVolta = '';
  Object.assign(cfg.payments.sinalOnline, { ativo: true, servidor: PIX, valor: 20 });
  mp = { pag: new Map(), chamadas: 0, fora: false };
  env = { ORIGEM, DB: d1(), MP_ACCESS_TOKEN: 't', PAGADOR_EMAIL: 'p@t.com', MP_API: 'https://mp.teste' };
}
const redeReal = globalThis.fetch;
globalThis.fetch = async (u, o = {}) => {
  const url = String(u);
  if (url === `${ORIGEM}/config.json`) return Response.json(cfg);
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
  const r = await worker.fetch(new Request(PIX + caminho, { method: metodo, headers: { Origin: ORIGEM, ...h }, body: corpo && JSON.stringify(corpo) }), env);
  return { status: r.status, ...(await r.json()) };
};
let k = 0; const uid = () => `00000000-0000-4000-8000-${String(++k).padStart(12, '0')}`;
const pedir = (vagas = [{ hora: '14:00', tosa: false }], dia = DIA) => chamar('POST', '/sinal', { id: uid(), dia, vagas });
const ultimo = () => [...mp.pag.values()].pop();

await caso('desligado: não cria cobrança nem fala com o Mercado Pago', async () => {
  zerar(); cfg.payments.sinalOnline.ativo = false;
  assert.equal((await pedir()).status, 503); assert.equal(mp.chamadas, 0);
});
await caso('cobra só o valor da loja e confirma pelo aviso', async () => {
  zerar();
  const s = await chamar('POST', '/sinal', { id: uid(), dia: DIA, vagas: [{ hora: '14:00' }], valor: 1 });
  assert.equal(s.valor, 20); assert.equal(s.situacao, 'aguardando');
  assert.equal(ultimo().transaction_amount, 20); assert.equal(ultimo().external_reference, s.codigo);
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
  assert.deepEqual((await chamar('GET', '/vagas')).busy, {});
});
await caso('conferência acha Pix pago sem aviso; valor diferente não confirma', async () => {
  zerar(); await pedir(); await pedir([{ hora: '15:00' }]);
  for (const p of mp.pag.values()) p.status = 'approved';
  mp.pag.get('901').transaction_amount = 1;
  await worker.scheduled({}, env);
  assert.deepEqual(env.DB.db.prepare('SELECT situacao FROM sinais ORDER BY mp_id').all().map((x) => x.situacao), ['pago', 'aguardando']);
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
for (const f of ['agendar.html', 'index.html', 'config.json', 'sw.js', 'manifest.webmanifest', 'assets']) fs.cpSync(path.join(raiz, f), path.join(copia, f), { recursive: true });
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
      p.pix.push(`${q.method()} ${u.slice(PIX.length)}`);
      const r = await worker.fetch(new Request(u, { method: q.method(), headers: { Origin: BASE }, body: q.postData() }), env);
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
execFileSync('node', [path.join(raiz, 'tools/sinal.js'), 'ligar', PIX, '20'], { env: { ...process.env, RAIZ: copia } });
await caso('tela ligada: paga, recarrega no meio, reserva e avisa no WhatsApp', async () => {
  zerar(); const p = await abrir(); await ateRevisao(p, '14:00'); await p.espera('sinal');
  if (process.env.FOTOS) await p.screenshot({ fullPage: true, path: `${process.env.FOTOS}/1-escolha.png` });
  assert.match(await p.$eval('.wz-tela:last-child', (e) => e.innerText), /só a entrada, não é o preço do serviço[\s\S]*fechado no fim do serviço[\s\S]*Pagar entrada/); // aviso vem antes do botão
  assert.equal(mp.pag.size, 0); await p.toca('Pagar entrada'); await p.waitForSelector('.sinal-qr svg');
  assert.ok(await p.$('.entrada-aviso'));
  if (process.env.FOTOS) await p.screenshot({ fullPage: true, path: `${process.env.FOTOS}/2-pix.png` });
  await p.reload(); await p.espera('sinal'); await p.waitForSelector('.sinal-qr svg'); assert.equal(mp.pag.size, 1);
  ultimo().status = 'approved'; await p.espera('final');
  const m = await zap(p); assert.match(m, /Entrada paga pelo site\*\nR\$\s20,00 • código FA-.+\n.*não é o valor total/);
  if (process.env.FOTOS) await p.screenshot({ fullPage: true, path: `${process.env.FOTOS}/3-final.png` });
  assert.deepEqual(p.erros, []);
});
await caso('tela ligada: só WhatsApp continua funcionando, sem criar Pix', async () => {
  zerar(); const p = await abrir(); await ateRevisao(p, '14:00'); await p.espera('sinal'); await p.toca('Só combinar'); await p.espera('final');
  assert.equal(mp.pag.size, 0); assert.ok(!/Entrada paga/.test(await zap(p)));
});
await caso('tela ligada: horário cheio some e Pix fora do ar não trava o cliente', async () => {
  zerar(); await pedir([{ hora: '14:00' }, { hora: '14:00' }]);
  const p = await abrir(); await ateRevisao(p, '15:00'); await p.espera('sinal');
  assert.ok(!(await p.evaluate((d) => window.__faAgendar.horariosDo(d), DIA)).includes('14:00'));
  mp.fora = true; await p.toca('Pagar entrada'); await p.waitForSelector('#sinal-area .vazio');
  await p.toca('Só combinar'); await p.espera('final'); assert.deepEqual(p.erros, []);
});
await nav.close(); site.close(); fs.rmSync(copia, { recursive: true });
console.log(falhas ? `${falhas} falha(s)` : 'Tudo certo'); process.exit(falhas ? 1 : 0);

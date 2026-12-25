#!/usr/bin/env node
/* Testes da agenda da loja: regras, criptografia, Pix, servidores e telas. Usa servidores Nostr de teste, neste computador.
   Uso: npm run test:agenda   (Node 22+; PUPPETEER_EXECUTABLE_PATH se o Chrome não estiver no padrão) */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path';
import assert from 'node:assert/strict';
import { WebSocketServer } from 'ws';
import * as N from '../assets/js/loja-nucleo.mjs';
import { criar } from '../servidor-pix/oracle/dona.mjs';
import { publicar, buscar } from '../assets/js/loja-rede.mjs';
import { generateSecretKey, getPublicKey, verifyEvent } from '../assets/js/vendor/nostr.mjs';
import { privateKeyFromSeedWords, generateSeedWords, wordlist } from '../assets/js/vendor/nostr-palavras.mjs';

const raiz = path.resolve(import.meta.dirname, '..'); let falhas = 0;
const caso = async (nome, fn) => { try { await fn(); console.log(`[OK] ${nome}`); } catch (e) { falhas++; console.error(`[FALHOU] ${nome}\n`, e); } };

/* Servidor Nostr mínimo. modo: normal, fora, mudo, recusa, auth (só entrega mensagem privada ao dono) */
class Relay {
  constructor(porta) { this.ev = new Map(); this.modo = 'normal'; this.url = `ws://localhost:${porta}`; this.w = new WebSocketServer({ port: porta }); this.w.on('connection', (s) => this.conectar(s)); }
  conectar(s) {
    if (this.modo === 'fora') { s.terminate(); return; }
    let quem = ''; const diz = (...m) => s.send(JSON.stringify(m)); if (/^(auth|esconde)/.test(this.modo)) diz('AUTH', 'desafio');
    s.on('message', (d) => {
      if (this.modo === 'mudo') return; const [t, a, ...f] = JSON.parse(d);
      if (t === 'AUTH') { const ok = verifyEvent(a) && a.kind === 22242 && a.tags.some((x) => x[1] === 'desafio'); if (ok && this.modo !== 'esconde-recusa') quem = a.pubkey; diz('OK', a.id, ok && this.modo !== 'esconde-recusa', ''); }
      if (t === 'EVENT') {
        if (this.modo === 'recusa' || !verifyEvent(a)) return diz('OK', a.id, false, 'blocked: não');
        if (a.kind === 30078) { const d1 = (x) => x.tags.find((y) => y[0] === 'd')[1]; for (const x of this.ev.values()) if (x.kind === 30078 && x.pubkey === a.pubkey && d1(x) === d1(a)) { if (x.created_at >= a.created_at) return diz('OK', a.id, false, 'replaced: tem mais novo'); this.ev.delete(x.id); } }
        const vence = a.tags.find((x) => x[0] === 'expiration'); if (vence && Number(vence[1]) <= Date.now() / 1000) return diz('OK', a.id, false, 'invalid: event expired'); // igual ao strfry
        this.ev.set(a.id, a); diz('OK', a.id, true, '');
      }
      if (t === 'REQ') {
        if (this.modo === 'auth' && f.some((x) => x.kinds.includes(1059)) && !quem) return diz('CLOSED', a, 'auth-required: identifique-se');
        for (const x of this.ev.values()) if (!(/^esconde/.test(this.modo) && x.kind === 1059 && !quem) && f.some((y) => y.kinds.includes(x.kind) && (!y.authors || y.authors.includes(x.pubkey)) && (!y.since || x.created_at >= y.since) && (!y['#p'] || x.tags.some((z) => z[0] === 'p' && y['#p'].includes(z[1]))) && (!y['#d'] || x.tags.some((z) => z[0] === 'd' && y['#d'].includes(z[1]))))) diz('EVENT', a, x);
        diz('EOSE', a);
      }
    });
  }
}
const R = [7801, 7802, 7803].map((p) => new Relay(p)); const URLS = R.map((r) => r.url);
const limpar = () => R.forEach((r) => { r.ev.clear(); r.modo = 'normal'; });
const DIA = (() => { const d = new Date(Date.now() + 9 * 864e5); while (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })();
const HOJE = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10);
const AG = { petsAtSameTime: 3, petsComTosa: 2, tosasAtSameTime: 1 };
const pedido = (x = {}) => ({ id: N.novoId(), dia: DIA, vagas: [{ hora: '14:00', tosa: false, unha: false, pet: 'Thor' }], tutor: 'Ana', tel: '(31) 98888-7777', taxi: false, texto: 'Pelo curto', pix: 0, codigo: '', ...x });

await caso('vagas: 3 cães por horário, 2 com tosa, 1 tosa', () => {
  const c = (a, b, q, w) => N.cabe({ caes: a, tosas: b }, { caes: q, tosas: w }, AG);
  assert.ok(c(2, 0, 1, 0)); assert.ok(!c(3, 0, 1, 0)); assert.ok(c(1, 1, 1, 0)); assert.ok(!c(2, 1, 1, 0)); assert.ok(c(1, 0, 1, 1)); assert.ok(!c(2, 0, 1, 1)); assert.ok(!c(1, 1, 1, 1)); assert.ok(!c(99, 0, 0, 0));
});
await caso('vagas publicadas: só quantidades, sem nome; pedido não ocupa; unha não ocupa', () => {
  const i = (x) => ({ dia: DIA, hora: '14:15', tipo: 'banho', estado: 'confirmado', pet: 'Thor', ...x });
  const u = N.ocupacao([i(), i({ tipo: 'tosa' }), i({ estado: 'pedido' }), i({ estado: 'pedido', segura: 1, hora: '15:00' }), i({ tipo: 'unha' }), i({ estado: 'cancelado' }), i({ dia: '2020-01-01' }), i({ tipo: 'fechado', hora: '', dia: '2099-01-01' })], HOJE, ['14:00', '14:30']);
  assert.deepEqual(u, { [DIA]: { '14:00': { caes: 2, tosas: 1 }, '15:00': { caes: 1, tosas: 0 } }, '2099-01-01': { '14:00': { caes: 99, tosas: 0 }, '14:30': { caes: 99, tosas: 0 } } });
  assert.ok(!/Thor/.test(JSON.stringify(u)));
});
await caso('Pix: igual ao exemplo oficial do Banco Central; chave conferida pelo tipo', () => {
  assert.equal(N.codigoPix({ chave: '123e4567-e12b-12d1-a456-426655440000', nome: 'Fulano de Tal', cidade: 'BRASILIA' }), '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D');
  const p = N.codigoPix({ chave: '+5531999999999', nome: 'José Antônio da Conceição Júnior', cidade: 'BELO HORIZONTE', centavos: 3500, codigo: 'FA7K2QX' });
  assert.match(p, /540535\.00/); assert.match(p, /5925Jose Antonio da Conceicao/); assert.match(p, /62110507FA7K2QX/); assert.equal(N.crc16(p.slice(0, -4)), p.slice(-4));
  assert.equal(N.chavePix('(31) 99999-9999', 'celular'), '+5531999999999'); assert.equal(N.chavePix('+55 31 99999-9999', 'telefone'), '+5531999999999'); assert.equal(N.chavePix('111.444.777-35', 'CPF'), '11144477735');
  assert.equal(N.chavePix('31999999999', ''), ''); assert.equal(N.chavePix('3199999', 'celular'), ''); assert.equal(N.chavePix('A@B.com', 'e-mail'), 'a@b.com');
});
await caso('regras da dona: só o que é válido passa; o resto segue o config.json', () => {
  const r = N.lerRegras({ em: 5, v: { petsAtSameTime: 4, petsComTosa: 0, tosasAtSameTime: '2', arrivalTimes: ['09:00', '08:30'], closedWeekdays: [0, 1, 2, 3, 4, 5, 6], tosaVolta: '', reabertos: ['2027-01-02'], busy: { x: 1 } } });
  assert.deepEqual(r, { em: 5, v: { petsAtSameTime: 4, arrivalTimes: ['08:30', '09:00'], tosaVolta: '', reabertos: ['2027-01-02'] } });
  for (const x of [null, {}, { em: 0, v: {} }, { em: 1 }, 'x']) assert.equal(N.lerRegras(x), null); for (const h of [[], ['14:10'], ['<b>'], ['14:00', '14:00']]) assert.deepEqual(N.lerRegras({ em: 1, v: { arrivalTimes: h } }).v, {});
  assert.deepEqual(N.aplicarRegras({ petsComTosa: 2, closedDates: ['2027-01-01', '2027-01-02'] }, r).closedDates, ['2027-01-01']); assert.equal(N.aplicarRegras({ petsComTosa: 2 }, r).petsComTosa, 2);
  const sk = generateSecretKey(); const pub = getPublicKey(sk); assert.deepEqual(N.lerDocVagas([N.docVagas(sk, {}, 9, [], r)], pub).regras, r); assert.equal(N.lerDocVagas([N.docVagas(generateSecretKey(), {}, 9, [], r)], pub).regras, null); // só a dona manda
});
await caso('pedido: só a loja abre; dado inválido ou chave errada não entra', () => {
  const sk = generateSecretKey(); const pub = getPublicKey(sk);
  const e = N.envelopar(pedido({ pix: 3500, codigo: 'FA12345', tutor: 'Ana <b>', vagas: [{ hora: '14:00', pet: 'Thor' }, { hora: '14:00', pet: 'Mel', tosa: true }] }), pub);
  assert.ok(!/Thor|Ana|98888/.test(JSON.stringify(e))); assert.equal(N.abrirEnvelope(e, generateSecretKey()), null);
  const { itens } = N.abrirEnvelope(e, sk); assert.deepEqual(itens.map((i) => [i.pet, i.tipo, i.pix, i.entrada, i.estado]), [['Thor', 'banho', 3500, 0, 'pedido'], ['Mel', 'tosa', 0, 0, 'pedido']]); assert.ok(!/[<>]/.test(itens[0].tutor));
  for (const x of [{ id: 'x' }, { dia: '2027-13-45' }, { dia: 'ontem' }, { vagas: [] }, { vagas: [{ hora: '99:00' }] }, { vagas: Array(7).fill({ hora: '14:00' }) }]) assert.equal(N.abrirEnvelope(N.envelopar({ ...pedido(), ...x }, pub), sk), null, JSON.stringify(x));
});
await caso('agenda guardada: só as 12 palavras abrem; dia enorme cabe no limite', async () => {
  const w = generateSeedWords(); assert.equal(w.split(' ').length, 12); const sk = privateKeyFromSeedWords(w);
  const itens = Array.from({ length: 60 }, (_, k) => ({ id: `${k}`, dia: DIA, pet: 'Thor', texto: 'á'.repeat(3000) }));
  const e = await N.docDia(sk, DIA, itens, 1); assert.ok(!JSON.stringify(e.tags).includes(DIA)); assert.ok(e.content.length < 100000);
  assert.equal(N.abrirDia(e, sk).itens.length, 60); assert.equal(N.abrirDia(e, generateSecretKey()), null);
  assert.equal(getPublicKey(privateKeyFromSeedWords('leader monkey parrot ring guide accident before fence cannon height naive bean')), '17162c921dc4d2518f9a101db33695df1afb56ab82f5ff3e5da6eec3ca5cd917'); // vetor oficial do NIP-06
});
await caso('servidores: caído, mudo, que recusa ou que pede identificação não atrapalham', async () => {
  limpar(); const sk = generateSecretKey(); const pub = getPublicKey(sk); const e = N.envelopar(pedido(), pub); const f = [{ kinds: [1059], '#p': [pub] }];
  R[0].modo = 'fora'; R[1].modo = 'auth'; assert.equal(await publicar(URLS, e, { ms: 1500 }), 2);
  R[2].modo = 'fora'; assert.equal((await buscar(URLS, f, { sk, ms: 1500 })).eventos.length, 1); assert.equal((await buscar(URLS, f, { ms: 1500 })).eventos.length, 0);
  for (const [m, n] of [['esconde', 1], ['esconde-recusa', 0]]) { R.forEach((x) => { x.modo = 'fora'; }); R[1].modo = m; const b = await buscar(URLS, f, { sk, ms: 1500 }); assert.deepEqual([b.eventos.length, b.responderam], [n, 1], m); }
  R[2].modo = 'fora'; R[0].modo = 'mudo'; R[1].modo = 'recusa'; assert.equal(await publicar(URLS, e, { ms: 800 }), 0);
  limpar(); R[0].ev.set('x', { ...e, content: 'trocado' }); assert.equal((await buscar(URLS, f, { sk })).eventos.length, 0); // servidor mentiroso
});

/* ---------- Telas ---------- */
const { default: puppeteer } = await import('puppeteer');
const FOTOS = process.env.FOTOS; const copia = fs.mkdtempSync(path.join(os.tmpdir(), 'fa-'));
for (const f of ['agendar.html', 'agenda.html', 'agenda.webmanifest', 'index.html', 'config.json', 'sw.js', 'manifest.webmanifest', 'assets', 'pix']) fs.cpSync(path.join(raiz, f), path.join(copia, f), { recursive: true });
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const MP = { api: '', estado: {}, n: 0 }; // serviço do Pix de mentira
const site = http.createServer(async (q, r) => {
  if (q.url.startsWith('/api/pix/loja')) {
    let b = ''; for await (const x of q) b += x; const d = JSON.parse(b); const diz = (s, o) => { r.writeHead(s, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(o)); };
    if (MP.fora) return diz(502, { erro: 'fora' }); if (q.url.endsWith('/dona')) return diz(...MP.dona.responder(b, 3500));
    if (d.acao === 'valor') { const x = MP.dona ? MP.dona.ajustes(3500) : { ligada: true, centavos: 3500 }; return diz(200, { centavos: x.ligada ? x.centavos : 0 }); }
    if (d.acao === 'cobrar') { MP.n++; return diz(200, { id: String(MP.n), senha: 'x', codigo: MP.ultimo = `FATESTE${MP.n + 1}`, centavos: 3500, copia: 'x', vence: Date.now() + 2e6 }); }
    if (d.acao === 'reservados') return diz(200, { reservas: MP.reservas || [] });
    if (d.acao === 'estado') return diz(200, { estado: MP.estado.tela || 'esperando' });
    return diz(200, { entradas: d.entradas.map((e) => ({ codigo: e.codigo, estado: MP.estado[e.codigo] || 'esperando', quando: (MP.quando || {})[e.codigo] || 1 })) });
  }
  const f = path.join(copia, q.url.split('?')[0]); if (!f.startsWith(copia) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  if (!q.url.startsWith('/config.json')) return r.end(fs.readFileSync(f));
  const c = JSON.parse(fs.readFileSync(f)); c.booking.closedDates = []; c.booking.tosaVolta = ''; c.pixSite.api = MP.api; return r.end(JSON.stringify(c));
}).listen(0); await new Promise((ok) => site.on('listening', ok)); const BASE = `http://localhost:${site.address().port}`;
const nav = await puppeteer.launch({ args: ['--no-sandbox'], headless: true });
async function abrir(ctx) {
  const c = ctx || await nav.createBrowserContext(); const p = await c.newPage(); p.erros = []; p.avisos = []; p.pedidos = []; p.dialogos = [];
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  p.on('pageerror', (e) => p.erros.push(String(e))); p.on('console', (m) => { if (/Content Security Policy/.test(m.text())) p.erros.push(m.text()); }); p.on('dialog', (d) => { p.dialogos.push(d.message()); d.accept(d.type() === 'prompt' ? (p.resposta ?? d.defaultValue()) : undefined); });
  await p.setRequestInterception(true);
  p.on('request', (q) => { const u = q.url(); p.pedidos.push(u); if (u.startsWith('https://ntfy.sh/')) { p.avisos.push(q.postData()); return q.respond({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' }); } return u.startsWith(BASE) ? q.continue() : q.abort(); });
  await p.evaluateOnNewDocument(() => { ServiceWorkerContainer.prototype.register = async () => {}; });
  p.espera = (id) => p.waitForFunction((x) => window.__faAgendar && window.__faAgendar.tela() === x && document.querySelector(`.wz-tela[data-tela="${x}"]`), { timeout: 12000 }, id);
  p.clica = (sel, t) => p.evaluate((sel, t) => { const b = [...document.querySelectorAll(`${sel} button`)].filter((x) => x.textContent.includes(t)).pop(); if (!b) throw new Error(`sem botão ${t}`); b.click(); }, sel, t);
  p.toca = (t) => p.clica('.wz-tela:last-child', t); p.texto = (sel) => p.$eval(sel, (e) => e.innerText); p.foto = async (n) => { if (FOTOS) await p.screenshot({ fullPage: true, path: `${FOTOS}/${n}.png` }); };
  p.ate = (sel, re) => p.waitForFunction((s, r) => new RegExp(r, 'i').test(document.querySelector(s).innerText), { timeout: 15000 }, sel, re.source);
  return p;
}
async function ateRevisao(p, hora) {
  await p.evaluateOnNewDocument((dia) => {
    if (localStorage.getItem('fa:rascunho:v1') || sessionStorage.getItem('ja')) return; sessionStorage.setItem('ja', '1');
    const pet = { nome: 'Thor', especie: 'Cachorro', porte: 'Médio', pelo: 'Curto', temperamento: 'Manso', servico: 'Banho', extras: [], perfume: 'Suave', acessorio: 'Nenhum', temSaude: false, saude: '', maisUm: false };
    localStorage.setItem('fa:rascunho:v1', JSON.stringify({ t: Date.now(), pilha: [{ id: 'hora', i: 0 }], S: { pets: [pet], dia, hora: '', vem: '', tutor: { nome: '', tel: '' } } }));
  }, DIA);
  await p.goto(`${BASE}/agendar.html`); await p.espera('hora'); await p.click(`[data-hora="${hora}"]`); await p.espera('vem'); await p.toca('Eu levo');
  await p.espera('tutorNome'); await p.type('#f-tutor', 'Ana'); await p.click('#wz-continuar'); await p.espera('tutorTel'); await p.type('#f-tel', '31988887777'); await p.click('#wz-continuar');
  await p.espera('revisao'); await p.click('#wz-continuar');
}
const zap = (p) => p.$eval('#btn-zap', (a) => decodeURIComponent(a.href));
const conta = (kind) => R.map((r) => [...r.ev.values()].filter((e) => e.kind === kind).length);

await caso('site desligado: igual ao de hoje, sem nenhum pedido a mais', async () => {
  limpar(); const p = await abrir(); await ateRevisao(p, '14:00'); await p.espera('final');
  assert.ok(!p.pedidos.some((u) => /loja-|nostr|qrcode|ntfy/.test(u))); assert.deepEqual(conta(1059), [0, 0, 0]); assert.ok(!/entrada/i.test(await zap(p))); assert.ok(!(await p.$('.pix'))); assert.deepEqual(p.erros, []);
});
const cfgArq = path.join(copia, 'config.json'); const ferramenta = (...a) => execFileSync('node', ['--no-warnings', path.join(raiz, 'tools/agenda-loja.js'), ...a], { env: { ...process.env, RAIZ: copia } });
// servidores de teste no lugar dos públicos
for (const f of ['config.json', 'agenda.html']) { let t = fs.readFileSync(path.join(copia, f), 'utf8'); const de = JSON.parse(fs.readFileSync(path.join(raiz, 'config.json'))).agendaLoja.relays; t = f === 'config.json' ? JSON.stringify((() => { const c = JSON.parse(t); c.agendaLoja.relays = URLS; c.agendaLoja.reservas = []; return c; })(), null, 2) : t.replace(de.join(' '), URLS.join(' ')); fs.writeFileSync(path.join(copia, f), t); }

let dona; let ctxDona; let WORDS; let pub;
await caso('dona, primeira vez: 12 palavras, conferência no papel, PIN; nada fica legível no celular', async () => {
  limpar(); ctxDona = await nav.createBrowserContext(); dona = await abrir(ctxDona); const p = dona; await p.goto(`${BASE}/agenda.html`); await p.waitForSelector('#e-inicio:not([hidden])'); await p.foto('a1-inicio');
  await p.click('#criar'); WORDS = await p.$$eval('#palavras li', (l) => l.map((x) => x.textContent)); assert.equal(WORDS.length, 12); assert.ok(WORDS.every((w) => wordlist.includes(w) && /^[a-z]+$/.test(w)) && wordlist.length === 2048 && wordlist[0] === 'abacate'); await p.click('#anotei');
  for (const e of await p.$$('#conferir input')) await e.type('errada'); await p.click('#e-conferir button'); await p.ate('#aviso', /não confere/);
  for (const e of await p.$$('#conferir input')) { const n = +(await e.evaluate((x) => x.id.slice(2))); await e.evaluate((x) => { x.value = ''; }); await e.type(WORDS[n]); } await p.click('#e-conferir button');
  await p.waitForSelector('#e-pin:not([hidden])'); await p.type('#pin1', '1234'); await p.type('#pin2', '1234'); await p.click('#e-pin button'); await p.ate('#aviso', /6 números/);
  await p.evaluate(() => document.getElementById('e-pin').reset()); await p.type('#pin1', '246810'); await p.type('#pin2', '246810'); await p.click('#e-pin button'); await p.waitForSelector('#tudo:not([hidden])'); await p.ate('#quando', /em dia/);
  pub = await p.$eval('#meu-codigo', (e) => e.textContent); assert.equal(pub, getPublicKey(privateKeyFromSeedWords(WORDS.join(' '))));
  const guardado = await p.evaluate(() => JSON.stringify(localStorage)); assert.ok(!WORDS.some((w) => new RegExp(`\\b${w}\\b`).test(guardado)) && !guardado.includes('itens')); assert.deepEqual(p.erros, []);
  ferramenta('ligar', pub); { const c = JSON.parse(fs.readFileSync(cfgArq)); assert.equal(c.agendaLoja.ativo, true); assert.match(c.agendaLoja.aviso, /^https:\/\/ntfy\.sh\/focinhos-[0-9a-f]{16}$/); }
});
await caso('cliente sem Pix: pedido chega na dona, aviso sai sem dado nenhum', async () => {
  const p = await abrir(); await ateRevisao(p, '14:00'); await p.espera('pedido'); assert.ok(!(await p.$('#ped-pix'))); await p.toca('Enviar pedido'); await p.espera('final');
  assert.deepEqual(conta(1059), [1, 1, 1]); assert.deepEqual(p.avisos, ['Pedido novo no site. Abra a agenda.']); assert.match(await p.texto('.final'), /Pedido enviado![\s\S]*já está com a loja[\s\S]*fora do ar, a gente liga/); assert.deepEqual(p.erros, []);
  await dona.click('#atualizar'); await dona.ate('#falta', /Bem Prático: 1[\s\S]*Thor[\s\S]*A confirmar/);
});
ferramenta('pix', 'celular', '31 99999-9999', 'MARIA SILVA', '35');
await caso('cliente com Pix: aviso de entrada antes do botão, pedido vai antes do QR, recarregar não duplica', async () => {
  const p = await abrir(); await ateRevisao(p, '15:00'); await p.espera('pedido'); await p.foto('b1-escolha');
  assert.match(await p.texto('.wz-tela:last-child'), /só a entrada, não é o preço do serviço[\s\S]*descontada do valor final[\s\S]*Pagar entrada[\s\S]*fechado no fim do serviço/);
  await p.toca('Pagar entrada'); await p.waitForSelector('.ped-qr svg'); await p.foto('b2-pix'); assert.deepEqual(conta(1059), [2, 2, 2]);
  await p.reload(); await p.espera('pedido'); await p.waitForSelector('.ped-qr svg'); assert.deepEqual(conta(1059), [2, 2, 2]);
  await p.toca('Já paguei'); await p.espera('final'); await p.foto('b3-final'); assert.match(await zap(p), /Entrada pelo Pix\*\nR\$\s35,00 • código FA.+\n.*não é o valor total/); assert.deepEqual(p.erros, []);
  await dona.click('#atualizar'); await dona.ate('#falta', /: 2[\s\S]*Conferir Pix no banco: R\$\s35,00 · FA/); await dona.foto('c1-agenda');
});
await caso('cliente troca o horário antes de terminar: o pedido antigo sai da lista', async () => {
  const p = await abrir(); await ateRevisao(p, '16:00'); await p.espera('pedido'); await p.toca('Pagar entrada'); await p.waitForSelector('.ped-qr svg'); await p.toca('Prefiro não pagar'); await p.espera('final');
  await dona.click('#atualizar'); await dona.ate('#falta', /: 3/); const t = await dona.texto('#falta'); assert.equal(t.match(/16:00/g).length, 1);
});
await caso('dona: WhatsApp pronto, Pix conferido, mudar horário, copiar ficha, já passei', async () => {
  const p = dona; await p.browserContext().overridePermissions(BASE, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']); await p.bringToFront();
  const z = await p.$eval('#falta .btn-zap', (a) => a.href); assert.ok(z.startsWith('https://wa.me/5531988887777?text=')); assert.match(new URL(z).searchParams.get('text'), /^Oi, Ana! Aqui é da Focinhos Amados 🐾\nÉ sobre o banho de Thor, .+, às 14:00\.$/);
  const press = () => p.$$eval('#falta .ag-item', (l) => l.map((x) => x.querySelector('[data-acao=sinal]').getAttribute('aria-pressed'))); assert.ok((await press()).every((x) => x === 'false')); // todo pedido tem o botão do sinal
  const comPix = () => p.evaluate(() => [...document.querySelectorAll('#falta .ag-item')].find((x) => /Conferir Pix|Sinal pago/.test(x.innerText)).querySelector('[data-acao=sinal]').click());
  p.resposta = 'abc'; await comPix(); await p.ate('#aviso', /Não entendi o valor/); p.resposta = null; await comPix(); assert.match(p.dialogos.pop(), /Não confie em comprovante/); await p.ate('#falta', /Sinal pago: R\$\s35,00/); assert.equal((await press()).filter((x) => x === 'true').length, 1);
  await p.clica('#falta .ag-item:has(.ag-sinal [aria-pressed=true][data-acao=sinal])', 'Não pagou'); await p.ate('#falta', /Conferir Pix/); p.resposta = '40'; await comPix(); await p.ate('#falta', /Sinal pago: R\$\s40,00/); p.resposta = '1.035,50'; await comPix(); await p.ate('#falta', /Sinal pago: R\$\s1\.035,50/); p.resposta = '35,00'; await comPix(); await p.ate('#falta', /Sinal pago: R\$\s35,00/); p.resposta = null; p.dialogos.length = 0;
  await p.clica('#falta .ag-item:first-child', 'Copiar ficha'); await p.ate('#falta', /Copiada/); assert.match(await p.evaluate(() => navigator.clipboard.readText()), /Pet: Thor[\s\S]*Telefone: \(31\) 98888-7777[\s\S]*Curto|curto/);
  await p.clica('#falta .ag-item:first-child', 'Mudar horário'); await p.$eval('#falta .ag-mudar input[name=hora]', (e) => { e.value = '17:15'; }); await p.clica('#falta .ag-item:first-child .ag-mudar', 'Salvar');
  await p.waitForSelector('#avisar:not([hidden])'); assert.match(new URL(await p.$eval('#avisar-zap', (a) => a.href)).searchParams.get('text'), /conseguimos .+, às 17:15\. Pode ser\?/); await p.click('#avisar-nao');
  await p.clica('#falta .ag-item:first-child', 'Já passei'); await p.ate('#falta-t', /: 2$/); await p.ate('#quando', /em dia/);
  await p.waitForFunction(() => true); await new Promise((ok) => setTimeout(ok, 1500)); const busy = N.lerVagas([...R[0].ev.values()], pub); assert.deepEqual(busy[DIA], { '15:00': { caes: 1, tosas: 0 }, '17:00': { caes: 1, tosas: 0 } });
  assert.ok(!R.some((r) => /Thor|98888|Pelo curto/.test(JSON.stringify([...r.ev.values()])))); assert.deepEqual(p.erros, []); // nos servidores, nada legível
});
await caso('dona marca e fecha; o site esconde o horário para todo mundo', async () => {
  const p = dona; const poe = (o) => p.evaluate((o) => { for (const [k, v] of Object.entries(o)) document.getElementById(k).value = v; }, o); const envia = (f) => p.evaluate((f) => { document.getElementById(f).closest('details').open = true; document.getElementById(f).requestSubmit(); }, f);
  for (const x of [['Rex', 'Paula Dias', '18:00', '19:30', 'tosa'], ['Bolt', 'Rita Alves', '18:00', '', 'banho']]) { await poe({ 'm-dia': DIA, 'm-hora': x[2], 'm-fim': x[3], 'm-tipo': x[4], 'm-pet': x[0], 'm-tutor': x[1], 'm-taxi': '1' }); await envia('marcar'); await p.ate('#lista', new RegExp(x[0])); }
  assert.equal(p.dialogos.length, 0); await poe({ 'm-dia': DIA, 'm-hora': '18:10', 'm-tipo': 'banho', 'm-pet': 'Lola' }); await envia('marcar'); assert.match(p.dialogos.pop(), /já tem: Rex \(banho e tosa\), Bolt \(banho\)/); // ela decide
  await poe({ 'f-dia': DIA, 'f-hora': '13:30' }); await envia('fechar'); await p.ate('#lista', /fechado/); await new Promise((ok) => setTimeout(ok, 2500)); await p.ate('#quando', /em dia/); await p.foto('c2-dia');
  const c = await abrir(); await c.goto(`${BASE}/agendar.html?novo=1`); await c.waitForFunction((d) => window.__faAgendar && ((window.CONFIG.booking.busy || {})[d] || {})['18:00'], { timeout: 12000 }, DIA);
  const h = await c.evaluate((d) => { window.__faAgendar.estado().pets = [{ nome: 'X', servico: 'Banho', extras: [] }]; return window.__faAgendar.horariosDo(d); }, DIA); assert.ok(!h.includes('18:00') && !h.includes('13:30') && h.includes('14:00'));
});
await caso('sem internet: abre com PIN, mostra tudo, aceita mudança e envia quando volta', async () => {
  R.forEach((r) => { r.modo = 'fora'; }); const p = dona; await p.reload(); await p.waitForSelector('#e-abrir:not([hidden])'); await p.type('#pin', '111111'); await p.click('#e-abrir button'); await p.ate('#aviso', /PIN incorreto/);
  await p.type('#pin', '246810'); await p.click('#e-abrir button'); await p.ate('#aviso', /Sem conexão/); await p.evaluate((d) => document.querySelector(`[data-dia="${d}"]`).click(), DIA); await p.ate('#lista', /PAULA DIAS \(REX\)/);
  await p.clica('#falta .ag-item:first-child', 'Já passei'); await p.ate('#falta-t', /: \d+$/); const antes = conta(30078)[0]; R.forEach((r) => { r.modo = 'normal'; }); await p.click('#atualizar'); await p.ate('#quando', /em dia/); assert.ok(conta(30078)[0] >= antes); assert.ok(await p.$eval('#aviso', (e) => e.hidden));
});
await caso('celular perdido e dois servidores apagados: as 12 palavras trazem tudo de volta e consertam os servidores', async () => {
  const esperado = await dona.texto('#lista'); R[0].ev.clear(); R[1].ev.clear();
  const p = await abrir(); await p.goto(`${BASE}/agenda.html`); await p.waitForSelector('#e-inicio:not([hidden])'); await p.click('#ja-tenho');
  await p.type('#digitadas', 'leader monkey parrot ring guide accident before fence cannon height naive bean'); await p.click('#e-digitar button'); await p.ate('#aviso', /número 1 não é da agenda/); await p.$eval('#digitadas', (e) => { e.value = ''; });
  await p.type('#digitadas', WORDS.slice(0, 11).join(' ')); await p.click('#e-digitar button'); await p.ate('#aviso', /Aqui tem 11/); await p.$eval('#digitadas', (e) => { e.value = ''; });
  await p.type('#digitadas', WORDS.slice().reverse().join(' ')); await p.click('#e-digitar button');
  const trocada = await p.$eval('#e-pin', (e) => e.hidden); if (trocada) await p.ate('#aviso', /não formam/); else await p.reload().then(() => p.click('#ja-tenho')); await p.evaluate(() => { document.getElementById('digitadas').value = ''; });
  await p.type('#digitadas', `  ${WORDS.join('  ').replace(/a/, 'á').toUpperCase()} `); await p.click('#e-digitar button'); await p.type('#pin1', '135791'); await p.type('#pin2', '135791'); await p.click('#e-pin button'); await p.ate('#quando', /em dia/);
  await p.evaluate((d) => document.querySelector(`[data-dia="${d}"]`).click(), DIA); await p.ate('#lista', /REX/); assert.equal(await p.texto('#lista'), esperado);
  assert.ok(R.every((r) => [...r.ev.values()].some((e) => N.abrirDia(e, privateKeyFromSeedWords(WORDS.join(' ')))?.dia === DIA)));
  // dois celulares ao mesmo tempo: a mudança de um aparece no outro
  await p.evaluate(() => { window.confirm = () => true; [...document.querySelectorAll('.ag-linha')].find((x) => /BOLT/i.test(x.innerText)).open = true; }); await p.clica('.ag-linha[open]', 'Cancelar'); await new Promise((ok) => setTimeout(ok, 2000)); await dona.click('#atualizar'); await dona.ate('#lista', /BOLT\)?\s*Cancelado/);
  await p.click('#tudo > details:last-of-type summary'); await p.click('#testar'); await p.waitForFunction(() => document.querySelectorAll('#teste li').length === 3 && !/✗|Testando/.test(document.getElementById('teste').innerText), { timeout: 20000 }); R[1].modo = 'recusa'; await p.click('#testar'); await p.waitForFunction(() => document.querySelectorAll('#teste li').length === 3 && /Não guardou a agenda: blocked: não/.test(document.getElementById('teste').innerText)); R[1].modo = 'normal'; assert.deepEqual(p.erros, []);
});
await caso('cópia no Google: vai trancada, avisa quando atrasa e traz a agenda de volta sem servidor nenhum', async () => {
  const esperado = await dona.texto('#lista'); assert.match(await dona.texto('#lembrete-copia'), /ainda não tem cópia/); await dona.foto('d1-lembrete');
  await dona.evaluate(() => { navigator.canShare = (x) => x.files.every((f) => /\.txt$/.test(f.name) && f.type === 'text/plain'); navigator.share = async () => { throw new DOMException('', 'AbortError'); }; });
  await dona.click('#lembrete-copia [data-copia]'); await new Promise((ok) => setTimeout(ok, 400)); assert.equal(await dona.$eval('#lembrete-copia', (e) => e.hidden), false); // desistiu: não conta como cópia
  await dona.evaluate(() => { navigator.share = async (x) => { window.__copia = { nome: x.files[0].name, texto: await x.files[0].text() }; }; });
  await dona.click('#lembrete-copia [data-copia]'); await dona.ate('#aviso', /Cópia entregue/); const c = await dona.evaluate(() => window.__copia);
  assert.match(c.nome, /^agenda-focinhos-\d{4}-\d\d-\d\d\.txt$/); assert.ok(!/rex|paula|thor|98888|itens|pub/i.test(Buffer.from(JSON.parse(c.texto).d, 'base64').toString('latin1') + Object.keys(JSON.parse(c.texto)).join()) && !WORDS.some((w) => c.texto.includes(` ${w} `)));
  assert.equal(await dona.$eval('#lembrete-copia', (e) => e.hidden), true); await dona.click('#copia summary'); assert.match(await dona.texto('#copia-quando'), /hoje/); await dona.foto('d2-copia');
  const arq = path.join(copia, c.nome); fs.writeFileSync(arq, c.texto); const ruim = path.join(copia, 'foto.txt'); fs.writeFileSync(ruim, 'oi');
  R.forEach((r) => { r.modo = 'fora'; });
  const novo = async (palavras) => { const p = await abrir(); await p.goto(`${BASE}/agenda.html`); await p.waitForSelector('#e-inicio:not([hidden])'); await p.click('#ja-tenho'); await p.type('#digitadas', palavras); await p.click('#e-digitar button'); await p.type('#pin1', '135791'); await p.type('#pin2', '135791'); await p.click('#e-pin button'); await p.waitForSelector('#tudo:not([hidden])'); return p; };
  const p = await novo(WORDS.join(' ')); await p.ate('#aviso', /Sem conexão/); assert.equal(await p.$(`[data-dia="${DIA}"]`), null); const entrada = await p.$('#copia-arquivo');
  await entrada.uploadFile(ruim); await p.ate('#aviso', /não é uma cópia/); await entrada.uploadFile(arq); await p.waitForSelector(`[data-dia="${DIA}"]`); await p.evaluate((d) => document.querySelector(`[data-dia="${d}"]`).click(), DIA); assert.equal(await p.texto('#lista'), esperado);
  const outra = await novo(generateSeedWords()); await (await outra.$('#copia-arquivo')).uploadFile(arq); await outra.ate('#aviso', /outra agenda/); assert.equal(await outra.$(`[data-dia="${DIA}"]`), null);
  R.forEach((r) => { r.modo = 'normal'; r.ev.clear(); }); await p.click('#atualizar'); await p.ate('#quando', /em dia/); assert.ok(R.every((r) => [...r.ev.values()].some((e) => N.abrirDia(e, privateKeyFromSeedWords(WORDS.join(' ')))?.dia === DIA))); // devolve a agenda aos servidores
  const n = await p.texto('#lista'); await (await p.$('#copia-arquivo')).uploadFile(arq); await p.ate('#aviso', /já estava aqui/); assert.equal(await p.texto('#lista'), n); assert.deepEqual(p.erros, []); assert.deepEqual(dona.erros, []);
});
await caso('12 palavras trancadas por senha: senha fraca e PIN errado não passam; o arquivo não mostra nada e abre em outro celular', async () => {
  const p = dona; const b = '#copia-palavras .btn-principal'; const poe = (o) => p.evaluate((x) => { for (const [k, v] of Object.entries(x)) document.getElementById(k).value = v; }, o); await p.evaluate(() => { window.__copia = null; document.getElementById('copia').open = true; });
  const tenta = async (senha, senha2, pin, re) => { await poe({ 'cp-senha': senha, 'cp-senha2': senha2, 'cp-pin': pin }); await p.click(b); await p.ate('#aviso', re); await p.waitForSelector(`${b}:not([disabled])`); };
  const boa = 'Cachorro azul dança às 7'; await tenta('curta', 'curta', '246810', /14 letras/); await tenta('123456789012345678', '123456789012345678', '246810', /fácil de adivinhar/); await tenta('meu gato bonito 246810', 'meu gato bonito 246810', '246810', /Não use o PIN/); await tenta(boa, boa, '111111', /PIN incorreto/); await tenta(boa, `${boa}x`, '246810', /diferentes/);
  assert.equal(await p.evaluate(() => window.__copia), null); await p.click('#cp-sugerir'); const s = await p.$eval('#cp-senha', (e) => e.value); assert.equal(s.split(' ').length, 6); assert.ok(s.split(' ').every((x) => wordlist.includes(x))); await p.foto('h1-palavras');
  await tenta(boa, `  ${boa.replace(' ', '  ')} `, '246810', /Cópia entregue/); const c = await p.evaluate(() => window.__copia); assert.equal(c.nome, 'palavras-focinhos-trancadas.txt'); assert.deepEqual(Object.keys(JSON.parse(c.texto)).sort(), ['d', 'iv', 'sal', 'tipo', 'v', 'voltas']); assert.equal(await p.$eval('#cp-senha', (e) => e.value), '');
  assert.ok(!WORDS.some((w) => Buffer.from(JSON.parse(c.texto).d, 'base64').toString('latin1').includes(w)) && !c.texto.includes('Cachorro')); assert.ok(!(await p.evaluate(() => JSON.stringify(localStorage))).includes('Cachorro'));
  const arq = path.join(copia, c.nome); fs.writeFileSync(arq, c.texto); const mexido = path.join(copia, 'mexido.txt'); fs.writeFileSync(mexido, JSON.stringify({ ...JSON.parse(c.texto), d: Buffer.from('x'.repeat(90)).toString('base64') }));
  const q = await abrir(); await q.goto(`${BASE}/agenda.html`); await q.waitForSelector('#e-inicio:not([hidden])'); await q.click('#e-inicio .usar-copia'); await q.waitForSelector('#e-copia:not([hidden])'); await q.foto('h2-abrir'); const campo = await q.$('#ec-arquivo');
  const abre = async (f, senha) => { await campo.uploadFile(f); await q.$eval('#ec-senha', (e, x) => { e.value = x; }, senha); await q.click('#e-copia .btn-principal'); }; const livre = () => q.waitForSelector('#e-copia .btn-principal:not([disabled])');
  await abre(path.join(copia, 'foto.txt'), boa); await q.ate('#aviso', /não é a cópia das 12 palavras/); await livre(); await abre(arq, 'outra senha qualquer'); await q.ate('#aviso', /senha não confere/); await livre(); await abre(mexido, boa); await q.ate('#aviso', /senha não confere/); await livre();
  await abre(arq, boa); await q.waitForSelector('#e-pin:not([hidden])'); await q.type('#pin1', '135791'); await q.type('#pin2', '135791'); await q.click('#e-pin button'); await q.ate('#quando', /em dia/); assert.equal(await q.$eval('#meu-codigo', (e) => e.textContent), pub); assert.deepEqual([...p.erros, ...q.erros], []); await q.browserContext().close(); // páginas abertas disputam a conexão com os servidores de teste
});
await caso('Mercado Pago: a agenda marca sozinha pago, vencido e devolvido; vale para horário trocado e para quem paga depois', async () => {
  MP.api = '/api/pix/loja'; await dona.reload(); await dona.waitForSelector('#e-abrir:not([hidden])'); await dona.type('#pin', '246810'); await dona.click('#e-abrir button'); await dona.ate('#quando', /em dia/);
  const cartao = (codigoOuHora) => dona.evaluate((h) => { const x = [...document.querySelectorAll('#falta .ag-item')].filter((e) => e.querySelector('h3').innerText.includes(h)).pop(); return x ? x.innerText : ''; }, codigoOuHora);
  const ver = async (h, re) => { for (let k = 0; k < 40; k++) { await dona.click('#atualizar'); await new Promise((ok) => { setTimeout(ok, 250); }); if (re.test(await cartao(h))) return; } assert.match(await cartao(h), re); };
  const novo = async (hora) => { const p = await abrir(); await ateRevisao(p, hora); await p.espera('pedido'); return p; };
  let p = await novo('17:30'); await p.toca('Pagar entrada'); await p.waitForSelector('.ped-qr svg'); const c1 = MP.ultimo; await ver('17:30', /Pix ainda não pago/);
  MP.fora = true; await ver('17:30', /Pix ainda não pago/); MP.fora = false; MP.estado[c1] = 'pago'; await ver('17:30', /Sinal pago: R\$\s35,00 · Mercado Pago/); await dona.foto('e1-pago');
  p = await novo('14:30'); await p.toca('Pagar entrada'); await p.waitForSelector('.ped-qr svg'); MP.estado[MP.ultimo] = 'vencido'; await ver('14:30', /Sinal/); await ver('14:30', /^(?![\s\S]*ainda não pago)/);
  p = await novo('16:30'); await p.toca('Pagar entrada'); await p.waitForSelector('.ped-qr svg'); const c3 = MP.ultimo; await p.toca('Continuar sem pagar'); await p.espera('final'); await ver('16:30', /Thor/); MP.estado[c3] = 'pago'; await ver('16:30', /Sinal pago/); // desistiu e depois pagou o código antigo
  p = await novo('15:30'); await p.toca('Pedir sem entrada'); await p.espera('final'); await ver('15:30', /Thor/); await p.goto(`${BASE}/pix/index.html`); await p.waitForSelector('#p-gerar'); await p.click('#p-gerar'); await p.waitForSelector('.ped-qr svg'); await ver('15:30', /Pix ainda não pago/); MP.estado[MP.ultimo] = 'pago'; await ver('15:30', /Sinal pago/); assert.deepEqual(p.erros, []);
  await dona.evaluate(() => { [...document.querySelectorAll('#falta .ag-item')].find((e) => /15:30/.test(e.querySelector('h3').innerText)).querySelector('[data-acao=semSinal]').click(); }); await ver('15:30', /^(?![\s\S]*Sinal pago)/); // o dedo da dona vale mais
  MP.estado[c1] = 'devolvido'; await dona.reload(); await dona.waitForSelector('#e-abrir:not([hidden])'); await dona.type('#pin', '246810'); await dona.click('#e-abrir button'); await dona.ate('#quando', /em dia/); await ver('17:30', /Sinal devolvido/); assert.ok(!/Sinal pago/.test(await cartao('15:30'))); assert.deepEqual(dona.erros, []); 
});
await caso('quem pagou tem prioridade: horário guardado sem ninguém mexer; dois pagando, vale quem pagou primeiro; a dona decide', async () => {
  const cartoes = (h) => dona.evaluate((x) => [...document.querySelectorAll('#falta .ag-item')].filter((e) => e.querySelector('h3').innerText.includes(x)).map((e) => e.innerText), h);
  const ver = async (h, fn) => { let c; for (let k = 0; k < 40; k++) { await dona.click('#atualizar'); await new Promise((ok) => { setTimeout(ok, 250); }); c = await cartoes(h); if (fn(c)) return c; } throw new Error(`não chegou: ${JSON.stringify(c)}`); };
  const h = '14:30'; const cheia = Math.floor(3); const p = []; const cods = []; // 4 clientes escolhem o mesmo horário antes de alguém pagar
  for (let k = 0; k <= cheia; k++) { const x = await abrir(); await ateRevisao(x, h); await x.espera('pedido'); p.push(x); }
  for (const x of p.slice(0, 4)) { await x.toca('Pagar entrada'); await x.waitForSelector('.ped-qr svg'); cods.push(MP.ultimo); }
  MP.quando = {}; cods.forEach((c, k) => { MP.estado[c] = 'pago'; MP.quando[c] = 1000 - k; }); // o último a pedir pagou primeiro
  const c = await ver(h, (l) => l.filter((t) => /Sinal pago/.test(t)).length === 4); assert.equal(c.filter((t) => /Pagou, mas o horário já estava cheio/.test(t)).length, 1); assert.equal(c.filter((t) => /Horário guardado/.test(t)).length, 3); await dona.foto('e2-dois-pagaram');
  // agenda publicada: o site não oferece mais o horário, sem a dona confirmar nada
  const busy = () => N.lerDocVagas([...R[0].ev.values()], pub); for (let k = 0; k < 40 && busy().busy[DIA]?.[h]?.caes !== 4; k++) await new Promise((ok) => { setTimeout(ok, 250); }); assert.equal(busy().busy[DIA][h].caes, 4); for (const x of cods) assert.ok(busy().feitos.includes(await N.resumo(x)));
  // agenda fechada (a dona ainda não viu): o serviço do Pix informa e o site esconde do mesmo jeito; o que a agenda já marcou não conta duas vezes
  const outro = '14:00'; const antes = (busy().busy[DIA][outro] || { caes: 0 }).caes; MP.reservas = [{ dia: DIA, vagas: Array(3).fill({ hora: outro, tosa: false }), h: 'novo' }, { dia: DIA, vagas: [{ hora: h, tosa: false }], h: await N.resumo(cods[0]) }];
  const s = await abrir(); await s.goto(`${BASE}/agendar.html?novo=1`); await s.waitForFunction((d, o) => ((window.CONFIG.booking.busy || {})[d] || {})[o], { timeout: 12000 }, DIA, h);
  assert.deepEqual(await s.evaluate((d, a, b) => [window.CONFIG.booking.busy[d][a].caes, window.CONFIG.booking.busy[d][b].caes], DIA, h, outro), [4, antes + 3]); MP.reservas = [];
  // encheu enquanto o cliente decidia: não gera Pix e oferece outro horário
  const q = await abrir(); await ateRevisao(q, '16:30'); await q.espera('pedido'); MP.reservas = [{ dia: DIA, vagas: Array(3).fill({ hora: '16:30', tosa: false }), h: 'z' }]; const n = MP.n; await q.toca('Pagar entrada'); await q.ate('.wz-tela:last-child', /horário acabou de ficar indisponível/); assert.equal(MP.n, n); await q.foto('e3-encheu');
  await q.toca('Escolher outro horário'); await q.espera('hora'); assert.equal(await q.$('[data-hora="16:30"]:not([disabled])'), null); await q.click('[data-hora="17:00"]'); await q.espera('revisao'); await q.click('#wz-continuar'); await q.espera('pedido'); await q.toca('Pagar entrada'); await q.waitForSelector('.ped-qr svg'); MP.reservas = [];
  // pagou com a página fechada, e o horário (o dele) agora consta como cheio: ao voltar, confirma normalmente
  MP.reservas = [{ dia: DIA, vagas: Array(3).fill({ hora: '17:00', tosa: false }), h: 'dele' }]; MP.estado.tela = 'pago'; await q.reload(); await q.espera('final'); assert.match(await q.texto('.final'), /17:00[\s\S]*paga ✓[\s\S]*fica guardado para você/); MP.reservas = []; MP.estado.tela = '';
  await dona.evaluate((x) => [...document.querySelectorAll('#falta .ag-item')].find((e) => e.innerText.includes(x) && /já estava cheio/.test(e.innerText)).querySelector('[data-acao=cancelar]').click(), h); await ver(h, (l) => !l.some((t) => /já estava cheio/.test(t)));
  assert.match(dona.dialogos.pop(), /aplicativo do Mercado Pago/); for (const x of [...p, s, q]) assert.deepEqual(x.erros, []); assert.deepEqual(dona.erros, []); MP.api = '';
});
await caso('dona no controle: vê todos os pagamentos, pausa a entrada e muda o valor; sem as palavras, nada abre', async () => {
  MP.api = '/api/pix/loja'; MP.dona = await criar({ pasta: path.join(copia, 'registros'), site: copia }); const cod = await dona.evaluate(() => document.querySelector('#falta').innerText) && MP.ultimo;
  const pg = (id, codigo, estado, pet) => MP.dona.anotar({ id, transaction_amount: 35, transaction_details: { net_received_amount: 34.65 }, metadata: { tutor: 'Ana <b>', pet, dia: DIA, hora: '14:30' } }, { estado, codigo, quando: Date.now() }); pg(1, cod, 'pago', 'Thor'); pg(2, 'FA222222', 'pago', 'Mel'); pg(2, 'FA222222', 'devolvido', 'Mel');
  const p = dona; await p.reload(); await p.waitForSelector('#e-abrir:not([hidden])'); await p.type('#pin', '246810'); await p.click('#e-abrir button'); await p.ate('#quando', /em dia/); await p.click('#pagamentos summary'); await p.ate('#pg-lista', /Thor · Ana[\s\S]*Pago/);
  const t = await p.texto('#pg-lista'); assert.match(t, /caiu R\$\s34,65[\s\S]*Horário: .+17:00/); assert.match(t, /Mel[\s\S]*Devolvido[\s\S]*não achei na agenda/); assert.match(await p.texto('#pg-situacao'), /neste mês: 1 · R\$\s35,00/); assert.equal(await p.$('#pg-lista b b'), null); await p.foto('f1-pagamentos');
  const salvar = async (v, re) => { await p.$eval('#pg-valor', (e, x) => { e.value = x; }, v); await p.click('#pg-ajustes button'); await p.ate('#pg-situacao', re); await new Promise((ok) => { setTimeout(ok, 1100); }); };
  await salvar('abc', /entre R\$ 1 e R\$ 200/); await salvar('42,50', /Salvo ✓ Entrada de R\$\s42,50/); let c = await abrir(); await ateRevisao(c, '16:00'); await c.espera('pedido'); await c.ate('.wz-tela:last-child', /Pagar entrada de R\$\s42,50/);
  await p.click('#pg-ligada'); await salvar('42,50', /pausada no site/); c = await abrir(); await ateRevisao(c, '16:00'); await c.espera('pedido'); await c.ate('.wz-tela:last-child', /Posso enviar seu pedido/); assert.equal(await c.$('#ped-pix'), null); await c.toca('Enviar pedido'); await c.espera('final'); assert.deepEqual(c.erros, []);
  MP.fora = true; await p.click('#pg-ajustes button'); await p.ate('#pg-situacao', /fora/); MP.fora = false; assert.deepEqual(p.erros, []); MP.api = ''; MP.dona = null;
});
await caso('dona muda limites, dias e horários: o site e o servidor obedecem; outro celular recebe; dá para voltar ao padrão', async () => {
  MP.api = '/api/pix/loja'; MP.dona = await criar({ pasta: path.join(copia, 'registros2'), site: copia }); const p = dona; await p.reload(); await p.waitForSelector('#e-abrir:not([hidden])'); await p.type('#pin', '246810'); await p.click('#e-abrir button'); await p.ate('#quando', /em dia/);
  await p.click('#regras summary'); await p.waitForSelector('#rg-horas button'); await p.foto('g1-regras'); assert.equal(await p.$$eval('#rg-horas [aria-pressed=true]', (l) => l.length), 10); assert.equal(await p.$$eval('#rg-dias [aria-pressed=true]', (l) => l.length), 6);
  const poe = (id, v) => p.$eval(id, (e, x) => { e.value = x; }, v); const toca = (g, v) => p.click(`#${g} [data-v="${v}"]`); const salvar = async (re) => { await p.click('#rg .btn-principal'); await p.ate('#rg-situacao', re); };
  await poe('#rg-comtosa', '4'); await salvar(/não pode caber mais/); await poe('#rg-comtosa', '2'); await poe('#rg-tosas', '3'); await salvar(/não pode passar/); await poe('#rg-tosas', '1');
  const outro = new Date(`${DIA}T12:00:00Z`).getUTCDay() === 1 ? 2 : 1; await poe('#rg-caes', '5'); await toca('rg-horas', '09:00'); await toca('rg-horas', '15:30'); await toca('rg-dias', '0'); await toca('rg-dias', String(outro)); await salvar(/Salvo ✓/); await p.foto('g2-salvo');
  await new Promise((ok) => { setTimeout(ok, 2500); }); await p.ate('#quando', /em dia/); assert.equal(MP.dona.regras().petsAtSameTime, 5); assert.ok((await p.$$eval('#f-hora option', (l) => l.map((o) => o.value))).includes('09:00'));
  const c = await abrir(); await c.goto(`${BASE}/agendar.html?novo=1`); const pronto = (n) => c.waitForFunction((x) => window.__faAgendar && window.CONFIG.booking.petsAtSameTime === x && window.CONFIG.booking.busy, { timeout: 12000 }, n); await pronto(5);
  const h = await c.evaluate((d) => { const A = window.__faAgendar; A.estado().pets = [{ nome: 'X', servico: 'Banho', extras: [] }]; const dias = {}; for (let k = 8; k < 15; k++) { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + k); dias[x.getDay()] = A.horariosDo(window.FA.ymd(x)).length; } return { hs: A.horariosDo(d), dias }; }, DIA);
  assert.ok(h.hs.includes('09:00') && !h.hs.includes('15:30')); assert.ok(h.dias[0] > 0); assert.equal(h.dias[outro], 0); assert.deepEqual(c.erros, []);
  const q = await abrir(); await q.goto(`${BASE}/agenda.html`); await q.waitForSelector('#e-inicio:not([hidden])'); await q.click('#ja-tenho'); await q.type('#digitadas', WORDS.join(' ')); await q.click('#e-digitar button'); await q.type('#pin1', '135791'); await q.type('#pin2', '135791'); await q.click('#e-pin button'); await q.ate('#quando', /em dia/);
  await q.click('#regras summary'); await q.waitForSelector('#rg-horas button'); assert.equal(await q.$eval('#rg-caes', (e) => e.value), '5');
  await p.click('#rg-padrao'); await p.ate('#rg-situacao', /Voltou ao padrão/); await new Promise((ok) => { setTimeout(ok, 2500); }); await p.ate('#quando', /em dia/); await c.goto(`${BASE}/agendar.html?novo=1`); await pronto(3); assert.equal(MP.dona.regras().petsAtSameTime, undefined); assert.deepEqual([...p.erros, ...q.erros], []); await c.browserContext().close(); await q.browserContext().close();
});
await caso('agenda nova: avisa que ainda não recebe pedidos, e os Pix já pagos entram com um toque, uma vez só', async () => {
  const W = generateSeedWords(); const velho = fs.readFileSync(cfgArq, 'utf8'); const p = await abrir(); await p.goto(`${BASE}/agenda.html`); await p.waitForSelector('#e-inicio:not([hidden])');
  await p.click('#ja-tenho'); await p.type('#digitadas', W); await p.click('#e-digitar button'); await p.type('#pin1', '135791'); await p.type('#pin2', '135791'); await p.click('#e-pin button'); await p.ate('#quando', /em dia/); assert.match(await p.texto('#ligar-site'), /ainda não recebe os pedidos/); await p.foto('g3-ligar');
  const cfg = JSON.parse(velho); cfg.agendaLoja.chave = getPublicKey(privateKeyFromSeedWords(W)); fs.writeFileSync(cfgArq, JSON.stringify(cfg)); MP.dona = await criar({ pasta: path.join(copia, 'registros2'), site: copia });
  const pg = (id, codigo, dia, vagas) => MP.dona.anotar({ id, transaction_amount: 1, metadata: { tutor: 'Ana', pet: 'Thor', dia, hora: '14:30', ...(vagas ? { vagas } : {}) } }, { estado: 'pago', codigo, quando: Date.now() }); pg(1, 'FA222222', DIA, '14:30t,15:00'); pg(2, 'FA333333', DIA); pg(3, 'FA444444', '2020-01-01');
  await p.reload(); await p.waitForSelector('#e-abrir:not([hidden])'); await p.type('#pin', '135791'); await p.click('#e-abrir button'); await p.ate('#quando', /em dia/); assert.equal(await p.$eval('#ligar-site', (e) => e.hidden), true);
  await p.click('#pagamentos summary'); await p.ate('#pg-lista', /Pôr na agenda/); assert.equal((await p.$$('[data-trazer]')).length, 2); await p.foto('g4-trazer');
  for (const x of ['FA222222', 'FA333333']) { await p.waitForSelector(`[data-trazer=${x}]`); await p.click(`[data-trazer=${x}]`); await p.waitForFunction((k) => !document.querySelector(`[data-trazer=${k}]`), {}, x); }
  await new Promise((ok) => { setTimeout(ok, 2000); }); const f = await p.texto('#falta'); assert.match(f, /Bem Prático: 3/); assert.match(f, /Thor \(1 de 2\)[\s\S]*Banho e tosa/i); assert.match(f, /Horário guardado/); await p.foto('g5-trazido'); assert.deepEqual(p.erros, []); await p.browserContext().close(); fs.writeFileSync(cfgArq, velho); MP.api = ''; MP.dona = null;
});
await caso('tudo fora do ar: o cliente cai no caminho do WhatsApp de hoje', async () => {
  R.forEach((r) => { r.modo = 'fora'; }); const p = await abrir(); await ateRevisao(p, '14:00'); await p.espera('pedido'); await p.toca('Pagar entrada'); await p.ate('.wz-tela:last-child', /Não consegui enviar/);
  await p.toca('Pedir sem entrada'); await p.espera('final'); assert.match(await p.texto('.final'), /Agora é só confirmar no WhatsApp![\s\S]*Enviar no WhatsApp/); assert.deepEqual(p.avisos, []);
});
await caso('site fora do ar de verdade: o aplicativo da dona abre do próprio celular', async () => {
  R.forEach((r) => { r.modo = 'normal'; }); await nav.close(); const nav2 = await puppeteer.launch({ args: ['--no-sandbox'], headless: true }); // celular novo: com mais de 20 abas abertas, o Chrome segura as conexões novas
  const p = await nav2.newPage(); await p.setViewport({ width: 390, height: 844 });
  await p.goto(`${BASE}/agenda.html`); await p.waitForSelector('#e-inicio:not([hidden])'); await p.click('#ja-tenho'); await p.type('#digitadas', WORDS.join(' ')); await p.click('#e-digitar button'); await p.type('#pin1', '246810'); await p.type('#pin2', '246810'); await p.click('#e-pin button');
  await p.waitForFunction(() => /Em dia/.test(document.getElementById('quando').textContent), { timeout: 15000 }); await new Promise((ok) => setTimeout(ok, 2500));
  site.close(); site.closeAllConnections(); R.forEach((r) => { r.modo = 'fora'; });
  await p.reload(); await p.waitForSelector('#e-abrir:not([hidden])', { timeout: 10000 }); await p.type('#pin', '246810'); await p.click('#e-abrir button'); await p.waitForSelector('#tudo:not([hidden])');
  await p.evaluate((d) => document.querySelector(`[data-dia="${d}"]`).click(), DIA); assert.match(await p.$eval('#lista', (e) => e.innerText), /REX/i); await nav2.close();
});
site.close(); R.forEach((r) => { r.w.clients.forEach((c) => c.terminate()); r.w.close(); }); fs.rmSync(copia, { recursive: true });
console.log(falhas ? `${falhas} falha(s)` : 'Tudo certo'); process.exit(falhas ? 1 : 0);

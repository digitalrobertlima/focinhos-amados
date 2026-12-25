#!/usr/bin/env node
/* Testes do Pix pelo Mercado Pago: serviço e página /pix, com um Mercado Pago de mentira neste computador. Nenhum dinheiro e nenhuma chave real.
   Uso: npm run test:pix   (Node 22+; PUPPETEER_EXECUTABLE_PATH se o Chrome não estiver no padrão; FOTOS=pasta guarda as telas; SO="parte do nome" roda só esse teste) */
import crypto from 'node:crypto'; import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process'; import assert from 'node:assert/strict';
import { main, extras, repassar } from '../servidor-pix/packages/pix/loja/index.js'; import { criar } from '../servidor-pix/oracle/dona.mjs';
import { finalizeEvent, generateSecretKey, getPublicKey } from '../assets/js/vendor/nostr.mjs';

const raiz = path.resolve(import.meta.dirname, '..'); let falhas = 0; let total = 0;
const caso = async (nome, fn) => { if (process.env.SO && !nome.includes(process.env.SO)) return; total++; try { await fn(); console.log(`[OK] ${nome}`); } catch (e) { falhas++; console.error(`[FALHOU] ${nome}\n`, e); } };
const ENV = { PIX_LIGADO: 'sim', MP_ACCESS_TOKEN: 'chave-falsa', MP_WEBHOOK_SECRET: 'segredo-falso', PUBLIC_URL: 'https://loja.teste', ENTRADA_CENTAVOS: '3500', AVISO_URL: 'https://aviso.teste/x' };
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
  if (url.includes('/search?status=')) { const st = url.match(/status=(\w+)/)[1]; const l = [...MP.pagos.values()].filter((x) => x.status === st); const k = Number(url.match(/offset=(\d+)/)[1]); return json(200, { results: l.slice(k, k + 100) }); }
  const busca = url.match(/\/search\?external_reference=(.+)$/); if (busca) return json(200, { results: [...MP.pagos.values()].filter((x) => x.external_reference === busca[1]) });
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
  assert.equal(r.http, 200); assert.equal(r.centavos, 3500); assert.equal(p.transaction_amount, 35); assert.equal(p.external_reference, `focinhos-${r.codigo}-3500`);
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
  p.status = 'approved'; p.transaction_amount = 0.3; assert.equal(await ver(), 'conferir'); p.transaction_amount = 35;
  process.env.ENTRADA_CENTAVOS = '4000'; assert.equal(await ver(), 'pago'); ambiente(); // mudar o preço não estraga um Pix em aberto
});
await caso('estado: sem a senha certa não responde; pagamento de outro projeto não aparece', async () => {
  const r = await chamar({ acao: 'cobrar', ...DADOS });
  assert.equal((await chamar({ acao: 'estado', id: r.id, senha: 'x' })).http, 403); assert.equal((await chamar({ acao: 'estado', id: r.id })).http, 403); assert.equal((await chamar({ acao: 'estado', id: '../x', senha: r.senha })).http, 403);
  MP.pagos.get(r.id).external_reference = 'aposta-123'; assert.equal((await chamar({ acao: 'estado', id: r.id, senha: r.senha })).http, 404);
});
await caso('agenda pergunta pelos códigos: só o estado, sem dado do cliente, e nada além do que ela pediu', async () => {
  const r = await chamar({ acao: 'cobrar', ...DADOS }); const pede = (codigo, centavos = 3500) => chamar({ acao: 'conferir', entradas: [{ codigo, centavos }] });
  assert.deepEqual(await pede(r.codigo), { http: 200, entradas: [{ codigo: r.codigo, estado: 'esperando', quando: 0 }] }); const p = MP.pagos.get(r.id); p.status = 'approved'; p.date_approved = '2026-12-25T10:00:00.000-04:00';
  assert.deepEqual(await pede(r.codigo), { http: 200, entradas: [{ codigo: r.codigo, estado: 'pago', quando: Date.UTC(2026, 11, 25, 14) }] }); assert.equal((await pede(r.codigo, 100)).entradas[0].estado, 'esperando'); // valor trocado não acha
  p.transaction_amount = 1; assert.equal((await pede(r.codigo)).entradas[0].estado, 'conferir'); p.status = 'refunded'; assert.equal((await pede(r.codigo)).entradas[0].estado, 'devolvido');
  for (const x of ['FAX', 'FA222222&x=1', '', null]) assert.equal((await pede(x)).http, 400); assert.equal((await pede('FA222222', 1.5)).http, 400);
  assert.equal((await chamar({ acao: 'conferir', entradas: [] })).http, 400); assert.equal((await chamar({ acao: 'conferir', entradas: Array(11).fill({ codigo: 'FA222222', centavos: 100 }) })).http, 400);
  MP.fora = true; assert.equal((await pede(r.codigo)).http, 502); MP.fora = false;
});
await caso('horário de quem pagou fica guardado: sem dado do cliente, só pagos e futuros; quem chega depois não consegue pagar', async () => {
  MP.pagos.clear(); const dia = futuro(20); const cobra = (vagas, x = {}) => chamar({ acao: 'cobrar', ...DADOS, dia, vagas, ...x }); const v = (hora, tosa = false) => ({ hora, tosa });
  const lista = async (id) => { await avisar(id); return (await chamar({ acao: 'reservados' })).reservas; };
  const a = await cobra([v('14:00', true), v('14:30')]); assert.equal(a.http, 200); assert.equal((await lista(a.id)).length, 0); // só gerou o Pix: não guarda
  const outra = await cobra([v('14:00', true)]); assert.equal(outra.http, 200); // os dois com o Pix aberto ao mesmo tempo
  MP.pagos.get(a.id).status = 'approved'; const l = await lista(a.id); assert.equal(l.length, 1); assert.deepEqual([l[0].dia, l[0].vagas], [dia, [v('14:00', true), v('14:30')]]); assert.ok(!/Ana|Thor|8888|FA[A-Z2-9]{6}/.test(JSON.stringify(l)));
  assert.equal((await cobra([v('14:15', true)])).http, 409); assert.equal((await cobra([v('14:00')])).http, 200); assert.equal((await cobra([v('14:00'), v('14:00')])).http, 409); assert.equal((await cobra([v('14:00', true)], { dia: futuro(21) })).http, 200);
  MP.pagos.get(outra.id).status = 'approved'; assert.equal((await lista(outra.id)).length, 2); // os dois pagaram: os dois aparecem e a agenda decide pela ordem
  MP.pagos.get(a.id).status = 'refunded'; assert.equal((await lista(outra.id)).length, 1); MP.pagos.get(outra.id).metadata.dia = '2020-01-01'; assert.equal((await lista(outra.id)).length, 0);
  for (const x of [[], [{}], [v('99:00')], Array(7).fill(v('14:00')), 'x']) assert.equal((await cobra(x)).http, 400); MP.pagos.clear();
});
await caso('aviso: só com assinatura válida, só avisa a loja se o Mercado Pago confirmar, sem dado do cliente', async () => {
  const r = await chamar({ acao: 'cobrar', ...DADOS }); MP.avisos = [];
  assert.equal((await avisar(r.id, { segredo: 'errado' })).http, 401); assert.equal((await avisar(r.id, { idAssinado: '999' })).http, 401); assert.equal((await chamar({}, { path: '/aviso', queryString: `data.id=${r.id}` })).http, 401);
  assert.equal((await avisar(r.id)).http, 200); assert.equal(MP.avisos.length, 0); // ainda não pagou
  MP.pagos.get(r.id).status = 'approved'; assert.equal((await avisar(r.id)).http, 200); assert.equal(MP.avisos.length, 1); assert.match(MP.avisos[0], /R\$ 35,00/); assert.ok(!/Ana|Thor|8888/.test(MP.avisos[0]));
  MP.avisoFora = true; assert.equal((await avisar(r.id)).http, 200); MP.avisoFora = false;
  assert.equal((await avisar('123456')).http, 200); // o teste do painel usa um número que não existe
});
await caso('Mercado Pago fora do ar: erro claro, e o aviso pede para tentar de novo', async () => {
  const r = await chamar({ acao: 'cobrar', ...DADOS }); MP.fora = true;
  assert.equal((await chamar({ acao: 'cobrar', ...DADOS })).http, 502); assert.equal((await chamar({ acao: 'estado', id: r.id, senha: r.senha })).http, 502); assert.equal((await avisar(r.id)).http, 502); MP.fora = false;
});

await caso('registro próprio: guarda todo Pix pago, sobrevive a reinício e linha cortada, só a dona abre; ela pausa e muda o valor', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fa-reg-')); const pasta = path.join(base, 'registros'); const site = path.join(base, 'site'); const sk = generateSecretKey(); MP.pagos.clear();
  fs.mkdirSync(path.join(site, 'assets/js/vendor'), { recursive: true }); for (const f of ['vendor/nostr.mjs', 'loja-nucleo.mjs']) fs.copyFileSync(path.join(raiz, 'assets/js', f), path.join(site, 'assets/js', f)); fs.writeFileSync(path.join(site, 'config.json'), JSON.stringify({ agendaLoja: { chave: getPublicKey(sk) } }));
  const ligar = async () => { const d = await criar({ pasta, site }); extras.anotar = d.anotar; extras.ajustes = d.ajustes; extras.regras = d.regras; return d; }; const linhas = () => fs.readFileSync(path.join(pasta, 'pagamentos.jsonl'), 'utf8').trim().split('\n');
  let seg = 0; const pede = (d, acao, dados = {}, { chave = sk, na = acao, em = Math.floor(Date.now() / 1000) + (seg += 1) } = {}) => { const [http, r] = d.responder(JSON.stringify({ acao, prova: finalizeEvent({ kind: 27235, created_at: em, tags: [['acao', na]], content: JSON.stringify(dados) }, chave) }), 3500); return { http, ...r }; };
  try {
    let d = await ligar(); const a = await chamar({ acao: 'cobrar', ...DADOS }); assert.equal(d.quantos(), 0); const p = MP.pagos.get(a.id); Object.assign(p, { status: 'approved', date_approved: '2026-12-25T10:00:00.000-04:00', transaction_details: { net_received_amount: 34.65 } });
    await avisar(a.id); await avisar(a.id); await chamar({ acao: 'estado', id: a.id, senha: a.senha }); assert.equal(linhas().length, 1); assert.equal(fs.statSync(path.join(pasta, 'pagamentos.jsonl')).mode & 0o77, 0); assert.ok(!/8888/.test(linhas()[0]));
    const escapou = await chamar({ acao: 'cobrar', ...DADOS, pet: 'Mel' }); MP.pagos.get(escapou.id).status = 'approved'; // pagou com a máquina desligada: o aviso se perdeu
    fs.appendFileSync(path.join(pasta, 'pagamentos.jsonl'), '{"id":"9","est'); d = await ligar(); assert.equal(d.quantos(), 1); assert.equal(await repassar(), true); assert.equal(d.quantos(), 2);
    const v = pede(d, 'pagamentos'); assert.equal(v.http, 200); assert.deepEqual(v.ajustes, { ligada: true, centavos: 3500 }); const x = v.pagamentos.find((q) => q.codigo === a.codigo); assert.deepEqual([x.nome, x.pet, x.estado, x.centavos, x.caiu], ['Ana', 'Thor', 'pago', 3500, 3465]);
    p.status = 'refunded'; await repassar(); p.status = 'approved'; await repassar(); d = await ligar(); assert.equal(pede(d, 'pagamentos').pagamentos.find((q) => q.codigo === a.codigo).estado, 'devolvido'); assert.ok(linhas().some((l) => l.includes(a.codigo) && l.includes('"pago"'))); // o histórico continua lá
    // quem não é a dona não vê nem muda nada
    const agora = Math.floor(Date.now() / 1000); for (const r of [pede(d, 'pagamentos', {}, { chave: generateSecretKey() }), pede(d, 'pagamentos', {}, { na: 'ajustar' }), pede(d, 'pagamentos', {}, { em: agora - 700 }), pede(d, 'ajustar', { ligada: false, centavos: 100 }, { chave: generateSecretKey() })]) { assert.equal(r.http, 403); assert.equal(r.pagamentos, undefined); }
    for (const c of ['', 'null', '{}', '{"acao":"pagamentos"}', '{"acao":"pagamentos","prova":{"tags":null}}']) assert.ok(d.responder(c, 3500)[0] >= 400);
    { const falsa = finalizeEvent({ kind: 27235, created_at: agora, tags: [['acao', 'ajustar']], content: '{"ligada":true,"centavos":3500}' }, sk); assert.equal(d.responder(JSON.stringify({ acao: 'ajustar', prova: { ...falsa, content: '{"ligada":true,"centavos":100}' } }), 3500)[0], 403); }
    assert.equal(pede(d, 'ajustar', { ligada: true, centavos: 50 }).http, 400); const em = agora + 300; assert.equal(pede(d, 'ajustar', { ligada: true, centavos: 4000 }, { em }).http, 200); assert.equal((await chamar({ acao: 'cobrar', ...DADOS })).centavos, 4000); assert.equal(pede(d, 'ajustar', { ligada: true, centavos: 3500 }, { em }).http, 409);
    assert.equal(pede(d, 'ajustar', { ligada: false, centavos: 4000 }, { em: em + 1 }).http, 200); d = await ligar(); assert.equal((await chamar({ acao: 'valor' })).centavos, 0); assert.equal((await chamar({ acao: 'cobrar', ...DADOS })).http, 503); assert.equal((await chamar({ acao: 'estado', id: escapou.id, senha: escapou.senha })).estado, 'pago'); // pausada, mas quem já pagou continua valendo
    // limites que a dona mudou valem também para quem vai pagar, sobrevivem a reinício, e agenda nova começa sem eles
    pede(d, 'ajustar', { ligada: true, centavos: 3500 }, { em: em + 2 }); const dia = futuro(30); const n = (k) => chamar({ acao: 'cobrar', ...DADOS, dia, vagas: Array(k).fill({ hora: '14:00', tosa: false }) }); assert.equal((await n(4)).http, 409);
    assert.equal(pede(d, 'regras', { em: 5, v: { petsAtSameTime: 4 } }).regrasEm, 5); assert.equal((await n(4)).http, 200); assert.equal((await n(5)).http, 409); assert.equal(pede(d, 'regras', { em: 4, v: { petsAtSameTime: 1 } }).regrasEm, 5); // mais velha não passa por cima
    assert.equal(pede(d, 'regras', { em: 9, v: {} }, { chave: generateSecretKey() }).http, 403); assert.equal(pede(d, 'regras', { v: {} }).http, 400); d = await ligar(); assert.equal((await n(4)).http, 200); assert.equal(pede(d, 'pagamentos').regrasEm, 5);
    const outra = generateSecretKey(); const quantos = d.quantos(); fs.writeFileSync(path.join(site, 'config.json'), JSON.stringify({ agendaLoja: { chave: getPublicKey(outra) } })); d = await ligar();
    assert.equal((await n(4)).http, 409); assert.equal(pede(d, 'pagamentos').http, 403); assert.equal(pede(d, 'pagamentos', {}, { chave: outra }).pagamentos.length, quantos);
  } finally { extras.anotar = null; extras.ajustes = null; extras.regras = null; MP.pagos.clear(); fs.rmSync(base, { recursive: true, force: true }); }
});
await caso('servidor próprio (Oracle): serviço, site, /pix e limites', async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'fa-ora-')); fs.mkdirSync(path.join(pasta, 'site/pix'), { recursive: true }); fs.writeFileSync(path.join(pasta, 'site/pix/index.html'), 'pagina pix'); fs.writeFileSync(path.join(pasta, 'segredo.txt'), 'segredo');
  const f = spawn('node', [path.join(raiz, 'servidor-pix/oracle/servidor.mjs')], { env: { ...process.env, PORT: '0', SITE: path.join(pasta, 'site'), PIX_LIGADO: 'nao', REGISTROS: path.join(pasta, 'registros') } });
  const porta = await new Promise((ok) => { f.stdout.on('data', (d) => { const m = String(d).match(/porta (\d+)/); if (m) ok(m[1]); }); });
  const pedir = (caminho, method = 'GET', corpo) => new Promise((ok, erro) => { const q = http.request({ port: porta, path: caminho, method }, async (r) => { let b = ''; for await (const x of r) b += x; ok({ s: r.statusCode, b, l: r.headers.location }); }); q.on('error', erro); q.end(corpo); });
  try {
    assert.deepEqual([(await pedir('/pix')).s, (await pedir('/pix')).l], [301, '/pix/']); assert.equal((await pedir('/pix/')).b, 'pagina pix');
    for (const x of ['/../segredo.txt', '/%2e%2e/segredo.txt', '/..%2fsegredo.txt', '/%zz']) { const r = await pedir(x); assert.ok(r.s >= 400 && !r.b.includes('segredo'), x); }
    const r = await pedir('/api/pix/loja', 'POST', '{"acao":"valor"}'); assert.equal(r.s, 503); assert.match(r.b, /desligado/); assert.equal((await pedir('/api/pix/loja/aviso', 'POST', '{}')).s, 503); assert.equal((await pedir('/api/pix/loja/dona')).s, 405); assert.equal((await pedir('/api/pix/loja/dona', 'POST', '{"acao":"pagamentos"}')).s, 403);
    assert.equal((await pedir('/api/pix/loja', 'POST', 'x'.repeat(20000)).catch(() => ({ s: 413 }))).s, 413); assert.equal((await pedir('/pix/')).s, 200);
  } finally { f.kill(); fs.rmSync(pasta, { recursive: true, force: true }); }
});

/* ---------- Página ---------- */
const { default: puppeteer } = await import('puppeteer'); const FOTOS = process.env.FOTOS;
const copia = fs.mkdtempSync(path.join(os.tmpdir(), 'fa-pix-')); execFileSync('cp', ['-r', ...fs.readdirSync(raiz).filter((f) => !/^(node_modules|dist|\.git|android)$/.test(f)).map((f) => path.join(raiz, f)), copia]);
const teste = fs.mkdtempSync(path.join(os.tmpdir(), 'fa-pixt-')); execFileSync('cp', ['-r', `${copia}/.`, teste]); execFileSync('node', [path.join(raiz, 'tools/versao-teste.js')], { env: { ...process.env, RAIZ: teste } });
// No lugar da rede da agenda, uma loja de mentira que só anota os pedidos (a de verdade é testada em test:agenda)
const LOJA = []; const pedidos = async () => LOJA;
const LOJA_FALSA = "let n=0;export const novoId=()=>`00000000-0000-4000-8000-${String(++n).padStart(12,'0')}`;export const sortearCodigo=()=>'FAX';export const vagas=async()=>({});export const enviar=(p)=>fetch('/loja-falsa',{method:'POST',body:JSON.stringify(p)});export const pix=()=>{throw new Error('não era para usar');};";
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const servir = async (pasta, api) => {
  const s = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname.startsWith('/api/pix/loja')) {
      let b = ''; for await (const x of q) b += x; const o = await main({ http: { method: q.method, path: u.pathname.slice(13), headers: q.headers, queryString: u.search.slice(1), body: b } }); r.writeHead(o.statusCode, o.headers); return r.end(o.body);
    }
    if (u.pathname === '/loja-falsa') { let b = ''; for await (const x of q) b += x; LOJA.push(JSON.parse(b)); return r.end('{}'); }
    if (u.pathname.endsWith('/pedido-loja.mjs')) { r.writeHead(200, { 'Content-Type': 'text/javascript' }); return r.end(LOJA_FALSA); }
    if (u.pathname === '/pix') { r.writeHead(301, { Location: '/pix/' }); return r.end(); }
    const f = path.join(pasta, u.pathname.endsWith('/') ? `${u.pathname}index.html` : u.pathname); if (!f.startsWith(pasta) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' }); if (u.pathname !== '/config.json' || api === undefined) return r.end(fs.readFileSync(f));
    const c = JSON.parse(fs.readFileSync(f)); c.pixSite.api = api; c.agendaLoja.ativo = true; c.agendaLoja.chave = 'a'.repeat(64); c.booking.closedDates = []; return r.end(JSON.stringify(c));
  }).listen(0); await new Promise((ok) => { s.on('listening', ok); }); return s;
};
const S = await servir(copia, '/api/pix/loja'); const D = await servir(copia); const T = await servir(teste);
const base = (s) => `http://localhost:${s.address().port}`;
const nav = await puppeteer.launch({ args: ['--no-sandbox'], headless: true });
async function abrir(s, caminho = '/pix', largura = 390, preparar) {
  const c = await nav.createBrowserContext(); const p = await c.newPage(); p.erros = []; await p.setViewport({ width: largura, height: 844, isMobile: true, hasTouch: true }); await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  p.on('pageerror', (e) => { if (p.url() !== 'about:blank') p.erros.push(String(e)); }); p.on('console', (m) => { if (/Content Security Policy/.test(m.text())) p.erros.push(m.text()); });
  await p.evaluateOnNewDocument(() => { ServiceWorkerContainer.prototype.register = async () => {}; }); if (preparar) await p.evaluateOnNewDocument(...preparar); await p.goto(base(s) + caminho); return p;
}
const texto = (p, t, ms = 15000) => p.waitForFunction((x) => document.body.innerText.includes(x), { timeout: ms }, t);
const foto = async (p, n) => { if (FOTOS) { await new Promise((ok) => { setTimeout(ok, 400); }); await p.screenshot({ path: path.join(FOTOS, `${n}.png`), fullPage: true }); } };
const ultimo = () => [...MP.pagos.values()].at(-1);
const semSobra = async (p) => { assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'a página passa da largura'); assert.deepEqual(p.erros, []); };
const toca = async (p, t) => { await p.waitForFunction((x) => [...document.querySelectorAll('button, a')].some((b) => b.offsetParent && b.textContent.includes(x)), { timeout: 15000 }, t); await p.evaluate((x) => [...document.querySelectorAll('button, a')].filter((b) => b.offsetParent && b.textContent.includes(x)).pop().click(), t); };
const naTela = (p, id) => p.waitForFunction((x) => window.__faAgendar && window.__faAgendar.tela() === x, { timeout: 15000 }, id);
const DIA = (() => { const d = new Date(Date.now() + 9 * 864e5); while (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })();
/* Cliente que já respondeu tudo no agendamento e está na revisão */
const pronto = (servico = 'Banho') => [(dia, servico) => {
  if (sessionStorage.getItem('ja') || !location.pathname.includes('agendar')) return; sessionStorage.setItem('ja', '1');
  const pet = { nome: 'Thor', especie: 'Cachorro', porte: 'Médio', pelo: 'Curto', temperamento: 'Manso', servico, extras: [], perfume: 'Suave', acessorio: 'Nenhum', temSaude: false, saude: '', maisUm: false };
  localStorage.setItem('fa:rascunho:v1', JSON.stringify({ t: Date.now(), pilha: [{ id: 'revisao', i: 0 }], S: { pets: [pet], dia, hora: '15:00', vem: 'loja', tutor: { nome: 'Ana', tel: '(31) 98888-7777' } } }));
}, DIA, servico];
const ateEntrada = async (s, servico, largura) => { const p = await abrir(s, '/agendar.html', largura, pronto(servico)); await naTela(p, 'revisao'); await p.click('#wz-continuar'); await naTela(p, 'pedido'); return p; };
const zap = (p) => p.$eval('#btn-zap', (a) => decodeURIComponent(a.href));

await caso('agendamento: paga a entrada sem digitar nada; os dados vêm da ficha e a tela confirma sozinha', async () => {
  const p = await ateEntrada(S); await texto(p, 'É opcional'); assert.ok(await p.$eval('#ped-sem', (e) => e.getBoundingClientRect().bottom < 760), 'as duas opções cabem na tela'); await texto(p, 'R$\u00a035,00'); await foto(p, '1-escolha'); await semSobra(p); LOJA.length = 0;
  await toca(p, 'Pagar entrada'); await texto(p, 'Esperando o pagamento'); const m = ultimo(); assert.equal(m.transaction_amount, 35); assert.deepEqual({ ...m.metadata, codigo: '' }, { codigo: '', tutor: 'Ana', telefone: '31988887777', pet: 'Thor', dia: DIA, hora: '15:00', vagas: '15:00' });
  assert.equal(await p.$$eval('.wz-tela:last-child input', (l) => l.length), 0); assert.deepEqual((await pedidos(p)).map((x) => [x.pix, x.codigo]), [[3500, m.metadata.codigo]]); await foto(p, '2-pagar'); await semSobra(p);
  const n = MP.pagos.size; await p.reload(); await texto(p, 'Esperando o pagamento'); assert.equal(MP.pagos.size, n); // recarregar não gera outro
  m.status = 'approved'; await naTela(p, 'final'); await texto(p, 'Entrada de R$\u00a035,00 paga'); await foto(p, '3-final-pago'); assert.match(await zap(p), /código FA\w+ • paga/); await semSobra(p);
  await p.goto(`${base(S)}/pix`); await texto(p, 'Pagamento confirmado!'); // não cobra de novo
});
await caso('agendamento: a entrada é opcional; dá para concluir sem Pix e pagar depois em /pix, sem digitar', async () => {
  const p = await ateEntrada(S, 'Banho', 320); const n = MP.pagos.size; await toca(p, 'Pedir sem entrada'); await naTela(p, 'final'); await texto(p, 'Pedido enviado!'); assert.equal(MP.pagos.size, n); assert.ok(!/entrada/i.test(await zap(p))); await foto(p, '4-final-sem-pagar'); await semSobra(p);
  await toca(p, 'Pagar a entrada'); await texto(p, 'Gerar o Pix'); await texto(p, 'Thor'); await texto(p, 'Ana'); assert.equal(await p.$('input'), null); await foto(p, '5-pagar-depois'); await semSobra(p);
  MP.fora = true; await calado(async () => { await toca(p, 'Gerar o Pix'); await texto(p, 'Tente de novo'); }); MP.fora = false; await p.evaluate(() => { const b = document.querySelector('#p-gerar'); b.click(); b.click(); }); await texto(p, 'Esperando o pagamento'); assert.equal(MP.pagos.size, n + 1);
  await p.goto('about:blank'); ultimo().status = 'approved'; await p.goto(`${base(S)}/pix`); await texto(p, 'Pagamento confirmado!'); await semSobra(p); await p.reload(); await texto(p, 'Pagamento confirmado!');
});
await caso('agendamento: desistir do Pix, Pix vencido e valor diferente nunca prendem o cliente', async () => {
  let p = await ateEntrada(S); await toca(p, 'Pagar entrada'); await toca(p, 'Continuar sem pagar'); await naTela(p, 'final'); assert.ok(!/entrada/i.test(await zap(p)));
  p = await ateEntrada(S); await toca(p, 'Pagar entrada'); await texto(p, 'Esperando o pagamento'); ultimo().status = 'cancelled'; await texto(p, 'Este Pix venceu'); await foto(p, '6-vencido'); await toca(p, 'Gerar outro Pix'); await texto(p, 'Esperando o pagamento');
  Object.assign(ultimo(), { status: 'approved', transaction_amount: 1 }); await calado(() => texto(p, 'precisa conferir')); await toca(p, 'Continuar'); await naTela(p, 'final'); assert.ok(!/paga ✓/.test(await p.$eval('.final', (e) => e.innerText))); await semSobra(p);
  p = await ateEntrada(S); await toca(p, 'Pagar entrada'); await texto(p, 'Esperando o pagamento'); ultimo().status = 'approved'; await toca(p, 'Continuar sem pagar'); await naTela(p, 'final'); await texto(p, 'paga ✓'); // pagou e tocou antes de a tela mudar
});
await caso('agendamento: Mercado Pago fora do ar não impede o pedido', async () => {
  MP.fora = true; const p = await ateEntrada(S); await calado(async () => { await toca(p, 'Pagar entrada'); await texto(p, 'Pix está fora do ar'); }); await foto(p, '7-fora'); await toca(p, 'Pedir sem entrada'); await naTela(p, 'final'); await texto(p, 'Pedido enviado!'); MP.fora = false; await semSobra(p);
});
await caso('só cortar a unha não tem entrada', async () => { const p = await ateEntrada(S, 'Só unha'); assert.equal(await p.$('#ped-pix'), null); await toca(p, 'Enviar pedido'); await naTela(p, 'final'); assert.equal(await p.$('#pagar-depois'), null); await p.goto(`${base(S)}/pix`); await texto(p, 'Primeiro, escolha o seu horário'); });
await caso('/pix sem agendamento manda agendar; desligada (como vai para o site) não chama o serviço', async () => {
  const p = await abrir(S); await texto(p, 'Primeiro, escolha o seu horário'); await semSobra(p); const n = MP.pedidos; const q = await abrir(D); await texto(q, 'não está disponível'); assert.equal(MP.pedidos, n); await semSobra(q);
});
await caso('site atualizado: quem já tinha a versão antiga guardada nunca mistura arquivos, e continua abrindo sem internet', async () => {
  // todo import e toda página carregam o número da versão; sem isso o celular pega o arquivo antigo guardado
  const v = JSON.parse(fs.readFileSync(path.join(raiz, 'package.json'), 'utf8')).version; const js = fs.readdirSync(path.join(raiz, 'assets/js')).filter((f) => /\.m?js$/.test(f)).map((f) => `assets/js/${f}`);
  for (const f of js) for (const [t] of fs.readFileSync(path.join(raiz, f), 'utf8').matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']\.[^"']+["']/g)) assert.ok(t.includes(`.js?v=${v}`) || t.includes(`.mjs?v=${v}`), `${f}: ${t}`);
  for (const f of [...fs.readdirSync(raiz).filter((x) => x.endsWith('.html')), 'pix/index.html']) for (const [t] of fs.readFileSync(path.join(raiz, f), 'utf8').matchAll(/(?:src|href)="[^":]*\.(?:m?js|css)[^"]*"/g)) assert.ok(t.endsWith(`?v=${v}"`), `${f}: ${t}`);
  // um celular de verdade: abre a versão 1, o site muda, abre a versão 2
  const novo = fs.mkdtempSync(path.join(os.tmpdir(), 'fa-pixn-')); execFileSync('cp', ['-r', `${copia}/.`, novo]); const troca = (f, a, b) => { const x = path.join(novo, f); const s = fs.readFileSync(x, 'utf8'); assert.ok(s.includes(a), f); fs.writeFileSync(x, s.replace(a, b)); };
  troca('assets/js/loja-nucleo.mjs', 'export function lerRegras', 'export const NOVIDADE = 2;\nexport function lerRegras'); troca('assets/js/agenda-loja.js', "const APP = ", "if (N.NOVIDADE !== 2) throw new Error('arquivos misturados'); document.documentElement.dataset.novo = '1';\nconst APP = ");
  execFileSync('node', [path.join(raiz, 'tools/versao-teste.js')], { env: { ...process.env, RAIZ: novo } }); let pasta = teste;
  const s = http.createServer((q, r) => { const f = path.join(pasta, new URL(q.url, 'http://x').pathname); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); return r.end(fs.readFileSync(f)); }).listen(0); await new Promise((ok) => { s.on('listening', ok); });
  const n2 = await puppeteer.launch({ args: ['--no-sandbox'], headless: true }); try {
    const p = await n2.newPage(); const erros = []; p.on('pageerror', (e) => erros.push(String(e))); const url = `${base(s)}/agenda.html`; const pronta = () => p.waitForSelector('#e-inicio:not([hidden])', { timeout: 15000 });
    await p.goto(url); await pronta(); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(() => navigator.serviceWorker.controller); await p.reload(); await pronta(); await new Promise((ok) => { setTimeout(ok, 1500); });
    assert.ok(await p.evaluate(async () => { for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (r.url.includes('loja-nucleo.mjs')) return true; return false; }), 'a versão antiga não ficou guardada: o teste não prova nada');
    pasta = novo; await p.reload(); await pronta(); assert.deepEqual(erros, []); assert.equal(await p.evaluate(() => document.documentElement.dataset.novo), '1');
    await p.waitForFunction(async () => (await caches.keys()).length === 1, { timeout: 15000, polling: 500 }); s.close(); s.closeAllConnections(); await p.reload(); await pronta(); assert.equal(await p.evaluate(() => document.documentElement.dataset.novo), '1'); assert.deepEqual(erros, []);
  } finally { await n2.close(); s.close(); }
});
await caso('versão de teste: faixa, Pix de mentira e nenhuma chamada ao serviço', async () => {
  const n = MP.pedidos; const p = await ateEntrada(T); assert.ok(await p.$('#faixa-teste')); await toca(p, 'Pagar entrada'); await toca(p, 'Simular Pix vencido'); await toca(p, 'Gerar outro Pix'); await toca(p, 'Simular pagamento'); await naTela(p, 'final'); await texto(p, 'paga ✓'); assert.equal(MP.pedidos, n); assert.match(await zap(p), /\[TESTE\]/); await semSobra(p);
});
await nav.close(); [S, D, T].forEach((s) => s.close()); [copia, teste].forEach((d) => fs.rmSync(d, { recursive: true, force: true }));
console.log(falhas ? `\n${falhas} de ${total} testes falharam.` : `\nTodos os ${total} testes passaram.`); process.exit(falhas ? 1 : 0);

/* Pix da entrada pelo Mercado Pago. Sem banco de dados: quem guarda a cobrança é o próprio Mercado Pago.
   Regras (as mesmas do Bet do Bairro):
   - o valor sai daqui, nunca do site;
   - só a consulta ao Mercado Pago diz se um Pix foi pago; a tela e o aviso só pedem para consultar;
   - valor e referência têm de bater, porque a conta pode receber pagamentos de outros projetos. */
import crypto from 'node:crypto';

const API = 'https://api.mercadopago.com/v1/payments';
const VALIDADE_MIN = 35; // o Mercado Pago aceita no mínimo 30
const PREFIXO = 'focinhos';
const env = (k) => { const v = String(process.env[k] || '').trim(); return /^\$\{.*\}$/.test(v) ? '' : v; }; // variável não preenchida no painel
const limpo = (v, n) => String(v ?? '').replace(/[<>\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const resposta = (statusCode, corpo) => ({ statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify(corpo) });
class Recusa extends Error { constructor(http, msg) { super(msg); this.http = http; } }

/* No servidor próprio, a dona tem registro e ajustes (servidor-pix/oracle/dona.mjs). Sem eles, tudo funciona igual. */
export const extras = { anotar: null, ajustes: null, regras: null };
function anotar(p, a) { if (extras.anotar) try { extras.anotar(p, a); } catch (e) { console.error('Não anotei o pagamento', p.id, e.code || e.name); } }

function ajustes() {
  const centavos = Number(env('ENTRADA_CENTAVOS') || 3500);
  const c = { chave: env('MP_ACCESS_TOKEN'), segredo: env('MP_WEBHOOK_SECRET'), site: env('PUBLIC_URL').replace(/\/+$/, ''), aviso: env('AVISO_URL'), centavos };
  c.ligado = env('PIX_LIGADO') === 'sim' && !!c.chave && !!c.segredo && /^https:\/\//.test(c.site) && Number.isInteger(centavos) && centavos >= 100 && centavos <= 20000;
  if (extras.ajustes) { const a = extras.ajustes(c.centavos); c.centavos = a.centavos; c.pausada = !a.ligada; }
  return c;
}

async function mercadoPago(c, caminho, opcoes = {}) {
  let r; let corpo;
  try {
    r = await fetch(API + caminho, { ...opcoes, headers: { Authorization: `Bearer ${c.chave}`, 'Content-Type': 'application/json', ...opcoes.headers }, signal: AbortSignal.timeout(10000) });
    corpo = await r.json();
  } catch (e) { console.error('Mercado Pago não respondeu:', e.name); throw new Recusa(502, 'O Mercado Pago não respondeu.'); }
  return { http: r.status, corpo };
}

/* Senha de consulta: sem ela, ninguém descobre o estado de um pagamento chutando números. */
const senhaDe = (c, id) => crypto.createHmac('sha256', c.chave).update(`estado:${id}`).digest('hex').slice(0, 32);
const iguais = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem 0/O, 1/I/L
const sortearCodigo = () => `FA${Array.from({ length: 6 }, () => LETRAS[crypto.randomInt(LETRAS.length)]).join('')}`;
const hojeBrasil = (dias = 0) => new Date(Date.now() - 3 * 36e5 + dias * 864e5).toISOString().slice(0, 10);

function conferirDados(d) {
  const x = { nome: limpo(d.nome, 60), pet: limpo(d.pet, 40), tel: String(d.tel || '').replace(/\D/g, ''), dia: String(d.dia || ''), hora: String(d.hora || '') };
  if (x.nome.length < 2) throw new Recusa(400, 'Falta o seu nome.');
  if (!x.pet) throw new Recusa(400, 'Falta o nome do pet.');
  if (!/^\d{10,11}$/.test(x.tel)) throw new Recusa(400, 'Confira o telefone, com DDD.');
  const d2 = new Date(`${x.dia}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.dia) || Number.isNaN(+d2) || d2.toISOString().slice(0, 10) !== x.dia || x.dia < hojeBrasil() || x.dia > hojeBrasil(120)) throw new Recusa(400, 'Confira o dia.');
  if (!HORA.test(x.hora)) throw new Recusa(400, 'Confira o horário.');
  const v = d.vagas === undefined ? [{ hora: x.hora, tosa: false }] : d.vagas; // uma por cão; corte de unha não ocupa horário
  if (!Array.isArray(v) || !v.length || v.length > 6 || v.some((i) => !i || !HORA.test(i.hora))) throw new Recusa(400, 'Confira o horário.');
  x.vagas = v.map((i) => ({ hora: i.hora, tosa: i.tosa === true }));
  return x;
}

/* Horários de quem já pagou. Não há banco de dados: a lista vem do Mercado Pago, que guarda tudo mesmo se esta máquina reiniciar. */
let guardado = { em: 0, chave: '', l: [] };
async function reservas(c, agora = false) {
  if (!agora && guardado.chave === c.chave && Date.now() - guardado.em < 20000) return guardado.l;
  const l = [];
  for (const p of await buscarTodos(c, 'approved')) {
    const a = avaliar(p); const m = p.metadata || {}; if (!a || a.estado !== 'pago' || !(m.dia >= hojeBrasil())) continue;
    const vagas = String(m.vagas || m.hora || '').split(',').map((t) => ({ hora: t.slice(0, 5), tosa: t.endsWith('t') })).filter((v) => HORA.test(v.hora));
    l.push({ dia: m.dia, vagas, h: crypto.createHash('sha256').update(a.codigo).digest('hex').slice(0, 10) }); // h: a agenda reconhece o que ela já marcou
  }
  guardado = { em: Date.now(), chave: c.chave, l }; return l;
}
async function buscarTodos(c, status) {
  const l = [];
  for (let k = 0; k < 10; k++) {
    const { http, corpo } = await mercadoPago(c, `/search?status=${status}&sort=date_created&criteria=desc&range=date_created&begin_date=NOW-125DAYS&end_date=NOW&limit=100&offset=${k * 100}`);
    if (http !== 200 || !Array.isArray(corpo.results)) { console.error('Busca recusada', http); throw new Recusa(502, 'Não consegui consultar agora.'); }
    l.push(...corpo.results); if (corpo.results.length < 100) break;
  }
  return l;
}
/* Repassa no Mercado Pago os últimos 125 dias: o que tiver escapado (máquina desligada, aviso perdido) entra no registro. */
export async function repassar() {
  const c = ajustes(); if (!c.ligado) return false;
  for (const s of ['approved', 'refunded', 'charged_back']) for (const p of await buscarTodos(c, s)) avaliar(p);
  return true;
}
/* As mesmas regras do config.json (booking): 3 cães por horário, 2 se houver tosa, 1 tosa. Valem outras se a dona mudou na agenda. */
const faixa = (h) => `${h.slice(0, 3)}${h.slice(3) < '30' ? '00' : '30'}`;
function cheio(l, x) {
  const { petsAtSameTime = 3, petsComTosa = 2, tosasAtSameTime = 1 } = (extras.regras && extras.regras()) || {};
  return x.vagas.some(({ hora }) => {
    const aqui = (v) => v.filter((i) => faixa(i.hora) === faixa(hora)); const todas = [...aqui(l.filter((r) => r.dia === x.dia).flatMap((r) => r.vagas)), ...aqui(x.vagas)];
    const tosas = todas.filter((i) => i.tosa).length; return tosas > tosasAtSameTime || todas.length > (tosas ? petsComTosa : petsAtSameTime);
  });
}

async function cobrar(c, d) {
  if (c.pausada) throw new Recusa(503, 'A loja não está recebendo entrada agora.');
  const x = conferirDados(d); const codigo = sortearCodigo();
  const l = await reservas(c, true).catch(() => []); // sem a lista, cobra assim mesmo: a loja resolve
  if (cheio(l, x)) throw new Recusa(409, 'Outra pessoa acabou de garantir este horário. Escolha outro.');
  const vence = Date.now() + VALIDADE_MIN * 60000;
  const [ano, mes, dia] = x.dia.split('-');
  const { http, corpo } = await mercadoPago(c, '', {
    method: 'POST', headers: { 'X-Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({
      transaction_amount: c.centavos / 100, payment_method_id: 'pix',
      description: `Entrada ${codigo}: ${x.pet} (${x.nome}), ${dia}/${mes}/${ano} ${x.hora}`,
      external_reference: `${PREFIXO}-${codigo}-${c.centavos}`,
      date_of_expiration: new Date(vence - 3 * 36e5).toISOString().replace('Z', '-03:00'),
      notification_url: `${c.site}/api/pix/loja/aviso?source_news=webhooks`,
      // O Mercado Pago exige um e-mail. Não pedimos o do cliente: vai um endereço da loja, único por cobrança.
      payer: { email: `entrada-${codigo.toLowerCase()}@focinhosamados.com.br`, first_name: x.nome },
      metadata: { codigo, tutor: x.nome, telefone: x.tel, pet: x.pet, dia: x.dia, hora: x.hora, vagas: x.vagas.map((v) => v.hora + (v.tosa ? 't' : '')).join(',') },
    }),
  });
  const copia = corpo?.point_of_interaction?.transaction_data?.qr_code;
  if (![200, 201].includes(http) || !corpo.id || !copia) { console.error('Pix recusado', http, limpo(corpo?.message, 200)); throw new Recusa(502, 'Não consegui gerar o Pix agora.'); }
  const id = String(corpo.id);
  return { id, senha: senhaDe(c, id), codigo, centavos: c.centavos, copia, vence };
}

const ESTADOS = { approved: 'pago', pending: 'esperando', in_process: 'esperando', authorized: 'esperando', cancelled: 'vencido', rejected: 'vencido', refunded: 'devolvido', charged_back: 'devolvido' };
function avaliar(corpo) {
  const ref = String(corpo.external_reference || '').match(/^focinhos-(FA[A-Z2-9]{6})-(\d+)$/);
  if (!ref) return null; // pagamento de outro projeto da mesma conta
  let estado = ESTADOS[corpo.status] || 'esperando';
  if (estado === 'pago' && Math.round(Number(corpo.transaction_amount) * 100) !== Number(ref[2])) { console.error('Valor não confere', corpo.id); estado = 'conferir'; }
  const a = { estado, codigo: ref[1], centavos: Number(ref[2]), quando: Date.parse(corpo.date_approved) || 0 }; anotar(corpo, a); return a;
}
async function consultar(c, id) {
  const { http, corpo } = await mercadoPago(c, `/${id}`);
  if (http === 404) return null;
  if (http !== 200) { console.error('Consulta recusada', http); throw new Recusa(502, 'Não consegui consultar agora.'); }
  return avaliar(corpo);
}
/* A agenda da loja pergunta pelos códigos que ela já tem. Devolve só o estado de cada um, sem nenhum dado do cliente. */
async function conferir(c, d) {
  const l = Array.isArray(d.entradas) ? d.entradas : [];
  if (!l.length || l.length > 10 || l.some((e) => !e || !/^FA[A-Z2-9]{6}$/.test(e.codigo) || !Number.isInteger(e.centavos) || e.centavos < 1 || e.centavos > 100000)) throw new Recusa(400, 'Pedido inválido.');
  return { entradas: await Promise.all(l.map(async ({ codigo, centavos }) => {
    const { http, corpo } = await mercadoPago(c, `/search?external_reference=${PREFIXO}-${codigo}-${centavos}`);
    if (http !== 200 || !Array.isArray(corpo.results)) { console.error('Busca recusada', http); throw new Recusa(502, 'Não consegui consultar agora.'); }
    const p = corpo.results.map(avaliar).find((x) => x && x.codigo === codigo && x.centavos === centavos); // confere de novo o que a busca trouxe
    return { codigo, estado: p ? p.estado : 'esperando', quando: p ? p.quando : 0 };
  })) };
}

export function assinaturaValida(cab, dataId, segredo) {
  const partes = Object.fromEntries(String(cab['x-signature'] || '').split(',').map((p) => p.trim().split('=')).filter((p) => p.length === 2));
  if (!segredo || !partes.ts || !partes.v1) return false;
  const pedido = cab['x-request-id'];
  const texto = `${dataId ? `id:${dataId.toLowerCase()};` : ''}${pedido ? `request-id:${pedido};` : ''}ts:${partes.ts};`;
  return iguais(crypto.createHmac('sha256', segredo).update(texto).digest('hex'), partes.v1);
}

async function aviso(c, http, cab) {
  const id = new URLSearchParams(http.queryString || '').get('data.id') || '';
  if (!assinaturaValida(cab, id, c.segredo)) return resposta(401, { erro: 'Assinatura inválida.' });
  if (!/^\d{1,20}$/.test(id)) return resposta(200, { ok: true });
  const p = await consultar(c, id); // se falhar, responde erro e o Mercado Pago tenta de novo
  if (p?.estado === 'pago') {
    console.log('Entrada paga', p.codigo); guardado.em = 0;
    // Aviso no celular da loja, sem nenhum dado do cliente. É um extra: se cair, o pagamento continua valendo.
    if (c.aviso) await fetch(c.aviso, { method: 'POST', body: `Entrada de R$ ${(p.centavos / 100).toFixed(2).replace('.', ',')} paga. Código ${p.codigo}.`, signal: AbortSignal.timeout(5000) }).catch(() => {});
  }
  return resposta(200, { ok: true });
}

export async function main(evento = {}) {
  const http = evento.http || {}; const c = ajustes();
  const cab = Object.fromEntries(Object.entries(http.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  try {
    if (!c.ligado) return resposta(503, { erro: 'O Pix pelo site está desligado.' });
    if (String(http.method).toUpperCase() !== 'POST') return resposta(405, { erro: 'Use POST.' });
    if (/^\/aviso\/?$/.test(http.path || '')) return await aviso(c, http, cab);
    let d;
    try { d = JSON.parse(http.isBase64Encoded ? Buffer.from(http.body || '', 'base64').toString() : http.body); } catch { d = null; }
    if (!d || typeof d !== 'object') return resposta(400, { erro: 'Pedido inválido.' });
    if (d.acao === 'valor') return resposta(200, { centavos: c.pausada ? 0 : c.centavos }); // 0: a dona pausou a entrada
    if (d.acao === 'cobrar') return resposta(200, await cobrar(c, d));
    if (d.acao === 'reservados') return resposta(200, { reservas: await reservas(c) }); // só dia, hora e tosa: nenhum dado do cliente
    if (d.acao === 'conferir') return resposta(200, await conferir(c, d));
    if (d.acao === 'estado') {
      const id = String(d.id || '');
      if (!/^\d{1,20}$/.test(id) || !iguais(senhaDe(c, id), d.senha || '')) return resposta(403, { erro: 'Pagamento não encontrado.' });
      const p = await consultar(c, id);
      return p ? resposta(200, { estado: p.estado }) : resposta(404, { erro: 'Pagamento não encontrado.' });
    }
    return resposta(400, { erro: 'Pedido inválido.' });
  } catch (e) {
    if (e instanceof Recusa) return resposta(e.http, { erro: e.message });
    console.error('Erro inesperado:', e.name, e.message);
    return resposta(500, { erro: 'Algo deu errado.' });
  }
}

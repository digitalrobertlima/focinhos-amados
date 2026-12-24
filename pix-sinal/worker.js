/* Agenda da loja e entrada por Pix (Mercado Pago) — Cloudflare Worker.
   - O que o CLIENTE pode fazer liga e desliga pelo config.json do site: payments.sinalOnline.ativo.
   - A agenda (tabela itens) é nossa. A dona usa pelo aplicativo (agenda.html), com a chave LOJA_CHAVE.
   - Quem diz se um Pix foi pago é sempre a API do Mercado Pago; tela, aviso e conferência só disparam a consulta.
   - O Google Agenda é só uma cópia opcional: se cair, nada para. */
import { copiar, NOMES } from './google.js';

const MIN = 60e3;
const PIX_VALE = 35 * MIN;     // o mínimo do Mercado Pago é 30 minutos
const SEGURA = PIX_VALE + 5 * MIN; // folga para a confirmação chegar antes de soltar a vaga
const ANTECEDENCIA = 60 * MIN;
const MAX_POR_HORA = 40;       // freio contra abuso
class Erro extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function regras(env) {
  const r = await fetch(`${env.ORIGEM}/config.json`, { cf: { cacheTtl: 60 } }).catch(() => null);
  if (!r || !r.ok) throw new Erro(503, 'Não consegui falar com o site.');
  const c = await r.json();
  return { sinal: (c.payments && c.payments.sinalOnline) || {}, ag: c.booking || {} };
}

async function mp(env, caminho, opcoes = {}) {
  let r;
  try {
    r = await fetch(`${env.MP_API || 'https://api.mercadopago.com'}${caminho}`, {
      ...opcoes, signal: AbortSignal.timeout(10000),
      headers: { Authorization: `Bearer ${env.MP_ACCESS_TOKEN}`, 'Content-Type': 'application/json', ...opcoes.headers },
    });
  } catch { throw new Erro(502, 'O Mercado Pago não respondeu.'); }
  const corpo = await r.json().catch(() => ({}));
  return { status: r.status, corpo };
}

const hojeBH = (agora) => new Date(agora).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const chegada = (dia, hora) => Date.parse(`${dia}T${hora}:00-03:00`);

function validar(p, { sinal, ag }, agora) {
  if (sinal.ativo !== true) throw new Erro(503, 'O pedido pelo site está desligado.');
  if (!/^[0-9a-f-]{36}$/.test(p.id || '')) throw new Erro(400, 'Pedido inválido.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.dia || '') || !Array.isArray(p.vagas) || !p.vagas.length || p.vagas.length > 6) throw new Erro(400, 'Pedido inválido.');
  const horas = ag.arrivalTimes || [];
  const semana = new Date(`${p.dia}T12:00:00Z`).getUTCDay();
  if (Number.isNaN(semana) || (ag.closedWeekdays || [0]).includes(semana) || (ag.closedDates || []).includes(p.dia)) throw new Erro(409, 'Não atendemos nesse dia.');
  for (const v of p.vagas) {
    if (!v || !horas.includes(v.hora)) throw new Erro(400, 'Horário inválido.');
    const t = chegada(p.dia, v.hora);
    if (t < agora + ANTECEDENCIA) throw new Erro(409, 'Esse horário está muito em cima. Combine pelo WhatsApp.');
    if (t > agora + ((ag.maxDaysAhead || 90) + 1) * 24 * 60 * MIN) throw new Erro(409, 'Escolha uma data mais próxima.');
    if (v.tosa && ag.tosaVolta && hojeBH(agora) < ag.tosaVolta && p.dia < ag.tosaVolta) throw new Erro(409, 'A tosa está em pausa nessa data.');
  }
}

const txt = (v, n) => String(v || '').replace(/[<>]/g, ' ').trim().slice(0, n);
const fazerFicha = (p) => JSON.stringify({ pets: p.vagas.map((v) => txt(v.pet, 40)), tutor: txt(p.tutor, 60), tel: txt(p.tel, 20), texto: txt(p.texto, 3000), taxi: p.taxi === true ? 1 : 0 });

function sortearCodigo() {
  const letras = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem 0/O, 1/I/L
  return 'FA-' + [...crypto.getRandomValues(new Uint8Array(5))].map((n) => letras[n % letras.length]).join('');
}

const ver = (s) => ({ id: s.id, codigo: s.codigo, situacao: s.situacao, valor: s.centavos / 100, copia: s.situacao === 'aguardando' ? s.copia : null, expiraEm: s.expira_em - (SEGURA - PIX_VALE) });
const buscar = (env, id) => env.DB.prepare('SELECT * FROM sinais WHERE id=?').bind(id).first();
const soltar = (env, id) => env.DB.batch([
  env.DB.prepare('DELETE FROM vagas WHERE sinal_id=?').bind(id),
  env.DB.prepare('DELETE FROM sinais WHERE id=? AND mp_id IS NULL').bind(id),
]);

async function criar(env, p, urlBase) {
  const agora = Date.now();
  const r = await regras(env);
  validar(p, r, agora);
  const centavos = Math.round(Number(r.sinal.valor) * 100);
  if (!(centavos >= 100)) throw new Erro(503, 'A entrada por Pix está desligada.');
  if (p.vagas.some((v) => v.unha)) throw new Erro(400, 'Pedido inválido.');
  const existe = await buscar(env, p.id);
  if (existe) {
    if (!existe.mp_id) throw new Erro(409, 'Seu Pix está sendo gerado. Tente de novo em instantes.');
    return ver(existe);
  }
  const { n } = await env.DB.prepare('SELECT COUNT(*) n FROM sinais WHERE criado_em>?').bind(agora - 60 * MIN).first();
  if (n >= MAX_POR_HORA) throw new Erro(429, 'Muitos pedidos agora. Combine pelo WhatsApp.');

  const codigo = sortearCodigo();
  const hora = p.vagas.map((v) => v.hora).sort()[0];
  const maxPets = r.ag.petsAtSameTime || 2; const maxTosas = r.ag.tosasAtSameTime || 1;
  const ficha = fazerFicha(p);
  // Uma transação só: a vaga é contada e ocupada no mesmo passo, então duas pessoas não levam a mesma.
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sinais (id,codigo,dia,hora,centavos,expira_em,criado_em,ficha) VALUES (?,?,?,?,?,?,?,?)')
      .bind(p.id, codigo, p.dia, hora, centavos, agora + SEGURA, agora, ficha),
    ...p.vagas.map((v) => env.DB.prepare(
      `INSERT INTO vagas (sinal_id,dia,hora,tosa) SELECT ?1,?2,?3,?4
       WHERE (SELECT COALESCE(SUM(caes),0) FROM ocupacao WHERE dia=?2 AND hora IN (?3,'') AND ate>?5) < ?6
         AND (?4=0 OR (SELECT COALESCE(SUM(tosas),0) FROM ocupacao WHERE dia=?2 AND hora IN (?3,'') AND ate>?5) < ?7)`)
      .bind(p.id, p.dia, v.hora, v.tosa ? 1 : 0, agora, maxPets, maxTosas)),
  ]);
  const ocupou = await env.DB.prepare('SELECT COUNT(*) n FROM vagas WHERE sinal_id=?').bind(p.id).first();
  if (ocupou.n !== p.vagas.length) { await soltar(env, p.id); throw new Erro(409, 'Esse horário acabou de ser reservado. Escolha outro.'); }

  const [, mes, d] = p.dia.split('-');
  let res;
  try {
    res = await mp(env, '/v1/payments', {
      method: 'POST', headers: { 'X-Idempotency-Key': p.id },
      body: JSON.stringify({
        transaction_amount: centavos / 100, payment_method_id: 'pix', external_reference: codigo,
        description: `Entrada (parte do valor) ${d}/${mes} ${hora} ${codigo}`,
        date_of_expiration: new Date(agora + PIX_VALE).toISOString().replace('Z', '+00:00'),
        notification_url: `${urlBase}/aviso?source_news=webhooks`,
        payer: { email: env.PAGADOR_EMAIL },
      }),
    });
    const copia = res.corpo.point_of_interaction?.transaction_data?.qr_code;
    if (![200, 201].includes(res.status) || !res.corpo.id || !copia) {
      console.error('Pix recusado', res.status, res.corpo.message);
      throw new Erro(502, 'Não consegui gerar o Pix agora.');
    }
    await env.DB.prepare('UPDATE sinais SET mp_id=?, copia=? WHERE id=?').bind(String(res.corpo.id), copia, p.id).run();
  } catch (e) { await soltar(env, p.id); throw e; }
  return ver(await buscar(env, p.id));
}

async function sincronizar(env, s) {
  if (!s || !s.mp_id) return s;
  const { status, corpo } = await mp(env, `/v1/payments/${s.mp_id}`);
  if (status !== 200) throw new Erro(502, 'Não consegui conferir o pagamento.');
  let nova = s.situacao;
  if (corpo.status === 'approved' && ['aguardando', 'expirado'].includes(s.situacao)) {
    const confere = corpo.external_reference === s.codigo && Math.round(corpo.transaction_amount * 100) === s.centavos;
    if (confere) nova = 'pago'; else console.error('Pagamento não confere', s.codigo);
  } else if (['cancelled', 'rejected'].includes(corpo.status) && s.situacao === 'aguardando') nova = 'expirado';
  else if (corpo.status === 'refunded') nova = 'devolvido';
  else if (corpo.status === 'charged_back') nova = 'contestado';
  const lote = [env.DB.prepare(`UPDATE sinais SET situacao=?, conferido_em=?${['aguardando', 'pago'].includes(nova) ? '' : ', ficha=NULL'} WHERE id=? AND situacao=?`).bind(nova, Date.now(), s.id, s.situacao)];
  if (nova === 'pago' && s.situacao !== 'pago') {
    // No mesmo passo em que o Pix vira "pago", a vaga segurada vira item da agenda.
    const f = JSON.parse(s.ficha || '{}');
    const { results } = await env.DB.prepare('SELECT * FROM vagas WHERE sinal_id=? ORDER BY rowid').bind(s.id).all();
    // A entrada é uma só: fica no primeiro pet, para não ser descontada duas vezes.
    lote.push(...results.map((v, i) => env.DB.prepare(
      `INSERT OR IGNORE INTO itens (id,dia,hora,tipo,estado,pet,tutor,tel,texto,taxi,entrada,codigo,sinal_id,criado_em)
       SELECT ?,?,?,?,'confirmado',?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM sinais WHERE id=? AND situacao='pago')`)
      .bind(`${s.id}-${i}`, v.dia, v.hora, v.tosa ? 'tosa' : 'banho', f.pets?.[i] || '', f.tutor || '', f.tel || '', f.texto || '', f.taxi || 0, i ? 0 : s.centavos, s.codigo, s.id, Date.now(), s.id)),
    env.DB.prepare("UPDATE sinais SET ficha=NULL WHERE id=? AND situacao='pago'").bind(s.id));
  }
  if (nova === 'devolvido') lote.push(env.DB.prepare("UPDATE itens SET estado='cancelado', google=0 WHERE sinal_id=? AND estado<>'cancelado'").bind(s.id));
  await env.DB.batch(lote);
  return buscar(env, s.id);
}

export async function assinaturaValida(cabecalhos, dataId, segredo) {
  const partes = Object.fromEntries((cabecalhos.get('x-signature') || '').split(',').map((x) => x.trim().split('=')));
  if (!partes.ts || !/^[0-9a-f]{64}$/.test(partes.v1 || '')) return false;
  const pedido = cabecalhos.get('x-request-id');
  const texto = `id:${dataId.toLowerCase()};${pedido ? `request-id:${pedido};` : ''}ts:${partes.ts};`;
  const cod = new TextEncoder();
  const chave = await crypto.subtle.importKey('raw', cod.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', chave, Uint8Array.from(partes.v1.match(/../g), (h) => parseInt(h, 16)), cod.encode(texto));
}

/* Pedido sem entrada: entra na agenda como "a confirmar", sem depender do WhatsApp. Só segura vaga depois de confirmado. */
async function pedir(env, p) {
  const agora = Date.now();
  const r = await regras(env);
  validar(p, r, agora);
  if (await env.DB.prepare('SELECT id FROM itens WHERE id=?').bind(`${p.id}-0`).first()) return { ok: true };
  const { n } = await env.DB.prepare("SELECT COUNT(*) n FROM itens WHERE estado='pedido' AND criado_em>?").bind(agora - 60 * MIN).first();
  if (n >= MAX_POR_HORA) throw new Erro(429, 'Muitos pedidos agora. Combine com a loja.');
  const o = await ocupadas(env, p.dia); const pede = {};
  for (const v of p.vagas) { const q = pede[v.hora] ||= { caes: 0, tosas: 0 }; if (!v.unha) q.caes++; if (v.tosa) q.tosas++; }
  for (const [h, q] of Object.entries(pede)) {
    const ja = o[p.dia]?.[h] || { caes: 0, tosas: 0 }; const dia = o[p.dia]?.[''] || { caes: 0 };
    if (ja.caes >= 99 || dia.caes >= 99 || (q.caes && ja.caes + q.caes > (r.ag.petsAtSameTime || 2)) || (q.tosas && ja.tosas + q.tosas > (r.ag.tosasAtSameTime || 1))) throw new Erro(409, 'Esse horário acabou de ser reservado. Escolha outro.');
  }
  const f = JSON.parse(fazerFicha(p));
  await env.DB.batch(p.vagas.map((v, i) => env.DB.prepare(
    "INSERT OR IGNORE INTO itens (id,dia,hora,tipo,estado,pet,tutor,tel,texto,taxi,criado_em) VALUES (?,?,?,?,'pedido',?,?,?,?,?,?)")
    .bind(`${p.id}-${i}`, p.dia, v.hora, v.unha ? 'unha' : v.tosa ? 'tosa' : 'banho', f.pets[i], f.tutor, f.tel, f.texto, f.taxi, agora)));
  return { ok: true };
}

async function ocupadas(env, de, ate = de) {
  const { results } = await env.DB.prepare('SELECT dia, hora, SUM(caes) caes, SUM(tosas) tosas FROM ocupacao WHERE dia BETWEEN ? AND ? AND ate>? GROUP BY dia, hora').bind(de, ate, Date.now()).all();
  const uso = {};
  for (const v of results) (uso[v.dia] ||= {})[v.hora] = { caes: v.caes, tosas: v.tosas };
  return uso;
}
/* O que o site público vê: só quantidades, nunca nomes. */
async function vagasPublicas(env) {
  const { ag, sinal } = await regras(env);
  if (sinal.ativo !== true) return {};
  const agora = Date.now();
  const uso = await ocupadas(env, hojeBH(agora), hojeBH(agora + (ag.maxDaysAhead || 90) * 24 * 60 * MIN));
  for (const dia of Object.values(uso)) if (dia['']) { delete dia['']; for (const h of ag.arrivalTimes || []) dia[h] = { caes: 99, tosas: 0 }; }
  return uso;
}

/* ---------- Aplicativo da dona ---------- */
async function autorizar(req, env) {
  const chave = env.LOJA_CHAVE || '';
  if (chave.length < 32) throw new Erro(503, 'A chave da loja não foi configurada.');
  const dada = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  const resumo = async (t) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
  const [a, b] = await Promise.all([resumo(chave), resumo(dada)]);
  if (a.reduce((d, x, i) => d | (x ^ b[i]), 0)) throw new Erro(401, 'Código da loja incorreto.');
}
const DIA = /^\d{4}-\d{2}-\d{2}$/; const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
async function daLoja(env, rota, p) {
  const agora = Date.now();
  if (rota === 'GET /loja/agenda') {
    const { results } = await env.DB.prepare(
      'SELECT id,dia,hora,fim,taxi,tipo,estado,pet,tutor,tel,texto,entrada,codigo,no_bp,criado_em FROM itens WHERE dia>=? ORDER BY dia, hora, criado_em LIMIT 1000').bind(hojeBH(agora - 24 * 60 * MIN)).all();
    return { itens: results, agora };
  }
  if (rota === 'POST /loja/marcar') {
    const fechado = p.tipo === 'fechado';
    if (!/^[0-9a-f-]{36}$/.test(p.id || '') || !DIA.test(p.dia || '') || !(HORA.test(p.hora || '') || (fechado && p.hora === '')) || !(fechado || Object.hasOwn(NOMES, p.tipo))) throw new Erro(400, 'Confira o dia, a hora e o serviço.');
    if (p.fim && (!HORA.test(p.fim) || p.fim <= p.hora)) throw new Erro(400, 'O término precisa ser depois do início.');
    if (!fechado && !txt(p.pet, 40)) throw new Erro(400, 'Escreva o nome do pet.');
    await env.DB.prepare("INSERT OR IGNORE INTO itens (id,dia,hora,tipo,estado,pet,tutor,tel,texto,no_bp,criado_em,fim,taxi) VALUES (?,?,?,?,'confirmado',?,?,?,?,?,?,?,?)")
      .bind(p.id, p.dia, p.hora, p.tipo, txt(p.pet, 40), txt(p.tutor, 60), txt(p.tel, 20), txt(p.texto, 1000), fechado ? 1 : 0, agora, p.fim || '', p.taxi ? 1 : 0).run();
    return { ok: true };
  }
  if (rota === 'POST /loja/mudar' && p.acao === 'horario') {
    if (!DIA.test(p.dia || '') || !HORA.test(p.hora || '')) throw new Erro(400, 'Confira o dia e a hora.');
    // Volta para "falta passar": o Bem Prático precisa ser atualizado também.
    const r = await env.DB.prepare("UPDATE itens SET dia=?, hora=?, fim='', segura=1, no_bp=0, google=0 WHERE id=? AND estado<>'cancelado' AND tipo<>'fechado' RETURNING sinal_id").bind(p.dia, p.hora, String(p.id || '')).first();
    if (!r) throw new Erro(404, 'Esse horário foi cancelado ou não existe mais.');
    if (r.sinal_id) await env.DB.prepare('UPDATE sinais SET dia=MAX(dia,?) WHERE id=?').bind(p.dia, r.sinal_id).run(); // segue conferindo devolução até a nova data
    return { ok: true };
  }
  if (rota === 'POST /loja/mudar') {
    const troca = new Map([
      ['bp', "no_bp=1, estado='confirmado', google=0"], // se está no Bem Prático, está marcado
      ['desfazerBp', 'no_bp=0'], ['cancelar', "estado='cancelado', google=0"],
    ]).get(p.acao);
    if (!troca) throw new Erro(400, 'Ação inválida.');
    const r = await env.DB.prepare(`UPDATE itens SET ${troca} WHERE id=? AND estado<>'cancelado' RETURNING id`).bind(String(p.id || '')).first();
    if (!r) throw new Erro(404, 'Esse horário foi cancelado ou não existe mais.');
    return { ok: true };
  }
  throw new Erro(404, 'Não encontrado.');
}

async function conferencia(env) {
  const agora = Date.now();
  const { results } = await env.DB.prepare(
    `SELECT * FROM sinais WHERE mp_id IS NOT NULL AND (situacao='aguardando' OR (situacao='pago' AND dia>=?)) ORDER BY conferido_em LIMIT 15`)
    .bind(hojeBH(agora)).all();
  for (const s of results) {
    try { await sincronizar(env, s); }
    catch (e) {
      console.error('Conferência', s.codigo, e.message);
      await env.DB.prepare('UPDATE sinais SET conferido_em=? WHERE id=?').bind(agora, s.id).run(); // não trava a fila
    }
  }
  const velho = agora - 180 * 24 * 60 * MIN;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM vagas WHERE sinal_id IN (SELECT id FROM sinais WHERE criado_em<? OR (mp_id IS NULL AND expira_em<?))').bind(velho, agora),
    env.DB.prepare('DELETE FROM sinais WHERE criado_em<? OR (mp_id IS NULL AND expira_em<?)').bind(velho, agora),
    env.DB.prepare('DELETE FROM itens WHERE dia<?').bind(hojeBH(velho)),
  ]);
  await copiar(env).catch((e) => console.error(e.message));
}

async function atender(req, env) {
  const url = new URL(req.url);
  const rota = `${req.method} ${url.pathname}`;
  if (rota === 'POST /aviso') {
    const id = url.searchParams.get('data.id') || '';
    if (env.MP_WEBHOOK_SECRET && !(await assinaturaValida(req.headers, id, env.MP_WEBHOOK_SECRET))) throw new Erro(401, 'Assinatura inválida.');
    await sincronizar(env, await env.DB.prepare('SELECT * FROM sinais WHERE mp_id=?').bind(id).first());
    return { ok: true };
  }
  if (url.pathname.startsWith('/loja/')) {
    await autorizar(req, env);
    return daLoja(env, rota, req.method === 'POST' ? (await req.json().catch(() => null)) || {} : {});
  }
  if (rota === 'GET /vagas') return { busy: await vagasPublicas(env) };
  if (rota === 'POST /sinal' || rota === 'POST /pedido') {
    if (req.headers.get('Origin') !== env.ORIGEM) throw new Erro(403, 'Origem não permitida.');
    const p = (await req.json().catch(() => null)) || {};
    return url.pathname === '/sinal' ? criar(env, p, url.origin) : pedir(env, p);
  }
  const m = rota.match(/^GET \/sinal\/([0-9a-f-]{36})$/);
  if (m) {
    let s = await buscar(env, m[1]);
    if (!s) throw new Erro(404, 'Sinal não encontrado.');
    if (['aguardando', 'expirado'].includes(s.situacao)) s = await sincronizar(env, s);
    return ver(s);
  }
  throw new Erro(404, 'Não encontrado.');
}

export default {
  async fetch(req, env, ctx) {
    const cabecalhos = {
      'Access-Control-Allow-Origin': env.ORIGEM, 'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST', 'Cache-Control': 'no-store', Vary: 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabecalhos });
    try {
      const resposta = Response.json(await atender(req, env), { headers: cabecalhos });
      if (req.method === 'POST') ctx.waitUntil(copiar(env).catch((e) => console.error(e.message))); // cópia no Google sem fazer ninguém esperar
      return resposta;
    }
    catch (e) {
      if (!(e instanceof Erro)) console.error(e);
      return Response.json({ erro: e instanceof Erro ? e.message : 'Algo deu errado.' }, { status: e.status || 500, headers: cabecalhos });
    }
  },
  scheduled: (_evento, env) => conferencia(env),
};

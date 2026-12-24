/* Sinal por Pix (Mercado Pago) — Cloudflare Worker.
   - Liga e desliga pelo config.json do site: payments.sinalOnline.ativo. Desligado = não cria cobrança.
   - Quem diz se foi pago é sempre a API do Mercado Pago; tela, aviso e conferência só disparam a consulta.
   - Não guarda nome, telefone nem endereço: só dia, horário, valor e código. */
const MIN = 60e3;
const PIX_VALE = 35 * MIN;     // o mínimo do Mercado Pago é 30 minutos
const SEGURA = PIX_VALE + 5 * MIN; // folga para a confirmação chegar antes de soltar a vaga
const ANTECEDENCIA = 60 * MIN;
const MAX_POR_HORA = 40;       // freio contra abuso
const ATIVO = "(s.situacao='pago' OR (s.situacao='aguardando' AND s.expira_em>?))";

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
  if (sinal.ativo !== true) throw new Erro(503, 'O sinal pelo site está desligado.');
  const centavos = Math.round(Number(sinal.valor) * 100);
  if (!(centavos >= 100)) throw new Erro(503, 'O valor do sinal não foi definido.');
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
  return centavos;
}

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
  const centavos = validar(p, r, agora);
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
  // Uma transação só: a vaga é contada e ocupada no mesmo passo, então duas pessoas não levam a mesma.
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sinais (id,codigo,dia,hora,centavos,expira_em,criado_em) VALUES (?,?,?,?,?,?,?)')
      .bind(p.id, codigo, p.dia, hora, centavos, agora + SEGURA, agora),
    ...p.vagas.map((v) => env.DB.prepare(
      `INSERT INTO vagas (sinal_id,dia,hora,tosa) SELECT ?,?,?,?
       WHERE (SELECT COUNT(*) FROM vagas v JOIN sinais s ON s.id=v.sinal_id WHERE v.dia=? AND v.hora=? AND ${ATIVO}) < ?
         AND (SELECT COALESCE(SUM(v.tosa),0) FROM vagas v JOIN sinais s ON s.id=v.sinal_id WHERE v.dia=? AND v.hora=? AND ${ATIVO}) + ? <= ?`)
      .bind(p.id, p.dia, v.hora, v.tosa ? 1 : 0, p.dia, v.hora, agora, maxPets, p.dia, v.hora, agora, v.tosa ? 1 : 0, maxTosas)),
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
  await env.DB.prepare('UPDATE sinais SET situacao=?, conferido_em=? WHERE id=? AND situacao=?').bind(nova, Date.now(), s.id, s.situacao).run();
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

async function vagasOcupadas(env) {
  const agora = Date.now();
  const { results } = await env.DB.prepare(
    `SELECT v.dia, v.hora, COUNT(*) caes, SUM(v.tosa) tosas FROM vagas v JOIN sinais s ON s.id=v.sinal_id
     WHERE v.dia>=? AND ${ATIVO} GROUP BY v.dia, v.hora`).bind(hojeBH(agora), agora).all();
  const busy = {};
  for (const v of results) (busy[v.dia] ||= {})[v.hora] = { caes: v.caes, tosas: v.tosas };
  return busy;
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
  ]);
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
  if (rota === 'GET /vagas') return { busy: await vagasOcupadas(env) };
  if (rota === 'POST /sinal') {
    if (req.headers.get('Origin') !== env.ORIGEM) throw new Erro(403, 'Origem não permitida.');
    return criar(env, (await req.json().catch(() => null)) || {}, url.origin);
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
  async fetch(req, env) {
    const cabecalhos = {
      'Access-Control-Allow-Origin': env.ORIGEM, 'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST', 'Cache-Control': 'no-store', Vary: 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabecalhos });
    try { return Response.json(await atender(req, env), { headers: cabecalhos }); }
    catch (e) {
      if (!(e instanceof Erro)) console.error(e);
      return Response.json({ erro: e instanceof Erro ? e.message : 'Algo deu errado.' }, { status: e.status || 500, headers: cabecalhos });
    }
  },
  scheduled: (_evento, env) => conferencia(env),
};

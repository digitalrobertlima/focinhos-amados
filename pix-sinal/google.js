/* Cópia da agenda no Google (opcional). Só escreve: quem manda é a nossa agenda. */
const API = 'https://www.googleapis.com/calendar/v3/calendars/';
let token = null; // { valor, ate }

const b64 = (dados) => btoa(typeof dados === 'string' ? dados : String.fromCharCode(...new Uint8Array(dados))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function acesso(env) {
  if (token && token.ate > Date.now()) return token.valor;
  const c = JSON.parse(env.GOOGLE_CREDENCIAL);
  const agora = Math.floor(Date.now() / 1000);
  const corpo = `${b64('{"alg":"RS256","typ":"JWT"}')}.${b64(JSON.stringify({ iss: c.client_email, scope: 'https://www.googleapis.com/auth/calendar.events', aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600 }))}`;
  const der = Uint8Array.from(atob(c.private_key.replace(/-----[^-]+-----|\s/g, '')), (x) => x.charCodeAt(0));
  const chave = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const ass = b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', chave, new TextEncoder().encode(corpo)));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${corpo}.${ass}` }),
  });
  if (!r.ok) throw new Error(`Google não autorizou (${r.status})`);
  const d = await r.json();
  token = { valor: d.access_token, ate: Date.now() + (d.expires_in - 120) * 1000 };
  return token.valor;
}
async function chamar(env, caminho, metodo, corpo) {
  return fetch(`${API}${encodeURIComponent(env.GOOGLE_AGENDA_ID)}/events${caminho}`, {
    method: metodo, signal: AbortSignal.timeout(8000), body: JSON.stringify(corpo),
    headers: { Authorization: `Bearer ${await acesso(env)}`, 'Content-Type': 'application/json' },
  });
}

export const NOMES = { banho: 'Banho', tosa: 'Banho e tosa', unha: 'Unha' };
const reais = (c) => `R$ ${(c / 100).toFixed(2).replace('.', ',')}`;
export function evento(i) {
  const id = `fa${[...i.id].map((x) => x.charCodeAt(0).toString(16)).join('')}`; // fixo: repetir não cria em dobro
  const inicio = Date.parse(`${i.dia}T${i.hora || '08:00'}:00-03:00`);
  const estado = i.estado === 'cancelado' ? 'CANCELADO • ' : i.estado === 'pedido' ? 'A CONFIRMAR • ' : '';
  return {
    id, summary: estado + (i.tipo === 'fechado' ? 'Fechado' : `${i.pet || 'Pet'} • ${NOMES[i.tipo]}${i.entrada ? ` • entrada paga ${reais(i.entrada)}` : ''}`),
    description: [i.tutor && `Tutor: ${i.tutor}`, i.tel && `Telefone: ${i.tel}`, i.codigo && `Código: ${i.codigo}`, i.texto && `\n${i.texto}`, '\nCópia da agenda da loja. Altere pelo aplicativo.'].filter(Boolean).join('\n'),
    start: { dateTime: new Date(inicio).toISOString() }, end: { dateTime: new Date(inicio + (i.hora ? 1 : 12) * 3600e3).toISOString() },
  };
}
/* Manda para o Google o que mudou. Falhou? Fica para a próxima conferência. */
export async function copiar(env) {
  if (!env.GOOGLE_CREDENCIAL || !env.GOOGLE_AGENDA_ID) return;
  const { results } = await env.DB.prepare('SELECT * FROM itens WHERE google=0 ORDER BY criado_em LIMIT 10').all();
  for (const i of results) {
    const e = evento(i);
    let r = await chamar(env, '', 'POST', e);
    if (r.status === 409) r = await chamar(env, `/${e.id}`, 'PUT', e);
    if (!r.ok) throw new Error(`Google não gravou (${r.status})`);
    await env.DB.prepare('UPDATE itens SET google=1 WHERE id=? AND estado=? AND dia=? AND hora=?').bind(i.id, i.estado, i.dia, i.hora).run();
  }
}

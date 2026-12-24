/* Google Agenda da loja. Usa uma conta de serviço com quem a agenda foi compartilhada.
   Regras de leitura (docs/pix-sinal.md): 1 evento = 1 pet, no horário em que começa. */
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

async function chamar(env, caminho, metodo = 'GET', corpo) {
  return fetch(`${API}${encodeURIComponent(env.GOOGLE_AGENDA_ID)}/events${caminho}`, {
    method: metodo, signal: AbortSignal.timeout(8000), body: corpo && JSON.stringify(corpo),
    headers: { Authorization: `Bearer ${await acesso(env)}`, 'Content-Type': 'application/json' },
  });
}

export const conectada = (env) => !!(env.GOOGLE_CREDENCIAL && env.GOOGLE_AGENDA_ID);

const min = (h) => +h.slice(0, 2) * 60 + +h.slice(3, 5);
/* Eventos → ocupação por dia e horário. `vistos` = sinais que já viraram evento. */
export function ocupacao(eventos, horarios) {
  const uso = {}; const vistos = new Set();
  const somar = (dia, hora, caes, tosas) => { const d = uso[dia] ||= {}; const o = d[hora] ||= { caes: 0, tosas: 0 }; o.caes += caes; o.tosas += tosas; };
  for (const e of eventos) {
    if (e.status === 'cancelled') continue;
    const sinal = e.extendedProperties?.private?.sinal; if (sinal) vistos.add(sinal);
    const t = (e.summary || '').trim();
    if (/^(cancelad|desmarcad|a confirmar)/i.test(t)) continue; // pedido sem entrada só ocupa vaga depois que a dona confirma
    const fechado = /^(fechad|bloquead|folga|n[ãa]o atend)/i.test(t);
    if (e.start.date) { // dia inteiro: só fecha se o título disser
      if (fechado) for (let d = new Date(`${e.start.date}T12:00Z`); d.toISOString().slice(0, 10) < e.end.date; d.setUTCDate(d.getUTCDate() + 1)) horarios.forEach((h) => somar(d.toISOString().slice(0, 10), h, 99, 0));
      continue;
    }
    const dia = e.start.dateTime.slice(0, 10); const ini = min(e.start.dateTime.slice(11, 16));
    if (fechado) {
      const fim = e.end.dateTime.slice(0, 10) > dia ? 1440 : min(e.end.dateTime.slice(11, 16));
      horarios.filter((h) => min(h) + 30 > ini && min(h) < fim).forEach((h) => somar(dia, h, 99, 0));
      continue;
    }
    if (/unha/i.test(t) && !/banho|tosa/i.test(t)) continue; // só unha não ocupa vaga de banho
    const hora = horarios.find((h) => ini >= min(h) && ini < min(h) + 30);
    if (hora) somar(dia, hora, +(t.match(/\b([2-9])\s*(c[ãa]es|cachorros|pets)/i)?.[1] || 1), /tosa/i.test(t) ? 1 : 0);
  }
  return { uso, vistos };
}

export async function ler(env, de, ate, horarios) {
  const eventos = []; let pagina = '';
  do {
    const q = new URLSearchParams({ timeMin: `${de}T00:00:00-03:00`, timeMax: `${ate}T23:59:59-03:00`, singleEvents: 'true', timeZone: 'America/Sao_Paulo', maxResults: '1000', fields: 'nextPageToken,items(status,summary,start,end,extendedProperties)' });
    if (pagina) q.set('pageToken', pagina);
    const r = await chamar(env, `?${q}`);
    if (!r.ok) throw new Error(`Agenda não abriu (${r.status})`);
    const d = await r.json(); eventos.push(...(d.items || [])); pagina = d.nextPageToken;
  } while (pagina);
  return ocupacao(eventos, horarios);
}

const idEvento = (id, i) => `fa${id.replace(/-/g, '')}${i}`; // fixo: repetir não cria evento em dobro
const reais = (c) => `R$ ${(c / 100).toFixed(2).replace('.', ',')}`;

export async function marcar(env, s, vagas) {
  const f = JSON.parse(s.ficha || '{}'); const pago = !!s.centavos;
  for (const [i, v] of vagas.entries()) {
    const inicio = Date.parse(`${v.dia}T${v.hora}:00-03:00`);
    const r = await chamar(env, '', 'POST', {
      id: idEvento(s.id, i),
      summary: `${pago ? '' : 'A CONFIRMAR • '}${f.pets?.[i] || 'Pet'} • ${v.unha ? 'Unha' : v.tosa ? 'Banho e tosa' : 'Banho'}${pago ? ` • entrada paga ${reais(s.centavos)}` : ''}`,
      description: [f.tutor && `Tutor: ${f.tutor}`, f.tel && `WhatsApp: ${f.tel}`, pago ? `Entrada: ${reais(s.centavos)}${vagas.length > 1 ? ' (uma só para todos os pets)' : ''}. Descontar do valor final.\nCódigo: ${s.codigo}` : 'Sem entrada.', '\nPASSAR PARA O BEM PRÁTICO:\n1. Tem vaga nesse horário?\n2. O pet já tem foto? Sem foto = primeira vez.\n3. Confirme com o tutor.\n4. Escreva OK no começo do título.', f.texto && `\n${f.texto}`].filter(Boolean).join('\n'),
      start: { dateTime: new Date(inicio).toISOString() }, end: { dateTime: new Date(inicio + 3600e3).toISOString() },
      extendedProperties: { private: { sinal: s.id } },
    });
    if (!r.ok && r.status !== 409) throw new Error(`Agenda não gravou (${r.status})`);
  }
}

/* Entrada devolvida: não apaga nada da agenda, só avisa no título (e a vaga volta). */
export async function cancelar(env, s, vagas) {
  for (const i of vagas.keys()) {
    const r = await chamar(env, `/${idEvento(s.id, i)}`, 'PATCH', { summary: `CANCELADO • entrada devolvida • ${s.codigo}` });
    if (!r.ok && ![404, 410].includes(r.status)) throw new Error(`Agenda não atualizou (${r.status})`);
  }
}

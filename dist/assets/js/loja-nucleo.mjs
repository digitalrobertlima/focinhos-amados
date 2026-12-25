/* Regras da agenda da loja, sem tela e sem rede (usadas pelo site, pelo aplicativo da dona e pelos testes). */
import { generateSecretKey, getPublicKey, finalizeEvent, verifyEvent, getEventHash, nip44 } from './vendor/nostr.mjs?v=0.4.14';

export const DIA = /^\d{4}-\d{2}-\d{2}$/;
export const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const KIND_DOC = 30078; // documento que se substitui (NIP-78)
export const D_VAGAS = 'focinhos:vagas';
const agoraS = () => Math.floor(Date.now() / 1000);
const txt = (v, n) => String(v ?? '').replace(/[<>]/g, ' ').trim().slice(0, n);

/* ---------- Vagas ---------- */
/* Até 3 cães por horário; se houver tosa no horário, até 2 no total. No máximo 1 tosa. */
export function cabe(ja, quer, ag = {}) {
  const tosas = ja.tosas + quer.tosas; const caes = ja.caes + quer.caes;
  if (ja.caes >= 99 || tosas > (Number(ag.tosasAtSameTime) || 1)) return false;
  return !quer.caes || caes <= (tosas ? Number(ag.petsComTosa) || 2 : Number(ag.petsAtSameTime) || 3);
}
/* A dona pode marcar 14:15; para as vagas isso conta como 14:00. */
export const faixa = (h) => `${h.slice(0, 3)}${h.slice(3) < '30' ? '00' : '30'}`;
export const ocupa = (i) => i.tipo !== 'unha' && (i.estado === 'confirmado' || (i.estado === 'pedido' && !!i.segura));
/* O que o site pode saber: só quantidades por horário, nunca nomes. */
export function ocupacao(itens, hoje, horarios) {
  const uso = {};
  for (const i of itens) {
    if (i.dia < hoje || !ocupa(i)) continue;
    const fechado = i.tipo === 'fechado';
    for (const h of i.hora ? [faixa(i.hora)] : horarios) {
      const o = (uso[i.dia] ||= {})[h] ||= { caes: 0, tosas: 0 };
      o.caes += fechado ? 99 : 1; if (i.tipo === 'tosa') o.tosas += 1;
    }
  }
  return uso;
}
/* Limites, dias e horários que a dona mudou na agenda. Só vem o que é diferente do config.json; o resto continua valendo de lá. */
export function lerRegras(r) {
  if (!r || typeof r !== 'object' || !(Number(r.em) > 0) || !r.v || typeof r.v !== 'object') return null;
  const v = {}; const x = r.v; const lista = (a, ok, min, max) => Array.isArray(a) && a.length >= min && a.length <= max && a.every(ok) && new Set(a).size === a.length;
  for (const [k, max] of [['petsAtSameTime', 20], ['petsComTosa', 20], ['tosasAtSameTime', 10]]) if (Number.isInteger(x[k]) && x[k] >= 1 && x[k] <= max) v[k] = x[k];
  if (lista(x.arrivalTimes, (h) => typeof h === 'string' && HORA.test(h) && /[03]0$/.test(h), 1, 48)) v.arrivalTimes = [...x.arrivalTimes].sort();
  if (lista(x.closedWeekdays, (d) => Number.isInteger(d) && d >= 0 && d <= 6, 0, 6)) v.closedWeekdays = [...x.closedWeekdays].sort();
  if (x.tosaVolta === '' || (typeof x.tosaVolta === 'string' && DIA.test(x.tosaVolta))) v.tosaVolta = x.tosaVolta;
  if (lista(x.reabertos, (d) => typeof d === 'string' && DIA.test(d), 1, 60)) v.reabertos = [...x.reabertos].sort();
  return { em: Number(r.em), v };
}
export function aplicarRegras(base, regras) {
  const { reabertos = [], ...v } = (regras && regras.v) || {};
  return { ...base, ...v, closedDates: (base.closedDates || []).filter((d) => !reabertos.includes(d)) };
}
/* Pedaço embaralhado do código do Pix: serve para dizer "este eu já marquei" sem mostrar o código. */
export const resumo = async (codigo) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codigo))).slice(0, 10);
/* feitos: entradas pagas que a dona já tem na agenda. Para essas vale o que ela decidiu, mesmo que tenha mudado o horário. */
export const docVagas = (sk, busy, em, feitos = [], regras = null) => finalizeEvent({ kind: KIND_DOC, created_at: em, tags: [['d', D_VAGAS]], content: JSON.stringify({ v: 1, busy, feitos, ...(regras ? { regras } : {}) }) }, sk);
export function lerVagas(eventos, pub) { return lerDocVagas(eventos, pub).busy; }
export function lerDocVagas(eventos, pub) {
  const e = eventos.filter((x) => x.kind === KIND_DOC && x.pubkey === pub && x.tags.some((t) => t[0] === 'd' && t[1] === D_VAGAS)).sort((a, b) => b.created_at - a.created_at)[0];
  try { const { busy, feitos, regras } = JSON.parse(e.content); return { busy: busy && typeof busy === 'object' ? busy : {}, feitos: Array.isArray(feitos) ? feitos : [], regras: lerRegras(regras) }; } catch { return { busy: {}, feitos: [], regras: null }; }
}
/* Junta à agenda da loja os horários de quem pagou e ela ainda não viu: ninguém precisa abrir a agenda para o horário ficar guardado. */
export function somarReservas({ busy, feitos }, reservas) {
  const b = structuredClone(busy);
  for (const r of reservas) if (!feitos.includes(r.h)) for (const v of r.vagas) { const o = (b[r.dia] ||= {})[faixa(v.hora)] ||= { caes: 0, tosas: 0 }; o.caes += 1; if (v.tosa) o.tosas += 1; }
  return b;
}

/* ---------- Pedido: criptografado no aparelho do cliente, só a loja abre (NIP-17/44/59) ---------- */
export function novoId() {
  const h = [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export function sortearCodigo() {
  const l = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem 0/O, 1/I/L
  return `FA${[...crypto.getRandomValues(new Uint8Array(5))].map((n) => l[n % l.length]).join('')}`;
}
const disfarce = () => agoraS() - Math.floor(Math.random() * 2 * 86400); // a rede não fica sabendo a hora exata
export function envelopar(pedido, pubLoja) {
  const sk = generateSecretKey(); // chave descartável: cada pedido usa uma
  const miolo = { kind: 14, created_at: agoraS(), pubkey: getPublicKey(sk), tags: [['p', pubLoja], ['focinhos', JSON.stringify({ ...pedido, texto: undefined })]], content: txt(pedido.texto, 3000) };
  miolo.id = getEventHash(miolo);
  const selo = finalizeEvent({ kind: 13, created_at: disfarce(), tags: [], content: nip44.encrypt(JSON.stringify(miolo), nip44.utils.getConversationKey(sk, pubLoja)) }, sk);
  const sk2 = generateSecretKey();
  const vence = Math.floor(Date.parse(`${pedido.dia}T12:00:00Z`) / 1000) + 30 * 86400; // servidores que respeitam apagam 30 dias depois
  return finalizeEvent({ kind: 1059, created_at: disfarce(), tags: [['p', pubLoja], ['expiration', String(vence)]], content: nip44.encrypt(JSON.stringify(selo), nip44.utils.getConversationKey(sk2, pubLoja)) }, sk2);
}
/* Qualquer pessoa pode mandar qualquer coisa: tudo é conferido antes de entrar na agenda. */
export function abrirEnvelope(ev, sk) {
  try {
    const selo = JSON.parse(nip44.decrypt(ev.content, nip44.utils.getConversationKey(sk, ev.pubkey)));
    if (selo.kind !== 13 || !verifyEvent(selo)) return null;
    const m = JSON.parse(nip44.decrypt(selo.content, nip44.utils.getConversationKey(sk, selo.pubkey)));
    if (m.kind !== 14 || m.pubkey !== selo.pubkey) return null;
    const p = JSON.parse(m.tags.find((t) => t[0] === 'focinhos')[1]);
    const quando = Math.min(Date.now(), (Number(m.created_at) || 0) * 1000);
    if (p.entradaDe !== undefined) { // pagou a entrada depois: só liga o código do Pix ao pedido que já chegou
      if (!UUID.test(p.entradaDe) || !Number.isInteger(p.pix) || p.pix < 1 || p.pix > 100000 || !/^FA[A-Z2-9]{6}$/.test(p.codigo)) return null;
      return { entradaDe: p.entradaDe, pix: p.pix, codigo: p.codigo, criado: quando, substitui: [], itens: [] };
    }
    if (!UUID.test(p.id) || !DIA.test(p.dia) || Number.isNaN(Date.parse(p.dia)) || !Array.isArray(p.vagas) || !p.vagas.length || p.vagas.length > 6 || p.vagas.some((v) => !v || !HORA.test(v.hora))) return null;
    const pix = Number.isInteger(p.pix) && p.pix > 0 && p.pix <= 100000 ? p.pix : 0; const criado = quando;
    return {
      substitui: (Array.isArray(p.substitui) ? p.substitui : []).filter((x) => UUID.test(x)).slice(0, 5),
      itens: p.vagas.map((v, k) => ({
        id: `${p.id}-${k}`, dia: p.dia, hora: v.hora, fim: '', tipo: v.unha ? 'unha' : v.tosa ? 'tosa' : 'banho', estado: 'pedido', segura: 0, bp: 0,
        pet: txt(v.pet, 40), tutor: txt(p.tutor, 60), tel: txt(p.tel, 20), taxi: p.taxi === true, texto: k ? '' : txt(m.content, 3000),
        pix: k ? 0 : pix, codigo: pix && !k ? txt(p.codigo, 12) : '', entrada: 0, criado, mudou: criado, // o Pix é um só: fica no primeiro pet
      })),
    };
  } catch { return null; }
}

/* ---------- Agenda da loja, guardada criptografada nos servidores, um documento por dia ---------- */
const hex = (b) => [...new Uint8Array(b)].map((n) => n.toString(16).padStart(2, '0')).join('');
export async function nomeDoDia(sk, dia) { // o nome do documento também não revela o dia
  return hex(await crypto.subtle.digest('SHA-256', new Uint8Array([...sk, ...new TextEncoder().encode(`focinhos:dia:${dia}`)]))).slice(0, 40);
}
const comigo = (sk) => nip44.utils.getConversationKey(sk, getPublicKey(sk));
export async function docDia(sk, dia, itens, em) {
  let lista = itens; let claro = JSON.stringify({ v: 1, dia, itens: lista });
  for (const n of [1200, 400, 0]) { // cabe no limite da criptografia (64 KB): se o dia for enorme, encurta as fichas
    if (new TextEncoder().encode(claro).length < 60000) break;
    lista = itens.map((i) => ({ ...i, texto: (i.texto || '').slice(0, n) })); claro = JSON.stringify({ v: 1, dia, itens: lista });
  }
  return finalizeEvent({ kind: KIND_DOC, created_at: em, tags: [['d', await nomeDoDia(sk, dia)]], content: nip44.encrypt(claro, comigo(sk)) }, sk);
}
export function abrirDia(ev, sk) {
  try { const d = JSON.parse(nip44.decrypt(ev.content, comigo(sk))); return DIA.test(d.dia) && Array.isArray(d.itens) ? d : null; } catch { return null; }
}

/* ---------- Pix direto na chave da loja (BR Code estático, padrão do Banco Central) ---------- */
export function crc16(t) {
  let c = 0xffff;
  for (let i = 0; i < t.length; i++) { c ^= t.charCodeAt(i) << 8; for (let b = 0; b < 8; b++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
export function codigoPix({ chave, nome, cidade, centavos, codigo }) {
  const limpo = (v, n) => String(v || '').normalize('NFD').replace(/[^\x20-\x7e]/g, '').trim().slice(0, n);
  const c = (id, v) => `${id}${String(v.length).padStart(2, '0')}${v}`;
  const t = `${c('00', '01')}${c('26', c('00', 'br.gov.bcb.pix') + c('01', chave))}${c('52', '0000')}${c('53', '986')}${centavos ? c('54', (centavos / 100).toFixed(2)) : ''}`
    + `${c('58', 'BR')}${c('59', limpo(nome, 25))}${c('60', limpo(cidade, 15))}${c('62', c('05', codigo || '***'))}6304`;
  return t + crc16(t);
}
/* CPF e celular são parecidos: sem o tipo, a chave poderia ir para outra pessoa. */
export function chavePix(chave, tipo) {
  const v = String(chave || '').trim(); const n = v.replace(/\D/g, ''); const t = String(tipo || '').toLowerCase();
  if (/cel|tel/.test(t)) { const d = n.replace(/^55(?=\d{11}$)/, ''); return d.length === 11 ? `+55${d}` : ''; }
  if (/cpf/.test(t)) return n.length === 11 ? n : '';
  if (/cnpj/.test(t)) return n.length === 14 ? n : '';
  if (/mail/.test(t)) return /^\S+@\S+\.\S+$/.test(v) ? v.toLowerCase() : '';
  if (/aleat/.test(t)) return UUID.test(v.toLowerCase()) ? v.toLowerCase() : '';
  return '';
}

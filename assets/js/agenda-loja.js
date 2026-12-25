/* Agenda da loja: o aplicativo da dona. Sem servidor nosso e sem conta em lugar nenhum.
   - As 12 palavras são a chave de tudo. Ficam neste celular, trancadas por um PIN.
   - A agenda fica criptografada neste celular (abre sem internet) e em vários servidores Nostr (só estas palavras abrem).
   Guia: docs/agenda-loja.md */
import { generateSeedWords, privateKeyFromSeedWords, validateWords, wordlist } from './vendor/nostr-palavras.mjs?v=0.4.14';
import { getPublicKey, finalizeEvent } from './vendor/nostr.mjs?v=0.4.14';
import * as N from './loja-nucleo.mjs?v=0.4.14';
import { publicar, buscar } from './loja-rede.mjs?v=0.4.14';

const APP = window.AppAndroid || null; // só existe dentro do aplicativo Android (pasta android/)
if (APP) Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => APP.copiar(t) } });
const FA = window.FA; const $ = FA.byId; const esc = FA.esc;
const COFRE = 'fa:loja:cofre:v1'; const LOCAL = 'fa:loja:agenda:v2';
const NOMES = { banho: 'Banho', tosa: 'Banho e tosa', unha: 'Unha', fechado: 'Fechado' };
const ICONES = { banho: '🛁', tosa: '🛁✂️', unha: '🐾', fechado: '🔒' };
const DIA_MS = 864e5;
let sk = null; let pub = ''; let chaveLocal = null; let palavras = ''; let dia = '';
let A = null; // { itens: {id: item}, sujos: [dias], ultima: ms, vagas: '', vagasEm: s, completa: ms, relogio: s, copia: ms, copiaDepois: ms }
const vazia = () => ({ itens: {}, sujos: [], ultima: 0, vagas: '', vagasEm: 0, completa: 0, relogio: 0, copia: 0, copiaDepois: 0, regras: null, regrasLa: 0 });

/* ---------- Guardar neste celular, sempre criptografado ---------- */
const ler = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const b64 = (b) => { let t = ''; new Uint8Array(b).forEach((n) => { t += String.fromCharCode(n); }); return btoa(t); };
const deB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const enc = new TextEncoder(); const dec = new TextDecoder();
async function chaveDoPin(pin, sal, voltas = 600000) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: voltas }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function trancar(chave, texto) { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv: b64(iv), d: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, enc.encode(texto))) }; }
const destrancar = async (chave, x) => dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(x.iv) }, chave, deB64(x.d)));
async function guardarCofre(pin) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  if (!gravar(COFRE, { sal: b64(sal), ...(await trancar(await chaveDoPin(pin, sal), palavras)) })) throw new Error('Este navegador não deixa guardar dados.');
}
async function entrar(p) {
  palavras = p; sk = privateKeyFromSeedWords(p); pub = getPublicKey(sk);
  chaveLocal = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new Uint8Array([...enc.encode('focinhos:local:'), ...sk])), 'AES-GCM', false, ['encrypt', 'decrypt']);
  A = vazia(); const x = ler(LOCAL);
  if (x) { try { A = { ...vazia(), ...JSON.parse(await destrancar(chaveLocal, x)) }; } catch { /* agenda de outra chave: começa pelos servidores */ } }
}
let fila = Promise.resolve();
function salvar() { // em fila: a gravação mais nova é sempre a última
  const texto = JSON.stringify(A); const c = chaveLocal;
  fila = fila.then(async () => { if (!gravar(LOCAL, await trancar(c, texto))) avisar('O celular está sem espaço para guardar a agenda.'); });
  return fila;
}

/* ---------- Agenda ---------- */
const cfg = () => window.CONFIG.agendaLoja || {}; const ag = () => N.aplicarRegras(window.CONFIG.booking || {}, A && A.regras); // o que a dona mudou vale mais que o config.json
const hoje = () => FA.ymd(new Date());
const lista = () => Object.values(A.itens).sort((a, b) => (a.dia + a.hora).localeCompare(b.dia + b.hora) || a.criado - b.criado);
const ativos = () => lista().filter((i) => i.estado !== 'cancelado');
const sujar = (...dias) => { A.sujos = [...new Set([...A.sujos, ...dias])]; };
function mudar(i, novo) {
  const antes = i.dia; A.itens[i.id] = { ...i, ...novo, mudou: Math.max(Date.now(), i.mudou + 1) };
  sujar(antes, A.itens[i.id].dia); salvar(); desenhar(); sincronizarLogo();
}
const trocar = (i, novo) => { A.itens[i.id] = { ...i, ...novo, mudou: Math.max(Date.now(), i.mudou + 1) }; sujar(i.dia); };
/* Entrada paga pelo Mercado Pago: a agenda pergunta pelos códigos que tem e marca sozinha. O que a dona marcar com o dedo (mao) vale mais. */
const comMP = () => { const api = (window.CONFIG.pixSite || {}).api; return !!api && api !== 'simulado'; };
const doMP = (i) => comMP() && !!i.pix && /^FA[A-Z2-9]{6}$/.test(i.codigo || '');
const vistos = new Map(); // já pagos: olha de novo a cada 30 minutos, para o caso de devolução
async function conferirEntradas() {
  if (!comMP()) return;
  const quais = lista().filter((i) => doMP(i) && !i.mao && i.dia >= hoje() && !['vencido', 'devolvido'].includes(i.mp) && !(i.mp === 'pago' && Date.now() - (vistos.get(i.id) || 0) < 18e5));
  if (!quais.length) return;
  try {
    const { chamar } = await import('./pix-cobranca.mjs?v=0.4.14');
    for (let k = 0; k < quais.length; k += 10) {
      const lote = quais.slice(k, k + 10);
      const r = await Promise.race([chamar('conferir', { entradas: lote.map((i) => ({ codigo: i.codigo, centavos: i.pix })) }), new Promise((_, nao) => { setTimeout(() => nao(new Error('demorou')), 8000); })]);
      lote.forEach((x, n) => { const i = A.itens[x.id]; const e = r.entradas[n]; if (i && !i.mao && e && e.codigo === i.codigo) marcarEntrada(i, e.estado, Number(e.quando) || 0); });
    }
  } catch { /* sem o serviço, a dona marca à mão; tenta de novo na próxima vez */ }
}
/* Quem pagou tem prioridade: o horário fica guardado (todos os pets do pedido) até a dona mudar ou cancelar. */
function reservar(i, sim) {
  const pedido = i.id.replace(/-\d$/, '');
  lista().filter((x) => x.id.replace(/-\d$/, '') === pedido && x.estado === 'pedido').forEach((x) => { if (sim && !x.segura) trocar(x, { segura: 1, segPago: 1 }); else if (!sim && x.segPago) trocar(x, { segura: 0, segPago: 0 }); });
}
/* Mais gente do que cabe no horário: quem pagou primeiro fica; os outros recebem um alerta para a dona combinar. */
function apertado(i) {
  if (i.estado !== 'pedido' || i.tipo === 'unha' || i.dia < hoje()) return '';
  const depois = (x) => !!i.entrada && x.estado === 'pedido' && !!x.entrada && ((x.pagoEm || 0) - (i.pagoEm || 0) || (x.id > i.id ? 1 : -1)) > 0;
  const la = lista().filter((x) => x.id !== i.id && x.dia === i.dia && N.ocupa(x) && (!x.hora || N.faixa(x.hora) === N.faixa(i.hora)) && !depois(x));
  const ja = { caes: la.reduce((n, x) => n + (x.tipo === 'fechado' ? 99 : 1), 0), tosas: la.filter((x) => x.tipo === 'tosa').length };
  if (N.cabe(ja, { caes: 1, tosas: i.tipo === 'tosa' ? 1 : 0 }, ag())) return '';
  return i.entrada ? 'Pagou, mas o horário já estava cheio: combine outro ou devolva' : 'Horário cheio: combine outro';
}
function marcarEntrada(i, estado, quando) {
  if (estado === 'pago') {
    vistos.set(i.id, Date.now()); if (i.mp === 'pago') return;
    trocar(i, { mp: 'pago', entrada: i.pix, pagoEm: quando }); reservar(i, true);
    let novo = i; for (let n = 0; n < 5 && novo && novo.trocado; n++) novo = A.itens[novo.trocado]; // pagou o Pix do pedido antigo, depois de trocar o horário
    if (novo && novo !== i && !novo.mao && !novo.codigo) { trocar(novo, { pix: i.pix, codigo: i.codigo, mp: 'pago', entrada: i.pix, pagoEm: quando }); reservar(novo, true); }
  } else if (estado === 'devolvido') { trocar(i, { mp: 'devolvido', entrada: 0 }); reservar(i, false); }
  else if (['vencido', 'conferir'].includes(estado) && i.mp !== estado) trocar(i, { mp: estado, entrada: 0 });
}
function marcaSinal(i) {
  const canc = i.estado === 'cancelado'; const m = (t, espera) => `<span class="ag-marca${espera ? ' espera' : ''}">${t}</span>`;
  if (i.entrada) return m(`Sinal pago: ${reais(i.entrada)}${i.mp === 'pago' && !i.mao ? ' · Mercado Pago ✓' : ''}`);
  if (!i.pix || i.mao && doMP(i)) return '';
  if (i.mp === 'devolvido') return m(`Sinal devolvido: ${reais(i.pix)}`, true);
  if (canc) return '';
  if (!doMP(i)) return m(`Conferir Pix no banco: ${reais(i.pix)} · ${esc(i.codigo)}`, true);
  return i.mp === 'vencido' ? '' : m(i.mp === 'conferir' ? `Conferir no Mercado Pago: ${esc(i.codigo)}` : `Pix ainda não pago: ${reais(i.pix)}`, true);
}
const valido = (i) => i && typeof i.id === 'string' && N.DIA.test(i.dia) && typeof i.hora === 'string' && Object.hasOwn(NOMES, i.tipo) && Number(i.mudou) > 0;
/* Junta o que veio dos servidores com o que está aqui. Vale a mudança mais nova de cada item (serve para dois celulares). */
async function juntar(eventos) {
  const porNome = new Map();
  for (const e of eventos.filter((x) => x.kind === N.KIND_DOC && x.pubkey === pub)) {
    const d = (e.tags.find((t) => t[0] === 'd') || [])[1]; const a = porNome.get(d);
    if (!a || e.created_at > a.created_at) porNome.set(d, e);
  }
  const la = new Map(); const velho = FA.ymd(new Date(Date.now() - 60 * DIA_MS));
  for (const e of porNome.values()) {
    A.relogio = Math.max(A.relogio, Math.min(e.created_at, Math.floor(Date.now() / 1000) + 600));
    const d = N.abrirDia(e, sk); if (!d || d.dia < velho) continue;
    for (const i of d.itens) {
      if (!valido(i)) continue;
      la.set(i.id, i.mudou); const meu = A.itens[i.id];
      if (!meu || i.mudou > meu.mudou) A.itens[i.id] = i;
    }
  }
  const rg = N.lerDocVagas(eventos, pub).regras; if (rg && rg.em > (A.regras ? A.regras.em : 0)) A.regras = rg; // mudou em outro celular, ou celular novo
  else if (A.regras && (!rg || rg.em < A.regras.em)) A.vagas = ''; // um aparelho com versão antiga publicou sem as regras: publica de novo
  let novos = 0;
  const abertos = eventos.filter((x) => x.kind === 1059).map((e) => N.abrirEnvelope(e, sk)).filter(Boolean);
  const envelopes = abertos.filter((p) => !p.entradaDe).sort((a, b) => a.itens[0].criado - b.itens[0].criado);
  for (const p of envelopes) {
    if (novos > 200 || p.itens[0].dia < hoje() || A.itens[p.itens[0].id]) continue;
    for (const i of p.itens) { A.itens[i.id] = i; sujar(i.dia); novos++; }
  }
  for (const p of envelopes) for (const antigo of p.substitui) { // o cliente voltou e trocou o horário antes de terminar
    if (p.itens[0].id.startsWith(antigo)) continue;
    lista().filter((i) => i.id.startsWith(`${antigo}-`) && i.estado === 'pedido' && !i.bp && !i.segura && i.criado <= p.itens[0].criado).forEach((i) => { A.itens[i.id] = { ...i, estado: 'cancelado', trocado: p.itens[0].id, mudou: i.mudou + 1 }; sujar(i.dia); });
  }
  for (const p of abertos.filter((x) => x.entradaDe).sort((a, b) => a.criado - b.criado)) { // pagou a entrada depois, em /pix
    const i = A.itens[`${p.entradaDe}-0`]; if (!i || i.mao || i.entrada || i.codigo === p.codigo || p.criado <= (i.codigoEm || 0)) continue;
    trocar(i, { pix: p.pix, codigo: p.codigo, codigoEm: p.criado, mp: '' });
  }
  return { la, novos };
}
/* ---------- Pagamentos: o registro fica no servidor; só abre com a assinatura feita pelas 12 palavras ---------- */
async function falarComServidor(acao, dados = {}) {
  const prova = finalizeEvent({ kind: 27235, created_at: Math.floor(Date.now() / 1000), tags: [['acao', acao]], content: JSON.stringify(dados) }, sk);
  let r; let j;
  try { r = await fetch(`${window.CONFIG.pixSite.api}/dona`, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao, prova }), signal: AbortSignal.timeout(15000) }); j = await r.json(); }
  catch { throw new Error('Não consegui abrir os pagamentos agora. Confira a internet e tente de novo.'); }
  if (!r.ok) throw new Error(j.erro || 'Não consegui agora.'); return j;
}
let pagos = [];
function pintarPagamentos({ ajustes, pagamentos, regrasEm }) {
  pagos = pagamentos; if (A.regras && regrasEm !== A.regras.em) { A.regrasLa = 0; sincronizarLogo(); }
  $('pg-ajustes').hidden = false; $('pg-ligada').checked = ajustes.ligada; $('pg-valor').value = (ajustes.centavos / 100).toFixed(2).replace('.', ',');
  const mes = hoje().slice(0, 7); const doMes = pagamentos.filter((p) => p.estado === 'pago' && FA.ymd(new Date(p.pagoEm || p.visto)).startsWith(mes));
  $('pg-situacao').textContent = `Entradas recebidas neste mês: ${doMes.length} · ${reais(doMes.reduce((n, p) => n + p.centavos, 0))}${ajustes.ligada ? '' : ' · Entrada pausada no site'}`;
  $('pg-lista').innerHTML = pagamentos.map((p) => {
    const i = lista().find((x) => x.codigo === p.codigo && x.estado !== 'cancelado') || lista().find((x) => x.codigo === p.codigo); const dt = new Date(p.pagoEm || p.visto);
    const onde = i ? `${quando(i.dia, i.hora)}${i.estado === 'cancelado' ? ' (cancelado)' : ''}` : N.DIA.test(p.dia) ? `${quando(p.dia, p.hora)} · não achei na agenda` : '';
    return `<div class="ag-pix"><b>${esc(p.pet || 'Pet')}${p.nome ? ` · ${esc(p.nome)}` : ''}</b><b>${reais(p.centavos)}</b><small>${{ pago: 'Pago', devolvido: 'Devolvido', conferir: 'Conferir no Mercado Pago' }[p.estado]} · ${dt.toLocaleDateString('pt-BR')} ${dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · ${esc(p.codigo)}${p.caiu && p.estado === 'pago' ? ` · caiu ${reais(p.caiu)}` : ''}</small>${onde ? `<small>Horário: ${esc(onde)}</small>` : ''}${!i && podeTrazer(p) ? `<button type="button" class="btn btn-claro" data-trazer="${esc(p.codigo)}">Pôr na agenda</button>` : ''}</div>`;
  }).join('') || '<p class="vazio">Nenhuma entrada paga ainda.</p>';
}
/* Pix pago que não está na agenda (agenda nova, ou o pedido se perdeu no caminho): entra com o horário que a pessoa pagou. */
const podeTrazer = (p) => p.estado === 'pago' && N.DIA.test(p.dia) && p.dia >= hoje() && N.HORA.test(p.hora);
function trazerPago(codigo) {
  const p = pagos.find((x) => x.codigo === codigo); if (!p || !podeTrazer(p) || lista().some((i) => i.codigo === codigo)) return;
  const id = N.novoId(); const t = Date.now(); const vagas = String(p.vagas || p.hora).split(',').filter((v) => N.HORA.test(v.slice(0, 5)));
  vagas.forEach((v, k) => trocar({ id: `${id}-${k}`, dia: p.dia, fim: '', taxi: false, tutor: p.nome, tel: '', estado: 'pedido', bp: 0, entrada: 0, criado: t, mudou: t - 1 }, {
    hora: v.slice(0, 5), tipo: v.endsWith('t') ? 'tosa' : 'banho', pet: vagas.length > 1 ? `${p.pet} (${k + 1} de ${vagas.length})` : p.pet, texto: 'Veio do registro dos Pix. A ficha completa não está aqui.', segura: 1, segPago: 1, pix: k ? 0 : p.centavos, codigo: k ? '' : p.codigo }));
  salvar(); desenhar(); sincronizarLogo(); abrirPagamentos();
}
async function abrirPagamentos() {
  $('pg-situacao').textContent = 'Abrindo…'; try { pintarPagamentos(await falarComServidor('pagamentos')); } catch (e) { $('pg-situacao').textContent = e.message; }
}
async function salvarAjustes(ev) {
  ev.preventDefault(); const centavos = Math.round(Number($('pg-valor').value.trim().replace(/^R\$\s*/, '').replace(',', '.')) * 100); const ligada = $('pg-ligada').checked;
  if (!(centavos >= 100 && centavos <= 20000)) { $('pg-situacao').textContent = 'O valor precisa ficar entre R$ 1 e R$ 200.'; return; }
  const b = ev.target.querySelector('button'); b.disabled = true;
  try { pintarPagamentos(await falarComServidor('ajustar', { ligada, centavos })); $('pg-situacao').textContent = `Salvo ✓ ${ligada ? `Entrada de ${reais(centavos)} no site.` : 'Entrada pausada no site.'}`; } catch (e) { $('pg-situacao').textContent = e.message; } finally { b.disabled = false; }
}
/* ---------- Limites e horários ---------- */
const HORAS = [...Array(27)].map((_, k) => `${String(7 + Math.floor(k / 2)).padStart(2, '0')}:${k % 2 ? '30' : '00'}`); // 07:00 a 20:00
const botao = (valor, texto, sim) => `<button type="button" data-v="${esc(valor)}" aria-pressed="${sim}">${esc(texto)}</button>`;
const ligados = (id, sim = 'true') => [...document.querySelectorAll(`#${id} [aria-pressed="${sim}"]`)].map((b) => b.dataset.v);
function pintarHoras() { const s = $('f-hora'); const v = s.value; s.innerHTML = `<option value="">Dia todo</option>${(ag().arrivalTimes || []).map((h) => `<option>${esc(h)}</option>`).join('')}`; s.value = v; if (s.selectedIndex < 0) s.value = ''; }
function pintarRegras(texto = '') {
  const r = ag(); const base = window.CONFIG.booking || {}; $('rg-caes').value = r.petsAtSameTime; $('rg-comtosa').value = r.petsComTosa; $('rg-tosas').value = r.tosasAtSameTime; $('rg-tosa').value = r.tosaVolta && r.tosaVolta > hoje() ? r.tosaVolta : '';
  $('rg-dias').innerHTML = [1, 2, 3, 4, 5, 6, 0].map((d) => botao(d, FA.DIAS_CURTOS[d], !r.closedWeekdays.includes(d))).join('');
  $('rg-horas').innerHTML = [...new Set([...HORAS, ...r.arrivalTimes])].sort().map((h) => botao(h, h, r.arrivalTimes.includes(h))).join('');
  const datas = (base.closedDates || []).filter((d) => d >= hoje()); $('rg-datas').hidden = !datas.length; $('rg-fechadas').innerHTML = datas.map((d) => { const aberta = !r.closedDates.includes(d); return botao(d, `${d.slice(8)}/${d.slice(5, 7)}`, aberta); }).join('');
  $('rg-situacao').textContent = texto;
}
async function guardarRegras(v, texto) {
  A.regras = { em: Math.max(Date.now(), (A.regras ? A.regras.em : 0) + 1), v }; await salvar(); pintarHoras(); pintarRegras(texto); sincronizarLogo();
}
function salvarRegras(ev) {
  ev.preventDefault(); const base = window.CONFIG.booking || {}; const diz = (t) => { $('rg-situacao').textContent = t; };
  const n = { petsAtSameTime: Number($('rg-caes').value), petsComTosa: Number($('rg-comtosa').value), tosasAtSameTime: Number($('rg-tosas').value), arrivalTimes: ligados('rg-horas').sort(), closedWeekdays: ligados('rg-dias', 'false').map(Number).sort(), tosaVolta: $('rg-tosa').value, reabertos: ligados('rg-fechadas') };
  if (!n.arrivalTimes.length) return diz('Deixe pelo menos um horário ligado.'); if (n.closedWeekdays.length > 6) return diz('Deixe pelo menos um dia ligado.');
  if (n.petsComTosa > n.petsAtSameTime) return diz('Com tosa não pode caber mais cães do que só com banho.'); if (n.tosasAtSameTime > n.petsComTosa) return diz('O número de tosas não pode passar do número de cães com tosa.');
  const v = {}; for (const [k, x] of Object.entries(n)) { // só o que mudou: o resto continua seguindo o site
    const era = k === 'reabertos' ? [] : k === 'tosaVolta' ? (base.tosaVolta > hoje() ? base.tosaVolta : '') : Array.isArray(base[k]) ? [...base[k]].sort() : base[k]; if (JSON.stringify(x) !== JSON.stringify(era)) v[k] = x;
  }
  const fora = ativos().filter((i) => i.dia >= hoje() && i.tipo !== 'fechado' && (!n.arrivalTimes.includes(N.faixa(i.hora)) || n.closedWeekdays.includes(FA.lerYmd(i.dia).getDay()))).length;
  return guardarRegras(v, `Salvo ✓ O site muda em instantes.${fora ? ` ${fora === 1 ? 'Há 1 horário marcado' : `Há ${fora} horários marcados`} fora disso: continua valendo até você mudar.` : ''}`);
}
/* ---------- Cópia de segurança: um arquivo trancado, que a dona guarda no Google Drive (ou onde quiser) ---------- */
const TIPO_COPIA = 'agenda-focinhos';
function pintarCopia() {
  const dias = Math.floor((Date.now() - A.copia) / DIA_MS); const ha = dias < 1 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} dias`;
  $('copia-quando').textContent = A.copia ? `Última cópia: ${ha}.` : 'Nenhuma cópia feita por este celular.';
  $('lembrete-copia').hidden = !ativos().length || Date.now() - A.copia < 7 * DIA_MS || Date.now() < A.copiaDepois;
  $('lembrete-t').textContent = A.copia ? `A última cópia da agenda no Google foi ${ha}.` : 'A agenda ainda não tem cópia no Google.';
}
function pintarAvisos() {
  if (!APP) return; const e = JSON.parse(APP.estado()); const total = (cfg().relays || []).length; const certo = e.avisos && e.bateria;
  $('avisos-app').hidden = false; $('avisos-liberar').hidden = certo;
  $('avisos-estado').textContent = !e.avisos ? 'Os avisos estão desligados neste celular.' : `${e.servidores ? `Ligado: ${e.servidores} de ${total} servidores.` : 'Conectando…'}${certo ? '' : ' Para não falhar com a tela apagada, falta liberar a bateria.'}`;
  $('versao-atual').textContent = `Versão ${e.versao}. ${{ baixando: 'Procurando…', pronta: 'Há versão nova.', instalando: 'Instalando…' }[e.nova] || e.erroVersao || 'O aplicativo se atualiza sozinho.'}`;
  $('versao-nova').hidden = e.nova !== 'pronta'; $('versao-nova-t').textContent = `Versão nova do aplicativo: ${e.versaoNova}. ${e.erroVersao || 'Sua agenda e suas palavras continuam aqui.'}`;
}
async function guardarCopia() {
  const texto = JSON.stringify({ tipo: TIPO_COPIA, v: 1, ...(await trancar(chaveLocal, JSON.stringify({ itens: lista(), regras: A.regras }))) });
  if (!(await entregar(`agenda-focinhos-${hoje()}.txt`, texto))) return;
  A.copia = Date.now(); await salvar(); pintarCopia();
}
/* Entrega um arquivo para o Drive ou para os Downloads. Devolve false se a pessoa desistiu. */
async function entregar(nome, texto) {
  const arquivo = new File([texto], nome, { type: 'text/plain' });
  if (APP) {
    const fim = await new Promise((ok) => { window.addEventListener('app:arquivo', (e) => ok(e.detail), { once: true }); APP.guardarArquivo(nome, texto); });
    if (fim === 'cancelado') return false; if (fim !== 'ok') throw new Error('Não consegui guardar a cópia. Tente de novo.');
    avisar('Cópia guardada. Confira se o arquivo apareceu no Drive.');
  } else if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo], title: nome }); } catch (e) { if (e.name === 'AbortError') return false; throw new Error('O celular não deixou enviar a cópia. Tente de novo.'); }
    avisar('Cópia entregue. Confira se o arquivo apareceu no Drive.');
  } else {
    const a = document.createElement('a'); a.href = URL.createObjectURL(arquivo); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    avisar('O arquivo foi para os Downloads deste aparelho. Envie para o Google Drive.');
  }
  return true;
}
/* ---------- As 12 palavras num arquivo trancado por senha ----------
   A senha é escolhida pela pessoa, usada só neste celular e nunca guardada nem enviada. Como o arquivo pode ser atacado fora daqui,
   sem limite de tentativas, o PIN não serve de senha e a conta é mais lenta (2 milhões de voltas). */
const TIPO_PALAVRAS = 'palavras-focinhos'; const VOLTAS = 2000000;
const limpa = (t) => t.normalize('NFC').trim().replace(/\s+/g, ' ');
function senhaFraca(senha, pin) {
  if (senha.length < 14) return 'A senha precisa ter 14 letras ou mais. O botão “Sugerir uma senha” cria uma boa.';
  if (!/\p{L}/u.test(senha) || new Set(senha.toLowerCase()).size < 8) return 'Essa senha é fácil de adivinhar. Misture mais letras ou use a sugestão.';
  if (senha.includes(pin)) return 'Não use o PIN dentro da senha.';
  return '';
}
const sugerirSenha = () => [...crypto.getRandomValues(new Uint16Array(6))].map((n) => wordlist[n % 2048]).join(' '); // 2048 divide 65536: sorteio sem vício
async function guardarPalavras(pin, senha, outra) {
  const cofre = ler(COFRE); let p; try { p = await destrancar(await chaveDoPin(pin, deB64(cofre.sal)), cofre); } catch { throw new Error('PIN incorreto.'); }
  senha = limpa(senha); const fraca = senhaFraca(senha, pin); if (fraca) throw new Error(fraca);
  if (senha !== limpa(outra)) throw new Error('As duas senhas estão diferentes. Confira com o papel.');
  const sal = crypto.getRandomValues(new Uint8Array(16)); const x = { tipo: TIPO_PALAVRAS, v: 1, voltas: VOLTAS, sal: b64(sal), ...(await trancar(await chaveDoPin(senha, sal, VOLTAS), p)) };
  const texto = JSON.stringify(x); if ((await lerPalavras(texto, senha)) !== p) throw new Error('A cópia não passou na conferência. Tente de novo.'); // só entrega o que abre de volta
  return entregar('palavras-focinhos-trancadas.txt', texto);
}
async function lerPalavras(texto, senha) {
  let x = null; try { x = JSON.parse(texto); } catch { /* cai no aviso abaixo */ }
  if (x && x.tipo === TIPO_COPIA) throw new Error('Este arquivo é a cópia da agenda. Escolha o que se chama “palavras-focinhos-trancadas”.');
  if (!x || x.tipo !== TIPO_PALAVRAS || !(x.voltas >= 600000 && x.voltas <= 10000000)) throw new Error('Este arquivo não é a cópia das 12 palavras.');
  let p; try { p = await destrancar(await chaveDoPin(limpa(senha), deB64(x.sal), x.voltas), x); } catch { throw new Error('A senha não confere, ou o arquivo está estragado.'); }
  if (!validateWords(p)) throw new Error('O arquivo está estragado.'); return p;
}
async function trazerCopia(arquivo) {
  let x = null; try { x = JSON.parse(await arquivo.text()); } catch { /* cai no aviso abaixo */ }
  if (!x || x.tipo !== TIPO_COPIA) throw new Error('Este arquivo não é uma cópia da agenda.');
  let itens; let regras; try { ({ itens, regras } = JSON.parse(await destrancar(chaveLocal, x))); } catch { throw new Error('Esta cópia é de outra agenda ou está estragada. Ela só abre com as 12 palavras de quando foi feita.'); }
  regras = N.lerRegras(regras); if (regras && regras.em > (A.regras ? A.regras.em : 0)) A.regras = regras;
  let n = 0;
  for (const i of Array.isArray(itens) ? itens : []) { // vale a mudança mais nova, como entre dois celulares
    if (!valido(i)) continue; const meu = A.itens[i.id];
    if (!meu || i.mudou > meu.mudou) { A.itens[i.id] = i; n++; if (i.dia >= hoje()) sujar(i.dia); }
  }
  await salvar(); desenhar(); avisar(n ? `Cópia trazida de volta: ${n} ${n === 1 ? 'horário' : 'horários'}.` : 'Tudo o que está nesta cópia já estava aqui.'); sincronizarLogo();
}
let rodando = null; let denovo = false; let relogioSync = null;
function sincronizarLogo() { clearTimeout(relogioSync); relogioSync = setTimeout(sincronizar, 700); }
function sincronizar() {
  if (rodando) { denovo = true; return rodando; }
  rodando = (async () => {
    const relays = cfg().relays || []; $('quando').textContent = 'Conferindo pedidos…';
    const desde = A.ultima ? Math.floor(A.ultima / 1000) - 3 * 86400 : Math.floor(Date.now() / 1000) - 60 * 86400; // a hora dos envelopes é disfarçada em até 2 dias
    const { eventos, responderam } = await buscar(relays, [{ kinds: [1059], '#p': [pub], since: desde, limit: 500 }, { kinds: [N.KIND_DOC], authors: [pub], limit: 500 }], { sk });
    if (!responderam) { situacao(false); return; }
    const inicio = Date.now(); const { la, novos } = await juntar(eventos); await conferirEntradas();
    // Conserto automático: se os servidores perderam algum dia, ele é mandado de novo. Uma vez por semana, manda tudo.
    const semana = Date.now() - A.completa > 7 * DIA_MS; if (semana) A.completa = Date.now();
    lista().forEach((i) => { if (i.dia >= hoje() && (semana || !(la.get(i.id) >= i.mudou))) sujar(i.dia); });
    A.ultima = inicio; await salvar(); pintarHoras(); desenhar();
    const minimo = Math.min(2, relays.length); const agora = () => { A.relogio = Math.max(A.relogio + 1, Math.floor(Date.now() / 1000)); return A.relogio; };
    let ok = true;
    for (const d of [...A.sujos]) {
      const itens = lista().filter((i) => i.dia === d); const versao = JSON.stringify(itens);
      const n = await publicar(relays, await N.docDia(sk, d, itens, agora()), { sk });
      if (n < minimo) { ok = false; break; }
      if (JSON.stringify(lista().filter((i) => i.dia === d)) === versao) A.sujos = A.sujos.filter((x) => x !== d);
    }
    const busy = N.ocupacao(lista(), hoje(), ag().arrivalTimes || []); const feitos = await Promise.all(lista().filter((i) => i.dia >= hoje() && i.codigo && (i.mp === 'pago' || i.mao)).slice(0, 500).map((i) => N.resumo(i.codigo))); const texto = JSON.stringify([busy, feitos, A.regras]);
    if (ok && (texto !== A.vagas || Date.now() / 1000 - A.vagasEm > 86400)) {
      const em = agora(); if (await publicar(relays, N.docVagas(sk, busy, em, feitos, A.regras), { sk }) >= minimo) { A.vagas = texto; A.vagasEm = em; } else ok = false;
    }
    if (comMP() && A.regras && A.regrasLa !== A.regras.em) { try { A.regrasLa = (await falarComServidor('regras', A.regras)).regrasEm; } catch { /* tenta na próxima */ } }
    await salvar(); situacao(ok, responderam); if (novos) FA.vibrar([80, 60, 80]);
  })().catch((e) => { console.error(e); situacao(false); }).finally(() => { rodando = null; if (denovo) { denovo = false; sincronizarLogo(); } });
  return rodando;
}
function situacao(ok, n) {
  const h = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  $('quando').textContent = ok ? `Em dia às ${h} · ${n} servidores` : 'Guardada neste celular';
  if (!ok) avisar(`Sem conexão com os servidores. Pode usar normalmente: ${A.sujos.length ? 'suas mudanças estão guardadas neste celular e serão enviadas depois' : 'esta é a última agenda guardada neste celular'}.`); else if (/^Sem conexão/.test($('aviso').textContent)) avisar('');
}
const avisar = (t) => { $('aviso').hidden = !t; $('aviso').textContent = t || ''; };

/* ---------- Mensagens prontas para o cliente ---------- */
const fone = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length === 10 || d.length === 11 ? `55${d}` : d.length >= 12 && d.length <= 13 ? d : ''; };
const reais = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const linkCliente = (i, texto) => `https://wa.me/${fone(i.tel)}?text=${encodeURIComponent(`Oi${i.tutor ? `, ${i.tutor.split(' ')[0]}` : ''}! Aqui é da Focinhos Amados 🐾\n${texto}`)}`;
const doQue = (i) => `${i.tipo === 'unha' ? 'o corte de unha' : i.tipo === 'tosa' ? 'o banho e tosa' : 'o banho'} de ${i.pet || 'seu pet'}`;
const quando = (d, h) => `${FA.dataLonga(d).replace(/^(hoje|amanhã), /, '')}, às ${h}`;
function oferecerAviso(i, titulo, texto) {
  if (!fone(i.tel)) return;
  $('avisar-t').textContent = titulo; $('avisar-zap').href = linkCliente(i, texto); $('avisar').hidden = false; window.scrollTo(0, 0);
}
/* Ela decide sempre; o aplicativo só avisa se o horário parece cheio. */
function podeEncaixar(d, h, tipo, menos) {
  const la = ativos().filter((x) => x.id !== menos && x.dia === d && N.ocupa(x) && (!x.hora || N.faixa(x.hora) === N.faixa(h)));
  if (la.some((x) => x.tipo === 'fechado')) return confirm('Esse horário está fechado. Marcar mesmo assim?');
  if (tipo === 'unha') return true;
  const ja = { caes: la.length, tosas: la.filter((x) => x.tipo === 'tosa').length };
  return N.cabe(ja, { caes: 1, tosas: tipo === 'tosa' ? 1 : 0 }, ag()) || confirm(`Nesse horário já tem: ${la.map((x) => `${x.pet} (${NOMES[x.tipo].toLowerCase()})`).join(', ')}. Marcar mesmo assim?`);
}

/* ---------- Tela ---------- */
function cartao(i, falta) {
  if (i.tipo === 'fechado') return `<div class="cartao ag-item"><h3><b>${esc(i.hora || 'Dia todo')}</b> Fechado</h3><div class="ag-acoes"><button type="button" class="btn btn-claro" data-acao="cancelar" data-id="${esc(i.id)}">Reabrir</button></div></div>`;
  const canc = i.estado === 'cancelado'; const f = fone(i.tel);
  const b = (acao, texto, tipo = 'claro') => `<button type="button" class="btn btn-${tipo}" data-acao="${acao}" data-id="${esc(i.id)}">${texto}</button>`;
  return `<article class="cartao ag-item ${canc ? 'cancelado' : ''}">
    ${falta ? `<p class="muted">${esc(FA.dataLonga(i.dia))}</p>` : ''}
    <h3><b>${esc(i.hora)}</b> ${esc(i.pet || 'Pet')}</h3>
    <p>${NOMES[i.tipo]}${i.tutor ? ` · ${esc(i.tutor)}` : ''}${i.taxi ? ' · Táxi Dog' : ''}</p>
    ${marcaSinal(i)}
    ${canc ? '<span class="ag-marca espera">Cancelado</span>' : i.estado === 'pedido' ? (apertado(i) ? `<span class="ag-marca alerta">${apertado(i)}</span>` : `<span class="ag-marca espera">${i.segPago ? 'Horário guardado, falta confirmar' : 'A confirmar'}</span>`) : ''}
    ${!canc && i.bp ? '<span class="ag-marca">No Bem Prático ✓</span>' : ''}
    ${canc ? '' : `<div class="ag-acoes">
      ${f ? `<a class="btn btn-zap" href="${esc(linkCliente(i, `É sobre ${doQue(i)}, ${quando(i.dia, i.hora)}.`))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      ${b('horario', 'Mudar horário')}
      ${falta ? b('copiar', 'Copiar ficha') + b('bp', 'Já passei', 'principal') : ''}</div>
      <div class="ag-sinal" role="group" aria-label="Sinal"><b>Sinal</b>${b('semSinal', 'Não pagou').replace('<button', `<button aria-pressed="${!i.entrada}"`)}${b('sinal', 'Pagou').replace('<button', `<button aria-pressed="${!!i.entrada}"`)}</div>
      <form class="ag-mudar" data-id="${esc(i.id)}" hidden><div class="ag-2">
        <div class="campo"><label>Novo dia<input class="entrada" type="date" name="dia" value="${esc(i.dia)}" required></label></div>
        <div class="campo"><label>Nova hora<input class="entrada" type="time" name="hora" value="${esc(i.hora)}" required></label></div></div>
        <button class="btn btn-principal btn-largo">Salvar novo horário</button></form>
    <details${falta ? '' : ' open'}><summary>Mais</summary>${i.texto ? `<pre>${esc(i.texto)}</pre>` : ''}
      <div class="ag-acoes">${f ? `<a class="btn btn-claro" href="tel:+${f}">Ligar</a>` : ''}${falta ? '' : b('copiar', 'Copiar ficha')}${i.bp ? b('desfazerBp', 'Não passei') : ''}${b('cancelar', 'Cancelar')}</div></details>`}</article>`;
}
/* Linha do dia, no mesmo desenho da agenda do Bem Prático: início e fim, TUTOR (PET) e ícones. Tocar abre as ações. */
function linha(i) {
  const est = i.estado === 'cancelado' ? 'cancelado' : i.estado === 'pedido' ? 'espera' : i.bp ? 'ok' : 'falta';
  const quem = i.tipo === 'fechado' ? 'Fechado' : i.tutor ? `${i.tutor} (${i.pet})` : i.pet;
  const extra = [{ cancelado: 'Cancelado', espera: 'A confirmar', falta: 'Falta passar', ok: '' }[est], i.entrada ? 'sinal pago' : i.pix && est !== 'cancelado' && (!doMP(i) || i.mp === 'conferir') ? 'conferir Pix' : ''].filter(Boolean).join(' · ');
  return `<details class="ag-linha ${est}"><summary>
    <span class="h"><b>${esc(i.hora || 'Dia todo')}</b>${i.fim ? `<small>${esc(i.fim)}</small>` : ''}</span>
    <span class="q"><b>${esc(quem)}</b>${extra ? `<small>${extra}</small>` : ''}</span>
    <span class="i">${i.taxi ? '<span role="img" aria-label="Táxi Dog">🚐</span>' : ''}<span role="img" aria-label="${NOMES[i.tipo]}">${ICONES[i.tipo]}</span></span></summary>
    ${cartao(i, false)}</details>`;
}
const ficha = (i) => [`Pet: ${i.pet}`, `Serviço: ${NOMES[i.tipo]}`, `Dia: ${i.dia.split('-').reverse().join('/')} às ${i.hora}${i.fim ? ` até ${i.fim}` : ''}`, i.taxi && 'Transporte: Táxi Dog', i.tutor && `Tutor: ${i.tutor}`, i.tel && `Telefone: ${i.tel}`,
  i.entrada && `Sinal pago: ${reais(i.entrada)} (descontar do valor final)`, i.pix && !i.entrada && (!doMP(i) || i.mp === 'conferir') && `Pix a conferir: ${reais(i.pix)}, código ${i.codigo}`, i.texto && `\n${i.texto}`].filter(Boolean).join('\n');
const ocupada = () => document.querySelector('.ag-mudar:not([hidden]), .ag-linha[open], .ag-item details[open]:not(.ag-linha details), #tudo > details[open]');
function desenhar(sempre = true) {
  if (!sempre && ocupada()) return;
  $('entrada').hidden = true; $('tudo').hidden = false;
  const h = hoje(); if (!dia || dia < h) dia = h;
  const falta = ativos().filter((i) => !i.bp && i.tipo !== 'fechado' && i.dia >= h);
  pintarCopia(); $('falta').hidden = !falta.length;
  $('falta-t').textContent = `Falta passar para o Bem Prático: ${falta.length}`;
  $('falta-lista').innerHTML = falta.map((i) => cartao(i, true)).join('');
  const dias = new Set([h, dia, ...ativos().map((i) => i.dia).filter((d) => d >= h)]);
  $('dias').innerHTML = [...dias].sort().map((d) => {
    const n = ativos().filter((i) => i.dia === d && i.tipo !== 'fechado').length; const x = FA.lerYmd(d);
    return `<button type="button" data-dia="${d}" aria-pressed="${d === dia}"><small>${d === h ? 'hoje' : FA.DIAS_CURTOS[x.getDay()]}</small>${x.getDate()}/${x.getMonth() + 1}<small>${n} pet${n === 1 ? '' : 's'}</small></button>`;
  }).join('');
  $('dia-t').textContent = FA.dataLonga(dia).replace(/^./, (c) => c.toUpperCase());
  const doDia = lista().filter((i) => i.dia === dia && !(i.tipo === 'fechado' && i.estado === 'cancelado'));
  $('lista').innerHTML = doDia.length ? doDia.map(linha).join('') : '<p class="vazio">Nenhum agendamento neste dia.</p>';
}
async function agir(b) {
  const i = A.itens[b.dataset.id]; const acao = b.dataset.acao; if (!i) return;
  if (acao === 'copiar') { try { await navigator.clipboard.writeText(ficha(i)); b.textContent = 'Copiada ✓'; } catch { avisar('Não consegui copiar. Abra “Mais” e copie com o dedo.'); } }
  if (acao === 'horario') { const f = b.closest('.ag-item').querySelector('.ag-mudar'); f.hidden = !f.hidden; }
  if (acao === 'bp') mudar(i, { bp: 1, estado: 'confirmado' }); // se está no Bem Prático, está marcado
  if (acao === 'desfazerBp') mudar(i, { bp: 0 });
  if (acao === 'sinal') { // vale para qualquer agendamento: Pix pelo site, Mercado Pago, dinheiro ou combinado no WhatsApp
    const padrao = i.entrada || i.pix || Math.round((cfg().entrada || 0) * 100);
    const t = prompt(`Quanto ${i.tutor ? i.tutor.split(' ')[0] : 'o cliente'} pagou de sinal, em reais?\n\nConfira antes no banco ou no Mercado Pago. Não confie em comprovante enviado pelo cliente.`, (padrao / 100).toFixed(2).replace('.', ','));
    if (t === null) return; const n = Math.round(Number(t.replace(/[^\d,.]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) * 100);
    if (!(n > 0 && n <= 200000)) { avisar('Não entendi o valor do sinal. Digite só o número, como 35,00.'); return; }
    reservar(i, true); mudar(A.itens[i.id], { entrada: n, mao: 1, pagoEm: i.pagoEm || Date.now() });
  }
  if (acao === 'semSinal' && i.entrada && confirm(`Tirar o sinal de ${reais(i.entrada)} deste agendamento?`)) { reservar(i, false); mudar(A.itens[i.id], { entrada: 0, mao: 1, pagoEm: 0 }); }
  if (acao === 'cancelar') {
    if (i.tipo === 'fechado') { mudar(i, { estado: 'cancelado' }); return; }
    if (!confirm(`Cancelar ${i.pet} às ${i.hora}?${i.entrada ? `\n\nA entrada não é devolvida sozinha: faça a devolução no aplicativo ${doMP(i) && !i.mao ? 'do Mercado Pago' : 'do banco'}.` : ''}`)) return;
    mudar(i, { estado: 'cancelado' }); oferecerAviso(i, `${i.pet} foi cancelado.`, `Não vamos conseguir atender ${doQue(i)}, ${quando(i.dia, i.hora)}. Quer escolher outro horário?`);
  }
}
function mudarHorario(ev) {
  ev.preventDefault(); const i = A.itens[ev.target.dataset.id]; const d = ev.target.elements.dia.value; const h = ev.target.elements.hora.value;
  if (!i || !N.DIA.test(d) || !N.HORA.test(h) || !podeEncaixar(d, h, i.tipo, i.id)) return;
  dia = d < hoje() ? dia : d;
  mudar(i, { dia: d, hora: h, fim: '', segura: 1, bp: 0 }); // volta para "falta passar": o Bem Prático também precisa mudar
  oferecerAviso(i, `${i.pet}: ${quando(d, h)}. Avise o cliente.`, `Sobre ${doQue(i)}: conseguimos ${quando(d, h)}. Pode ser?`);
}
function marcar(ev, x) {
  ev.preventDefault();
  if (!N.DIA.test(x.dia) || (x.fim && x.fim <= x.hora)) { avisar('O término precisa ser depois do início.'); window.scrollTo(0, 0); return; }
  if (x.tipo !== 'fechado' && !podeEncaixar(x.dia, x.hora, x.tipo)) return;
  const t = Date.now(); const id = N.novoId();
  A.itens[id] = { id, fim: '', taxi: false, pet: '', tutor: '', tel: '', texto: '', segura: 0, bp: x.tipo === 'fechado' ? 1 : 0, pix: 0, codigo: '', entrada: 0, estado: 'confirmado', criado: t, mudou: t, ...x };
  sujar(x.dia); if (x.dia >= hoje()) dia = x.dia; ev.target.reset(); ev.target.closest('details').open = false; avisar(''); salvar(); desenhar(); sincronizarLogo(); window.scrollTo(0, 0);
}

/* ---------- Primeira vez, entrar e sair ---------- */
const passo = (id) => { $('entrada').hidden = false; $('tudo').hidden = true; document.querySelectorAll('#entrada > *').forEach((e) => { e.hidden = e.id !== id; }); window.scrollTo(0, 0); };
/* Faz num servidor o mesmo que a agenda faz no dia a dia. Devolve '' se serve, ou onde parou e o motivo que ele deu. */
async function testarServidor(url) {
  let motivo = ''; const op = { sk, porque: (t) => { motivo = t.slice(0, 120); } }; const parou = (onde) => `${onde}: ${motivo || 'sem explicação'}`;
  const ler2 = async (filtro, id) => { for (const espera of [0, 2000]) { await new Promise((ok) => setTimeout(ok, espera)); motivo = ''; if ((await buscar([url], [filtro], op)).eventos.some((x) => x.id === id)) return true; } return false; };
  const doc = finalizeEvent({ kind: N.KIND_DOC, created_at: Math.floor(Date.now() / 1000), tags: [['d', 'focinhos:teste']], content: 'teste' }, sk);
  if (!(await publicar([url], doc, op))) return parou('Não guardou a agenda');
  if (!(await ler2({ kinds: [N.KIND_DOC], authors: [pub], '#d': ['focinhos:teste'], limit: 1 }, doc.id))) return parou('Não devolveu a agenda');
  // Pedido com a data de ontem: ainda não venceu para o servidor, e o aplicativo não põe na agenda.
  const pedido = N.envelopar({ id: N.novoId(), dia: FA.ymd(new Date(Date.now() - DIA_MS)), vagas: [{ hora: '14:00' }] }, pub);
  if (!(await publicar([url], pedido, { porque: op.porque }))) return parou('Não aceitou o pedido do cliente');
  if (!(await ler2({ kinds: [1059], '#p': [pub], limit: 500 }, pedido.id))) return parou('Não entregou o pedido');
  return '';
}
let sorteio = [];
/* A lista oficial em português não tem acento; quem digitar com acento ou maiúscula também acerta. */
const semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
function mostrarPalavras() { $('palavras').innerHTML = palavras.split(' ').map((p) => `<li>${esc(p)}</li>`).join(''); }
/* Guarda o próprio aplicativo no celular, para abrir mesmo se o site cair (o sw.js cuida do resto). */
async function guardarAplicativo() {
  if (!navigator.serviceWorker || !(await navigator.serviceWorker.ready)) return;
  if (!navigator.serviceWorker.controller) await new Promise((ok) => { navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }); setTimeout(ok, 5000); });
  const usados = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin) && !/sw\.js/.test(u));
  await Promise.all([fetch(location.pathname, { headers: { Accept: 'text/html' } }), ...new Set(usados)].map((u) => (typeof u === 'string' ? fetch(u) : u)));
}
async function abrir() { await entrar(palavras); pintarHoras(); desenhar(); $('ligar-site').hidden = pub === cfg().chave; $('meu-codigo').textContent = pub; sincronizar(); if (APP) { APP.vigiar(pub, JSON.stringify(cfg().relays)); pintarAvisos(); setInterval(pintarAvisos, 3000); } if (!APP) guardarAplicativo().catch(() => { /* fica para a próxima */ }); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); }
async function ocupar(form, fn) { const b = form.querySelector('button'); b.disabled = true; avisar(''); try { await fn(); } catch (e) { const defeito = e instanceof TypeError || e instanceof ReferenceError; if (defeito) console.error(e); avisar(defeito ? 'A agenda não abriu direito. Feche esta página e abra de novo. Nada foi apagado.' : e.message); } finally { b.disabled = false; } }

function iniciar() {
  if (!(cfg().relays || []).length || !window.crypto || !crypto.subtle) { avisar('Este navegador não consegue abrir a agenda.'); return; }
  const v = (id) => $(id).value;
  $('quando').textContent = 'Uso interno';
  $('criar').addEventListener('click', () => { palavras = generateSeedWords(); mostrarPalavras(); passo('e-palavras'); });
  $('ja-tenho').addEventListener('click', () => passo('e-digitar'));
  document.querySelectorAll('.voltar').forEach((b) => b.addEventListener('click', () => { palavras = ''; passo('e-inicio'); }));
  $('anotei').addEventListener('click', () => {
    sorteio = [...Array(12).keys()].sort(() => crypto.getRandomValues(new Uint8Array(1))[0] - 128).slice(0, 3).sort((a, b) => a - b);
    $('conferir').innerHTML = sorteio.map((n) => `<div class="campo"><label for="c-${n}">Palavra número ${n + 1}</label><input class="entrada" id="c-${n}" autocapitalize="none" autocomplete="off" spellcheck="false" required></div>`).join('');
    passo('e-conferir');
  });
  $('e-conferir').addEventListener('submit', (e) => {
    e.preventDefault(); const p = palavras.split(' ');
    if (sorteio.every((n) => semAcento(v(`c-${n}`)) === p[n])) { avisar(''); passo('e-pin'); } else avisar('Alguma palavra não confere. Olhe no papel.');
  });
  $('e-digitar').addEventListener('submit', (e) => {
    e.preventDefault(); const lista = semAcento(v('digitadas')).split(/\s+/); const p = lista.join(' ');
    if (lista.length !== 12) { avisar(`São 12 palavras. Aqui tem ${lista.length}.`); return; }
    const errada = lista.findIndex((x) => !wordlist.includes(x)); if (errada >= 0) { avisar(`A palavra número ${errada + 1} não é da agenda. Confira a escrita no papel.`); return; }
    if (!validateWords(p)) { avisar('Essas palavras não formam uma chave. Confira a ordem e a escrita.'); return; }
    palavras = p; $('digitadas').value = ''; avisar(''); passo('e-pin');
  });
  $('e-pin').addEventListener('submit', (e) => { e.preventDefault(); ocupar(e.target, async () => {
    const pin = v('pin1'); if (!/^\d{6,12}$/.test(pin)) throw new Error('Use um PIN de 6 números ou mais.');
    if (pin !== v('pin2')) throw new Error('Os dois PINs estão diferentes.');
    await guardarCofre(pin); e.target.reset(); await abrir();
  }); });
  $('e-abrir').addEventListener('submit', (e) => { e.preventDefault(); ocupar(e.target, async () => {
    const x = ler(COFRE); const pin = v('pin'); $('pin').value = '';
    try { palavras = await destrancar(await chaveDoPin(pin, deB64(x.sal)), x); } catch { throw new Error('PIN incorreto.'); }
    await abrir();
  }); });
  document.querySelectorAll('.usar-copia').forEach((b) => b.addEventListener('click', () => passo('e-copia')));
  $('e-copia').addEventListener('submit', (e) => { e.preventDefault(); ocupar(e.target, async () => {
    const f = $('ec-arquivo').files[0]; if (!f || f.size > 10000) throw new Error('Escolha o arquivo “palavras-focinhos-trancadas”.');
    palavras = await lerPalavras(await f.text(), v('ec-senha')); e.target.reset(); passo('e-pin');
  }); });
  $('cp-sugerir').addEventListener('click', () => { $('cp-senha').value = sugerirSenha(); $('cp-senha2').value = ''; });
  $('copia-palavras').addEventListener('submit', (e) => { e.preventDefault(); ocupar(e.target, async () => { try { if (await guardarPalavras(v('cp-pin'), v('cp-senha'), v('cp-senha2'))) e.target.reset(); } finally { if (!$('aviso').hidden) window.scrollTo(0, 0); } }); });
  $('esqueci').addEventListener('click', () => passo('e-digitar'));
  $('atualizar').addEventListener('click', () => { if (sk) sincronizar(); });
  $('tudo').addEventListener('click', (e) => {
    const d = e.target.closest('[data-dia]'); if (d) { dia = d.dataset.dia; desenhar(); return; }
    const b = e.target.closest('[data-acao]'); if (b) agir(b);
  });
  $('tudo').addEventListener('submit', (e) => { if (e.target.matches('.ag-mudar')) mudarHorario(e); });
  ['avisar-zap', 'avisar-nao'].forEach((id) => $(id).addEventListener('click', () => { $('avisar').hidden = true; }));
  $('marcar').addEventListener('submit', (e) => marcar(e, { dia: v('m-dia'), hora: v('m-hora'), fim: v('m-fim'), tipo: v('m-tipo'), taxi: !!v('m-taxi'), pet: v('m-pet').trim(), tutor: v('m-tutor').trim(), tel: v('m-tel').trim() }));
  $('fechar').addEventListener('submit', (e) => marcar(e, { dia: v('f-dia'), hora: v('f-hora'), tipo: 'fechado' }));
  ['copiar-codigo', 'ligar-copiar'].forEach((id) => $(id).addEventListener('click', async (e) => { try { await navigator.clipboard.writeText(pub); e.target.textContent = 'Copiado ✓'; } catch { avisar(`Copie com o dedo: ${pub}`); } }));
  $('ver-palavras').addEventListener('submit', (e) => { e.preventDefault(); ocupar(e.target, async () => {
    const x = ler(COFRE); const pin = v('pin-ver'); $('pin-ver').value = '';
    try { await destrancar(await chaveDoPin(pin, deB64(x.sal)), x); } catch { throw new Error('PIN incorreto.'); }
    $('palavras-ver').innerHTML = palavras.split(' ').map((p) => `<li>${esc(p)}</li>`).join(''); setTimeout(() => { $('palavras-ver').innerHTML = ''; }, 60000);
  }); });
  document.querySelectorAll('[data-copia]').forEach((b) => b.addEventListener('click', async () => { b.disabled = true; try { await guardarCopia(); } catch (e) { avisar(e.message); } finally { b.disabled = false; window.scrollTo(0, 0); } }));
  if (APP) {
    $('versao-procurar').addEventListener('click', () => { APP.procurarVersao(); pintarAvisos(); }); $('versao-instalar').addEventListener('click', () => APP.instalarVersao());
    $('avisos-testar').addEventListener('click', () => APP.testarAviso()); $('avisos-liberar').addEventListener('click', () => APP.liberar());
    window.addEventListener('app:pedido', () => { if (sk) sincronizar(); }); window.addEventListener('app:erro', (e) => avisar(e.detail)); window.addEventListener('app:voltou', () => { if (sk) { pintarAvisos(); sincronizar(); } });
  }
  $('regras').addEventListener('toggle', (e) => { if (e.target.open && sk) pintarRegras(); }); $('rg').addEventListener('submit', salvarRegras);
  $('rg').addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); });
  $('rg-padrao').addEventListener('click', () => { if (confirm('Voltar os limites e horários ao padrão do site?')) guardarRegras({}, 'Voltou ao padrão ✓'); });
  $('pg-lista').addEventListener('click', (e) => { const b = e.target.closest('[data-trazer]'); if (b) trazerPago(b.dataset.trazer); });
  $('pagamentos').hidden = !comMP(); $('pagamentos').addEventListener('toggle', (e) => { if (e.target.open && sk) abrirPagamentos(); }); $('pg-ajustes').addEventListener('submit', salvarAjustes);
  $('copia-depois').addEventListener('click', () => { A.copiaDepois = Date.now() + DIA_MS; salvar(); pintarCopia(); });
  $('copia-arquivo').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { await trazerCopia(f); } catch (x) { avisar(x.message); } window.scrollTo(0, 0); });
  $('testar').addEventListener('click', async (e) => {
    e.target.disabled = true; $('teste').innerHTML = '<li>Testando…</li>'; const usados = cfg().relays; const linhas = new Map();
    await Promise.all([...usados, ...(cfg().reservas || [])].map(async (url) => {
      const erro = await testarServidor(url); linhas.set(url, `<li>${erro ? '✗' : '✓'} ${esc(url.replace('wss://', ''))}${usados.includes(url) ? '' : ' (reserva)'}${erro ? `<small>${esc(erro)}</small>` : ''}</li>`);
      $('teste').innerHTML = [...usados, ...(cfg().reservas || [])].map((u) => linhas.get(u) || '').join('');
    }));
    e.target.disabled = false;
  });
  $('sair').addEventListener('click', () => {
    if (!confirm('Apagar a agenda deste celular? Você só volta com as 12 palavras do papel.')) return;
    if (A.sujos.length && !confirm('Há mudanças que ainda não foram para os servidores. Se sair agora, elas se perdem. Sair mesmo assim?')) return;
    if (APP) APP.parar(); clearTimeout(relogioSync); [COFRE, LOCAL].forEach((k) => localStorage.removeItem(k)); location.reload();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && sk) sincronizar(); });
  setInterval(() => { if (!document.hidden && sk && !ocupada()) sincronizar(); }, 60000);
  passo(ler(COFRE) ? 'e-abrir' : 'e-inicio');
}
if (FA.pronto) iniciar(); else document.addEventListener('fa:pronto', iniciar, { once: true });

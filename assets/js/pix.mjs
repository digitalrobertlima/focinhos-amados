/* Página /pix: o cliente que já combinou o horário paga a entrada. O valor vem do servidor e quem diz que caiu é o Mercado Pago.
   Guia: docs/pix-mercado-pago.md */
import qrcode from './vendor/qrcode.mjs';

const CHAVE = 'fa:pix:v1'; const FA = window.FA; const esc = FA.esc;
const alvo = document.getElementById('pix-conteudo');
const reais = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const guardar = (v) => { try { if (v) localStorage.setItem(CHAVE, JSON.stringify(v)); else localStorage.removeItem(CHAVE); } catch { /* sem armazenamento: só não retoma */ } };
const ler = () => { try { return JSON.parse(localStorage.getItem(CHAVE)); } catch { return null; } };
let api = ''; let sim = null; let relogio = 0; let vez = 0;

async function chamar(acao, dados = {}) {
  if (sim) return sim.chamar(acao, dados);
  let r; let j;
  try {
    r = await fetch(api, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao, ...dados }), signal: AbortSignal.timeout(20000) });
    j = await r.json();
  } catch { throw new Error('Não consegui falar com o servidor. Confira sua internet.'); }
  if (!r.ok) { const e = new Error(j.erro || 'Não consegui agora.'); e.http = r.status; throw e; }
  return j;
}
function mostrar(html) {
  clearTimeout(relogio); vez++; alvo.innerHTML = html;
  const h = alvo.querySelector('h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } window.scrollTo(0, 0);
  alvo.querySelectorAll('[data-zap-pix]').forEach((a) => FA.abrirZapNoIphone(a));
}
const zap = (rotulo, texto, classe = 'btn-zap') => `<a class="btn ${classe} btn-largo" data-zap-pix href="${esc(FA.linkZap(texto))}" target="_blank" rel="noopener">${rotulo}</a>`;
const resumo = (p) => `<dl class="pix-resumo"><div><dt>Pet</dt><dd>${esc(p.dados.pet)}</dd></div><div><dt>Quando</dt><dd>${esc(FA.dataLonga(p.dados.dia))}, ${esc(p.dados.hora)}</dd></div><div><dt>Entrada</dt><dd>${reais(p.centavos)}</dd></div><div><dt>Código</dt><dd>${esc(p.codigo)}</dd></div></dl>`;
const descreve = (p) => `${p.dados.pet}, ${FA.dataLonga(p.dados.dia)} às ${p.dados.hora}. Código ${p.codigo}.`;

function telaFora(motivo) {
  mostrar(`<h1>O Pix pelo site não está disponível agora</h1><p class="wz-dica">${esc(motivo)} Fale com a gente no WhatsApp para combinar a entrada.</p>${zap('Chamar no WhatsApp', 'Olá! Quero pagar a entrada do meu horário.')}`);
}

function telaForm(centavos, d = {}) {
  const b = window.CONFIG.booking || {}; const max = new Date(); max.setDate(max.getDate() + (Number(b.maxDaysAhead) || 90));
  const horas = b.arrivalTimes || []; const h0 = d.hora && !horas.includes(d.hora) ? [d.hora, ...horas] : horas;
  mostrar(`<h1>Pagar a entrada</h1><p class="pix-valor">${reais(centavos)}</p>
    <div class="entrada-aviso"><strong>É só a entrada, não é o preço do serviço.</strong><span>Ela é descontada do valor final, fechado no fim do serviço.</span></div>
    <form novalidate><p class="wz-dica">Use os dados do horário que você combinou com a loja.</p>
      <div class="campo"><label for="p-nome">Seu nome</label><input class="entrada" id="p-nome" name="nome" autocomplete="name" maxlength="60" value="${esc(d.nome)}"></div>
      <div class="campo"><label for="p-tel">Seu telefone, com DDD</label><input class="entrada" id="p-tel" name="tel" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="20" value="${esc(d.tel)}"></div>
      <div class="campo"><label for="p-pet">Nome do pet</label><input class="entrada" id="p-pet" name="pet" maxlength="40" value="${esc(d.pet)}"></div>
      <div class="campo"><label for="p-dia">Dia combinado</label><input class="entrada" id="p-dia" name="dia" type="date" min="${FA.ymd(new Date())}" max="${FA.ymd(max)}" value="${esc(d.dia)}"></div>
      <div class="campo"><label for="p-hora">Horário combinado</label><select class="entrada" id="p-hora" name="hora"><option value="">Escolha</option>${h0.map((h) => `<option${h === d.hora ? ' selected' : ''}>${esc(h)}</option>`).join('')}</select></div>
      <p class="pix-erro" role="alert" hidden></p>
      <button class="btn btn-principal btn-largo btn-gigante">Gerar o Pix</button>
      <p class="wz-dica pequeno">Seu nome, telefone, pet e horário vão para o Mercado Pago junto da cobrança, para a loja saber de quem é o pagamento.</p>
    </form>${painelSimulado(['fora', 'Simular servidor fora do ar'])}`);
  const f = alvo.querySelector('form'); const erro = f.querySelector('.pix-erro'); const bt = f.querySelector('button');
  const falhar = (msg, campo) => { erro.textContent = msg; erro.hidden = false; if (campo) f.elements[campo].focus(); };
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); if (bt.disabled) return; erro.hidden = true;
    const x = Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, String(v).trim()]));
    let tel = x.tel.replace(/\D/g, ''); if (/^55\d{10,11}$/.test(tel)) tel = tel.slice(2);
    if (x.nome.length < 2) return falhar('Escreva o seu nome.', 'nome');
    if (!/^\d{10,11}$/.test(tel)) return falhar('Confira o telefone, com DDD.', 'tel');
    if (!x.pet) return falhar('Escreva o nome do pet.', 'pet');
    if (!x.dia || x.dia < FA.ymd(new Date()) || x.dia > FA.ymd(max)) return falhar('Confira o dia combinado.', 'dia');
    if (!x.hora) return falhar('Escolha o horário combinado.', 'hora');
    bt.disabled = true; bt.textContent = 'Gerando…';
    try { const p = { ...await chamar('cobrar', { ...x, tel }), dados: x }; guardar(p); telaPix(p); }
    catch (er) { bt.disabled = false; bt.textContent = 'Gerar o Pix'; falhar(`${er.message} Tente de novo ou chame a loja no WhatsApp.`); }
  });
}

function painelSimulado(...botoes) {
  if (!sim) return '';
  return `<div class="pix-simular"><strong>Só na versão de teste</strong>${botoes.map(([c, r]) => `<button type="button" class="btn btn-claro" data-simular="${c}">${r}</button>`).join('')}</div>`;
}
alvo.addEventListener('click', (e) => { const b = e.target.closest('[data-simular]'); if (b && sim) { sim.simular(b.dataset.simular); b.textContent += ' ✓'; b.disabled = true; } });

function telaPix(p) {
  const q = qrcode(0, 'M'); q.addData(p.copia); q.make();
  mostrar(`<h1>Agora é só pagar</h1>
    <div class="pix"><div class="ped-qr" role="img" aria-label="QR Code do Pix">${q.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}</div>
      <strong>Entrada: ${reais(p.centavos)}</strong><button type="button" class="btn btn-principal" id="p-copiar">Copiar código Pix</button>
      <span class="pequeno muted">No aplicativo do banco, escolha Pix e depois “Copia e cola”. Vale até ${new Date(p.vence).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.</span></div>
    <p class="pix-espera" id="p-espera">Esperando o pagamento</p>
    <p class="wz-dica pequeno">Pode sair para pagar e voltar aqui: esta tela muda sozinha.</p>${resumo(p)}
    <p style="text-align:center"><button type="button" class="btn-texto" id="p-corrigir">Corrigir os dados</button></p>
    ${painelSimulado(['pago', 'Simular pagamento'], ['vencido', 'Simular Pix vencido'], ['conferir', 'Simular valor diferente'])}`);
  document.getElementById('p-copiar').addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(p.copia); e.target.textContent = 'Código copiado ✓'; } catch { e.target.insertAdjacentHTML('afterend', `<code>${esc(p.copia)}</code>`); e.target.disabled = true; }
    FA.vibrar(15);
  });
  document.getElementById('p-corrigir').addEventListener('click', () => { guardar(null); telaForm(p.centavos, p.dados); });
  const minha = vez;
  const olhar = async () => {
    clearTimeout(relogio); let estado = '';
    try { estado = (await chamar('estado', { id: p.id, senha: p.senha })).estado; } catch (e) { if (e.http === 403 || e.http === 404) estado = 'conferir'; }
    if (minha !== vez) return; // a pessoa já saiu desta tela
    if (estado === 'pago') return telaPago(p);
    if (estado === 'vencido' || (estado === 'esperando' && Date.now() > p.vence + 120000)) return telaVencido(p);
    if (estado === 'conferir' || estado === 'devolvido') return telaConferir(p, estado);
    document.getElementById('p-espera').textContent = estado ? 'Esperando o pagamento' : 'Sem conexão. Tentando de novo';
    if (!document.hidden) relogio = setTimeout(olhar, sim ? 800 : 4000);
  };
  telaPix.olhar = olhar; relogio = setTimeout(olhar, sim ? 800 : 4000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && document.getElementById('p-espera')) telaPix.olhar(); });

function telaPago(p) {
  guardar({ ...p, pago: true }); FA.vibrar([40, 60, 40]); FA.confete();
  mostrar(`<div class="pix-certo" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l5 5 9-11"/></svg></div>
    <h1>Pagamento confirmado!</h1><p class="wz-dica">A entrada será descontada do valor final. Guarde o código.</p>${resumo(p)}
    ${zap('Avisar a loja no WhatsApp', `Olá! Paguei a entrada de ${reais(p.centavos)}: ${descreve(p)}`)}
    <p style="text-align:center"><button type="button" class="btn-texto" id="p-outra">Pagar a entrada de outro horário</button></p>`);
  document.getElementById('p-outra').addEventListener('click', () => { guardar(null); telaForm(p.centavos, { nome: p.dados.nome, tel: p.dados.tel }); });
}
function telaVencido(p) {
  guardar(null);
  mostrar(`<h1>Este Pix venceu</h1><p class="wz-dica">Nada foi cobrado. Não pague o código antigo: gere um novo.</p><button type="button" class="btn btn-principal btn-largo btn-gigante" id="p-novo">Gerar outro Pix</button>
    ${zap('Já paguei, falar com a loja', `Olá! Meu Pix da entrada apareceu como vencido: ${descreve(p)}`, 'btn-claro')}`);
  document.getElementById('p-novo').addEventListener('click', () => telaForm(p.centavos, p.dados));
}
function telaConferir(p, estado) {
  guardar(null);
  mostrar(`<h1>${estado === 'devolvido' ? 'Esta entrada foi devolvida' : 'A loja precisa conferir este pagamento'}</h1><p class="wz-dica">${estado === 'devolvido' ? 'O dinheiro volta para a conta que pagou.' : 'Não pague de novo. Mande o código para a loja.'}</p>${resumo(p)}${zap('Falar com a loja', `Olá! Sobre a minha entrada: ${descreve(p)}`)}`);
}

async function iniciar() {
  await FA.config(); api = (window.CONFIG.pixSite || {}).api || '';
  if (!api) return telaFora('');
  if (api === 'simulado') sim = await import('./pix-simulado.mjs');
  const p = ler();
  if (p && p.id && p.dados && p.dados.dia >= FA.ymd(new Date())) return p.pago ? telaPago(p) : telaPix(p);
  guardar(null);
  let centavos;
  try { ({ centavos } = await chamar('valor')); } catch { return telaFora(''); }
  // O link da loja pode levar o dia e o horário: /pix/?dia=2027-01-05&hora=14:00
  const u = new URLSearchParams(location.search); const t = FA.perfil.obter().tutor || {}; const prox = FA.agenda.proximo() || {};
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(u.get('dia') || '') ? u.get('dia') : prox.dia || ''; const hora = /^\d{2}:\d{2}$/.test(u.get('hora') || '') ? u.get('hora') : prox.hora || '';
  return telaForm(centavos, { nome: t.nome || '', tel: t.tel || '', pet: (prox.pets || []).join(' e ').slice(0, 40), dia, hora });
}
iniciar();

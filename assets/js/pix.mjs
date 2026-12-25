/* Página /pix: paga depois a entrada de um horário já pedido no site. Os dados vêm do agendamento guardado neste aparelho: nada para preencher.
   Guia: docs/pix-mercado-pago.md */
import { valor, cobrar, htmlPix, vigiar } from './pix-cobranca.mjs?v=0.4.14';

const CHAVE = 'fa:pix:v1'; const FA = window.FA; const esc = FA.esc;
const alvo = document.getElementById('pix-conteudo');
const reais = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const guardar = (v) => { try { if (v) localStorage.setItem(CHAVE, JSON.stringify(v)); else localStorage.removeItem(CHAVE); } catch { /* sem armazenamento: só não retoma */ } };
const ler = () => { try { return JSON.parse(localStorage.getItem(CHAVE)); } catch { return null; } };

function mostrar(html) {
  alvo.innerHTML = html;
  const h = alvo.querySelector('h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } window.scrollTo(0, 0);
  alvo.querySelectorAll('[data-zap-pix]').forEach((a) => FA.abrirZapNoIphone(a));
}
const zap = (rotulo, texto, classe = 'btn-zap') => `<a class="btn ${classe} btn-largo" data-zap-pix href="${esc(FA.linkZap(texto))}" target="_blank" rel="noopener">${rotulo}</a>`;
const resumo = (d, p) => `<dl class="pix-resumo"><div><dt>Pet</dt><dd>${esc(d.pet)}</dd></div><div><dt>Quando</dt><dd>${esc(FA.dataLonga(d.dia))}, ${esc(d.hora)}</dd></div><div><dt>Seu nome</dt><dd>${esc(d.nome)}</dd></div>${p ? `<div><dt>Entrada</dt><dd>${reais(p.centavos)}</dd></div><div><dt>Código</dt><dd>${esc(p.codigo)}</dd></div>` : ''}</dl>`;
const descreve = (p) => `${p.dados.pet}, ${FA.dataLonga(p.dados.dia)} às ${p.dados.hora}. Código ${p.codigo}.`;

function telaFora() {
  mostrar(`<h1>O Pix pelo site não está disponível agora</h1><p class="wz-dica">Seu pedido continua valendo: a entrada é opcional. Se quiser, fale com a gente no WhatsApp.</p>${zap('Chamar no WhatsApp', 'Olá! Quero falar sobre a entrada do meu horário.')}`);
}
function telaSemHorario() {
  mostrar(`<h1>Primeiro, escolha o seu horário</h1><p class="wz-dica">Não achei nenhum horário pedido neste celular. No fim do agendamento você decide se quer pagar a entrada. Ela é opcional.</p>
    <a class="btn btn-principal btn-largo btn-gigante" href="agendar.html">Agendar</a>${zap('Já combinei pelo WhatsApp', 'Olá! Já combinei meu horário e quero pagar a entrada.', 'btn-claro')}`);
}
function telaResumo(d, centavos) {
  mostrar(`<h1>Pagar a entrada</h1><p class="pix-valor">${reais(centavos)}</p>${resumo(d)}
    <div class="entrada-aviso"><strong>É opcional e é só a entrada, não é o preço do serviço.</strong><span>Ela dá prioridade no horário e é descontada do valor final, fechado no fim do serviço.</span></div>
    <p class="pix-erro" role="alert" hidden></p><button type="button" class="btn btn-principal btn-largo btn-gigante" id="p-gerar">Gerar o Pix</button>
    <p style="text-align:center"><a class="btn-texto" href="./">Agora não</a></p>
    <p class="wz-dica pequeno">Seu nome, telefone, pet e horário vão para o Mercado Pago junto da cobrança, para a loja saber de quem é o pagamento.</p>`);
  const bt = document.getElementById('p-gerar'); const erro = alvo.querySelector('.pix-erro');
  bt.addEventListener('click', async () => {
    if (bt.disabled) return; bt.disabled = true; bt.textContent = 'Gerando…'; erro.hidden = true;
    try { const p = { ...await cobrar(d), dados: d }; guardar(p); telaPix(p); }
    catch (e) { bt.disabled = false; bt.textContent = 'Gerar o Pix'; erro.textContent = e.http === 409 ? 'Outra pessoa já garantiu este horário pagando a entrada. Fale com a loja para combinar outro.' : `${e.message} Tente de novo ou chame a loja no WhatsApp.`; erro.hidden = false; }
  });
}
async function ligarNaAgenda(p) { // para a loja ver a entrada no horário certo
  if (p.ligado || !p.dados.pedido || !(window.CONFIG.agendaLoja || {}).ativo) return;
  try {
    await (await import('./pedido-loja.mjs?v=0.4.14')).ligarEntrada({ pedido: p.dados.pedido, dia: p.dados.dia, pix: p.centavos, codigo: p.codigo });
    p.ligado = true; const g = ler(); if (g && g.id === p.id) guardar({ ...g, ligado: true });
  } catch { /* tenta de novo quando a pessoa voltar; o código também vai no WhatsApp */ }
}
function telaPix(p) {
  ligarNaAgenda(p);
  mostrar(`<h1>Agora é só pagar</h1>${htmlPix(p)}${resumo(p.dados, p)}`);
  vigiar(alvo, p, (estado) => {
    if (estado === 'pago') { FA.agenda.marcarEntrada(p.dados.agenda, { codigo: p.codigo, centavos: p.centavos }); guardar({ ...p, pago: true }); FA.vibrar([40, 60, 40]); FA.confete(); telaPago(p); }
    else if (estado === 'vencido') telaVencido(p); else telaConferir(p, estado);
  });
}
function telaPago(p) {
  mostrar(`<div class="pix-certo" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l5 5 9-11"/></svg></div>
    <h1>Pagamento confirmado!</h1><p class="wz-dica">A entrada será descontada do valor final. Guarde o código.</p>${resumo(p.dados, p)}
    ${zap('Avisar a loja no WhatsApp', `Olá! Paguei a entrada de ${reais(p.centavos)}: ${descreve(p)}`)}<p style="text-align:center"><a class="btn-texto" href="./">Voltar ao início</a></p>`);
}
function telaVencido(p) {
  guardar(null);
  mostrar(`<h1>Este Pix venceu</h1><p class="wz-dica">Nada foi cobrado. Não pague o código antigo: gere um novo.</p><button type="button" class="btn btn-principal btn-largo btn-gigante" id="p-novo">Gerar outro Pix</button>
    ${zap('Já paguei, falar com a loja', `Olá! Meu Pix da entrada apareceu como vencido: ${descreve(p)}`, 'btn-claro')}`);
  document.getElementById('p-novo').addEventListener('click', () => telaResumo(p.dados, p.centavos));
}
function telaConferir(p, estado) {
  guardar(null);
  mostrar(`<h1>${estado === 'devolvido' ? 'Esta entrada foi devolvida' : 'A loja precisa conferir este pagamento'}</h1><p class="wz-dica">${estado === 'devolvido' ? 'O dinheiro volta para a conta que pagou.' : 'Não pague de novo. Mande o código para a loja.'}</p>${resumo(p.dados, p)}${zap('Falar com a loja', `Olá! Sobre a minha entrada: ${descreve(p)}`)}`);
}

async function iniciar() {
  await FA.config(); if (!(window.CONFIG.pixSite || {}).api) return telaFora();
  const a = FA.agenda.proximo(); const p = ler();
  if (p && p.id && p.dados && p.dados.dia >= FA.ymd(new Date()) && (!a || a.id === p.dados.agenda)) { if (p.pago) { ligarNaAgenda(p); return telaPago(p); } return telaPix(p); }
  guardar(null);
  const t = FA.perfil.obter().tutor; if (!a || !t) return telaSemHorario();
  const d = { agenda: a.id, pedido: a.pedido || '', nome: t.nome, tel: t.tel, pet: (a.pets || []).join(' e ').slice(0, 40), dia: a.dia, hora: a.hora, ...(a.vagas && a.vagas.length ? { vagas: a.vagas } : {}) };
  if (a.entrada) return telaPago({ ...a.entrada, dados: d }); // já pagou no fim do agendamento
  if (a.semEntrada) return telaSemHorario(); // só unha: não tem entrada
  try { const v = await valor(); return v ? telaResumo(d, v) : telaFora(); } catch { return telaFora(); }
}
iniciar();

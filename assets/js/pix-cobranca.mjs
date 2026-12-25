/* Cobrança por Pix pelo Mercado Pago, usada no fim do agendamento e na página /pix.
   O valor vem do serviço e quem diz que caiu é o Mercado Pago. Guia: docs/pix-mercado-pago.md */
import qrcode from './vendor/qrcode.mjs?v=0.4.14';

const esc = (v) => window.FA.esc(v);
const reais = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const api = () => (window.CONFIG.pixSite || {}).api || '';
const ehTeste = () => api() === 'simulado';
const simulado = () => import('./pix-simulado.mjs?v=0.4.14');

export async function chamar(acao, dados = {}) {
  if (ehTeste()) return (await simulado()).chamar(acao, dados);
  let r; let j;
  try {
    r = await fetch(api(), { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao, ...dados }), signal: AbortSignal.timeout(20000) });
    j = await r.json();
  } catch { throw new Error('Não consegui falar com o servidor. Confira sua internet.'); }
  if (!r.ok) { const e = new Error(j.erro || 'Não consegui agora.'); e.http = r.status; throw e; }
  return j;
}
export const valor = async () => (await chamar('valor')).centavos;
export const reservados = async () => (await chamar('reservados')).reservas;
export const cobrar = (d) => chamar('cobrar', { ...d, nome: String(d.nome).trim().slice(0, 60), pet: String(d.pet).trim().slice(0, 40), tel: String(d.tel || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '') });
export async function estadoDe(p) {
  try { return (await chamar('estado', { id: p.id, senha: p.senha })).estado; } catch (e) { if (e.http === 403 || e.http === 404) return 'conferir'; throw e; }
}

export function htmlPix(p) {
  const q = qrcode(0, 'M'); q.addData(p.copia); q.make();
  const sim = (c, r) => `<button type="button" class="btn btn-claro" data-simular="${c}">${r}</button>`;
  return `<div class="pix"><div class="ped-qr" role="img" aria-label="QR Code do Pix">${q.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}</div>
      <strong>Entrada: ${reais(p.centavos)}</strong><button type="button" class="btn btn-principal" data-pix-copiar>Copiar código Pix</button>
      <span class="pequeno muted">No aplicativo do banco, escolha Pix e depois “Copia e cola”. Vale até ${new Date(p.vence).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.</span></div>
    <p class="pix-espera" data-pix-espera>Esperando o pagamento</p>
    <p class="wz-dica pequeno">Pode sair para pagar e voltar aqui: esta tela muda sozinha.</p>
    ${ehTeste() ? `<div class="pix-simular"><strong>Só na versão de teste</strong>${sim('pago', 'Simular pagamento')}${sim('vencido', 'Simular Pix vencido')}${sim('conferir', 'Simular valor diferente')}</div>` : ''}`;
}

/* Liga os botões e fica perguntando ao serviço até resolver. Para sozinho quando o Pix sai da tela.
   aoResolver recebe: pago, vencido, conferir ou devolvido. */
export function vigiar(el, p, aoResolver) {
  const espera = el.querySelector('[data-pix-espera]'); const ritmo = ehTeste() ? 800 : 4000; let relogio = 0; let fim = false;
  const vivo = () => !fim && espera.isConnected;
  const parar = () => { fim = true; clearTimeout(relogio); document.removeEventListener('visibilitychange', voltou); };
  const olhar = async () => {
    clearTimeout(relogio); if (!vivo()) return parar();
    let estado = ''; try { estado = await estadoDe(p); } catch { /* sem conexão: tenta de novo */ }
    if (!vivo()) return parar();
    if (estado === 'esperando' && Date.now() > p.vence + 120000) estado = 'vencido';
    if (estado && estado !== 'esperando') { parar(); return aoResolver(estado); }
    espera.textContent = estado ? 'Esperando o pagamento' : 'Sem conexão. Tentando de novo';
    clearTimeout(relogio); if (!document.hidden) relogio = setTimeout(olhar, ritmo);
  };
  function voltou() { if (!document.hidden) olhar(); }
  document.addEventListener('visibilitychange', voltou); relogio = setTimeout(olhar, 800);
  el.querySelector('[data-pix-copiar]').addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(p.copia); e.target.textContent = 'Código copiado ✓'; } catch { e.target.insertAdjacentHTML('afterend', `<code>${esc(p.copia)}</code>`); e.target.disabled = true; }
    window.FA.vibrar(15);
  });
  el.querySelectorAll('[data-simular]').forEach((b) => b.addEventListener('click', async () => { b.disabled = true; (await simulado()).simular(b.dataset.simular); }));
  return parar;
}

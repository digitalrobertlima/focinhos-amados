/* Lado do cliente: manda o pedido criptografado para a loja e monta o Pix. Só é carregado com agendaLoja.ativo = true. */
import qrcode from './vendor/qrcode.mjs?v=0.4.14';
import { envelopar, lerDocVagas, somarReservas, aplicarRegras, novoId, sortearCodigo, codigoPix, chavePix, KIND_DOC, D_VAGAS } from './loja-nucleo.mjs?v=0.4.14';
import { publicar, buscar } from './loja-rede.mjs?v=0.4.14';
export { novoId, sortearCodigo };

const cfg = () => window.CONFIG.agendaLoja;
let base = null; let regras = null; // config.json como veio, e a última mudança da dona que deu para ler
/* Vagas ocupadas e as regras (limites, dias e horários) que valem agora. */
export async function vagas() {
  const c = cfg();
  const api = (window.CONFIG.pixSite || {}).api; const pagos = !api || api === 'simulado' ? Promise.resolve([]) : import('./pix-cobranca.mjs?v=0.4.14').then((M) => Promise.race([M.reservados(), new Promise((_, nao) => { setTimeout(() => nao(new Error('demorou')), 6000); })])).catch(() => []);
  const { eventos } = await buscar(c.relays, [{ kinds: [KIND_DOC], authors: [c.chave], '#d': [D_VAGAS], limit: 1 }], { ms: 5000 });
  const doc = lerDocVagas(eventos, c.chave);
  base = base || { ...window.CONFIG.booking }; regras = doc.regras || regras;
  return { ...aplicarRegras(base, regras), busy: somarReservas(doc, await pagos) };
}
export async function enviar(pedido) {
  const c = cfg();
  const n = await publicar(c.relays, envelopar(pedido, c.chave));
  if (n < Math.min(2, c.relays.length)) throw new Error('Não consegui enviar agora.'); // pelo menos duas cópias
  if (c.aviso) fetch(c.aviso, { method: 'POST', body: 'Pedido novo no site. Abra a agenda.' }).catch(() => { /* o aviso é um extra */ });
}
/* Entrada paga depois, em /pix: diz à agenda qual código de Pix é deste pedido. Quem confirma o pagamento é o Mercado Pago. */
export async function ligarEntrada({ pedido, dia, pix: centavos, codigo }) {
  const c = cfg(); if (await publicar(c.relays, envelopar({ entradaDe: pedido, dia, pix: centavos, codigo }, c.chave)) < 1) throw new Error('Não consegui enviar agora.');
}
export function pix(centavos, codigo) {
  const p = window.CONFIG.payments; const copia = codigoPix({ chave: chavePix(p.pixKey, p.pixKeyType), nome: p.pixHolder, cidade: 'BELO HORIZONTE', centavos, codigo });
  const q = qrcode(0, 'M'); q.addData(copia); q.make();
  return { copia, qr: q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) };
}
export const temPix = () => !!chavePix(window.CONFIG.payments.pixKey, window.CONFIG.payments.pixKeyType) && !!window.CONFIG.payments.pixHolder;

/* Lado do cliente: manda o pedido criptografado para a loja e monta o Pix. Só é carregado com agendaLoja.ativo = true. */
import qrcode from './vendor/qrcode.mjs';
import { envelopar, lerVagas, novoId, sortearCodigo, codigoPix, chavePix, KIND_DOC, D_VAGAS } from './loja-nucleo.mjs';
import { publicar, buscar } from './loja-rede.mjs';
export { novoId, sortearCodigo };

const cfg = () => window.CONFIG.agendaLoja;
export async function vagas() {
  const c = cfg();
  const { eventos } = await buscar(c.relays, [{ kinds: [KIND_DOC], authors: [c.chave], '#d': [D_VAGAS], limit: 1 }], { ms: 5000 });
  return lerVagas(eventos, c.chave);
}
export async function enviar(pedido) {
  const c = cfg();
  const n = await publicar(c.relays, envelopar(pedido, c.chave));
  if (n < Math.min(2, c.relays.length)) throw new Error('Não consegui enviar agora.'); // pelo menos duas cópias
  if (c.aviso) fetch(c.aviso, { method: 'POST', body: 'Pedido novo no site. Abra a agenda.' }).catch(() => { /* o aviso é um extra */ });
}
export function pix(centavos, codigo) {
  const p = window.CONFIG.payments; const copia = codigoPix({ chave: chavePix(p.pixKey, p.pixKeyType), nome: p.pixHolder, cidade: 'BELO HORIZONTE', centavos, codigo });
  const q = qrcode(0, 'M'); q.addData(copia); q.make();
  return { copia, qr: q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) };
}
export const temPix = () => !!chavePix(window.CONFIG.payments.pixKey, window.CONFIG.payments.pixKeyType) && !!window.CONFIG.payments.pixHolder;

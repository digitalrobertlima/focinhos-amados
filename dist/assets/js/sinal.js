/* Pedido direto na agenda e entrada por Pix: conversa com o serviço (pasta pix-sinal) e desenha o QR no aparelho.
   Só é carregado quando payments.sinalOnline.ativo = true no config.json. */
import qrcode from './vendor/qrcode.mjs';

const base = () => window.CONFIG.payments.sinalOnline.servidor;
async function pedir(caminho, corpo) {
  const r = await fetch(base() + caminho, corpo && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.erro || 'Não consegui agora.'); e.status = r.status; throw e; }
  return d;
}
export const vagas = () => pedir('/vagas').then((d) => d.busy);
export const criar = (dados) => pedir('/sinal', dados);
export const pedirHorario = (dados) => pedir('/pedido', dados);
export const consultar = (id) => pedir(`/sinal/${id}`);
export function novoId() {
  const b = crypto.getRandomValues(new Uint8Array(16)); // randomUUID falta em celulares antigos
  const h = [...b].map((n) => n.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export function qr(texto) {
  const q = qrcode(0, 'M'); q.addData(texto); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

/* Cartaz com QR da pesquisa de clientes: QR gerado no aparelho (vendor/qrcode.mjs, licença MIT). */
import qrcode from "./vendor/qrcode.mjs?v=0.4.14";
import { linkAvaliacao } from "./avaliacao-google.js?v=0.4.14";

export const ENDERECO = "https://focinhosamados.com.br/pesquisa.html";

const q = qrcode(0, "M");
q.addData(ENDERECO);
q.make();
document.getElementById("qr").innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
document.getElementById("link").textContent = ENDERECO.replace(/^https:\/\//, "");
document.getElementById("imprimir").addEventListener("click", () => window.print());

// Segundo QR: avaliar a loja no Google (mesmo cartaz, mesma folha).
const negocio = (window.CONFIG && window.CONFIG.business) || {};
const g = qrcode(0, "M");
g.addData(linkAvaliacao(negocio));
g.make();
document.getElementById("qr-google").innerHTML = g.createSvgTag({ cellSize: 6, margin: 2, scalable: true });

/* Cartaz com QR da pesquisa de clientes: QR gerado no aparelho (vendor/qrcode.mjs, licença MIT). */
import qrcode from "./vendor/qrcode.mjs";

export const ENDERECO = "https://focinhosamados.com.br/pesquisa.html";

const q = qrcode(0, "M");
q.addData(ENDERECO);
q.make();
document.getElementById("qr").innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
document.getElementById("link").textContent = ENDERECO.replace(/^https:\/\//, "");
document.getElementById("imprimir").addEventListener("click", () => window.print());

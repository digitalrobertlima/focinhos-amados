/* O mesmo serviço do Pix, para rodar num servidor próprio (Oracle), junto do site de teste. Guia: docs/pix-mercado-pago.md
   Fica atrás do Caddy, que cuida do HTTPS. Não tem dependências. */
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path';
import { main, extras, repassar } from '../packages/pix/loja/index.js';
import { criar } from './dona.mjs';

const SITE = path.resolve(process.env.SITE || '/site'); const API = '/api/pix/loja'; const LIMITE = 10000;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };

let dona = null; const PADRAO = () => Number(process.env.ENTRADA_CENTAVOS || 3500);
if (process.env.REGISTROS) { dona = await criar({ pasta: process.env.REGISTROS, site: SITE }); extras.anotar = dona.anotar; extras.ajustes = dona.ajustes; extras.regras = dona.regras; }

async function responder(q, r) {
  const u = new URL(q.url, 'http://x');
  if (u.pathname === API || u.pathname.startsWith(`${API}/`)) {
    let corpo = ''; for await (const x of q) { corpo += x; if (corpo.length > LIMITE) { r.writeHead(413, { Connection: 'close' }); r.end(); return; } }
    if (dona && u.pathname === `${API}/dona`) { const [s, o] = q.method === 'POST' ? dona.responder(corpo, PADRAO()) : [405, {}]; r.writeHead(s, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); r.end(JSON.stringify(o)); return; }
    const o = await main({ http: { method: q.method, path: u.pathname.slice(API.length), headers: q.headers, queryString: u.search.slice(1), body: corpo } });
    r.writeHead(o.statusCode, o.headers); r.end(o.body); return;
  }
  if (!['GET', 'HEAD'].includes(q.method)) { r.writeHead(405); r.end(); return; }
  let f = path.join(SITE, decodeURIComponent(u.pathname));
  if (f !== SITE && !f.startsWith(SITE + path.sep)) { r.writeHead(404); r.end(); return; }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) {
    if (!u.pathname.endsWith('/')) { r.writeHead(301, { Location: `${u.pathname.replace(/^\/+/, '/')}/${u.search}` }); r.end(); return; } // /pix → /pix/
    f = path.join(f, 'index.html');
  }
  const achou = fs.existsSync(f); if (!achou) f = path.join(SITE, '404.html');
  if (!fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
  r.writeHead(achou ? 200 : 404, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' });
  r.end(q.method === 'HEAD' ? undefined : fs.readFileSync(f));
}
const porta = Number(process.env.PORT ?? 8000);
const s = http.createServer((q, r) => { responder(q, r).catch((e) => { console.error('Erro:', e.name); if (!r.headersSent) r.writeHead(e instanceof URIError ? 400 : 500); r.end(); }); });
s.requestTimeout = 15000; s.listen(porta, () => console.log(`Pronto na porta ${s.address().port}`));
if (dona) {
  const passar = () => repassar().then((ok) => { if (ok) console.log(`Registro próprio: ${dona.quantos()} Pix`); }).catch((e) => console.error('Não consegui repassar os pagamentos:', e.message));
  passar(); setInterval(passar, 6 * 36e5).unref();
}
for (const sinal of ['SIGTERM', 'SIGINT']) process.on(sinal, () => { s.close(() => process.exit(0)); s.closeAllConnections(); });

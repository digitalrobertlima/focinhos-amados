#!/usr/bin/env node
/* Transforma esta pasta na versão de teste (branch `teste`, GitHub Pages). Não rode na branch oficial.
   - faixa "Versão de teste" em todas as páginas; fora dos buscadores
   - sem Meta Pixel nem tag do Google, para o teste não sujar os anúncios
   - agenda da loja LIGADA, com a chave de teste
   - [TESTE] no começo das mensagens que vão para o WhatsApp da loja */
const fs = require('fs');
const path = require('path');
const raiz = process.env.RAIZ ? path.resolve(process.env.RAIZ) : path.resolve(__dirname, '..');
const FAIXA = '<style>.wz{min-height:calc(100dvh - 36px)!important}</style><div id="faixa-teste" style="position:sticky;top:0;z-index:70;background:#7a1f00;color:#fff;text-align:center;font:700 14px/1.4 system-ui,sans-serif;padding:8px 12px">Teste: não entra na agenda da loja</div>';
for (const f of [...fs.readdirSync(raiz).filter((x) => x.endsWith('.html')), 'pix/index.html']) {
  const arq = path.join(raiz, f); let s = fs.readFileSync(arq, 'utf8');
  s = s.replace(/^[ \t]*<script[^>]*(?:googletagmanager\.com\/gtm\.js|assets\/js\/google-tag\.js|assets\/js\/pixel\.js)[^>]*><\/script>\r?\n/gm, '');
  if (!s.includes('id="faixa-teste"')) s = s.replace(/<body[^>]*>/, (b) => `${b}\n${FAIXA}`);
  s = s.replace(/[ \t]*<meta name="robots"[^>]*>\r?\n/g, '').replace(/<meta charset="utf-8">/i, (m) => `${m}\n  <meta name="robots" content="noindex,nofollow">`);
  if (/<script[^>]*(gtm\.js|google-tag\.js|pixel\.js)/.test(s)) throw new Error(`Sobrou rastreador em ${f}`);
  fs.writeFileSync(arq, s);
}
// Liga a agenda só aqui, com o código público da agenda de TESTE do Robert e um endereço de aviso só do teste.
const TESTE = { chave: '2e58715ebae0416cbef2e3c1a4ee51b2cc5014d24eee022432ef62fbd1bf84da', aviso: 'https://ntfy.sh/focinhos-teste-d5fcafee7f5d' };
const cfg = path.join(raiz, 'config.json'); fs.writeFileSync(cfg, fs.readFileSync(cfg, 'utf8').replace(/("agendaLoja": \{[\s\S]*?"aviso": )"[^"]*"/, `$1"${TESTE.aviso}"`));
require('child_process').execFileSync('node', ['--no-warnings', path.join(__dirname, 'agenda-loja.js'), 'ligar', TESTE.chave], { env: { ...process.env, RAIZ: raiz }, stdio: 'inherit' });
// Página /pix com Pix de mentira. Com PIX_API=/api/pix/loja, a versão de teste usa o servidor de verdade.
const comPix = fs.readFileSync(cfg, 'utf8').replace(/("pixSite": \{[\s\S]*?"api": )"[^"]*"/, `$1"${process.env.PIX_API || 'simulado'}"`); fs.writeFileSync(cfg, comPix);
const core = path.join(raiz, 'assets/js/core.js'); let c = fs.readFileSync(core, 'utf8');
if (!c.includes('[TESTE]')) {
  const novo = c.replace("encodeURIComponent(texto || '')", "encodeURIComponent('[TESTE] ' + (texto || ''))");
  if (novo === c) throw new Error('Não achei o link do WhatsApp em core.js');
  fs.writeFileSync(core, novo);
}
// Selo novo a cada montagem: sem isto, o celular de quem já abriu o teste continuaria usando os arquivos antigos guardados.
const v = JSON.parse(fs.readFileSync(path.join(raiz, 'package.json'), 'utf8')).version; const selo = `${v}-t${Date.now().toString(36)}`;
for (const f of [...fs.readdirSync(raiz).filter((x) => x.endsWith('.html')), 'pix/index.html', 'sw.js', 'config.json', ...fs.readdirSync(path.join(raiz, 'assets/js')).filter((x) => /\.m?js$/.test(x)).map((x) => `assets/js/${x}`)]) {
  const arq = path.join(raiz, f); const s = fs.readFileSync(arq, 'utf8');
  const novo = s.split(`?v=${v}`).join(`?v=${selo}`).split(`|| '${v}'`).join(`|| '${selo}'`).replace(/("?appVersion"?\s*:\s*")[^"]*"/, `$1v${selo}"`);
  if (novo !== s) fs.writeFileSync(arq, novo);
}
console.log('Versão de teste pronta.');

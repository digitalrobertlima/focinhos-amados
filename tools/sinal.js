#!/usr/bin/env node
/* Liga ou desliga o sinal por Pix no site.
   node tools/sinal.js ligar https://focinhos-pix.SUA-CONTA.workers.dev      (usa o valor do config.json)
   node tools/sinal.js ligar https://focinhos-pix.SUA-CONTA.workers.dev 40   (troca o valor)
   node tools/sinal.js ligar https://focinhos-pix.SUA-CONTA.workers.dev 0    (só pedidos na agenda, sem Pix)
   node tools/sinal.js desligar */
const fs = require('fs');
const path = require('path');
const raiz = process.env.RAIZ ? path.resolve(process.env.RAIZ) : path.resolve(__dirname, '..');
const [acao, endereco, valorTxt] = process.argv.slice(2);
const sair = (m) => { console.error(m); process.exit(1); };
const arq = (n) => path.join(raiz, n);
let origem = ''; 
const atual = JSON.parse(fs.readFileSync(path.join(raiz, 'config.json'), 'utf8')).payments.sinalOnline;
const valor = Number(String(valorTxt || atual.valor).replace(',', '.'));
if (acao === 'ligar') {
  try { const u = new URL(endereco); if (u.protocol !== 'https:') throw 0; origem = u.origin; } catch { sair('Informe o endereço https do serviço.'); }
  if (!(valor === 0 || valor >= 1)) sair('Informe o valor da entrada em reais (0 = só pedidos na agenda, sem Pix).');
} else if (acao !== 'desligar') sair('Use: node tools/sinal.js ligar <endereço> [valor]   ou   node tools/sinal.js desligar');

let cfg = fs.readFileSync(arq('config.json'), 'utf8');
const antigo = JSON.parse(cfg).payments.sinalOnline;
const bloco = cfg.match(/"sinalOnline": \{[^}]*\}/)[0];
let novo = bloco.replace(/"ativo": \w+/, `"ativo": ${acao === 'ligar'}`);
if (acao === 'ligar') novo = novo.replace(/"servidor": "[^"]*"/, `"servidor": "${origem}"`).replace(/"valor": [\d.]+/, `"valor": ${valor}`);
cfg = cfg.replace(bloco, novo); JSON.parse(cfg);
fs.writeFileSync(arq('config.json'), cfg);
// O navegador só deixa a página falar com endereços liberados nela. A agenda da dona continua liberada mesmo com o site desligado.
for (const pagina of acao === 'ligar' ? ['agendar.html', 'agenda.html'] : ['agendar.html']) {
  let html = fs.readFileSync(arq(pagina), 'utf8');
  if (antigo.servidor) html = html.replace(` ${antigo.servidor}`, '');
  if (origem) html = html.replace("connect-src 'self'", `connect-src 'self' ${origem}`);
  fs.writeFileSync(arq(pagina), html);
}
console.log(acao === 'ligar' ? `LIGADO em ${origem}: pedidos na agenda${valor ? ` e entrada de R$ ${valor.toFixed(2)} por Pix` : ', sem Pix'}` : 'DESLIGADO');

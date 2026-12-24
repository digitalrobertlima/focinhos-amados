#!/usr/bin/env node
/* Liga ou desliga o sinal por Pix no site.
   node tools/sinal.js ligar https://focinhos-pix.SUA-CONTA.workers.dev 20
   node tools/sinal.js desligar */
const fs = require('fs');
const path = require('path');
const raiz = process.env.RAIZ ? path.resolve(process.env.RAIZ) : path.resolve(__dirname, '..');
const [acao, endereco, valorTxt] = process.argv.slice(2);
const sair = (m) => { console.error(m); process.exit(1); };
const arq = (n) => path.join(raiz, n);
let origem = ''; const valor = Number(String(valorTxt || '').replace(',', '.'));
if (acao === 'ligar') {
  try { const u = new URL(endereco); if (u.protocol !== 'https:') throw 0; origem = u.origin; } catch { sair('Informe o endereço https do serviço.'); }
  if (!(valor >= 1)) sair('Informe o valor do sinal em reais, por exemplo 20.');
} else if (acao !== 'desligar') sair('Use: node tools/sinal.js ligar <endereço> <valor>   ou   node tools/sinal.js desligar');

let cfg = fs.readFileSync(arq('config.json'), 'utf8');
const antigo = JSON.parse(cfg).payments.sinalOnline;
const bloco = cfg.match(/"sinalOnline": \{[^}]*\}/)[0];
let novo = bloco.replace(/"ativo": \w+/, `"ativo": ${acao === 'ligar'}`);
if (acao === 'ligar') novo = novo.replace(/"servidor": "[^"]*"/, `"servidor": "${origem}"`).replace(/"valor": [\d.]+/, `"valor": ${valor}`);
cfg = cfg.replace(bloco, novo); JSON.parse(cfg);
let html = fs.readFileSync(arq('agendar.html'), 'utf8');
if (antigo.servidor) html = html.replace(` ${antigo.servidor}`, '');
if (origem) html = html.replace("connect-src 'self'", `connect-src 'self' ${origem}`);
fs.writeFileSync(arq('config.json'), cfg); fs.writeFileSync(arq('agendar.html'), html);
console.log(acao === 'ligar' ? `Sinal LIGADO: R$ ${valor.toFixed(2)} em ${origem}` : 'Sinal DESLIGADO');

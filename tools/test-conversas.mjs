#!/usr/bin/env node
/* Testes das conversas pergunta por pergunta (pesquisa de clientes e passagem de bastão), sem navegador.
   Uso: npm run test:conversas */
import fs from "node:fs";
import { criarNucleo, MAX_TEXTO, LIMITE_LINK } from "../assets/js/conversa-nucleo.js";
import * as clientes from "../assets/js/roteiro-clientes.js";
import * as passagem from "../assets/js/roteiro-nossa-conversa.js";

let falhas = 0;
const ok = (nome, cond, det = "") => { console.log((cond ? "PASS" : "FAIL") + "  " + nome + (det ? "  -> " + det : "")); if (!cond) falhas++; };

function respostasDe(p) {
  if (p.tipo === "escolha") return p.opcoes.map((o) => o.id);
  if (p.tipo === "varias") return [[], p.opcoes.map((o) => o.id)];
  return ["x".repeat(MAX_TEXTO + 50), ""];
}

function examinar(nome, mod, { maxPassos, numero }) {
  const { roteiro, TITULO } = mod;
  const P = roteiro.perguntas;
  const N = criarNucleo(roteiro);
  const ids = Object.keys(P);

  // Todo próximo passo existe.
  const quebrados = [];
  for (const id of ids) if (P[id].tipo !== "fim") for (const r of respostasDe(P[id])) { const a = N.proxima(id, r); if (!P[a]) quebrados.push(`${id}→${a}`); }
  ok(`${nome}: todo próximo passo existe`, !quebrados.length, quebrados.join(", "));

  // Todos os caminhos (contados sem guardar): sem laço, terminam no fim, tamanho máximo.
  const memo = new Map(); const vistas = new Set(); let laco = false;
  const medir = (id, pilha) => {
    if (P[id].tipo === "fim") return { n: 1, maior: 0 };
    if (pilha.has(id)) { laco = true; return { n: 0, maior: 0 }; }
    vistas.add(id);
    if (memo.has(id)) return memo.get(id);
    pilha.add(id);
    let n = 0, maior = 0;
    for (const r of respostasDe(P[id])) { const m = medir(N.proxima(id, r), pilha); n += m.n; maior = Math.max(maior, m.maior + 1); }
    pilha.delete(id);
    const res = { n, maior }; memo.set(id, res); return res;
  };
  const total = medir(roteiro.inicio, new Set());
  ok(`${nome}: sem laço`, !laco);
  ok(`${nome}: toda pergunta é alcançável`, ids.every((i) => P[i].tipo === "fim" || vistas.has(i)), ids.filter((i) => P[i].tipo !== "fim" && !vistas.has(i)).join(","));
  ok(`${nome}: no máximo ${maxPassos} respostas no caminho mais longo`, total.maior <= maxPassos, `${total.maior} (de ${total.n.toLocaleString("pt-BR")} caminhos)`);

  // Começa tocando, nunca escrevendo.
  const segunda = N.proxima(roteiro.inicio, P[roteiro.inicio].opcoes[0].id);
  ok(`${nome}: abre com toque, não com texto`, P[roteiro.inicio].tipo === "escolha" && P[segunda].tipo === "escolha");

  // Sem vínculo com cripto/BRLS e sem pergunta de opinião sobre o futuro.
  const tudo = JSON.stringify(P, (k, v) => (typeof v === "function" ? undefined : v));
  ok(`${nome}: não fala de BRLS, cripto ou carteira`, !/BRLS|Real Soberano|cripto|bitcoin|carteira|Caixa Forte/i.test(tudo));
  ok(`${nome}: não pergunta "você usaria/pagaria/compraria"`, !/usaria|pagaria|compraria|acha uma boa ideia/i.test(tudo));
  const pedeSenha = ids.some((i) => ["texto"].includes(P[i].tipo) && /senha|cpf|cart[ãa]o de cr/i.test(P[i].fala.join(" ")));
  ok(`${nome}: nenhuma pergunta de escrever pede senha ou CPF`, !pedeSenha);
  const longas = ids.filter((i) => P[i].tipo !== "fim" && i !== roteiro.inicio && P[i].fala.at(-1).split(/\s+/).length > 18);
  ok(`${nome}: perguntas curtas (até 18 palavras)`, !longas.length, longas.join(","));

  // Mensagem do caminho mais longo, com todos os textos no limite.
  const h = []; let id = roteiro.inicio;
  while (P[id].tipo !== "fim") {
    const rs = respostasDe(P[id]);
    const r = rs.reduce((a, b) => (medir(N.proxima(id, b), new Set()).maior > medir(N.proxima(id, a), new Set()).maior ? b : a));
    const cheia = P[id].tipo === "varias" ? rs[1] : P[id].tipo === "texto" ? rs[0] : r;
    h.push({ id, resposta: cheia }); id = N.proxima(id, cheia);
  }
  const msgs = N.mensagens(h, TITULO);
  ok(`${nome}: cada link do WhatsApp cabe no limite`, msgs.every((m) => N.link(numero, m).length <= LIMITE_LINK + 60), msgs.map((m) => N.link(numero, m).length).join(" / "));
  const juntas = msgs.join("\n");
  const campos = h.map((x) => P[x.id].campo).filter(Boolean);
  ok(`${nome}: nenhuma resposta se perde ao dividir`, campos.every((c) => juntas.includes(`• ${c}:`)), `${msgs.length} mensagem(ns)`);
  ok(`${nome}: texto cortado em ${MAX_TEXTO}`, !juntas.includes("x".repeat(MAX_TEXTO + 1)));
  ok(`${nome}: link vai para ${numero}`, N.link(numero, msgs[0]).startsWith(`https://wa.me/${numero}?text=`));
  const pulado = [{ id: roteiro.inicio, resposta: P[roteiro.inicio].opcoes[0].id }];
  const t = ids.find((i) => P[i].tipo === "texto");
  pulado.push({ id: t, resposta: "" });
  ok(`${nome}: pergunta pulada não vai na mensagem`, !N.mensagem(pulado, TITULO).includes(P[t].campo));
  const simb = N.mensagem([{ id: t, resposta: 'a <b>x</b> & "y"' }], TITULO);
  ok(`${nome}: símbolos vão inteiros (texto puro)`, decodeURIComponent(N.link(numero, simb).split("?text=")[1]).includes('a <b>x</b> & "y"'));
}

examinar("clientes", clientes, { maxPassos: 14, numero: "5531982339672" });
examinar("passagem", passagem, { maxPassos: 40, numero: passagem.NUMERO });
ok("passagem: vai para o WhatsApp do Robert", passagem.NUMERO === "5531982313684");

// As páginas não falam com a internet nem guardam dado fora da aba.
const ui = fs.readFileSync(new URL("../assets/js/conversa.js", import.meta.url), "utf8");
ok("tela: sem fetch, localStorage ou cookie (só sessionStorage do rascunho)", !/fetch\(|localStorage|document\.cookie|XMLHttpRequest|sendBeacon/.test(ui));
ok("tela: nada vira HTML", !/innerHTML|insertAdjacentHTML|outerHTML/.test(ui));
for (const pag of ["pesquisa.html", "nossa-conversa.html", "pesquisa-cartaz.html"]) {
  const html = fs.readFileSync(new URL(`../${pag}`, import.meta.url), "utf8");
  ok(`${pag}: sem pixel nem script de fora`, !/pixel\.js|connect\.facebook|<script[^>]+src="https?:/.test(html));
  ok(`${pag}: fora do Google (noindex)`, /name="robots" content="noindex/.test(html));
}
// Avaliação no Google: link seguro, igual para todo mundo, sem recompensa.
const { linkAvaliacao } = await import("../assets/js/avaliacao-google.js");
const cfg = fs.readFileSync(new URL("../assets/js/config.js", import.meta.url), "utf8");
const negocio = { name: "Focinhos Amados", addressLine: "Av. Padre José Maurício, 572", city: "Belo Horizonte/MG" };
ok("google: sem link cadastrado, abre a loja no Maps", /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=Focinhos/.test(linkAvaliacao(negocio)));
ok("google: usa o link de avaliação cadastrado", linkAvaliacao({ ...negocio, googleReviewUrl: "https://g.page/r/ABC123/review" }) === "https://g.page/r/ABC123/review");
ok("google: ignora link de outro site", linkAvaliacao({ ...negocio, googleReviewUrl: "https://exemplo.com/x" }).startsWith("https://www.google.com/maps/search/"));
ok("google: ignora http e javascript:", ["http://g.page/r/x", "javascript:alert(1)"].every((u) => linkAvaliacao({ ...negocio, googleReviewUrl: u }).startsWith("https://www.google.com/maps/search/")));
ok("google: config tem o campo googleReviewUrl", /googleReviewUrl:/.test(cfg));
ok("google: tela mostra o botão a todos (sem condição por resposta)", /if \(avaliar\) \{/.test(ui) && !/avaliar[^\n]*(nota|satisf|estrela[s]? [<>])/i.test(ui));
ok("google: sem recompensa por avaliar", !/desconto|brinde|ganhe|sorteio|cupom/i.test(ui + fs.readFileSync(new URL("../assets/js/pesquisa-cartaz.js", import.meta.url), "utf8") + fs.readFileSync(new URL("../pesquisa-cartaz.html", import.meta.url), "utf8")));
ok("google: passagem (da mãe) não pede avaliação", !/avaliar/.test(fs.readFileSync(new URL("../assets/js/nossa-conversa.js", import.meta.url), "utf8")));
const robots = fs.readFileSync(new URL("../robots.txt", import.meta.url), "utf8");
ok("robots.txt esconde a passagem", /Disallow: \/nossa-conversa\.html/.test(robots));

// A dona não deve ler "passagem de bastão" em lugar nenhum da conversa.
const tela = fs.readFileSync(new URL("../nossa-conversa.html", import.meta.url), "utf8") + JSON.stringify(passagem);
ok("conversa com a dona: sem o termo passagem/bastão", !/passagem|bast[ãa]o/i.test(tela));
const antiga = fs.readFileSync(new URL("../passagem.html", import.meta.url), "utf8");
ok("passagem.html (endereço antigo) leva para a página nova", /http-equiv="refresh" content="0; url=nossa-conversa\.html"/.test(antiga));

console.log(falhas ? `${falhas} falha(s)` : "Tudo certo");
process.exit(falhas ? 1 : 0);

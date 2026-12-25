/* Tela de conversa pergunta por pergunta (balões, uma pergunta por vez, botões grandes).
   Usada pela pesquisa de clientes e pela conversa com a dona.
   Nada vai para a internet: o único envio é o link do WhatsApp, e só quando a pessoa toca no botão.
   Todo texto entra por textContent (nunca vira HTML). */
import { criarNucleo, limparTexto, MAX_TEXTO } from "./conversa-nucleo.js?v=0.4.14";

const $ = (id) => document.getElementById(id);
const calmo = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

export function iniciarConversa({ roteiro, titulo, numero, passosTipicos = 10, rascunho = null, avaliar = null }) {
  const N = criarNucleo(roteiro);
  const P = roteiro.perguntas;
  const chat = $("chat");
  const opcoes = $("opcoes");
  const barra = $("progresso-barra");
  const ESPERA = calmo ? 0 : 380;

  let historico = [];
  let atual = roteiro.inicio;
  let ocupado = false;

  // Rascunho só nesta aba (sessionStorage): some ao fechar. Usado na conversa com a dona, que é longa.
  const guardar = () => { if (rascunho) try { sessionStorage.setItem(rascunho, JSON.stringify(historico)); } catch (_) {} };
  const lerRascunho = () => {
    if (!rascunho) return [];
    try { const h = JSON.parse(sessionStorage.getItem(rascunho) || "[]"); return Array.isArray(h) ? h : []; } catch (_) { return []; }
  };

  function balao(texto, quem) {
    const p = document.createElement("p");
    p.className = `balao ${quem}`;
    p.textContent = texto;
    chat.appendChild(p);
    return p;
  }
  function rolar() {
    const el = document.scrollingElement || document.documentElement;
    el.scrollTo({ top: el.scrollHeight, behavior: calmo ? "auto" : "smooth" });
  }
  async function falar(linhas, animar) {
    for (const linha of linhas) {
      if (animar && ESPERA) {
        const d = balao("", "loja digitando");
        d.setAttribute("aria-hidden", "true");
        d.append(...[0, 1, 2].map(() => document.createElement("span")));
        rolar();
        await pausa(ESPERA);
        d.remove();
      }
      balao(linha, "loja");
      rolar();
    }
  }
  function progresso() {
    const feito = atual === "fim" ? 1 : Math.min(0.95, historico.length / passosTipicos);
    barra.style.width = `${Math.round(feito * 100)}%`;
    $("progresso").setAttribute("aria-valuenow", String(Math.round(feito * 100)));
  }
  function botao(texto, classe, onClick, emoji) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = classe;
    if (emoji) {
      const e = document.createElement("span");
      e.className = "emoji";
      e.setAttribute("aria-hidden", "true");
      e.textContent = emoji;
      b.appendChild(e);
    }
    const t = document.createElement("span");
    t.textContent = texto;
    b.appendChild(t);
    b.addEventListener("click", onClick);
    return b;
  }
  function textoBalao(id, resposta) {
    const t = N.texto(id, resposta);
    return t || "(pulei)";
  }

  function mostrarOpcoes() {
    opcoes.replaceChildren();
    const p = P[atual];
    if (p.tipo === "escolha") {
      for (const op of p.opcoes) opcoes.appendChild(botao(op.t, "resp", () => responder(op.id), op.e));
    } else if (p.tipo === "varias") {
      const marcadas = new Set();
      const pronto = botao("Pronto", "btn btn-principal btn-largo", () => responder(p.opcoes.filter((o) => marcadas.has(o.id)).map((o) => o.id)));
      for (const op of p.opcoes) {
        const b = botao(op.t, "resp marcar", () => {
          if (marcadas.has(op.id)) marcadas.delete(op.id); else marcadas.add(op.id);
          b.setAttribute("aria-pressed", String(marcadas.has(op.id)));
        }, op.e);
        b.setAttribute("aria-pressed", "false");
        opcoes.appendChild(b);
      }
      const pular = botao("Pular", "btn btn-claro btn-largo", () => responder([]));
      opcoes.append(pronto, pular);
    } else if (p.tipo === "texto") {
      const f = document.createElement("form");
      f.className = "campo";
      const entrada = document.createElement("textarea");
      entrada.rows = 3;
      entrada.maxLength = MAX_TEXTO;
      entrada.placeholder = p.dica || "Escreva aqui";
      entrada.setAttribute("aria-label", p.fala[p.fala.length - 1]);
      f.addEventListener("submit", (ev) => { ev.preventDefault(); responder(limparTexto(entrada.value)); });
      const enviar = document.createElement("button");
      enviar.type = "submit";
      enviar.className = "btn btn-principal btn-largo";
      enviar.textContent = "Responder";
      const pular = botao("Pular", "btn btn-claro btn-largo", () => responder(""));
      f.append(entrada, enviar, pular);
      opcoes.appendChild(f);
      entrada.focus({ preventScroll: true });
    } else {
      mostrarFim();
    }
    if (atual !== "fim" && historico.length) opcoes.appendChild(botao("↩ Voltar uma pergunta", "voltar", voltar));
    rolar();
  }

  function mostrarFim() {
    const msgs = N.mensagens(historico, titulo);
    msgs.forEach((m, i) => {
      const a = document.createElement("a");
      a.className = "btn btn-zap btn-largo btn-gigante enviar";
      a.href = N.link(numero, m);
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = msgs.length > 1 ? `Mandar no WhatsApp (parte ${i + 1} de ${msgs.length})` : "Mandar no WhatsApp";
      a.addEventListener("click", () => { $("depois").hidden = false; });
      opcoes.appendChild(a);
    });

    if (avaliar) {
      // Aparece para TODO mundo, qualquer que tenha sido a resposta: o Google proíbe pedir avaliação só de quem está satisfeito.
      const g = document.createElement("section");
      g.className = "cartao avaliar";
      const t = document.createElement("p");
      t.textContent = "⭐ Conta pra outros tutores como foi aqui. Boa ou ruim, sua opinião no Google ajuda quem ainda não conhece a loja.";
      const a = document.createElement("a");
      a.className = "btn btn-claro btn-largo enviar";
      a.href = avaliar;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = "⭐ Avaliar no Google";
      g.append(t, a);
      opcoes.appendChild(g);
    }

    const copiar = botao("Copiar as respostas", "btn btn-claro btn-largo", async () => {
      const texto = msgs.join("\n\n");
      let ok = false;
      try { await navigator.clipboard.writeText(texto); ok = true; } catch (_) {
        const t = document.createElement("textarea");
        t.value = texto; document.body.appendChild(t); t.select();
        try { ok = document.execCommand("copy"); } catch (_) {}
        t.remove();
      }
      copiar.querySelector("span:last-child").textContent = ok ? "Copiado ✓" : "Não deu pra copiar";
    });
    opcoes.appendChild(copiar);

    const resumo = document.createElement("details");
    resumo.className = "resumo";
    const s = document.createElement("summary");
    s.textContent = "Ver o que vai ser enviado";
    resumo.appendChild(s);
    for (const b of N.blocos(historico)) {
      if (b.secao) { const h = document.createElement("h3"); h.textContent = b.secao; resumo.appendChild(h); }
      const ul = document.createElement("ul");
      for (const l of b.linhas) { const li = document.createElement("li"); li.textContent = l.replace(/^• /, ""); ul.appendChild(li); }
      resumo.appendChild(ul);
    }
    opcoes.appendChild(resumo);
    opcoes.appendChild(botao("↩ Voltar uma pergunta", "voltar", voltar));
    opcoes.appendChild(botao("↺ Começar de novo", "voltar", () => { historico = []; guardar(); reconstruir(); }));
  }

  async function responder(resposta) {
    if (ocupado) return;
    ocupado = true;
    try {
      const id = atual;
      historico.push({ id, resposta });
      guardar();
      const t = N.texto(id, resposta);
      balao(textoBalao(id, resposta), t ? "voce" : "voce pulou");
      opcoes.replaceChildren();
      atual = N.proxima(id, resposta);
      progresso();
      await falar(P[atual].fala, true);
      mostrarOpcoes();
    } finally {
      ocupado = false;
    }
  }

  function voltar() {
    if (ocupado || !historico.length) return;
    historico.pop();
    guardar();
    reconstruir();
  }

  // Refaz a conversa a partir do histórico, sem animação (voltar, recomeçar, rascunho).
  function reconstruir() {
    chat.replaceChildren();
    $("depois").hidden = true;
    const feitas = historico;
    historico = [];
    atual = roteiro.inicio;
    for (const { id, resposta } of feitas) {
      if (id !== atual) break; // rascunho de outra versão do roteiro: para aqui
      let prox;
      try { prox = N.proxima(id, resposta); } catch (_) { break; }
      for (const linha of P[id].fala) balao(linha, "loja");
      balao(textoBalao(id, resposta), N.texto(id, resposta) ? "voce" : "voce pulou");
      historico.push({ id, resposta });
      atual = prox;
    }
    for (const linha of P[atual].fala) balao(linha, "loja");
    progresso();
    mostrarOpcoes();
  }

  const salvo = lerRascunho();
  if (salvo.length) { historico = salvo; reconstruir(); return; }
  progresso();
  falar(P[atual].fala, true).then(mostrarOpcoes);
}

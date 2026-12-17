/* Conversa pergunta por pergunta — o "miolo" sem tela, para poder testar sem navegador.
   Um roteiro é um objeto { inicio, perguntas } em que cada pergunta tem:
     fala:   balões que aparecem antes (o último é a pergunta)
     tipo:   "escolha" (uma opção), "varias" (marca quantas quiser), "texto" (escrever, sempre pode pular) ou "fim"
     campo:  nome da resposta no resumo (sem campo = não vai para o resumo)
     secao:  título do bloco no resumo (opcional)
     opcoes: [{ id, t, e }] para escolha/varias; uma opção pode ter o seu próprio "prox"
     prox:   id da próxima pergunta, ou função (resposta) => id */

export const MAX_TEXTO = 400;
export const LIMITE_LINK = 6000; // caracteres do link do WhatsApp; acima disso a mensagem é dividida

export function limparTexto(s, max = MAX_TEXTO) {
  return String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function criarNucleo(roteiro) {
  const P = roteiro.perguntas;

  function proxima(id, resposta) {
    const p = P[id];
    if (!p || p.tipo === "fim") return null;
    let prox = p.prox;
    if (p.tipo === "escolha") {
      const op = p.opcoes.find((o) => o.id === resposta);
      if (!op) throw new Error(`Resposta desconhecida em "${id}": ${resposta}`);
      if (op.prox) prox = op.prox;
    }
    if (p.tipo === "varias") {
      const ids = Array.isArray(resposta) ? resposta : [];
      for (const r of ids) if (!p.opcoes.some((o) => o.id === r)) throw new Error(`Resposta desconhecida em "${id}": ${r}`);
    }
    return typeof prox === "function" ? prox(resposta) : prox;
  }

  function texto(id, resposta) {
    const p = P[id];
    if (p.tipo === "escolha") return p.opcoes.find((o) => o.id === resposta)?.t ?? "";
    if (p.tipo === "varias") {
      const ids = Array.isArray(resposta) ? resposta : [];
      return p.opcoes.filter((o) => ids.includes(o.id)).map((o) => o.t).join(", ");
    }
    return limparTexto(resposta);
  }

  // Linhas do resumo, agrupadas por seção. historico = [{ id, resposta }]
  function blocos(historico) {
    const out = [];
    for (const { id, resposta } of historico) {
      const p = P[id];
      if (!p?.campo) continue;
      const t = texto(id, resposta);
      if (!t) continue;
      const secao = p.secao || "";
      if (!out.length || out[out.length - 1].secao !== secao) out.push({ secao, linhas: [] });
      out[out.length - 1].linhas.push(`• ${p.campo}: ${t}`);
    }
    return out;
  }

  function mensagem(historico, titulo) {
    const partes = [titulo];
    for (const b of blocos(historico)) {
      if (b.secao) partes.push("", `*${b.secao}*`);
      partes.push(...b.linhas);
    }
    return partes.join("\n");
  }

  // Uma ou mais mensagens prontas para o WhatsApp (dividida por seção se o link ficar grande demais).
  function mensagens(historico, titulo, limite = LIMITE_LINK) {
    const inteira = mensagem(historico, titulo);
    if (encodeURIComponent(inteira).length <= limite) return [inteira];
    const msgs = [];
    let atual = [];
    const fechar = () => { if (atual.length) { msgs.push(atual.join("\n")); atual = []; } };
    for (const b of blocos(historico)) {
      const pedaco = [...(b.secao ? ["", `*${b.secao}*`] : []), ...b.linhas];
      const tentativa = [...(atual.length ? atual : [titulo]), ...pedaco].join("\n");
      if (atual.length && encodeURIComponent(tentativa).length > limite) fechar();
      if (!atual.length) atual = [titulo];
      atual.push(...pedaco);
    }
    fechar();
    return msgs.map((m, i) => (msgs.length > 1 ? m.replace(titulo, `${titulo} (parte ${i + 1} de ${msgs.length})`) : m));
  }

  function link(numero, texto) {
    return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
  }

  return { proxima, texto, blocos, mensagem, mensagens, link };
}

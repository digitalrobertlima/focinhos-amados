/* Conversa com vários servidores (relays) Nostr ao mesmo tempo. Nenhum é obrigatório: se um cair, os outros respondem. */
import { finalizeEvent, verifyEvent } from './vendor/nostr.mjs?v=0.4.14';

function sessao(url, { sk, ms, aoAbrir, aoReceber, porque = () => {}, privado = false }) {
  return new Promise((resolve) => {
    let ws; let fim = false; let desafio = null; let idAuth = null; let esperando = false;
    const acabar = (ok) => { if (fim) return; fim = true; clearTimeout(relogio); try { ws.close(); } catch { /* ok */ } resolve(ok); };
    const relogio = setTimeout(() => { porque('não respondeu a tempo'); acabar(false); }, ms);
    const enviar = (m) => { try { ws.send(JSON.stringify(m)); } catch { acabar(false); } };
    const identificar = () => { // alguns servidores só entregam mensagens privadas ao próprio dono
      if (!sk || !desafio || idAuth) return false;
      const e = finalizeEvent({ kind: 22242, created_at: Math.floor(Date.now() / 1000), tags: [['relay', url], ['challenge', desafio]], content: '' }, sk);
      idAuth = e.id; enviar(['AUTH', e]); return true;
    };
    try { ws = new WebSocket(url); } catch { acabar(false); return; }
    ws.onopen = () => aoAbrir(enviar);
    ws.onerror = () => { if (!fim) porque('não conectou'); acabar(false); }; ws.onclose = () => { if (!fim) porque('desligou a conversa'); acabar(false); };
    ws.onmessage = (x) => {
      let m; try { m = JSON.parse(x.data); } catch { return; }
      if (!Array.isArray(m)) return;
      if (m[0] === 'AUTH') { desafio = String(m[1]); if (privado && identificar()) esperando = true; return; } // há servidor que esconde as mensagens privadas sem avisar
      if (m[0] === 'OK' && idAuth && m[1] === idAuth) { const antecipada = esperando; esperando = false; if (m[2] || antecipada) aoAbrir(enviar); else { porque(m[3] || 'não aceitou a identificação'); acabar(false); } return; }
      if (esperando && (m[0] === 'EOSE' || m[0] === 'CLOSED')) return; // resposta de antes da identificação
      const pedeAuth = (m[0] === 'CLOSED' && /auth-required/.test(m[2])) || (m[0] === 'OK' && !m[2] && /auth-required/.test(m[3]));
      if (pedeAuth && identificar()) return;
      if ((m[0] === 'OK' && !m[2]) || m[0] === 'CLOSED') porque(String(m[m.length - 1] || 'recusou'));
      const r = aoReceber(m); if (r !== undefined) acabar(r);
    };
  });
}

/* Quantos servidores guardaram. */
export async function publicar(relays, evento, { sk, ms = 9000, porque } = {}) {
  const r = await Promise.all(relays.map((url) => sessao(url, {
    sk, ms, porque, aoAbrir: (enviar) => enviar(['EVENT', evento]),
    aoReceber: (m) => (m[0] === 'OK' && m[1] === evento.id ? m[2] === true || /^duplicate/.test(m[3] || '') : undefined),
  })));
  return r.filter(Boolean).length;
}

/* Junta o que todos têm. Só entra o que tem assinatura válida e foi pedido. */
export async function buscar(relays, filtros, { sk, ms = 7000, porque } = {}) {
  const eventos = new Map();
  const serve = (e) => e && typeof e === 'object' && Array.isArray(e.tags) && typeof e.content === 'string' && e.content.length < 200000
    && filtros.some((f) => f.kinds.includes(e.kind) && (!f.authors || f.authors.includes(e.pubkey)) && (!f['#p'] || e.tags.some((t) => t[0] === 'p' && f['#p'].includes(t[1]))));
  const r = await Promise.all(relays.map((url) => sessao(url, {
    sk, ms, porque, privado: !!sk && filtros.some((f) => f.kinds.includes(1059)), aoAbrir: (enviar) => enviar(['REQ', 'a', ...filtros]),
    aoReceber: (m) => {
      if (m[0] === 'EVENT' && m[1] === 'a' && serve(m[2]) && !eventos.has(m[2].id) && eventos.size < 3000) { try { if (verifyEvent(m[2])) eventos.set(m[2].id, m[2]); } catch { /* evento inválido */ } }
      return m[0] === 'EOSE' ? true : m[0] === 'CLOSED' ? false : undefined;
    },
  })));
  return { eventos: [...eventos.values()], responderam: r.filter(Boolean).length };
}

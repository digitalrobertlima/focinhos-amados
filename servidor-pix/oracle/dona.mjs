/* O que é só da dona, no servidor próprio: o registro de todos os Pix e os ajustes da entrada.
   - O registro fica num arquivo fora do contêiner (volume "registros"): atualizar ou reiniciar não apaga. Só cresce: nada é editado nem removido.
   - Quem prova que é a dona é a assinatura feita com as 12 palavras. O servidor só conhece o código público e nunca vê as palavras. */
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';

const ESTADOS = ['pago', 'devolvido', 'conferir']; const PRAZO = 600; // segundos de tolerância do relógio do celular
export async function criar({ pasta, site }) {
  fs.mkdirSync(pasta, { recursive: true });
  const livro = path.join(pasta, 'pagamentos.jsonl'); const arqAjustes = path.join(pasta, 'ajustes.json');
  const ultimo = new Map(); // id do pagamento → última linha
  if (fs.existsSync(livro)) {
    const t = fs.readFileSync(livro, 'utf8'); if (t && !t.endsWith('\n')) fs.appendFileSync(livro, '\n'); // a luz caiu no meio de uma linha
    for (const l of t.split('\n')) { try { const x = JSON.parse(l); if (x.id) ultimo.set(x.id, juntar(ultimo.get(x.id), x)); } catch { /* linha cortada: o Mercado Pago repõe */ } }
  }
  let ajustes = { ligada: true, centavos: 0, em: 0, regras: null };
  let chave = ''; let verificar = null; let lerRegras = () => null;
  try {
    chave = JSON.parse(fs.readFileSync(path.join(site, 'config.json'), 'utf8')).agendaLoja.chave || '';
    ({ verifyEvent: verificar } = await import(pathToFileURL(path.join(site, 'assets/js/vendor/nostr.mjs')))); ({ lerRegras } = await import(pathToFileURL(path.join(site, 'assets/js/loja-nucleo.mjs'))));
  } catch { /* site sem agenda: a parte da dona fica desligada */ }
  if (fs.existsSync(arqAjustes)) { const x = JSON.parse(fs.readFileSync(arqAjustes, 'utf8')); if (!x.chave || x.chave === chave) ajustes = { ...ajustes, ...x }; } // agenda nova começa sem os ajustes da antiga. O registro dos Pix continua
  function gravar(novo) { const tmp = `${arqAjustes}.novo`; fs.writeFileSync(tmp, JSON.stringify({ ...novo, chave }), { mode: 0o600 }); fs.renameSync(tmp, arqAjustes); ajustes = novo; }

  function juntar(a, b) { return { ...b, visto: a ? a.visto : b.em, pagoEm: (a && a.pagoEm) || b.pagoEm || 0, devolvidoEm: b.estado === 'devolvido' ? (a && a.devolvidoEm) || b.em : 0 }; }
  /* p: pagamento como o Mercado Pago devolveu; a: o que o serviço concluiu dele */
  function anotar(p, a) {
    if (!a || !ESTADOS.includes(a.estado)) return;
    const id = String(p.id); const velho = ultimo.get(id); if (velho && (velho.estado === a.estado || (velho.estado === 'devolvido' && a.estado === 'pago'))) return; // a busca pode vir atrasada: devolvido não volta a ser pago
    const m = p.metadata || {}; const t = p.transaction_details || {};
    const x = { em: Date.now(), id, codigo: a.codigo, estado: a.estado, centavos: Math.round(Number(p.transaction_amount) * 100), caiu: Math.round(Number(t.net_received_amount) * 100) || 0, pagoEm: a.quando || 0, nome: m.tutor || '', pet: m.pet || '', dia: m.dia || '', hora: m.hora || '', vagas: m.vagas || '' };
    const f = fs.openSync(livro, 'a', 0o600); try { fs.writeSync(f, `${JSON.stringify(x)}\n`); fs.fsyncSync(f); } finally { fs.closeSync(f); }
    ultimo.set(id, juntar(velho, x));
  }
  function conferirProva(ev, acao) {
    if (!verificar || !/^[0-9a-f]{64}$/.test(chave)) return false;
    const { id, pubkey, created_at, kind, tags, content, sig } = ev || {}; // objeto novo: nada do que veio pronto (como "já conferido") é aproveitado
    try { return kind === 27235 && pubkey === chave && Math.abs(Date.now() / 1000 - created_at) < PRAZO && tags.length === 1 && tags[0][0] === 'acao' && tags[0][1] === acao && verificar({ id, pubkey, created_at, kind, tags, content, sig }); } catch { return false; }
  }
  const verAjustes = (padrao) => ({ ligada: ajustes.ligada, centavos: ajustes.centavos || padrao });
  function responder(corpo, padrao) {
    let d; try { d = JSON.parse(corpo); } catch { return [400, { erro: 'Pedido inválido.' }]; }
    const acao = d && d.acao;
    if (!['pagamentos', 'ajustar', 'regras'].includes(acao)) return [400, { erro: 'Pedido inválido.' }];
    if (!conferirProva(d.prova, acao)) return [403, { erro: 'Só a agenda da loja pode fazer isso. Confira também a data e a hora do celular.' }];
    let n; try { n = JSON.parse(d.prova.content); } catch { n = null; }
    if (acao === 'regras') {
      const r = lerRegras(n); if (!r) return [400, { erro: 'Regras inválidas.' }];
      if (!ajustes.regras || r.em > ajustes.regras.em) gravar({ ...ajustes, regras: r });
      return [200, { regrasEm: ajustes.regras.em }];
    }
    if (acao === 'ajustar') {
      if (!n || typeof n.ligada !== 'boolean' || !Number.isInteger(n.centavos) || n.centavos < 100 || n.centavos > 20000) return [400, { erro: 'O valor precisa ficar entre R$ 1 e R$ 200.' }];
      if (d.prova.created_at <= ajustes.em) return [409, { erro: 'Já existe um ajuste mais novo. Tente de novo.' }];
      gravar({ ...ajustes, ligada: n.ligada, centavos: n.centavos, em: d.prova.created_at });
    }
    return [200, { ajustes: verAjustes(padrao), regrasEm: ajustes.regras ? ajustes.regras.em : 0, pagamentos: [...ultimo.values()].sort((a, b) => (b.pagoEm || b.visto) - (a.pagoEm || a.visto)) }];
  }
  return { anotar, responder, ajustes: verAjustes, regras: () => ajustes.regras && ajustes.regras.v, quantos: () => ultimo.size };
}

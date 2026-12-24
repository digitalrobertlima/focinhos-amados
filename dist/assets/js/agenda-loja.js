/* Agenda da loja: o aplicativo da dona. Mostra os pedidos do site e ajuda a passar para o Bem Prático.
   Guarda neste celular o código da loja e a última agenda vista (abre mesmo sem internet). */
(function () {
  'use strict';
  const FA = window.FA; const $ = FA.byId; const esc = FA.esc;
  const CHAVE = 'fa:loja:v1'; const COPIA = 'fa:loja:agenda:v1';
  const NOMES = { banho: 'Banho', tosa: 'Banho e tosa', unha: 'Unha', fechado: 'Fechado' };
  let codigo = ''; let itens = []; let dia = ''; let vivo = false;
  const ler = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* cheio/privado */ } };
  const apagar = (k) => { try { localStorage.removeItem(k); } catch (_) { /* ok */ } };
  const hoje = () => FA.ymd(new Date());
  const servidor = () => ((window.CONFIG.payments || {}).sinalOnline || {}).servidor || '';
  const avisar = (t) => { $('aviso').hidden = !t; $('aviso').textContent = t || ''; };
  const novoId = () => {
    const h = [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };

  async function pedir(caminho, corpo) {
    const r = await fetch(`${servidor()}/loja/${caminho}`, {
      method: corpo ? 'POST' : 'GET', body: corpo && JSON.stringify(corpo),
      headers: { Authorization: `Bearer ${codigo}`, 'Content-Type': 'application/json' },
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.erro || 'Não consegui agora.'); e.status = r.status; throw e; }
    return d;
  }
  async function carregar() {
    try {
      const d = await pedir('agenda');
      itens = d.itens; vivo = true; gravar(COPIA, { em: Date.now(), itens }); avisar('');
      $('quando').textContent = `Atualizada às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    } catch (e) {
      if (e.status === 401) { sair(); avisar(e.message); return; }
      const c = ler(COPIA); vivo = false; itens = (c && c.itens) || [];
      $('quando').textContent = 'Sem conexão';
      avisar(c ? `Sem conexão com a agenda. Esta é a última cópia, de ${new Date(c.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.` : (e.status ? e.message : 'Sem conexão com a agenda.'));
    }
    desenhar();
  }

  const ativos = () => itens.filter((i) => i.estado !== 'cancelado');
  const fone = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length === 10 || d.length === 11 ? `55${d}` : d; };
  const maiuscula = (t) => t.replace(/^./, (c) => c.toUpperCase());
  /* Mensagem já começada: ela só completa. */
  function linkCliente(i, texto) {
    const oi = `Oi${i.tutor ? `, ${i.tutor.split(' ')[0]}` : ''}! Aqui é da Focinhos Amados 🐾`;
    return `https://wa.me/${fone(i.tel)}?text=${encodeURIComponent(`${oi}\n${texto}`)}`;
  }
  const doQue = (i) => `${i.tipo === 'unha' ? 'o corte de unha' : i.tipo === 'tosa' ? 'o banho e tosa' : 'o banho'} de ${i.pet || 'seu pet'}`;
  const quando = (d, h) => `${FA.dataLonga(d).replace(/^(hoje|amanhã), /, '')}, às ${h}`;
  function oferecerAviso(i, titulo, texto) {
    if (!fone(i.tel)) return;
    $('avisar-t').textContent = titulo; $('avisar-zap').href = linkCliente(i, texto); $('avisar').hidden = false; window.scrollTo(0, 0);
  }
  const vaga = (h) => (h.slice(3) < '30' ? `${h.slice(0, 3)}00` : `${h.slice(0, 3)}30`);
  /* Ela decide sempre; o aplicativo só avisa se o horário parece cheio. */
  function podeEncaixar(d, h, menos) {
    const la = ativos().filter((x) => x.id !== menos && x.dia === d && x.estado === 'confirmado' && x.tipo !== 'unha' && (x.hora ? vaga(x.hora) === vaga(h) : true));
    if (la.some((x) => x.tipo === 'fechado')) return confirm('Esse horário está fechado. Marcar mesmo assim?');
    const max = (window.CONFIG.booking || {}).petsAtSameTime || 2;
    return la.length < max || confirm(`Já tem ${la.length} pets nesse horário: ${la.map((x) => x.pet).join(', ')}. Marcar mesmo assim?`);
  }
  function cartao(i, falta) {
    if (i.tipo === 'fechado') {
      return `<div class="cartao ag-item"><h3><b>${esc(i.hora || 'Dia todo')}</b> Fechado</h3><div class="ag-acoes"><button type="button" class="btn btn-claro" data-acao="cancelar" data-id="${esc(i.id)}">Reabrir</button></div></div>`;
    }
    const canc = i.estado === 'cancelado'; const f = fone(i.tel);
    const b = (acao, texto, tipo = 'claro') => `<button type="button" class="btn btn-${tipo}" data-acao="${acao}" data-id="${esc(i.id)}">${texto}</button>`;
    return `<article class="cartao ag-item ${canc ? 'cancelado' : ''}">
      ${falta ? `<p class="muted">${esc(FA.dataLonga(i.dia))}</p>` : ''}
      <h3><b>${esc(i.hora)}</b> ${esc(i.pet || 'Pet')}</h3>
      <p>${NOMES[i.tipo]}${i.tutor ? ` · ${esc(i.tutor)}` : ''}</p>
      ${i.entrada ? `<span class="ag-marca">Entrada paga: ${(i.entrada / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>` : ''}
      ${canc ? '<span class="ag-marca espera">Cancelado</span>' : i.estado === 'pedido' ? '<span class="ag-marca espera">A confirmar</span>' : ''}
      ${!canc && i.no_bp ? '<span class="ag-marca">No Bem Prático ✓</span>' : ''}
      ${canc ? '' : `<div class="ag-acoes">
        ${f ? `<a class="btn btn-zap" href="${esc(linkCliente(i, `É sobre ${doQue(i)}, ${quando(i.dia, i.hora)}.`))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
        ${b('horario', 'Mudar horário')}
        ${falta ? b('copiar', 'Copiar ficha') + b('bp', 'Já passei', 'principal') : ''}</div>
        <form class="ag-mudar" data-id="${esc(i.id)}" hidden><div class="ag-2">
          <div class="campo"><label>Novo dia<input class="entrada" type="date" name="dia" value="${esc(i.dia)}" required></label></div>
          <div class="campo"><label>Nova hora<input class="entrada" type="time" name="hora" value="${esc(i.hora)}" required></label></div></div>
          <button class="btn btn-principal btn-largo">Salvar novo horário</button></form>`}
      ${canc ? '' : `<details${falta ? '' : ' open'}><summary>Mais</summary>
        ${i.texto ? `<pre>${esc(i.texto)}</pre>` : ''}
        <div class="ag-acoes">
        ${f ? `<a class="btn btn-claro" href="tel:+${f}">Ligar</a>` : ''}
        ${falta ? '' : b('copiar', 'Copiar ficha')}${i.no_bp ? b('desfazerBp', 'Não passei') : ''}${b('cancelar', 'Cancelar')}
        </div></details>`}</article>`;
  }
  /* Linha do dia, no mesmo desenho da agenda do Bem Prático: início e fim, TUTOR (PET) e ícones. Tocar abre as ações. */
  const ICONES = { banho: ['🛁', 'Banho'], tosa: ['🛁✂️', 'Banho e tosa'], unha: ['🐾', 'Unha'], fechado: ['🔒', 'Fechado'] };
  function linha(i) {
    const [ic, nome] = ICONES[i.tipo]; const est = i.estado === 'cancelado' ? 'cancelado' : i.estado === 'pedido' ? 'espera' : i.no_bp ? 'ok' : 'falta';
    const quem = i.tipo === 'fechado' ? 'Fechado' : i.tutor ? `${i.tutor} (${i.pet})` : i.pet;
    const extra = { cancelado: 'Cancelado', espera: 'A confirmar', falta: 'Falta passar', ok: '' }[est];
    return `<details class="ag-linha ${est}"><summary>
      <span class="h"><b>${esc(i.hora || 'Dia todo')}</b>${i.fim ? `<small>${esc(i.fim)}</small>` : ''}</span>
      <span class="q"><b>${esc(quem)}</b>${extra ? `<small>${extra}${i.entrada ? ' · entrada paga' : ''}</small>` : i.entrada ? '<small>Entrada paga</small>' : ''}</span>
      <span class="i">${i.taxi ? '<span role="img" aria-label="Táxi Dog">🚐</span>' : ''}<span role="img" aria-label="${nome}">${ic}</span></span></summary>
      ${cartao(i, false)}</details>`;
  }
  function ficha(i) {
    return [`Pet: ${i.pet}`, `Serviço: ${NOMES[i.tipo]}`, `Dia: ${i.dia.split('-').reverse().join('/')} às ${i.hora}${i.fim ? ` até ${i.fim}` : ''}`, i.taxi && 'Transporte: Táxi Dog', i.tutor && `Tutor: ${i.tutor}`, i.tel && `Telefone: ${i.tel}`,
      i.entrada && `Entrada paga: R$ ${(i.entrada / 100).toFixed(2).replace('.', ',')} (descontar do valor final)`, i.codigo && `Código: ${i.codigo}`, i.texto && `\n${i.texto}`].filter(Boolean).join('\n');
  }
  function desenhar() {
    $('entrar').hidden = true; $('tudo').hidden = false;
    const h = hoje(); if (!dia || dia < h) dia = h;
    const falta = ativos().filter((i) => !i.no_bp && i.tipo !== 'fechado' && i.dia >= h);
    $('falta').hidden = !falta.length;
    $('falta-t').textContent = `Falta passar para o Bem Prático: ${falta.length}`;
    $('falta-lista').innerHTML = falta.map((i) => cartao(i, true)).join('');
    const dias = new Set([h, dia, ...ativos().map((i) => i.dia).filter((d) => d >= h)]);
    $('dias').innerHTML = [...dias].sort().map((d) => {
      const n = ativos().filter((i) => i.dia === d && i.tipo !== 'fechado').length; const x = FA.lerYmd(d);
      return `<button type="button" data-dia="${d}" aria-pressed="${d === dia}"><small>${d === h ? 'hoje' : FA.DIAS_CURTOS[x.getDay()]}</small>${x.getDate()}/${x.getMonth() + 1}<small>${n} pet${n === 1 ? '' : 's'}</small></button>`;
    }).join('');
    $('dia-t').textContent = maiuscula(FA.dataLonga(dia));
    const doDia = itens.filter((i) => i.dia === dia && !(i.tipo === 'fechado' && i.estado === 'cancelado'));
    $('lista').innerHTML = doDia.length ? doDia.map(linha).join('') : '<p class="vazio">Nenhum agendamento neste dia.</p>';
    document.querySelectorAll('[data-acao]:not([data-acao="copiar"]):not([data-acao="horario"]), #marcar button, #fechar button, .ag-mudar button').forEach((b) => { b.disabled = !vivo; });
  }
  async function agir(b) {
    const i = itens.find((x) => x.id === b.dataset.id); const acao = b.dataset.acao; if (!i) return;
    if (acao === 'copiar') {
      try { await navigator.clipboard.writeText(ficha(i)); b.textContent = 'Copiada ✓'; } catch (_) { avisar('Não consegui copiar. Abra “Mais” e copie com o dedo.'); }
      return;
    }
    if (acao === 'horario') { const f = b.closest('.ag-item').querySelector('.ag-mudar'); f.hidden = !f.hidden; return; }
    if (acao === 'cancelar' && i.tipo !== 'fechado' && !confirm(`Cancelar ${i.pet} às ${i.hora}?${i.entrada ? '\n\nA entrada NÃO é devolvida sozinha. Para devolver, use o aplicativo do Mercado Pago.' : ''}`)) return;
    b.disabled = true;
    try {
      await pedir('mudar', { id: i.id, acao }); await carregar();
      if (acao === 'cancelar' && i.tipo !== 'fechado') oferecerAviso(i, `${i.pet} foi cancelado.`, `Não vamos conseguir atender ${doQue(i)}, ${quando(i.dia, i.hora)}. Quer escolher outro horário?`);
    } catch (e) { avisar(e.status ? e.message : 'Sem conexão. Nada foi mudado.'); b.disabled = false; }
  }
  async function mudarHorario(ev) {
    ev.preventDefault(); const f = ev.target; const i = itens.find((x) => x.id === f.dataset.id); const b = f.querySelector('button');
    const d = f.elements.dia.value; const h = f.elements.hora.value;
    if (!i || b.disabled || !podeEncaixar(d, h, i.id)) return;
    b.disabled = true;
    try {
      await pedir('mudar', { id: i.id, acao: 'horario', dia: d, hora: h }); dia = d; await carregar();
      oferecerAviso(i, `${i.pet}: ${quando(d, h)}. Avise o cliente.`, `Sobre ${doQue(i)}: conseguimos ${quando(d, h)}. Pode ser?`);
    } catch (e) { avisar(e.status ? e.message : 'Sem conexão. Nada foi mudado.'); b.disabled = false; window.scrollTo(0, 0); }
  }
  async function enviar(ev, dados) {
    ev.preventDefault(); const f = ev.target; const b = f.querySelector('button'); if (b.disabled) return;
    if (dados.tipo !== 'fechado' && dados.tipo !== 'unha' && !podeEncaixar(dados.dia, dados.hora)) return;
    b.disabled = true;
    f.dataset.id = f.dataset.id || novoId(); // repetir depois de falha não marca em dobro
    try {
      await pedir('marcar', { id: f.dataset.id, ...dados }); delete f.dataset.id;
      dia = dados.dia; f.reset(); f.closest('details').open = false; await carregar(); window.scrollTo(0, 0);
    } catch (e) { avisar(e.status ? e.message : 'Sem conexão. Nada foi marcado.'); window.scrollTo(0, 0); } finally { b.disabled = !vivo; }
  }
  function sair() { codigo = ''; $('avisar').hidden = true; apagar(CHAVE); apagar(COPIA); itens = []; $('tudo').hidden = true; $('entrar').hidden = false; $('quando').textContent = 'Uso interno'; }

  function iniciar() {
    if (!servidor()) { $('quando').textContent = 'Desligada'; avisar('A agenda ainda não foi ligada.'); return; }
    const horas = ((window.CONFIG.booking || {}).arrivalTimes || []).map((h) => `<option>${esc(h)}</option>`).join('');
    $('f-hora').innerHTML = `<option value="">Dia todo</option>${horas}`;
    // Link de entrada: agenda.html#codigo=… (a parte depois do # não vai para servidor nenhum)
    const m = location.hash.match(/^#codigo=(.+)$/);
    if (m) { gravar(CHAVE, decodeURIComponent(m[1])); history.replaceState(null, '', location.pathname); }
    codigo = ler(CHAVE) || '';
    $('entrar').addEventListener('submit', (e) => { e.preventDefault(); codigo = $('codigo').value.trim(); $('codigo').value = ''; gravar(CHAVE, codigo); carregar(); });
    $('atualizar').addEventListener('click', () => codigo && carregar());
    $('sair').addEventListener('click', () => { if (confirm('Sair? Você vai precisar do código da loja para entrar de novo.')) { sair(); avisar(''); } });
    $('tudo').addEventListener('click', (e) => {
      const d = e.target.closest('[data-dia]'); if (d) { dia = d.dataset.dia; desenhar(); return; }
      const b = e.target.closest('[data-acao]'); if (b) agir(b);
    });
    $('tudo').addEventListener('submit', (e) => { if (e.target.matches('.ag-mudar')) mudarHorario(e); });
    ['avisar-zap', 'avisar-nao'].forEach((id) => $(id).addEventListener('click', () => { $('avisar').hidden = true; }));
    const v = (id) => $(id).value;
    $('marcar').addEventListener('submit', (e) => enviar(e, { dia: v('m-dia'), hora: v('m-hora'), tipo: v('m-tipo'), pet: v('m-pet'), tutor: v('m-tutor'), tel: v('m-tel'), fim: v('m-fim'), taxi: !!v('m-taxi') }));
    $('fechar').addEventListener('submit', (e) => enviar(e, { dia: v('f-dia'), hora: v('f-hora'), tipo: 'fechado' }));
    document.addEventListener('visibilitychange', () => { if (!document.hidden && codigo) carregar(); });
    setInterval(() => { if (!document.hidden && codigo && !document.querySelector('.ag details[open], .ag-mudar:not([hidden])')) carregar(); }, 60000);
    if (codigo) carregar(); else sair();
  }
  if (FA.pronto) iniciar(); else document.addEventListener('fa:pronto', iniciar, { once: true });
})();

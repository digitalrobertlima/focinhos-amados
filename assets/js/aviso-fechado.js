/* Aviso de dia fechado, no alto do início e do agendamento.
   Lê config.json → booking.closedDates. Aparece até 7 dias antes, muda para "Hoje" no dia e some sozinho depois. */
(function () {
  'use strict';
  const FA = window.FA;
  const DIAS_ANTES = 7;
  function texto(dias, ref = new Date()) {
    const hoje = FA.ymd(ref);
    const limite = FA.ymd(new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + DIAS_ANTES));
    const dia = (dias || []).filter((d) => FA.lerYmd(d) && d >= hoje && d <= limite).sort()[0];
    if (!dia) return '';
    // junta os dias fechados seguidos (domingo no meio não interrompe) e acha o dia da volta
    const semana = ((window.CONFIG || {}).booking || {}).closedWeekdays || [0];
    const rotulo = (x) => `${FA.DIAS[x.getDay()]} (${FA.ymd(x).slice(8)}/${FA.ymd(x).slice(5, 7)})`;
    const fechados = []; const d = FA.lerYmd(dia);
    while (dias.includes(FA.ymd(d)) || semana.includes(d.getDay())) {
      if (dias.includes(FA.ymd(d))) fechados.push(rotulo(d));
      d.setDate(d.getDate() + 1);
    }
    const volta = `Voltamos ${rotulo(d)}.`;
    if (dia === hoje) return `Hoje a loja está fechada. ${volta}`;
    const lista = fechados.length > 1 ? `${fechados.slice(0, -1).join(', ')} e ${fechados[fechados.length - 1]}` : fechados[0];
    return `A loja estará fechada ${lista}. ${volta}`;
  }
  function mostrar() {
    const t = texto(((window.CONFIG || {}).booking || {}).closedDates);
    const topo = document.querySelector('.topo, .wz-topo');
    if (!t || !topo) return;
    const p = document.createElement('p');
    p.id = 'aviso-fechado'; p.className = 'selo-aviso erro'; p.setAttribute('role', 'status');
    p.style.cssText = 'margin:8px auto;width:calc(100% - 28px);max-width:640px;text-align:center;flex:none';
    p.textContent = t;
    topo.insertAdjacentElement('afterend', p);
  }
  window.__faAvisoFechado = texto;
  if (FA.pronto) mostrar(); else document.addEventListener('fa:pronto', mostrar, { once: true });
})();

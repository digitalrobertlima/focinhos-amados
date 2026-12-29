/* Sobre: texto sobre a loja para a pessoa colar em qualquer IA e tirar dúvidas.
   Só informação pública, lida do config.json (horário, dias fechados, pausa da tosa). Nada do cliente nem do pet entra.
   Teto de 1.500 letras: se passar, saem primeiro os dias fechados. */
(function () {
  'use strict';
  const FA = window.FA;
  const TETO = 1500;
  const br = (y) => y.split('-').reverse().join('/');

  function texto(cfg, hoje) {
    const b = cfg.business || {}; const k = cfg.booking || {}; const h = b.hours || {}; const f = b.phones || {};
    const horas = k.arrivalTimes || [];
    const fechado = (k.closedDates || []).filter((d) => d >= hoje).sort();
    const tosa = k.tosaVolta && k.tosaVolta > hoje ? ` A tosa está em pausa e volta em ${br(k.tosaVolta)}.` : '';
    const montar = (n) => `Quero tirar dúvidas sobre a Focinhos Amados, banho e tosa em ${b.city}. Use só os fatos abaixo e responda em português simples. Se a resposta não estiver aqui, diga que não sabe e me mande perguntar no WhatsApp da loja. Não invente preço.

INFORMAÇÕES DE ${br(hoje)}

SERVIÇOS
- Banho, banho e tosa, ou só cortar a unha.${tosa}
- Junto com o banho dá para pedir hidratação, banho de ozônio, corte de unhas, limpeza de ouvido e higienização bucal.
- Táxi Dog: a loja busca o pet, dá banho e devolve.

COMO AGENDAR
1. Marcar em https://focinhosamados.com.br/agendar.html
2. Mandar a ficha e um vídeo do pet, de pelo menos 1 minuto, pelo WhatsApp.
3. A loja passa o valor pelo vídeo e confirma o horário.

HORÁRIO E ENDEREÇO
- Segunda a sábado, ${h.mon_sat}. Domingo fechado.${horas.length ? ` O pet chega entre ${horas[0]} e ${horas[horas.length - 1]}.` : ''}${n ? `\n- Dias sem atendimento: ${fechado.slice(0, n).map(br).join(', ')}${fechado.length > n ? ' e outros' : ''}.` : ''}
- ${b.addressLine}, 2º piso, ${b.city}.
- WhatsApp: ${f.whatsappHuman}.

Se o pet estiver passando mal, me diga para procurar um veterinário.

MINHA DÚVIDA: `;
    let n = Math.min(fechado.length, 8); let t = montar(n);
    while (t.length > TETO && n > 0) t = montar(--n);
    return t;
  }

  function iniciar() {
    const $ = (id) => document.getElementById(id);
    const abrir = $('ia-abrir'); const painel = $('ia-painel'); const campo = $('ia-texto'); const aviso = $('ia-aviso');
    $('ia').hidden = false;
    abrir.addEventListener('click', () => {
      campo.value = texto(window.CONFIG, FA.ymd(new Date()));
      campo.setSelectionRange(0, 0);
      painel.hidden = false; abrir.hidden = true; aviso.textContent = '';
      $('ia-copiar').focus({ preventScroll: true });
    });
    $('ia-copiar').addEventListener('click', async () => {
      let certo = true;
      try { await navigator.clipboard.writeText(campo.value); } catch (e) { certo = false; campo.focus(); campo.select(); }
      aviso.textContent = certo ? 'Copiado. Agora abra a sua IA e cole.' : 'Não deu para copiar sozinho. O texto já está marcado: segure nele e toque em Copiar.';
    });
  }
  window.__faResumoIA = { texto, TETO };
  if (FA.pronto) iniciar(); else document.addEventListener('fa:pronto', iniciar, { once: true });
})();

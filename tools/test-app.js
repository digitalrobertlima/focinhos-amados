#!/usr/bin/env node
/* Testes de ponta a ponta do app v2 (Puppeteer).
   Uso: npm test   (defina PUPPETEER_EXECUTABLE_PATH se o Chrome não estiver no padrão) */
const http = require('http');
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer');

const raiz = process.env.RAIZ ? path.resolve(process.env.RAIZ) : path.resolve(__dirname, '..'); // RAIZ=dist testa o build
const PORTA = 8123;
const BASE = `http://localhost:${PORTA}`;
const TIPOS = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

function servir() {
  return new Promise((ok) => {
    const s = http.createServer((req, res) => {
      let f = path.join(raiz, decodeURIComponent(req.url.split('?')[0]));
      if (req.url === '/' || req.url.startsWith('/?')) f = path.join(raiz, 'index.html');
      if (!f.startsWith(raiz)) { res.writeHead(403); return res.end(); }
      fs.readFile(f, (e, d) => {
        if (e) { res.writeHead(404); return res.end('404'); }
        // feriados e pausa da tosa mudam com o calendário: os testes ligam essas regras só onde precisam
        if (path.basename(f) === 'config.json') { const j = JSON.parse(d); j.booking.closedDates = []; j.booking.tosaVolta = ''; d = JSON.stringify(j); }
        res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
        res.end(d);
      });
    }).listen(PORTA, () => ok(s));
  });
}

let pubTeste = null; // chave pública injetada no config.json durante o teste dos selos
const resultados = [];
async function caso(nome, fn) {
  try { const r = await fn(); resultados.push({ nome, ok: true }); console.log(`[OK] ${nome}${r ? ' — ' + JSON.stringify(r) : ''}`); }
  catch (e) { resultados.push({ nome, ok: false }); console.error(`[FALHOU] ${nome}\n   ${e && e.stack ? e.stack.split('\n').slice(0, 3).join('\n   ') : e}`); }
}
const certo = (c, msg) => { if (!c) throw new Error(msg); };

(async () => {
  const servidor = await servir();
  const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-setuid-sandbox'], headless: true });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);

  const errosConsole = [];
  page.on('pageerror', (e) => errosConsole.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/facebook|ERR_|Failed to load resource/i.test(m.text())) errosConsole.push(m.text()); });
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (u.includes('viacep.com.br/ws/30140071')) return r.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ logradouro: 'Rua da Bahia', bairro: 'Centro', localidade: 'Belo Horizonte' }) });
    if (u.includes('viacep.com.br')) return r.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"erro":true}' });
    if (!u.startsWith(BASE)) return r.abort();
    if (pubTeste && new URL(u).pathname === '/config.json') {
      const j = JSON.parse(fs.readFileSync(path.join(raiz, 'config.json'), 'utf8')); j.loyalty.publicKey = pubTeste;
      return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(j) });
    }
    r.continue();
  });
  await page.evaluateOnNewDocument(() => { window.open = (u) => { window.__aberto = u; return null; }; });

  const tela = () => page.evaluate(() => window.__faAgendar && window.__faAgendar.tela());
  const esperaTela = (id) => page.waitForFunction((x) => window.__faAgendar && window.__faAgendar.tela() === x && document.querySelector(`.wz-tela[data-tela="${x}"]`), { timeout: 5000 }, id);
  const tocar = async (texto) => {
    const ok = await page.evaluate((t) => {
      const telaAtual = [...document.querySelectorAll('.wz-tela')].pop();
      const b = [...telaAtual.querySelectorAll('button, a')].find((x) => x.textContent.replace(/\s+/g, ' ').trim().includes(t));
      if (!b) return false; b.click(); return true;
    }, texto);
    certo(ok, `botão "${texto}" não encontrado na tela ${await tela()}`);
  };
  const digitar = async (sel, txt) => { await page.focus(sel); await page.$eval(sel, (e) => { e.value = ''; }); await page.type(sel, txt); };
  const continuar = () => page.click('#wz-continuar');

  await caso('home: carrega, 1 ação principal, abas, sem erros', async () => {
    await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    const r = await page.evaluate(() => ({
      cta: document.getElementById('cta-agendar').textContent.trim(),
      principais: document.querySelectorAll('main .btn-principal').length,
      abas: document.querySelectorAll('.abas a').length,
      desenhos: document.querySelectorAll('[data-3d] svg').length,
      status: document.querySelector('#status span').textContent,
    }));
    certo(r.cta === 'Agendar banho', 'CTA: ' + r.cta);
    certo(r.principais === 1, 'mais de 1 botão principal na home: ' + r.principais);
    certo(r.abas === 4, 'abas');
    certo(r.desenhos >= 5, 'ilustrações 3D não renderizaram');
    certo(!/delivery/i.test(await page.content()), 'ainda menciona delivery');
    return r;
  });

  await caso('alvos de toque >= 44px (home e fidelidade)', async () => {
    const pequenos = [];
    for (const url of ['/', '/fidelidade.html', '/painel.html']) {
      await page.goto(BASE + url, { waitUntil: 'networkidle0' });
      pequenos.push(...await page.evaluate(() => [...document.querySelectorAll('a.btn, button, .abas a, .cofre-palco')].filter((e) => e.offsetParent).map((e) => {
        const r = e.getBoundingClientRect(); return { t: e.textContent.trim().slice(0, 20), h: Math.round(r.height), w: Math.round(r.width) };
      }).filter((x) => x.h < 44 || x.w < 44)));
    }
    certo(pequenos.length === 0, 'alvos pequenos: ' + JSON.stringify(pequenos));
  });

  await caso('agendar: fluxo completo, 2 pets, tosa, extras, saúde, Táxi Dog', async () => {
    await page.goto(BASE + '/agendar.html', { waitUntil: 'networkidle0' });
    await esperaTela('nome');
    certo(await page.$eval('.wz-base', (e) => !e.hidden), 'sem botão continuar na tela de texto');
    await digitar('#f-nome', 'Thor'); await continuar();
    await esperaTela('especie'); certo((await page.$eval('.wz-pergunta', (e) => e.textContent)).includes('Thor'), 'pergunta não usa o nome');
    certo(await page.$eval('.wz-base', (e) => e.hidden), 'escolha única não deveria mostrar botão');
    await tocar('Cachorro');
    await esperaTela('porte'); await tocar('Médio');
    await esperaTela('pelo'); await tocar('Longo');
    await esperaTela('temperamento'); await tocar('Bravo');
    await esperaTela('servico'); await tocar('Banho e tosa');
    await esperaTela('tosa'); await tocar('Na máquina');
    await esperaTela('extras'); await tocar('Hidratação');
    certo((await page.$eval('#wz-continuar', (e) => e.textContent)) === 'Continuar', 'rótulo do botão de extras'); await continuar();
    await esperaTela('perfume'); await tocar('Suave');
    await esperaTela('acessorio'); await tocar('Laço');
    await esperaTela('saude'); await tocar('Sim');
    await esperaTela('saudeTxt'); await digitar('#f-saude', 'alergia a perfume forte'); await continuar();
    await esperaTela('outroPet'); await tocar('Sim, mais um');
    await esperaTela('nome'); await digitar('#f-nome', 'Mel'); await continuar();
    await esperaTela('especie'); await tocar('Gato');
    await esperaTela('porte'); await tocar('Pequeno');
    await esperaTela('pelo'); await tocar('Curto');
    await esperaTela('temperamento'); await tocar('Manso');
    await esperaTela('servico'); await tocar('Banho');
    await esperaTela('extras'); certo((await page.$eval('#wz-continuar', (e) => e.textContent)).startsWith('Pular'), 'deveria oferecer pular'); await continuar();
    await esperaTela('perfume'); await tocar('Sem');
    await esperaTela('acessorio'); await tocar('Nenhum');
    await esperaTela('saude'); await tocar('Não');
    await esperaTela('outroPet'); await tocar('Não, só');
    await esperaTela('dia');
    const dias = await page.$$eval('[aria-label="Próximos dias"] [data-dia]', (bs) => bs.map((b) => b.dataset.dia));
    certo(dias.length === 6, 'deveria mostrar 6 dias');
    certo(dias.every((d) => new Date(d + 'T12:00:00').getDay() !== 0), 'domingo apareceu: ' + dias);
    const saz = await page.evaluate(() => ({ ativa: !!window.__faAgendar.campanhaAtiva(), botao: !!document.getElementById('btn-sazonal') }));
    certo(saz.ativa === saz.botao, 'botão sazonal: ' + JSON.stringify(saz));
    if (saz.botao) { await page.click('#btn-sazonal'); certo(await page.$eval('#sazonal-dias', (e) => !e.hidden && e.querySelectorAll('[data-dia]').length > 0), 'dias sazonais'); }
    // escolher outra data pelo calendário: um domingo é recusado, uma data livre avança
    await page.click('#btn-outra-data');
    const alvo = await page.evaluate(() => {
      const d = new Date(); d.setDate(d.getDate() + 10); const dom = new Date(d); while (dom.getDay() !== 0) dom.setDate(dom.getDate() + 1);
      while (d.getDay() === 0 || (window.CONFIG.booking.closedDates || []).includes(FA.ymd(d))) d.setDate(d.getDate() + 1);
      const inp = document.getElementById('f-data');
      inp.value = FA.ymd(dom); inp.dispatchEvent(new Event('change'));
      const erro = document.getElementById('data-erro').textContent;
      inp.value = FA.ymd(d); inp.dispatchEvent(new Event('change'));
      return { y: FA.ymd(d), erro };
    });
    certo(/Domingo/.test(alvo.erro), 'domingo pelo calendário: ' + alvo.erro);
    await esperaTela('hora');
    certo((await page.evaluate(() => window.__faAgendar.estado().dia)) === alvo.y, 'data escolhida no calendário');
    const horas = await page.$$eval('[data-hora]', (bs) => bs.map((b) => b.dataset.hora));
    certo(horas.every((h) => h >= '13:30' && h <= '18:00'), 'hora fora da regra: ' + horas);
    await page.click('[data-hora]');
    await esperaTela('vem');
    certo(await page.evaluate(() => /só entrega/.test(document.body.textContent) && /só busca/.test(document.body.textContent)), 'faltam opções só busca/só entrega');
    await tocar('busca e devolve');
    await esperaTela('cep'); await page.type('#f-cep', '30140071');
    await page.waitForFunction(() => (document.getElementById('cep-achado') || {}).textContent.includes('Rua da Bahia'), { timeout: 4000 });
    await continuar();
    await esperaTela('numero'); await page.type('#f-num', '120'); await page.type('#f-comp', 'apto 301'); await continuar();
    await esperaTela('tutorNome'); await digitar('#f-tutor', 'Ana Souza'); await continuar();
    await esperaTela('tutorTel'); await page.type('#f-tel', '31988887777');
    certo((await page.$eval('#f-tel', (e) => e.value)) === '(31) 98888-7777', 'máscara do telefone');
    await continuar();
    await esperaTela('revisao');
    const rev = await page.$eval('.wz-tela[data-tela="revisao"]', (e) => e.textContent.replace(/\s+/g, ' '));
    certo(rev.includes('Thor') && rev.includes('Mel') && rev.includes('Rua da Bahia, 120') && rev.includes('Eu confirmo'), 'revisão incompleta: ' + rev);
    certo((await page.$eval('#wz-continuar', (e) => e.textContent)) === 'Confirmo o horário', 'botão de compromisso');
    await continuar();
    await esperaTela('final');
    const href = await page.$eval('#btn-zap', (a) => decodeURIComponent(a.href));
    ['wa.me/5531982339672', '*1. Thor*', 'BRAVO', 'Banho e tosa (Na máquina)', 'Hidratação', 'alergia a perfume forte', '*2. Mel*', 'Gato', 'Chegada:', 'Buscar e devolver em casa', 'Rua da Bahia, 120', 'apto 301', 'Ana Souza', '(31) 98888-7777', 'vídeo']
      .forEach((t) => certo(href.includes(t), `mensagem sem "${t}"`));
    certo(!/delivery/i.test(href), 'mensagem cita delivery');
    const g = await page.$eval('#btn-agenda', (a) => { const u = new URL(a.href); return { host: u.host, alvo: a.target, ...Object.fromEntries(u.searchParams) }; });
    certo(g.host === 'calendar.google.com' && g.action === 'TEMPLATE' && g.alvo === '_blank', 'botão não abre o Google Agenda: ' + JSON.stringify(g));
    certo(/^\d{8}T\d{6}\/\d{8}T\d{6}$/.test(g.dates) && g.ctz === 'America/Sao_Paulo', 'data do compromisso errada: ' + g.dates);
    certo(/🐾/.test(g.text) && g.details && g.location, 'compromisso sem título, descrição ou endereço');
    certo(await page.$('#btn-ics'), 'sem opção para outra agenda');
    certo(!(await page.$('#btn-pix')), 'Pix apareceu sem chave configurada');
    certo((await page.evaluate(() => FA.agenda.proximo())) === null, 'horário não enviado não pode aparecer como próximo');
    const eventos = () => page.evaluate(() => window.dataLayer.filter((e) => /_whatsapp$/.test(e.event || '')));
    certo((await eventos()).length === 0, 'mediu agendamento antes do toque no WhatsApp');
    await page.evaluate(() => { const a = document.getElementById('btn-zap'); a.addEventListener('click', (e) => e.preventDefault(), { once: true }); a.click(); });
    certo((await page.evaluate(() => FA.agenda.proximo())) !== null, 'depois de enviar, vira próximo horário');
    certo(JSON.stringify(await eventos()) === '[{"event":"agendar_whatsapp"}]', 'evento do Google: ' + JSON.stringify(await eventos()));
    return { tamanhoMensagem: href.length };
  });

  await caso('cliente que volta: home oferece repetir, agendar começa no serviço', async () => {
    await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
    const r = await page.evaluate(() => ({ cta: document.getElementById('cta-agendar').textContent, outro: !document.getElementById('cta-outro').hidden, prox: !document.getElementById('proximo').hidden }));
    certo(/de novo/.test(r.cta), 'CTA de recorrente: ' + r.cta);
    certo(r.outro && r.prox, 'faltou "outro pet" ou próximo horário');
    await page.goto(BASE + '/agendar.html?pet=Thor', { waitUntil: 'networkidle0' });
    await esperaTela('servico');
    const pet = await page.evaluate(() => window.__faAgendar.estado().pets[0]);
    certo(pet.temperamento === 'Bravo' && pet.porte === 'Médio', 'perfil não carregou');
    certo((await page.$eval('#f-tutor', () => 1).catch(() => 0)) === 0, 'ok');
    return r;
  });

  await caso('novo agendamento com perfil: escolher pet salvo', async () => {
    await page.goto(BASE + '/agendar.html?novo=1', { waitUntil: 'networkidle0' });
    await esperaTela('quem');
    await tocar('Mel');
    await esperaTela('servico');
    certo((await page.evaluate(() => window.__faAgendar.estado().pets[0].especie)) === 'Gato', 'pet salvo errado');
  });

  await caso('voltar mantém resposta; rascunho sobrevive ao recarregar', async () => {
    await page.evaluate(() => { localStorage.removeItem('fa:perfil:v1'); localStorage.removeItem('fa:rascunho:v1'); });
    await page.goto(BASE + '/agendar.html?novo=1', { waitUntil: 'networkidle0' });
    await esperaTela('nome'); await digitar('#f-nome', 'Bidu'); await continuar();
    await esperaTela('especie'); await tocar('Cachorro');
    await esperaTela('porte');
    await page.click('#wz-voltar');
    await esperaTela('especie');
    certo(await page.$eval('[data-valor="Cachorro"]', (b) => b.getAttribute('aria-pressed')) === 'true', 'escolha perdida ao voltar');
    await tocar('Cachorro'); await esperaTela('porte');
    await page.goto(BASE + '/agendar.html', { waitUntil: 'networkidle0' });
    await esperaTela('porte');
    certo((await page.evaluate(() => window.__faAgendar.estado().pets[0].nome)) === 'Bidu', 'rascunho');
  });

  await caso('editar pela revisão volta direto pra revisão', async () => {
    // continua do rascunho anterior até a revisão
    await tocar('Pequeno'); await esperaTela('pelo'); await tocar('Curto');
    await esperaTela('temperamento'); await tocar('Manso');
    await esperaTela('servico'); await tocar('Banho');
    await esperaTela('extras'); await continuar();
    await esperaTela('perfume'); await tocar('Suave');
    await esperaTela('acessorio'); await tocar('Nenhum');
    await esperaTela('saude'); await tocar('Não');
    await esperaTela('outroPet'); await tocar('Não, só');
    await esperaTela('dia'); await page.click('[aria-label="Próximos dias"] [data-dia]');
    await esperaTela('hora'); await page.click('[data-hora]');
    await esperaTela('vem'); await tocar('Eu levo');
    await esperaTela('tutorNome'); await digitar('#f-tutor', 'Rob'); await continuar();
    await esperaTela('tutorTel'); await page.type('#f-tel', '31977776666'); await continuar();
    await esperaTela('revisao');
    await page.click('[data-editar="dia"]');
    await esperaTela('dia'); await page.click('[aria-label="Próximos dias"] [data-dia]:nth-child(2)');
    await esperaTela('hora'); await page.click('[data-hora]:last-child');
    await esperaTela('revisao');
    const r = await page.evaluate(() => window.__faAgendar.estado());
    certo(r.hora === '18:00', 'hora editada: ' + r.hora);
  });

  await caso('segurança: nome com código não executa', async () => {
    await page.evaluate(() => localStorage.clear());
    await page.goto(BASE + '/agendar.html?novo=1', { waitUntil: 'networkidle0' });
    await esperaTela('nome');
    await digitar('#f-nome', '<img src=x onerror="window.__xss=1">'); await continuar();
    await esperaTela('especie');
    const r = await page.evaluate(() => ({ xss: window.__xss, img: !!document.querySelector('.wz-pergunta img'), txt: document.querySelector('.wz-tela[data-tela="especie"] .wz-pergunta').textContent }));
    certo(!r.xss && !r.img, 'XSS executou!');
    certo(r.txt.includes('<img'), 'texto deveria aparecer literal');
    const csp = await page.$eval('meta[http-equiv="Content-Security-Policy"]', (m) => m.content);
    certo(/script-src 'self'/.test(csp) && !/script-src[^;]*unsafe-inline/.test(csp), 'CSP fraca');
  });

  await caso('fidelidade: cofre abre, carimbos contam, selo em breve', async () => {
    await page.evaluate(() => { localStorage.setItem('fa:agendamentos:v1', JSON.stringify([{ dia: '2099-01-02', hora: '14:00', pets: ['Thor'] }, { dia: '2099-01-09', hora: '14:00', pets: ['Thor'] }])); });
    await page.goto(BASE + '/fidelidade.html', { waitUntil: 'networkidle0' });
    await page.click('#cofre');
    await page.waitForFunction(() => document.getElementById('cofre').classList.contains('aberto'), { timeout: 3000 });
    const r = await page.evaluate(() => ({ cheios: document.querySelectorAll('.carimbo.cheio').length, breve: document.querySelector('.em-breve').textContent, cripto: /criptomoedas/.test(document.body.textContent) }));
    certo(r.cheios === 0, 'agendar não pode dar selo: ' + r.cheios);
    certo(await page.evaluate(() => /3 banhos|Hidratação/i.test(document.body.textContent) && document.querySelectorAll('.nivel.misterio').length >= 1), 'trilha: hidratação + misteriosa');
    certo(/breve/i.test(r.breve) && r.cripto, 'texto em breve/cripto');
    return r;
  });


  await caso('pausa da tosa: tosa só a partir da volta, banho normal, dias sem atendimento fechados', async () => {
    await page.goto(BASE + '/agendar.html?novo=1', { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => window.__faAgendar);
    const r = await page.evaluate(() => {
      const A = window.__faAgendar; const S = A.estado(); const ref = new Date(2026, 11, 24, 10, 0);
      Object.assign(window.CONFIG.booking, { tosaVolta: '2027-01-04', closedDates: ['2026-12-25', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'] });
      const n = (servico, dia, quando = ref) => { S.pets = [].concat(servico).map((x) => ({ nome: 'X', servico: x, extras: [], tosa: '' })); return A.horariosDo(dia, quando).length; };
      return {
        banho: n('Banho', '2026-12-26'), unha: n('Só unha', '2026-12-28'), banho30: n('Banho', '2026-12-30'),
        tosa: ['2026-12-26', '2026-12-30'].map((d) => n('Banho e tosa', d)), junto: n(['Banho', 'Banho e tosa'], '2026-12-28'),
        fechados: ['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'].map((d) => n('Banho', d)),
        tosaVolta: n('Banho e tosa', '2027-01-04'), depois: A.tosaVolta(new Date(2027, 0, 4)), antes: A.tosaVolta(ref),
      };
    });
    certo(r.banho === 10 && r.unha === 10 && r.banho30 === 10, 'banho e unha deviam estar livres: ' + JSON.stringify(r));
    certo(r.tosa.every((x) => x === 0) && r.junto === 0, 'tosa antes da volta: ' + JSON.stringify(r));
    certo(r.fechados.every((x) => x === 0), 'dias fechados: ' + r.fechados);
    certo(r.tosaVolta === 10 && r.antes === '2027-01-04' && r.depois === '', 'volta da tosa: ' + JSON.stringify(r));
    return r;
  });

  await caso('dia fechado: aviso 7 dias antes e no dia, some depois; topo não diz aberto', async () => {
    await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
    const r = await page.evaluate(() => {
      const t = window.__faAvisoFechado; const D = ['2026-12-31', '2027-01-01']; window.CONFIG.booking.closedDates = D;
      return { vazio: !document.getElementById('aviso-fechado'), longe: t(D, new Date(2026, 11, 20)), antes: t(D, new Date(2026, 11, 30)), dia: t(D, new Date(2027, 0, 1, 15)), depois: t(D, new Date(2027, 0, 2)), topo: FA.estadoLoja(new Date(2027, 0, 1, 15)), vespera: FA.estadoLoja(new Date(2026, 11, 30, 15)), um: t(['2027-01-02'], new Date(2026, 11, 30)) };
    });
    certo(r.vazio && r.longe === '' && r.depois === '', 'aviso fora de hora: ' + JSON.stringify(r));
    certo(r.antes === 'A loja estará fechada quinta (31/12) e sexta (01/01). Voltamos sábado (02/01).' && r.dia === 'Hoje a loja está fechada. Voltamos sábado (02/01).' && r.um === 'A loja estará fechada sábado (02/01). Voltamos segunda (04/01).', 'texto do aviso: ' + JSON.stringify(r));
    certo(!r.topo.aberto && r.vespera.aberto, 'topo: ' + JSON.stringify(r));
    return r;
  });

  await caso('capacidade: 17:30 e 18:00, 1 tosa por horário, vídeo de 1 minuto, táxi só entrega', async () => {
    await page.goto(BASE + '/agendar.html?novo=1', { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => window.__faAgendar);
    const r = await page.evaluate(() => {
      const A = window.__faAgendar; const S = A.estado();
      const dia = (() => { const d = new Date(); do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0); return FA.ymd(d); })();
      const mk = (servico) => ({ nome: 'X', servico, extras: [], tosa: servico === 'Banho e tosa' ? 'Higiênica' : '' });
      const base = A.horariosDo(dia);
      S.pets = [mk('Banho e tosa'), mk('Banho e tosa')];
      const duas = A.planejar(dia, '14:00');
      const ultima = A.horariosDo(dia);
      S.pets = [mk('Banho e tosa'), mk('Banho')];
      const mista = A.planejar(dia, '14:00');
      // horário já com 1 tosa e 1 cão: só cabe banho
      window.CONFIG.booking.busy = { [dia]: { '15:00': { caes: 1, tosas: 1 } } };
      S.pets = [mk('Banho e tosa')]; const tosaOcupada = A.horariosDo(dia).includes('15:00');
      S.pets = [mk('Banho')]; const banhoOk = A.horariosDo(dia).includes('15:00');
      S.pets = [mk('Banho'), mk('Banho')]; const doisBanhos = A.planejar(dia, '15:00');
      return { base, duas, ultima, mista, tosaOcupada, banhoOk, doisBanhos };
    });
    certo(r.base.includes('17:30') && r.base.includes('18:00'), 'faltam 17:30/18:00: ' + r.base);
    certo(r.duas[0] === '14:00' && r.duas[1] === '14:30', 'duas tosas deveriam ficar em horários seguidos: ' + r.duas);
    certo(!r.ultima.includes('18:00'), 'duas tosas não cabem às 18:00');
    certo(r.mista[0] === '14:00' && r.mista[1] === '14:00', 'tosa + banho juntos: ' + r.mista);
    certo(!r.tosaOcupada && r.banhoOk && r.doisBanhos[0] === '15:00' && r.doisBanhos[1] === '15:30', 'horário com tosa só aceita 1 banho: ' + JSON.stringify(r));
    const html = await page.evaluate(() => window.__faAgendar.mensagem.toString());
    certo(/1 minuto/.test(html) && !/20 segundos/.test(html), 'vídeo de 1 minuto');
    return r;
  });


  await caso('selos sem servidor: painel assina, cliente guarda, falsificação e outro número recusados', async () => {
    await page.setBypassServiceWorker(true); // o SW buscaria o config.json sem passar pela injeção da chave de teste
    await page.goto(BASE + '/painel.html', { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle0' });
    await page.click('#btn-criar');
    await page.waitForFunction(() => !document.getElementById('com-chave').hidden);
    pubTeste = await page.evaluate(() => window.__faPainel.ler().pub);
    certo(!JSON.stringify(pubTeste).includes('"d"'), 'chave pública não pode ter parte privada');
    await page.reload({ waitUntil: 'networkidle0' });
    await page.type('#p-tel', '31 98888-7777'); await page.type('#p-nome', 'Thor');
    for (let k = 0; k < 3; k++) { await page.click('#btn-banho'); await page.waitForFunction((n) => (window.__faPainel.ler().clientes['31988887777'] || {}).n === n, {}, k + 1); }
    const zap = await page.$eval('#btn-enviar', (a) => a.href);
    certo(zap.startsWith('https://wa.me/5531988887777?text=') && decodeURIComponent(zap).includes('hidratação'), 'link do whatsapp: ' + zap.slice(0, 60));
    const token = await page.evaluate(() => window.__faPainel.ler().clientes['31988887777'].ult);
    certo(!(await page.$eval('#btn-resgate', (b) => b.disabled)), 'resgate deveria liberar com 3 banhos');

    // cliente recebe o link (perfil já tem o telefone do agendamento)
    await page.evaluate(() => { localStorage.removeItem('fa:painel:v1'); localStorage.setItem('fa:perfil:v1', JSON.stringify({ tutor: { nome: 'Ana', tel: '(31) 98888-7777' }, pets: [] })); });
    await page.goto(BASE + '/fidelidade.html#selo=' + token, { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => (window.__faSelo.ler().n || 0) === 3, { timeout: 4000 });
    const r = await page.evaluate(() => ({ url: location.hash, aviso: document.getElementById('selo-aviso').textContent, cheios: document.querySelectorAll('.carimbo.cheio').length, aberto: !!document.querySelector('.nivel.aberto') }));
    certo(!r.url && r.cheios === 3 && r.aberto, 'trilha: ' + JSON.stringify(r));

    // selo adulterado (n=99) é recusado
    const [c, sg] = token.split('.');
    const falso = Buffer.from(Buffer.from(c, 'base64url').toString().replace('"n":3', '"n":99')).toString('base64url') + '.' + sg;
    await page.evaluate((t) => window.__faSelo.receber(t), falso);
    certo((await page.evaluate(() => window.__faSelo.ler().n)) === 3, 'selo falso aceito');
    // selo de outro número é recusado
    await page.evaluate(() => localStorage.setItem('fa:selo:v1', JSON.stringify({ tel: '31977776666' })));
    await page.evaluate((t) => window.__faSelo.receber(t), token);
    const outro = await page.evaluate(() => ({ n: window.__faSelo.ler().n || 0, aviso: document.getElementById('selo-aviso').textContent }));
    certo(outro.n === 0 && /outro número/.test(outro.aviso), 'selo de outro número aceito: ' + JSON.stringify(outro));
    pubTeste = null; await page.setBypassServiceWorker(false);
    return { tamanhoToken: token.length };
  });


  await caso('data: escolher outra data, domingo/feriado recusados, botão sazonal liga e desliga', async () => {
    await page.goto(BASE + '/agendar.html?novo=1', { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => window.__faAgendar);
    const r = await page.evaluate(() => {
      const A = window.__faAgendar; const C = window.CONFIG.booking;
      const hoje = new Date(); const y = (d) => FA.ymd(d);
      const em = (n) => new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + n);
      let dom = em(1); while (dom.getDay() !== 0) dom = new Date(dom.getTime() + 864e5);
      let seg = em(20); while (seg.getDay() === 0) seg = new Date(seg.getTime() + 864e5);
      C.closedDates = [y(seg)];
      const out = { domingo: A.horariosDo(y(dom)).length, feriado: A.horariosDo(y(seg)).length, longe: A.horariosDo(y(em(200))).length };
      C.closedDates = [];
      C.seasonal = [{ ativo: true, titulo: 'Banho de Natal', icone: '🎄', mostrarDe: y(em(-1)), mostrarAte: y(em(30)), datasDe: y(em(1)), datasAte: y(em(20)) }];
      out.ativa = !!A.campanhaAtiva();
      C.seasonal[0].ativo = false; out.desligada = !A.campanhaAtiva();
      C.seasonal[0].ativo = true; C.seasonal[0].mostrarAte = y(em(-1)); out.vencida = !A.campanhaAtiva();
      C.seasonal[0].mostrarAte = y(em(30));
      return out;
    });
    certo(r.domingo === 0 && r.feriado === 0 && r.longe === 0, 'dias fechados: ' + JSON.stringify(r));
    certo(r.ativa && r.desligada && r.vencida, 'campanha: ' + JSON.stringify(r));
    return r;
  });


  await caso('só cortar unha: pula extras/perfume/laço, não ocupa vaga, sem pedido de vídeo', async () => {
    await page.evaluate(() => localStorage.clear());
    await page.goto(BASE + '/agendar.html?novo=1', { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => window.__faAgendar);
    if ((await tela()) === 'quem') await tocar('Novo');
    await esperaTela('nome'); await digitar('#f-nome', 'Bidu'); await continuar();
    await esperaTela('especie'); await tocar('Cachorro');
    await esperaTela('porte'); await tocar('Pequeno');
    await esperaTela('pelo'); await tocar('Curto');
    await esperaTela('temperamento'); await tocar('Manso');
    await esperaTela('servico'); await tocar('Só cortar a unha');
    await esperaTela('saude');
    const r = await page.evaluate(() => {
      const A = window.__faAgendar; const S = A.estado();
      const d = new Date(); do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0); const dia = FA.ymd(d);
      window.CONFIG.booking.busy = { [dia]: { '14:00': { caes: 2, tosas: 1 } } };
      const cabe = A.horariosDo(dia).includes('14:00');
      window.CONFIG.booking.busy = {};
      S.dia = dia; S.hora = '14:00'; S.tutor = { nome: 'Ana', tel: '31999990000' }; S.vem = 'loja';
      return { cabe, video: A.pedeVideo(), msg: A.mensagem() };
    });
    certo(r.cabe, 'unha deveria caber em horário cheio');
    certo(!r.video && !/Vídeo/.test(r.msg) && /Só corte de unha/.test(r.msg) && !/Perfume/.test(r.msg), 'mensagem: ' + r.msg);
    return { ok: true };
  });


  await caso('seus pets: tirar um pet do app com confirmação (some da home e dos próximos horários)', async () => {
    await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('fa:perfil:v1', JSON.stringify({ tutor: { nome: 'Ana', tel: '31999990000' }, pets: [{ nome: 'Mel', especie: 'Cachorro' }, { nome: 'Thor', especie: 'Cachorro' }] }));
      localStorage.setItem('fa:agendamentos:v1', JSON.stringify([{ dia: '2099-01-02', hora: '14:00', pets: ['Thor'] }, { dia: '2099-01-03', hora: '14:00', pets: ['Mel', 'Thor'] }]));
    });
    await page.reload({ waitUntil: 'networkidle0' });
    certo(/Thor de novo/.test(await page.$eval('#cta-agendar', (e) => e.textContent)), 'cta inicial');
    await page.evaluate(() => [...document.querySelectorAll('#lista-pets li')].find((li) => li.textContent.includes('Thor')).querySelector('.mp-tirar').click());
    certo(await page.evaluate(() => !!document.querySelector('.mp-confirma:not([hidden])')), 'deveria pedir confirmação');
    certo((await page.evaluate(() => FA.perfil.obter().pets.length)) === 2, 'tirou sem confirmar');
    await page.click('.mp-confirma:not([hidden]) .mp-sim');
    const r = await page.evaluate(() => ({ cta: document.getElementById('cta-agendar').textContent, pets: FA.perfil.obter().pets.map((p) => p.nome), agenda: FA.agenda.lista(), lista: document.getElementById('lista-pets').textContent }));
    certo(r.pets.join() === 'Mel' && /Mel de novo/.test(r.cta) && !/Thor/.test(r.lista), 'home: ' + JSON.stringify(r));
    certo(r.agenda.length === 1 && r.agenda[0].pets.join() === 'Mel', 'agenda: ' + JSON.stringify(r.agenda));
    return { cta: r.cta };
  });


  await caso('dados: tirar pet limpa o rascunho; rascunho avisa e pode recomeçar do zero', async () => {
    await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('fa:perfil:v1', JSON.stringify({ tutor: { nome: 'Ana', tel: '31999990000' }, pets: [{ nome: 'Thor', especie: 'Cachorro', porte: 'Médio', temperamento: 'Manso' }] }));
    });
    // começa um agendamento do Thor e larga no meio
    await page.goto(BASE + '/agendar.html?pet=Thor', { waitUntil: 'networkidle0' });
    await esperaTela('servico'); await tocar('Banho e tosa'); await esperaTela('tosa');
    certo(await page.evaluate(() => /Thor/.test(localStorage.getItem('fa:rascunho:v1') || '')), 'rascunho deveria existir');
    // volta pra home e tira o Thor
    await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
    await page.evaluate(() => { document.querySelector('.mp-tirar').click(); document.querySelector('.mp-confirma:not([hidden]) .mp-sim').click(); });
    const depois = await page.evaluate(() => ({ rasc: localStorage.getItem('fa:rascunho:v1'), perfil: localStorage.getItem('fa:perfil:v1'), cta: document.getElementById('cta-agendar').getAttribute('href') }));
    certo(depois.rasc === null && !/Thor/.test(depois.perfil) && depois.cta === 'agendar.html', 'sobrou Thor: ' + JSON.stringify(depois));
    await page.click('#cta-agendar');
    await esperaTela('nome');
    certo((await page.$eval('#f-nome', (e) => e.value)) === '' && !(await page.$('.continuar-aviso')), 'agendar deveria começar do zero');
    // rascunho comum: avisa e "começar do zero" limpa
    await digitar('#f-nome', 'Bidu'); await continuar(); await esperaTela('especie');
    await page.goto(BASE + '/agendar.html', { waitUntil: 'networkidle0' });
    await esperaTela('especie');
    certo(!!(await page.$('.continuar-aviso')), 'faltou aviso de continuar');
    await page.click('#btn-do-zero');
    await page.waitForFunction(() => location.search.includes('novo=1'));
    await esperaTela('nome');
    certo((await page.$eval('#f-nome', (e) => e.value)) === '', 'não recomeçou do zero');
    // nome do tutor continua (é dele, não do pet)
    certo((await page.evaluate(() => window.__faAgendar.estado().tutor.nome)) === 'Ana', 'tutor perdido');
  });

  await caso('sobre: apagar meus dados', async () => {
    await page.goto(BASE + '/sobre.html', { waitUntil: 'networkidle0' });
    await page.evaluate(() => ['fa:perfil:v1', 'fa:agendamentos:v1', 'fa:rascunho:v1', 'fa:selo:v1', 'fa:instalar:dispensado', 'fa:painel:v1'].forEach((k) => localStorage.setItem(k, '{"x":1}')));
    await page.click('#btn-esquecer');
    const r = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('fa:')));
    certo(r.length === 1 && r[0] === 'fa:painel:v1', 'sobrou ou apagou demais: ' + r.join());
  });

  await caso('taxi.html leva ao agendamento com Táxi Dog', async () => {
    await page.goto(BASE + '/taxi.html', { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => location.pathname.endsWith('agendar.html'), { timeout: 4000 });
    certo((await page.evaluate(() => window.__faAgendar.estado().vem)) === 'buscaEntrega', 'táxi não pré-selecionado');
  });

  await caso('link antigo delivery.html leva ao início', async () => {
    await page.goto(BASE + '/delivery.html', { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => document.body.dataset.page === 'inicio', { timeout: 4000 });
  });

  await caso('sobre: texto para IA cabe em 1.500 letras, só fala da loja e copia igual', async () => {
    await page.goto(BASE + '/sobre.html', { waitUntil: 'networkidle0' });
    await page.evaluate(() => { window.__copiado = null; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copiado = t; } } }); });
    await page.click('#ia-abrir'); await page.click('#ia-copiar');
    await page.waitForFunction(() => /^Copiado/.test(document.getElementById('ia-aviso').textContent));
    const r = await page.evaluate(() => {
      const { texto, TETO } = window.__faResumoIA; const C = JSON.parse(JSON.stringify(window.CONFIG)); const t = document.getElementById('ia-texto').value;
      C.booking.closedDates = ['2026-12-25', '2027-01-01', '2027-01-02']; C.booking.tosaVolta = '2027-01-04';
      const antes = texto(C, '2026-12-29'); const depois = texto(C, '2027-01-04');
      C.booking.closedDates = Array.from({ length: 300 }, (_, i) => `2027-${String(1 + i % 12).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')}`); C.business.addressLine = 'Avenida '.repeat(20);
      const cheio = texto(C, '2026-12-29');
      return { TETO, n: t.length, igual: window.__copiado === t, antes, depois, cheio: cheio.length, total: antes.length };
    });
    certo(r.igual && r.n > 500 && r.n <= 1500 && r.TETO === 1500, 'tamanho ou cópia: ' + r.n);
    certo(/volta em 04\/01\/2027/.test(r.antes) && /01\/01\/2027, 02\/01\/2027/.test(r.antes) && !/25\/12\/2026/.test(r.antes), 'pausa da tosa e dias fechados');
    certo(!/em pausa|sem atendimento/.test(r.depois), 'avisos vencidos não podem aparecer');
    certo(r.cheio <= 1500, 'passou do teto com muitos dias: ' + r.cheio);
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('não')) } }));
    await page.click('#ia-copiar');
    await page.waitForFunction(() => /já está marcado/.test(document.getElementById('ia-aviso').textContent));
    certo(await page.evaluate(() => { const t = document.getElementById('ia-texto'); return t.selectionEnd - t.selectionStart === t.value.length; }), 'o texto deveria ficar marcado');
    for (const width of [320, 390, 820, 1440, 1920]) { await page.setViewport({ width, height: 800 }); certo(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'passa da largura em ' + width); }
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    return { letras: r.n, comPausa: r.total, cheio: r.cheio };
  });

  await caso('tag do Google: uma por página pública, nenhuma nas internas, CSP não bloqueia', async () => {
    const pedidos = [];
    const anota = (r) => { if (r.url().includes('googletagmanager.com')) pedidos.push(r.url()); };
    page.on('request', anota);
    const ler = async (p) => {
      pedidos.length = 0;
      await page.goto(`${BASE}/${p}.html`, { waitUntil: 'networkidle0' });
      return page.evaluate(() => ({ tags: document.querySelectorAll('script[src*="googletagmanager.com"]').length, js: (window.dataLayer || []).filter((a) => a[0] === 'js').length }));
    };
    for (const p of ['index', 'agendar', 'sobre', 'fidelidade', '404']) {
      const r = await ler(p);
      certo(r.tags === 1 && r.js === 1, `${p}: ${JSON.stringify(r)}`);
      certo(pedidos.length === 1 && pedidos[0] === 'https://www.googletagmanager.com/gtm.js?id=GTM-KLCQPZQS', `${p}: pedidos ${pedidos.join()}`);
    }
    for (const p of ['painel', 'nossa-conversa', 'pesquisa', 'pesquisa-cartaz']) {
      const r = await ler(p);
      certo(r.tags === 0 && r.js === 0 && pedidos.length === 0, `${p} não pode ter a tag`);
    }
    page.off('request', anota);
  });

  await caso('medição: tocar no número do WhatsApp avisa contato_whatsapp, sem dado do cliente', async () => {
    for (const p of ['index', 'sobre']) {
      await page.goto(`${BASE}/${p}.html`, { waitUntil: 'networkidle0' });
      const r = await page.evaluate(() => {
        const a = document.querySelector('[data-zap]'); a.addEventListener('click', (e) => e.preventDefault()); a.click();
        return JSON.stringify(window.dataLayer.filter((e) => /_whatsapp$/.test(e.event || '')));
      });
      certo(r === '[{"event":"contato_whatsapp"}]', `${p}: ${r}`);
    }
  });

  await caso('iPhone: WhatsApp abre na mesma aba e tem plano B; no Android nada muda', async () => {
    const ver = async (ua) => {
      const p2 = await browser.newPage();
      try {
        await p2.setUserAgent(ua);
        await p2.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        await p2.setRequestInterception(true);
        p2.on('request', (r) => (r.url().startsWith(BASE) ? r.continue() : r.abort()));
        await p2.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
        await p2.goto(BASE + '/', { waitUntil: 'load' });
        await p2.waitForFunction(() => window.FA && FA.pronto);
        const casa = await p2.$eval('[data-zap]', (a) => ({ alvo: a.getAttribute('target'), href: a.href }));
        await p2.evaluate(() => localStorage.clear());
        await p2.goto(BASE + '/agendar.html?novo=1', { waitUntil: 'load' });
        await p2.waitForFunction(() => window.__faAgendar && window.__faAgendar.tela() === 'nome');
        const espera = (id) => p2.waitForFunction((x) => window.__faAgendar.tela() === x && document.querySelector(`.wz-tela[data-tela="${x}"]`), { timeout: 5000 }, id);
        const toca = (t) => p2.evaluate((t) => { const tl = [...document.querySelectorAll('.wz-tela')].pop(); [...tl.querySelectorAll('button')].find((b) => b.textContent.includes(t)).click(); }, t);
        await p2.type('#f-nome', 'Thor & Cia'); await p2.click('#wz-continuar');
        await espera('especie'); await toca('Cachorro'); await espera('porte'); await toca('Médio'); await espera('pelo'); await toca('Curto');
        await espera('temperamento'); await toca('Manso'); await espera('servico'); await toca('Só cortar a unha');
        await espera('saude'); await toca('Não'); await espera('outroPet'); await toca('Não, só');
        await espera('dia'); await p2.click('[aria-label="Próximos dias"] [data-dia]:nth-child(2)'); await espera('hora'); await p2.click('[data-hora]');
        await espera('vem'); await toca('Eu levo'); await espera('tutorNome'); await p2.type('#f-tutor', 'Ana'); await p2.click('#wz-continuar');
        await espera('tutorTel'); await p2.type('#f-tel', '31988887777'); await p2.click('#wz-continuar');
        await espera('revisao'); await p2.click('#wz-continuar'); await espera('final');
        const fim = await p2.evaluate(() => {
          const z = document.getElementById('btn-zap'); const b = document.getElementById('zap-plano-b');
          const antes = b && b.hidden; z.addEventListener('click', (e) => e.preventDefault()); z.click();
          const app = document.getElementById('btn-zap-app');
          return { alvo: z.getAttribute('target'), antes, depois: b && b.hidden, app: app && app.href, web: z.href };
        });
        return { casa, fim };
      } finally { await p2.close(); }
    };
    const iphone = await ver('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1');
    certo(iphone.casa.alvo === null && iphone.casa.href.startsWith('https://wa.me/5531982339672?text='), 'início: ' + JSON.stringify(iphone.casa));
    certo(iphone.fim.alvo === null && iphone.fim.antes === true && iphone.fim.depois === false, 'final: ' + JSON.stringify(iphone.fim));
    const texto = (u) => new URL(u).searchParams.get('text');
    certo(iphone.fim.app.startsWith('whatsapp://send?phone=5531982339672&text=') && texto(iphone.fim.app) === texto(iphone.fim.web) && texto(iphone.fim.web).includes('Thor & Cia'), 'plano B: ' + iphone.fim.app);
    const android = await ver('Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36');
    certo(android.casa.alvo === '_blank' && android.fim.alvo === '_blank' && android.fim.app === null, 'Android mudou: ' + JSON.stringify(android));
  });

  await caso('todos os aparelhos: nada estoura, menu no lugar certo, botões à vista', async () => {
    const telas = [[320, 640], [390, 844], [844, 390], [820, 1180], [960, 700], [1366, 768], [1920, 1080]];
    try {
      await page.goto(BASE + '/');
      await page.evaluate(() => localStorage.clear());
      for (const [width, height] of telas) {
        const t = `${width}x${height}`;
        await page.setViewport({ width, height });
        for (const url of ['/', '/sobre.html', '/fidelidade.html', '/404.html', '/agendar.html?novo=1']) {
          await page.goto(BASE + url, { waitUntil: 'load' });
          const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          certo(sobra <= 0, `${t} ${url}: passa ${sobra}px da largura`);
          if (url === '/') {
            const r = await page.evaluate(() => {
              const q = (s) => document.querySelector(s).getBoundingClientRect();
              const cta = q('#cta-agendar'); const abas = q('.abas'); const marca = q('.marca'); const status = q('.status');
              return { menuNoTopo: abas.top === 0, ctaVisivel: cta.top >= 0 && cta.bottom <= (abas.top === 0 ? window.innerHeight : abas.top), cobre: marca.right > status.left };
            });
            certo(r.menuNoTopo === (width >= 960), `${t}: menu no lugar errado`);
            certo(r.ctaVisivel, `${t}: "Agendar banho" fora da tela`);
            certo(!r.cobre, `${t}: aviso de horário cobre o nome da loja`);
          }
        }
        await esperaTela('nome');
        const livre = await page.evaluate(() => document.querySelector('#f-nome').getBoundingClientRect().bottom <= document.querySelector('#wz-continuar').getBoundingClientRect().top);
        certo(livre, `${t}: "Continuar" cobre o campo`);
      }
    } finally {
      await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    }
  });

  await caso('sem erros de JavaScript em nenhuma página', async () => {
    certo(errosConsole.length === 0, errosConsole.join('\n'));
  });

  await browser.close(); servidor.close();
  const falhas = resultados.filter((r) => !r.ok).length;
  console.log(`\n${resultados.length - falhas}/${resultados.length} passaram`);
  process.exit(falhas ? 1 : 0);
})();

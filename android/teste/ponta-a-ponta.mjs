/* Teste do APK num Android virtual, com os servidores Nostr de verdade. Roda no GitHub Actions. Cria uma loja descartável. */
import { execFileSync, spawnSync } from 'node:child_process'; import fs from 'node:fs';
import * as N from '../../assets/js/loja-nucleo.mjs'; import { publicar } from '../../assets/js/loja-rede.mjs';
const PKG = 'br.com.focinhosamados.agenda.teste'; const RELAYS = JSON.parse(fs.readFileSync('config.json')).agendaLoja.relays;
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 5e7 }).toString(); const sh = (c) => adb('shell', c); const dorme = (ms) => new Promise((ok) => setTimeout(ok, ms));
let falhas = 0; const diz = (ok, t) => { if (!ok) falhas++; console.log(`##${ok ? 'OK' : 'FALHOU'} ${t}`); };
const ate = async (f, s = 40) => { const t = Date.now(); while (Date.now() - t < s * 1000) { try { const r = await f(); if (r) return (Date.now() - t) / 1000 || 0.1; } catch { /* de novo */ } await dorme(500); } return 0; };
let ws; let n = 0; const espera = new Map();
async function ligarTela() {
  const pid = sh(`pidof ${PKG}`).trim(); adb('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`);
  const alvo = (await (await fetch('http://localhost:9222/json')).json()).find((x) => x.url.includes('agenda.html')); ws = new WebSocket(alvo.webSocketDebuggerUrl);
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.method === 'Runtime.exceptionThrown' || d.method === 'Log.entryAdded' || d.method === 'Runtime.consoleAPICalled') console.log('tela: ' + JSON.stringify(d.params).slice(0, 300)); if (espera.has(d.id)) { espera.get(d.id)(d.result); espera.delete(d.id); } }; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }); for (const m of ['Runtime.enable', 'Log.enable']) ws.send(JSON.stringify({ id: ++n, method: m })); return true;
}
const js = async (e) => { const id = ++n; ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: e, awaitPromise: true, returnByValue: true, userGesture: true } })); const r = await new Promise((ok, no) => { espera.set(id, ok); setTimeout(() => no(new Error('tela não respondeu')), 15000); }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value; };
const foto = (nome) => { fs.writeFileSync('/tmp/x.png', execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 5e7 })); spawnSync('python3', ['-c', "from PIL import Image;i=Image.open('/tmp/x.png').convert('RGB');i.thumbnail((420,900));i.save('/tmp/x.jpg',quality=55)"]); const b = fs.readFileSync('/tmp/x.jpg').toString('base64'); for (let i = 0; i < b.length; i += 3000) console.log(`##FOTO ${nome} ${b.slice(i, i + 3000)}`); };
const avisos = () => sh('dumpsys notification --noredact').includes('Pedido novo no site'); const vigia = () => sh(`dumpsys activity services ${PKG}`).includes('isForeground=true');
const dia = new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10); let pub;
const pedir = (pet, hora) => publicar(RELAYS, N.envelopar({ id: N.novoId(), dia, vagas: [{ hora, tosa: false, unha: false, pet }], tutor: 'Teste', tel: '(31) 90000-0000', taxi: false, texto: 'teste automatico', pix: 0 }, pub));
const senha = () => js(`(async()=>{document.getElementById('pin').value='135791';document.querySelector('#e-abrir button').click()})()`);

adb('install', '-r', '-g', process.argv[2]); sh(`am start -W -n ${PKG}/br.com.focinhosamados.agenda.MainActivity`);
diz(await ate(ligarTela), 'aplicativo abre com as telas de dentro dele'); diz(await ate(() => js(`document.getElementById('criar')&&document.getElementById('entrada').hidden===false&&!document.getElementById('e-inicio').hidden&&document.getElementById('quando').textContent==='Uso interno'`)), 'primeira tela'); foto('1-inicio');
await js(`document.getElementById('criar').click()`); const w = JSON.parse(await js(`JSON.stringify([...document.querySelectorAll('#palavras li')].map(x=>x.textContent))`)); diz(w.length === 12, '12 palavras');
await js(`document.getElementById('anotei').click()`); await js(`(()=>{const w=${JSON.stringify(w)};document.querySelectorAll('#conferir input').forEach(i=>{i.value=w[+i.id.slice(2)]});document.querySelector('#e-conferir button').click();pin1.value=pin2.value='135791';document.querySelector('#e-pin button').click()})()`);
diz(await ate(() => js(`/Em dia/.test(document.getElementById('quando').textContent)`)), 'agenda em dia com os servidores de verdade'); console.log(await js(`document.getElementById('quando').textContent`)); pub = await js(`document.getElementById('meu-codigo').textContent`);
sh(`dumpsys deviceidle whitelist +${PKG}`); diz(await ate(() => js(`JSON.parse(AppAndroid.estado()).servidores>=3`)), 'vigia ligado a 3 servidores ou mais'); await js(`document.getElementById('avisos-app').open=true`); console.log(await js(`document.getElementById('avisos-estado').textContent`));
await js(`document.getElementById('testar').click()`); await ate(() => js(`!document.getElementById('testar').disabled`), 90); await dorme(1000); await ate(() => js(`!/Testando/.test(document.getElementById('teste').innerText)&&!document.getElementById('testar').disabled`), 90); console.log('##SERVIDORES ' + (await js(`document.getElementById('teste').textContent`)).replace(/\n+/g, ' | '));
await js(`document.getElementById('avisos-app').scrollIntoView()`); await dorme(800); foto('2-avisos');

sh('input keyevent KEYCODE_HOME'); await dorme(3000); sh('service call notification 1'); let q = await pedir('Rex', '14:00'); let t = await ate(avisos, 40); diz(q >= 2 && t, `aplicativo fechado na tela inicial: aviso em ${t}s (${q} servidores)`); sh('cmd statusbar expand-notifications'); await dorme(1500); foto('3-aviso'); sh('cmd statusbar collapse');
sh(`am start -W -n ${PKG}/br.com.focinhosamados.agenda.MainActivity`); diz(await ate(() => !avisos()), 'abrir a agenda limpa o aviso'); await ate(ligarTela); if (await js(`!document.getElementById('e-abrir').hidden`)) await senha();
diz(await ate(() => js(`/Rex/i.test(document.getElementById('falta-lista').textContent)`)), 'pedido aparece na agenda'); foto('4-pedido');
q = await pedir('Mel', '15:00'); diz(await ate(() => js(`/Mel/i.test(document.getElementById('falta-lista').textContent)`), 40), 'com a agenda aberta, o pedido entra sozinho'); 

await js(`document.querySelector('#copia [data-copia]').click()`).catch(() => {}); await dorme(4000); foto('5-guardar');
const botao = () => { sh('uiautomator dump /sdcard/t.xml'); const x = sh('cat /sdcard/t.xml'); const m = x.match(/text="(?:SAVE|Save|SALVAR|Salvar)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/); if (!m) return false; sh(`input tap ${(+m[1] + +m[3]) / 2} ${(+m[2] + +m[4]) / 2}`); return true; };
diz(await ate(botao, 25), 'a tela de guardar arquivo do Android abre'); diz(await ate(async () => { await dorme(2500); if (sh('ls /sdcard/Download').includes('agenda-focinhos')) return true; botao(); return false; }, 40), 'cópia guardada'); await dorme(1500); console.log('mensagem: ' + await js(`document.getElementById('aviso').textContent+' | '+document.getElementById('copia-quando').textContent`)); const arq = sh('cat /sdcard/Download/agenda-focinhos-*.txt || true'); diz(/agenda-focinhos/.test(arq) && !/Rex|Mel|Teste/.test(arq), 'arquivo gravado e trancado');

sh('input keyevent KEYCODE_HOME'); await dorme(1500); sh('input keyevent KEYCODE_SLEEP'); sh('dumpsys battery unplug'); sh('dumpsys deviceidle force-idle'); await dorme(20000); console.log('estado do sono: ' + sh('dumpsys deviceidle get deep').trim());
diz(!avisos(), 'nenhum aviso antigo na tela'); q = await pedir('Bob', '16:00'); t = await ate(avisos, 60); diz(t, `celular dormindo (sono profundo): aviso em ${t}s`); sh('dumpsys deviceidle unforce'); sh('dumpsys battery reset'); sh('input keyevent KEYCODE_WAKEUP');
sh(`am kill ${PKG}`); await dorme(4000); diz(await ate(vigia, 60), 'fechar pelo sistema não desliga o vigia');

adb('reboot'); await dorme(15000); adb('wait-for-device'); await ate(() => sh('getprop sys.boot_completed').trim() === '1', 240); const v = await ate(vigia, 120); diz(v, `depois de reiniciar o celular, o vigia volta sozinho em ${v}s, sem abrir o aplicativo`); await dorme(15000);
diz(!avisos(), 'nenhum aviso antigo depois de reiniciar'); q = await pedir('Luna', '17:00'); t = await ate(avisos, 60); diz(t, `depois de reiniciar: aviso em ${t}s`);
// Atualização: a primeira pergunta, a segunda entra sozinha
const codigo = () => +(sh(`dumpsys package ${PKG}`).match(/versionCode=(\d+)/) || [])[1]; const publicarCandidato = (apk) => { execFileSync('bash', ['android/teste/publicar.sh', 'app-candidato', apk], { stdio: 'inherit' }); };
const abre = async () => { sh(`am start -W -n ${PKG}/br.com.focinhosamados.agenda.MainActivity`); await ate(ligarTela); await ate(() => js(`document.getElementById('quando').textContent==='Uso interno'||!document.getElementById('tudo').hidden`)); if (await js(`!document.getElementById('e-abrir').hidden&&!document.getElementById('entrada').hidden`)) await senha(); return ate(() => js(`!document.getElementById('tudo').hidden`)); };
sh(`appops set ${PKG} REQUEST_INSTALL_PACKAGES allow`); const c0 = codigo(); await abre(); await js('AppAndroid.procurarVersao()'); diz(await ate(() => js(`!document.getElementById('versao-nova').hidden`), 90), 'acha, baixa e confere a versão nova'); await dorme(500); foto('6-versao');
await js(`document.getElementById('versao-instalar').click()`); const toca = (re) => { sh('uiautomator dump /sdcard/t.xml'); const m = sh('cat /sdcard/t.xml').match(new RegExp(`text="(?:${re})"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`)); if (m) sh(`input tap ${(+m[1] + +m[3]) / 2} ${(+m[2] + +m[4]) / 2}`); return !!m; };
let perguntou = false; diz(await ate(() => { if (codigo() > c0) return true; if (!perguntou && toca('Update|UPDATE')) perguntou = true; return false; }, 60), `primeira atualização instalada (${c0} → ${codigo()}); o Android perguntou: ${perguntou}`);
diz(await ate(vigia, 60), 'vigia volta sozinho depois da atualização'); diz(await abre() && await ate(() => js(`/Rex/i.test(document.getElementById('falta-lista').textContent)`)), 'agenda e palavras continuam depois da atualização');
publicarCandidato(process.argv[3]); const c1 = codigo(); for (let k = 0; k < 4 && codigo() === c1; k++) { await dorme(20000); if (k) await abre(); await js('AppAndroid.procurarVersao()'); const p = await ate(() => js(`JSON.parse(AppAndroid.estado()).nova==='pronta'`), 40); console.log(`tentativa ${k + 1}: ${p ? 'baixada' : 'nada novo'} ${await js('AppAndroid.estado()')}`); sh('input keyevent KEYCODE_HOME'); await ate(() => codigo() > c1, 25); }
diz(codigo() > c1, `segunda atualização entrou sozinha, sem perguntar (${c1} → ${codigo()})`); diz(await ate(vigia, 60), 'vigia ligado na versão final');
q = await pedir('Nina', '18:00'); t = await ate(avisos, 60); diz(t, `versão final avisa pedido novo em ${t}s`);
console.log(`##FIM ${falhas} falha(s)`); process.exit(falhas ? 1 : 0);

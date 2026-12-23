// navegador.mjs — dirige o chrome-headless-shell pelo protocolo DevTools (sem dependências): abre uma página do disco,
// roda JavaScript nela, tira prints, sobe arquivos e junta os erros do console. Usado por testes/pagina.mjs e por
// ferramentas/previas-pagina.mjs.
//
// O Three.js do HTML montado vem do CDN (jsdelivr); aqui o pedido é respondido com o node_modules/three local (a mesma
// versão), para o teste não depender da rede.
//
//   const nav = await abrirNavegador({ largura: 1400, altura: 900 });
//   await nav.abrir('app/criaturas.html');
//   console.log(await nav.avaliar('document.title'));
//   await nav.print('previas/pagina/x.png');
//   await nav.fechar();
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_HEADLESS || path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-win64/chrome-headless-shell.exe');
const CDN = 'https://cdn.jsdelivr.net/npm/three@0.187.0/';

export async function abrirNavegador({ largura = 1400, altura = 900, fator = 1 } = {}) {
  if (!existsSync(CHROME)) throw new Error('navegador não encontrado: ' + CHROME);
  const perfil = mkdtempSync(path.join(os.tmpdir(), 'criaturas-nav-'));
  const proc = spawn(CHROME, ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + perfil, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const ws = await new Promise((ok, falha) => {
    let log = '';
    const t = setTimeout(() => falha(new Error('o navegador não abriu a porta de depuração:\n' + log)), 20000);
    proc.stderr.on('data', (d) => { log += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(log); if (m) { clearTimeout(t); ok(m[1]); } });
    proc.on('exit', () => falha(new Error('o navegador fechou:\n' + log)));
  });
  const sock = new WebSocket(ws);
  await new Promise((ok, falha) => { sock.onopen = ok; sock.onerror = () => falha(new Error('sem conexão com o navegador')); });
  let n = 0; const espera = new Map(), ouvintes = [];
  sock.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && espera.has(m.id)) { const { ok, falha } = espera.get(m.id); espera.delete(m.id); m.error ? falha(new Error(m.error.message)) : ok(m.result); }
    else for (const f of ouvintes) f(m);
  };
  const enviar = (method, params = {}, sessionId) => new Promise((ok, falha) => {
    const id = ++n; espera.set(id, { ok, falha }); sock.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const { targetId } = await enviar('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await enviar('Target.attachToTarget', { targetId, flatten: true });
  const cmd = (method, params) => enviar(method, params, sessionId);
  const erros = [], logs = [];
  ouvintes.push((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') erros.push('exceção: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    else if (m.method === 'Runtime.consoleAPICalled') {
      const txt = m.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
      (m.params.type === 'error' ? erros : logs).push(`${m.params.type}: ${txt}`);
    } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') erros.push(`log: ${m.params.entry.text} ${m.params.entry.url || ''}`);
    else if (m.method === 'Fetch.requestPaused') {
      const { requestId, request } = m.params;
      const arq = path.join(RAIZ, 'node_modules/three', request.url.slice(CDN.length).split('?')[0]);
      if (existsSync(arq)) cmd('Fetch.fulfillRequest', { requestId, responseCode: 200,
        responseHeaders: [{ name: 'content-type', value: 'text/javascript' }, { name: 'access-control-allow-origin', value: '*' }],
        body: readFileSync(arq).toString('base64') }).catch(() => {});
      else { erros.push('CDN sem arquivo local: ' + request.url); cmd('Fetch.failRequest', { requestId, errorReason: 'NameNotResolved' }).catch(() => {}); }
    }
  });
  await Promise.all([cmd('Page.enable'), cmd('Runtime.enable'), cmd('Log.enable'), cmd('DOM.enable'),
    cmd('Fetch.enable', { patterns: [{ urlPattern: CDN + '*' }] }),
    enviar('Browser.setDownloadBehavior', { behavior: 'deny' })]);
  const nav = {
    erros, logs,
    async tamanho(w, h, f = fator) {
      await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: f, mobile: false });
    },
    async abrir(arquivo) {
      await nav.tamanho(largura, altura);
      const carregou = new Promise((ok) => { const f = (m) => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') { ouvintes.splice(ouvintes.indexOf(f), 1); ok(); } }; ouvintes.push(f); });
      await cmd('Page.navigate', { url: pathToFileURL(path.resolve(RAIZ, arquivo)).href });
      await carregou;
    },
    /** Avalia JavaScript na página (aceita await) e devolve o valor. */
    async avaliar(expressao) {
      const r = await cmd('Runtime.evaluate', { expression: expressao, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    /** Espera a condição (expressão JavaScript) ficar verdadeira. */
    async esperar(condicao, ms = 20000, rotulo = condicao) {
      const fim = Date.now() + ms;
      while (Date.now() < fim) { if (await nav.avaliar(`!!(${condicao})`)) return; await new Promise((r) => setTimeout(r, 100)); }
      throw new Error('tempo esgotado esperando: ' + rotulo);
    },
    async print(saida) {
      const { data } = await cmd('Page.captureScreenshot', { format: 'png' });
      mkdirSync(path.dirname(path.resolve(RAIZ, saida)), { recursive: true });
      writeFileSync(path.resolve(RAIZ, saida), Buffer.from(data, 'base64'));
    },
    /** Põe um arquivo no <input type=file> que casa com o seletor. */
    async subirArquivo(seletor, caminho) {
      const { root } = await cmd('DOM.getDocument', {});
      const { nodeId } = await cmd('DOM.querySelector', { nodeId: root.nodeId, selector: seletor });
      await cmd('DOM.setFileInputFiles', { nodeId, files: [path.resolve(caminho)] });
    },
    async fechar() {
      try { sock.close(); } catch { /* já fechado */ }
      proc.kill();
      await new Promise((r) => setTimeout(r, 300));
      try { rmSync(perfil, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch { /* o sistema limpa */ }
    },
  };
  return nav;
}

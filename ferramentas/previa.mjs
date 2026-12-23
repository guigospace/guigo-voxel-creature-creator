// previa.mjs — prévia de uma criatura em PNG: frente, lado e 3/4, e uma tira por clipe.
//
//   node ferramentas/previa.mjs                                          → previas/base/quadrupede.png
//   node ferramentas/previa.mjs --tipo quadruped --cfg '{"tail":8}' --clipes Idle,Walk --quadros 6 --saida previas/x.png
//
// Usa o chrome-headless-shell já instalado (variável CHROME_HEADLESS para outro caminho) e um servidor local próprio.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_HEADLESS || path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-win64/chrome-headless-shell.exe');
const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const saida = path.resolve(RAIZ, args.saida || 'previas/base/quadrupede.png');
if (!existsSync(CHROME)) { console.error('navegador não encontrado: ' + CHROME); process.exit(1); }

const TIPOS = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.json': 'application/json' };
const servidor = createServer((req, res) => {
  const arquivo = path.join(RAIZ, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!arquivo.startsWith(RAIZ + path.sep) || !existsSync(arquivo) || !statSync(arquivo).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TIPOS[path.extname(arquivo)] || 'application/octet-stream' }).end(readFileSync(arquivo));
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
const params = new URLSearchParams(Object.entries(args).filter(([k]) => ['tipo', 'cfg', 'clipes', 'quadros'].includes(k)));
const url = `http://127.0.0.1:${servidor.address().port}/ferramentas/previa.html?${params}`;
const perfil = mkdtempSync(path.join(os.tmpdir(), 'previa-'));
mkdirSync(path.dirname(saida), { recursive: true });
rmSync(saida, { force: true });
const nav = spawn(CHROME, ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--enable-logging=stderr', '--user-data-dir=' + perfil,
  '--window-size=1500,1080', '--virtual-time-budget=15000', '--screenshot=' + saida, url]);
let log = ''; nav.stderr.on('data', (d) => { log += d; });
const limite = setTimeout(() => nav.kill(), 60000);
await new Promise((r) => nav.on('close', r));
clearTimeout(limite); servidor.close();
try { rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* pasta temporária ainda presa: o sistema limpa */ }
const erros = log.split('\n').filter((l) => /CONSOLE.*(Error|erro)|Uncaught/i.test(l));
if (erros.length || !existsSync(saida)) { console.error(erros.join('\n') || log); process.exit(1); }
console.log(path.relative(RAIZ, saida));

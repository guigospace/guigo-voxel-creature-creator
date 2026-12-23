// previa-quadruped.mjs — prévias do quadrúpede: todas as predefinições (frente e 3/4) e, por animação, uma tira (PNG) e um GIF.
//
//   node ferramentas/previa-quadruped.mjs presets                       → previas/quadruped/presets.png
//   node ferramentas/previa-quadruped.mjs clipes dog,horse [Walk,Run]   → previas/quadruped/<predef>-<clipe>.png e .gif
//   node ferramentas/previa-quadruped.mjs par cat wolf                 → previas/quadruped/cat-x-wolf.png
//   node ferramentas/previa-quadruped.mjs um dog Walk [giro]            → um clipe só, em previas/quadruped/
//
// Usa o chrome-headless-shell já instalado (variável CHROME_HEADLESS para outro caminho), um servidor local próprio e o
// PIL do Python para cortar a folha de quadros e montar o GIF.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAIDA = path.join(RAIZ, 'previas/quadruped');
const CHROME = process.env.CHROME_HEADLESS || path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-win64/chrome-headless-shell.exe');
if (!existsSync(CHROME)) { console.error('navegador não encontrado: ' + CHROME); process.exit(1); }
const TIPOS = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.json': 'application/json' };
const servidor = createServer((req, res) => {
  const arquivo = path.join(RAIZ, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!arquivo.startsWith(RAIZ + path.sep) || !existsSync(arquivo) || !statSync(arquivo).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TIPOS[path.extname(arquivo)] || 'application/octet-stream' }).end(readFileSync(arquivo));
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${servidor.address().port}/ferramentas/previa-quadruped.html`;
mkdirSync(SAIDA, { recursive: true });

/** Tira uma foto da página com os parâmetros dados, no tamanho de janela dado. */
async function foto(params, arquivo, largura, altura) {
  const perfil = mkdtempSync(path.join(os.tmpdir(), 'previa-q-'));
  rmSync(arquivo, { force: true });
  const nav = spawn(CHROME, ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--enable-logging=stderr', '--user-data-dir=' + perfil,
    `--window-size=${largura},${altura}`, '--virtual-time-budget=20000', '--screenshot=' + arquivo, `${base}?${new URLSearchParams(params)}`]);
  let log = ''; nav.stderr.on('data', (d) => { log += d; });
  const limite = setTimeout(() => nav.kill(), 90000);
  await new Promise((r) => nav.on('close', r));
  clearTimeout(limite);
  try { rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* o sistema limpa */ }
  const erros = log.split('\n').filter((l) => /CONSOLE.*(Error|erro)|Uncaught/i.test(l));
  if (erros.length || !existsSync(arquivo)) throw new Error(erros.join('\n') || log.slice(-800));
}

async function clipe(preset, nome, giro = 55) {
  const tira = path.join(SAIDA, `${preset}-${nome}.png`), folha = path.join(os.tmpdir(), `folha-${preset}-${nome}.png`);
  await foto({ modo: 'folha', preset, clipe: nome, quadros: 8, colunas: 4, giro }, tira, 1600, 760);
  const N = 24, C = 6;
  await foto({ modo: 'folha', preset, clipe: nome, quadros: N, colunas: C, giro, rotulos: 0 }, folha, 1920, 1200);
  const py = `
import sys
from PIL import Image
folha, gif, n, c = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
im = Image.open(folha).convert('RGB'); rows = (n + c - 1) // c
w, h = im.width // c, im.height // rows
quadros = [im.crop((i % c * w, i // c * h, i % c * w + w - 2, i // c * h + h - 2)) for i in range(n)]
dur = int(sys.argv[5])
quadros[0].save(gif, save_all=True, append_images=quadros[1:], duration=dur, loop=0, optimize=True)
`;
  const r = spawnSync('python', ['-c', py, folha, path.join(SAIDA, `${preset}-${nome}.gif`), String(N), String(C), String(Math.round(1000 / 20))], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr);
  rmSync(folha, { force: true });
  console.log(`${preset}-${nome}`);
}

try {
  const [, , cmd, a, b, c] = process.argv;
  if (cmd === 'presets') { await foto({ modo: 'presets' }, path.join(SAIDA, 'presets.png'), 3360, 1120); console.log('presets.png'); }
  else if (cmd === 'par') { await foto({ modo: 'par', a, b }, path.join(SAIDA, `${a}-x-${b}.png`), 2400, 1100); console.log(`${a}-x-${b}.png`); }
  else if (cmd === 'um') await clipe(a, b, c ? Number(c) : 55);
  else if (cmd === 'clipes') {
    const lista = (b || 'Idle,Walk,Run,Attack,Hit,Death,Jump,Sit').split(',');
    for (const p of a.split(',')) for (const n of lista) await clipe(p, n);
  } else console.error('uso: presets | um <predef> <clipe> [giro] | clipes <predefs> [clipes]');
} finally { servidor.close(); }

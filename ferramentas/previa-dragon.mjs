// previa-dragon.mjs — prévias do dragão em previas/dragon/: todos os presets e uma tira (PNG) + GIF por animação.
//
//   node ferramentas/previa-dragon.mjs                      → tudo
//   node ferramentas/previa-dragon.mjs presets fire:Walk    → só estas (presets, ou preset:Clipe)
//
// Usa o chrome-headless-shell já instalado (variável CHROME_HEADLESS para outro caminho) e o ffmpeg do PATH (GIF).
import { execFile, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createCreature } from '../src/index.js';
import { DRAGON_PRESETS } from '../src/types/dragon.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PASTA = path.join(RAIZ, 'previas/dragon');
const CHROME = process.env.CHROME_HEADLESS || path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-win64/chrome-headless-shell.exe');
if (!existsSync(CHROME)) { console.error('navegador não encontrado: ' + CHROME); process.exit(1); }
const pedidos = process.argv.length > 2 ? process.argv.slice(2)
  : ['presets', ...['Idle', 'Walk', 'Run', 'Fly', 'Attack', 'TailAttack', 'Breath', 'Hit', 'Death'].map((c) => 'fire:' + c), 'wyvern:Walk', 'wyvern:Fly'];

const TIPOS = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.json': 'application/json' };
const servidor = createServer((req, res) => {
  const arquivo = path.join(RAIZ, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!arquivo.startsWith(RAIZ + path.sep) || !existsSync(arquivo) || !statSync(arquivo).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TIPOS[path.extname(arquivo)] || 'application/octet-stream' }).end(readFileSync(arquivo));
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
mkdirSync(PASTA, { recursive: true });

async function foto(saida, largura, altura, params) {
  const perfil = mkdtempSync(path.join(os.tmpdir(), 'previa-'));
  rmSync(saida, { force: true });
  const nav = spawn(CHROME, ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--enable-logging=stderr', '--user-data-dir=' + perfil,
    `--window-size=${largura},${altura}`, '--virtual-time-budget=20000', '--screenshot=' + saida, `http://127.0.0.1:${servidor.address().port}/ferramentas/previa-dragon.html?${new URLSearchParams(params)}`]);
  let log = ''; nav.stderr.on('data', (d) => { log += d; });
  const limite = setTimeout(() => nav.kill(), 60000);
  await new Promise((r) => nav.on('close', r));
  clearTimeout(limite);
  try { rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* pasta temporária ainda presa: o sistema limpa */ }
  const erros = log.split('\n').filter((l) => /CONSOLE.*(Error|erro)|Uncaught/i.test(l));
  if (erros.length || !existsSync(saida)) throw new Error(erros.join('\n') || log);
}
async function previa(pedido) {
  const [preset, clipe] = pedido.split(':');
  if (!clipe) { await foto(path.join(PASTA, 'presets.png'), 1800, 1000, { modo: 'presets' }); console.log('presets.png'); return; }
  const cfg = DRAGON_PRESETS[preset], base = path.join(PASTA, `${preset}_${clipe}`), comum = { cfg: JSON.stringify(cfg), clipe, giro: clipe === 'TailAttack' ? 128 : clipe === 'Fly' ? 48 : 62 };
  await foto(base + '.png', 1760, 760, { ...comum, quadros: 8, colunas: 4, rotulos: 1 });
  const { duration } = createCreature('dragon', cfg, { cache: true }).clips[clipe], fps = 20, cols = 6, n = Math.max(6, Math.round(duration * fps)), lin = Math.ceil(n / cols), folha = base + '_folha.png';
  await foto(folha, cols * 420, lin * 300, { ...comum, quadros: n, colunas: cols });
  await promisify(execFile)('ffmpeg', ['-y', '-loglevel', 'error', '-i', folha, '-vf', `untile=${cols}x${lin},trim=end_frame=${n},setpts=N/${n / duration}/TB,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none`, '-r', String(n / duration), base + '.gif']);
  rmSync(folha);
  console.log(`${preset}_${clipe}: png e gif`);
}
let falhou = false;
const fila = [...pedidos];
await Promise.all([0, 1, 2].map(async () => { while (fila.length) { const p = fila.shift(); try { await previa(p); } catch (e) { falhou = true; console.error(p + ': ' + e.message); } } }));
servidor.close();
if (falhou) process.exit(1);

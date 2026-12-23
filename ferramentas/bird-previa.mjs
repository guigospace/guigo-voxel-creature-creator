// bird-previa.mjs — prévias das aves em PNG (e GIF), com o chrome-headless-shell já instalado.
//
//   node ferramentas/bird-previa.mjs presets  [--ids hen,eagle] [--saida previas/bird/presets.png]
//   node ferramentas/bird-previa.mjs tira     --preset eagle --clipe Fly --n 8 [--giro 62] [--saida previas/bird/aguia-fly.png]
//   node ferramentas/bird-previa.mjs gif      --preset eagle --clipe Fly --n 24 [--giro 62] [--saida previas/bird/aguia-fly.gif]
//
// `tira` põe os quadros lado a lado; `gif` renderiza os quadros numa grade e o ffmpeg monta o GIF em laço.
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_HEADLESS || path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-win64/chrome-headless-shell.exe');
const modo = process.argv[2];
const args = {};
for (let i = 3; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
if (!['presets', 'tira', 'gif'].includes(modo)) { console.error('modo: presets | tira | gif'); process.exit(1); }
if (!existsSync(CHROME)) { console.error('navegador não encontrado: ' + CHROME); process.exit(1); }
const saida = path.resolve(RAIZ, args.saida || `previas/bird/${modo}.${modo === 'gif' ? 'gif' : 'png'}`);

const TIPOS = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.json': 'application/json' };
const servidor = createServer((req, res) => {
  const arquivo = path.join(RAIZ, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!arquivo.startsWith(RAIZ + path.sep) || !existsSync(arquivo) || !statSync(arquivo).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TIPOS[path.extname(arquivo)] || 'application/octet-stream' }).end(readFileSync(arquivo));
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));

const n = Number(args.n || (modo === 'gif' ? 24 : 8)), colunas = modo === 'gif' ? Number(args.colunas || 6) : n;
const cel = modo === 'gif' ? [Number(args.larg || 360), Number(args.alt || 300)] : [Number(args.larg || 250), Number(args.alt || 260)];
const linhas = Math.ceil(n / colunas);
const nPresets = args.ids ? args.ids.split(',').length : 6;
const tamanho = modo === 'presets' ? [Math.min(2, nPresets) * 760, Math.ceil(nPresets / 2) * 460] : [cel[0] * colunas, cel[1] * linhas];
const params = new URLSearchParams({ modo: modo === 'presets' ? 'presets' : 'quadros', n, colunas });
for (const k of ['preset', 'cfg', 'clipe', 'giro', 'ids', 'semrotulo', 'de', 'ate']) if (args[k]) params.set(k, args[k]);
if (modo === 'gif') params.set('semrotulo', '1');
const url = `http://127.0.0.1:${servidor.address().port}/ferramentas/bird-previa.html?${params}`;

const perfil = mkdtempSync(path.join(os.tmpdir(), 'bird-previa-'));
mkdirSync(path.dirname(saida), { recursive: true });
const bruto = modo === 'gif' ? path.join(perfil, 'grade.png') : saida;
rmSync(saida, { force: true });
const nav = spawn(CHROME, ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--enable-logging=stderr', '--user-data-dir=' + perfil,
  `--window-size=${tamanho[0]},${tamanho[1]}`, '--virtual-time-budget=20000', '--screenshot=' + bruto, url]);
let log = ''; nav.stderr.on('data', (d) => { log += d; });
const limite = setTimeout(() => nav.kill(), 90000);
await new Promise((r) => nav.on('close', r));
clearTimeout(limite); servidor.close();
const erros = log.split('\n').filter((l) => /CONSOLE.*(Error|erro)|Uncaught/i.test(l));
if (erros.length || !existsSync(bruto)) { console.error(erros.join('\n') || log.slice(-2000)); process.exit(1); }

if (modo === 'gif') {
  // fatia a grade em quadros e deixa o ffmpeg montar o GIF
  const quadros = path.join(perfil, 'q'); mkdirSync(quadros);
  const fps = Number(args.fps || 15);
  for (let i = 0; i < n; i++) {
    const x = (i % colunas) * cel[0], y = Math.floor(i / colunas) * cel[1];
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', bruto, '-vf', `crop=${cel[0]}:${cel[1]}:${x}:${y}`, path.join(quadros, `f${String(i).padStart(3, '0')}.png`)]);
  }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(fps), '-i', path.join(quadros, 'f%03d.png'),
    '-vf', 'split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none', '-loop', '0', saida]);
}
try { rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* pasta temporária ainda presa */ }
console.log(path.relative(RAIZ, saida));

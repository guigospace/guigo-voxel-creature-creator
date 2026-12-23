// previa-serpente.mjs — prévias da serpente: todos os presets (frente e 3/4), e uma tira + GIF por animação.
//
//   node ferramentas/previa-serpente.mjs presets                         → previas/serpent/presets.png
//   node ferramentas/previa-serpente.mjs clipes [preset] [Clipe,Clipe]   → previas/serpent/<preset>-<Clipe>.png e .gif
//   node ferramentas/previa-serpente.mjs tira '<cfg JSON>' Clipe saida.png [quadros] [az] [el]   (avulsa, para avaliar)
//
// Usa o chrome-headless-shell (CHROME_HEADLESS muda o caminho), um servidor local próprio e o Python com Pillow para cortar
// os quadros e montar o GIF.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_HEADLESS || path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-win64/chrome-headless-shell.exe');
const { SERPENT_PRESETS } = await import('../src/types/serpent.js');
const [modo, ...resto] = process.argv.slice(2);

const TIPOS = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.json': 'application/json' };
const servidor = createServer((req, res) => {
  const arquivo = path.join(RAIZ, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!arquivo.startsWith(RAIZ + path.sep) || !existsSync(arquivo) || !statSync(arquivo).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TIPOS[path.extname(arquivo)] || 'application/octet-stream' }).end(readFileSync(arquivo));
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));

/** Renderiza a grade de quadros `p` num PNG. */
async function grade(p, saida) {
  const url = `http://127.0.0.1:${servidor.address().port}/ferramentas/previa-serpente.html?p=${encodeURIComponent(JSON.stringify(p))}`;
  const perfil = mkdtempSync(path.join(os.tmpdir(), 'serpente-'));
  mkdirSync(path.dirname(saida), { recursive: true });
  rmSync(saida, { force: true });
  const h = Math.ceil(p.tiles.length / p.cols) * p.th;
  const nav = spawn(CHROME, ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--enable-logging=stderr', '--user-data-dir=' + perfil,
    `--window-size=${p.cols * p.tw},${h}`, '--virtual-time-budget=20000', '--screenshot=' + saida, url]);
  let log = ''; nav.stderr.on('data', (d) => { log += d; });
  const limite = setTimeout(() => nav.kill(), 90000);
  await new Promise((r) => nav.on('close', r));
  clearTimeout(limite);
  try { rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* o sistema limpa */ }
  const erros = log.split('\n').filter((l) => /CONSOLE.*(Error|erro)|Uncaught/i.test(l));
  if (erros.length || !existsSync(saida)) throw new Error(erros.join('\n') || log.slice(-500));
}

const py = (codigo, ...args) => {
  const r = spawnSync('python', ['-c', codigo, ...args], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr);
};
/** Corta a grade em `n` quadros e monta a tira (PNG, `cols` por linha) e o GIF. */
const CORTA = `
import sys
from PIL import Image
grade, n, cols, tw, th, gif, ms = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5]), sys.argv[6], int(sys.argv[7])
im = Image.open(grade).convert('RGB')
quadros = [im.crop(((i % cols) * tw, (i // cols) * th, (i % cols + 1) * tw, (i // cols + 1) * th)) for i in range(n)]
if gif != '-':
    pal = quadros[0].quantize(128)
    q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in quadros]
    q[0].save(gif, save_all=True, append_images=q[1:], duration=ms, loop=0, disposal=1)
`;

try {
  mkdirSync(path.join(RAIZ, 'previas/serpent'), { recursive: true });
  if (modo === 'presets') {
    const ids = Object.keys(SERPENT_PRESETS), tiles = [];
    for (const id of ids) {
      tiles.push({ cfg: SERPENT_PRESETS[id], clip: 'Idle', t: 0.4, fit: 'pose', az: 0, el: 12, zoom: 0.95, label: SERPENT_PRESETS[id].name + ' (frente)' });
      tiles.push({ cfg: SERPENT_PRESETS[id], clip: 'Idle', t: 0.4, fit: 'pose', az: 52, el: 18, zoom: 0.95, label: SERPENT_PRESETS[id].name + ' (3/4)' });
    }
    await grade({ cols: 4, tw: 480, th: 400, tiles }, path.join(RAIZ, 'previas/serpent/presets.png'));
    console.log('previas/serpent/presets.png');
  } else if (modo === 'clipes') {
    const id = resto[0] || 'cobra', nomes = (resto[1] || 'Idle,Walk,Run,Attack,Coil,Hit,Death').split(',');
    const tmp = path.join(os.tmpdir(), 'serpente-grade.png');
    for (const nome of nomes) {
      const dur = { Idle: 3, Walk: 1.6, Run: 0.8, Attack: 1.7, Coil: 3, Hit: 0.7, Death: 2.2 }[nome];
      const nq = 24, tiles = Array.from({ length: nq }, (_, i) => ({ cfg: SERPENT_PRESETS[id], clip: nome, t: i / nq * dur, fit: 'clip', az: 40, el: 18, zoom: 0.92 }));
      await grade({ cols: 6, tw: 360, th: 300, tiles }, tmp);
      const saida = path.join(RAIZ, `previas/serpent/${id}-${nome}`);
      py(CORTA, tmp, String(nq), '6', '360', '300', saida + '.gif', String(Math.round(dur / nq * 1000)));
      // tira: 8 quadros espaçados, em duas linhas
      const sel = Array.from({ length: 8 }, (_, i) => ({ cfg: SERPENT_PRESETS[id], clip: nome, t: i / 8 * dur, fit: 'clip', az: 40, el: 18, zoom: 0.92, label: `${nome} ${(i / 8 * dur).toFixed(2)} s` }));
      await grade({ cols: 4, tw: 440, th: 330, tiles: sel }, saida + '.png');
      console.log(`previas/serpent/${id}-${nome}.png/.gif`);
    }
  } else if (modo === 'tira') {
    const [cfgJson, clip, saida, nq = '8', az = '40', el = '18'] = resto, cfg = JSON.parse(cfgJson), c0 = SERPENT_PRESETS[cfg.preset] || {};
    delete cfg.preset;
    const dur = { Idle: 3, Walk: 1.6, Run: 0.8, Attack: 1.7, Coil: 3, Hit: 0.7, Death: 2.2 }[clip] || 1;
    const n = Number(nq), tiles = Array.from({ length: n }, (_, i) => ({ cfg: { ...c0, ...cfg }, clip, t: i / n * dur, fit: 'clip', az: Number(az), el: Number(el), zoom: 0.92, label: `${clip} ${(i / n * dur).toFixed(2)} s` }));
    await grade({ cols: Math.min(4, n), tw: 440, th: 330, tiles }, path.resolve(RAIZ, saida));
    console.log(saida);
  } else console.error('modos: presets | clipes [preset] [Clipes] | tira <cfg> <clipe> <saida> [quadros] [az] [el]');
} finally { servidor.close(); }

// previa-octopus.mjs — prévias do polvo: todos os presets (frente e 3/4), e uma tira + GIF de cada animação.
//
//   node ferramentas/previa-octopus.mjs presets                         → previas/octopus/presets.png
//   node ferramentas/previa-octopus.mjs clipes [Idle,Walk,…] [--cfg '{"tentacles":6}'] [--saida previas/octopus]
//        → <Clipe>.png (tira de quadros) e <Clipe>.gif (3/4 e lado, em tempo real; precisa de Python com Pillow)
//
// Usa o chrome-headless-shell já instalado (variável CHROME_HEADLESS para outro caminho) e um servidor local próprio.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCreature } from '../src/index.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_HEADLESS || path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-win64/chrome-headless-shell.exe');
const [, , modo = 'presets', ...resto] = process.argv;
const flags = {}, posicionais = [];
for (let i = 0; i < resto.length; i++) { if (resto[i].startsWith('--')) flags[resto[i].slice(2)] = resto[++i]; else posicionais.push(resto[i]); }
const saidaDir = path.resolve(RAIZ, flags.saida || 'previas/octopus');
const cfg = flags.cfg || '{}';
if (!existsSync(CHROME)) { console.error('navegador não encontrado: ' + CHROME); process.exit(1); }
mkdirSync(saidaDir, { recursive: true });

const TIPOS = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.json': 'application/json' };
const servidor = createServer((req, res) => {
  const arquivo = path.join(RAIZ, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!arquivo.startsWith(RAIZ + path.sep) || !existsSync(arquivo) || !statSync(arquivo).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TIPOS[path.extname(arquivo)] || 'application/octet-stream' }).end(readFileSync(arquivo));
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
const porta = servidor.address().port;

/** Tira uma foto da página com os parâmetros dados. */
async function foto(params, largura, altura, saida) {
  const url = `http://127.0.0.1:${porta}/ferramentas/previa-octopus.html?${new URLSearchParams(params)}`;
  const perfil = mkdtempSync(path.join(os.tmpdir(), 'polvo-'));
  rmSync(saida, { force: true });
  const nav = spawn(CHROME, ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--enable-logging=stderr', '--user-data-dir=' + perfil,
    `--window-size=${largura},${altura}`, '--virtual-time-budget=20000', '--screenshot=' + saida, url]);
  let log = ''; nav.stderr.on('data', (d) => { log += d; });
  const limite = setTimeout(() => nav.kill(), 90000);
  await new Promise((r) => nav.on('close', r));
  clearTimeout(limite);
  try { rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* o sistema limpa */ }
  const erros = log.split('\n').filter((l) => /CONSOLE.*(Error|erro)|Uncaught/i.test(l));
  if (erros.length || !existsSync(saida)) throw new Error(erros.join('\n') || log);
  return saida;
}

try {
  if (modo === 'presets') console.log(path.relative(RAIZ, await foto({ modo: 'presets' }, 1800, 760, path.join(saidaDir, 'presets.png'))));
  else if (modo === 'foto') {   // uma imagem de um clipe parado num instante: --clipe Idle --t 0 --giro 20 --w 600 --h 600 --saida x.png
    const w = Number(flags.w || 600), h = Number(flags.h || 600);
    console.log(path.relative(RAIZ, await foto({ modo: 'quadros', cfg, clipe: flags.clipe || 'Idle', n: 1, cols: 1, h, giro: flags.giro || 20, rotulos: flags.rotulos || 0, t: flags.t || 0, elev: flags.elev || 0.4 }, w, h, path.resolve(RAIZ, flags.out || 'tmp_ignore/foto.png'))));
  } else {
    const clipes = posicionais[0] ? posicionais[0].split(',') : ['Idle', 'Walk', 'Run', 'Swim', 'Attack', 'Grab', 'Hit', 'Death'];
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'polvo-gif-'));
    for (const clipe of clipes) {
      const n = { Idle: 12, Walk: 12, Run: 12, Swim: 12, Attack: 12, Grab: 12, Hit: 12, Death: 12 }[clipe] || 12;
      await foto({ modo: 'quadros', cfg, clipe, n, cols: 6, h: 300, giro: 38 }, 1800, 600, path.join(saidaDir, clipe + '.png'));
      // GIF: 3/4 e lado, em tempo real (30 quadros/s de duração do clipe), células de 360×360 em tiras de um quadro por coluna
      const nq = Number(flags.quadros || 30);
      const partes = [];
      for (const [nome, giro] of [['a', 38], ['b', 90]]) {
        const arq = path.join(tmp, `${clipe}_${nome}.png`);
        await foto({ modo: 'quadros', cfg, clipe, n: nq, cols: 6, h: 300, giro, rotulos: 0, cor: '#2b2e38' }, 1800, 300 * Math.ceil(nq / 6), arq);
        partes.push(arq);
      }
      const py = path.join(tmp, 'gif.py');
      writeFileSync(py, `
import sys
from PIL import Image
a, b, saida, nq, dur = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), float(sys.argv[5])
A, B = Image.open(a).convert('RGB'), Image.open(b).convert('RGB')
cw = A.width // 6
quadros = []
for i in range(nq):
    box = ((i % 6) * cw, (i // 6) * 300, (i % 6) * cw + cw - 2, (i // 6) * 300 + 298)
    f = Image.new('RGB', ((cw - 2) * 2, 298))
    f.paste(A.crop(box), (0, 0)); f.paste(B.crop(box), (cw - 2, 0))
    quadros.append(f.resize((f.width * 2 // 3, f.height * 2 // 3), Image.LANCZOS))
quadros[0].save(saida, save_all=True, append_images=quadros[1:] + ([quadros[-1]] * 6 if '--pausa' in sys.argv else []), duration=int(dur * 1000 / nq), loop=0, optimize=True)
`);
      const loop = !/^(Attack|Grab|Hit|Death)$/.test(clipe);
      const r = spawnSync('python3', [py, partes[0], partes[1], path.join(saidaDir, clipe + '.gif'), String(nq), String(createCreature('octopus', JSON.parse(cfg)).clips[clipe].duration), ...(loop ? [] : ['--pausa'])], { stdio: 'inherit' });
      if (r.status !== 0) throw new Error('falha ao gerar o GIF de ' + clipe);
      console.log(clipe + '.png, ' + clipe + '.gif');
    }
    rmSync(tmp, { recursive: true, force: true });
  }
} finally { servidor.close(); }

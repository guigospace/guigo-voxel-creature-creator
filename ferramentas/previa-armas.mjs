// previa-armas.mjs — prévias das criaturas armadas em previas/armas/: uma tira (PNG) e um GIF por ataque, e todas em repouso.
//
//   node ferramentas/previa-armas.mjs                                → tudo
//   node ferramentas/previa-armas.mjs cachorro repouso               → só estas
//   node ferramentas/previa-armas.mjs --folha <saída.png> '<cenas JSON>' [colunas] [largura] [altura]   → folha avulsa
//
// Usa o chrome-headless-shell já instalado (variável CHROME_HEADLESS para outro caminho) e o ffmpeg do PATH (GIF).
import { execFile, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import * as C from '../src/index.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PASTA = path.join(RAIZ, 'previas/armas');
const CHROME = process.env.CHROME_HEADLESS || path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-win64/chrome-headless-shell.exe');
if (!existsSync(CHROME)) { console.error('navegador não encontrado: ' + CHROME); process.exit(1); }
const PRESETS = { quadruped: C.QUADRUPED_PRESETS, dragon: C.DRAGON_PRESETS, serpent: C.SERPENT_PRESETS, octopus: C.OCTOPUS_PRESETS, bird: C.BIRD_PRESETS };
/** Os ataques das prévias. */
const ATAQUES = {
  cachorro: { tipo: 'quadruped', preset: 'dog', armas: { boca: 'sword1H' }, clipe: 'Attack', giro: -28, alto: 0.45 },
  dragao: { tipo: 'dragon', preset: 'fire', armas: { cauda: 'axe2H' }, clipe: 'TailAttack', giro: 128, alto: 0.45 },
  polvo: { tipo: 'octopus', preset: 'common', armas: { tentaculo1: 'sword1H', tentaculo2: 'dagger', tentaculo7: 'axe2H', tentaculo8: 'sword1H' }, clipe: 'Attack', giro: 50, alto: 0.35 },
  aguia: { tipo: 'bird', preset: 'eagle', armas: { garraD: 'dagger', garraE: 'dagger' }, clipe: 'ClawAttack', giro: 62, alto: 0.25 },
  serpente: { tipo: 'serpent', preset: 'cobra', armas: { cauda: 'dagger' }, clipe: 'TailAttack', giro: 40, alto: 0.6 },
};
const REPOUSO = [
  { ...ATAQUES.cachorro, rotulo: 'Cachorro: espada na boca', giro: -35, alto: 0.3 }, { ...ATAQUES.dragao, rotulo: 'Dragão: machado na cauda', giro: 115 },
  { ...ATAQUES.polvo, rotulo: 'Polvo: quatro armas', giro: 25 }, { ...ATAQUES.aguia, rotulo: 'Águia: adagas nas garras', giro: 40 },
  { ...ATAQUES.serpente, rotulo: 'Naja: adaga na cauda', giro: 140 }, { tipo: 'quadruped', preset: 'horse', armas: { costas: 'sword2H' }, rotulo: 'Cavalo: espada longa guardada nas costas', giro: 120, alto: 0.6 },
].map((s) => ({ ...s, clipe: 'Idle', t: 0, justo: true }));

const TIPOS = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.json': 'application/json' };
const servidor = createServer((req, res) => {
  const arquivo = path.join(RAIZ, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!arquivo.startsWith(RAIZ + path.sep) || !existsSync(arquivo) || !statSync(arquivo).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TIPOS[path.extname(arquivo)] || 'application/octet-stream' }).end(readFileSync(arquivo));
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));

async function foto(saida, largura, altura, params) {
  const perfil = mkdtempSync(path.join(os.tmpdir(), 'previa-'));
  rmSync(saida, { force: true });
  const nav = spawn(CHROME, ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--enable-logging=stderr', '--user-data-dir=' + perfil,
    `--window-size=${largura},${altura}`, '--virtual-time-budget=20000', '--screenshot=' + saida, `http://127.0.0.1:${servidor.address().port}/ferramentas/previa-armas.html?${new URLSearchParams(params)}`]);
  let log = ''; nav.stderr.on('data', (d) => { log += d; });
  const limite = setTimeout(() => nav.kill(), 60000);
  await new Promise((r) => nav.on('close', r));
  clearTimeout(limite);
  try { rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* pasta temporária ainda presa: o sistema limpa */ }
  const erros = log.split('\n').filter((l) => /CONSOLE.*(Error|erro)|Uncaught/i.test(l));
  if (erros.length || !existsSync(saida)) throw new Error(erros.join('\n') || log);
}
async function previa(nome) {
  if (nome === 'repouso') { await foto(path.join(PASTA, 'repouso.png'), 1800, 1000, { cenas: JSON.stringify(REPOUSO), colunas: 3, rotulos: 1 }); console.log('repouso.png'); return; }
  const s = ATAQUES[nome]; if (!s) throw new Error(`não existe (há: repouso, ${Object.keys(ATAQUES).join(', ')})`);
  const base = path.join(PASTA, `${nome}-${s.clipe}`), { duration, userData } = C.createCreature(s.tipo, { ...PRESETS[s.tipo][s.preset], weapons: s.armas }).clips[s.clipe];
  const cenas = (ts) => JSON.stringify(ts.map((t) => ({ ...s, t }))), imp = userData.impact / duration;
  await foto(base + '.png', 1760, 760, { cenas: cenas([0, imp * 0.6, imp * 0.82, imp * 0.92, imp, imp + (1 - imp) * 0.15, imp + (1 - imp) * 0.4, imp + (1 - imp) * 0.75]), colunas: 4, rotulos: 1 });
  const fps = 20, cols = 6, n = Math.round(duration * fps) + 6, lin = Math.ceil(n / cols), folha = base + '_folha.png';   // 6 quadros parados no fim
  await foto(folha, cols * 420, lin * 320, { cenas: cenas(Array.from({ length: n }, (_, i) => Math.min(1, i / fps / duration))), colunas: cols });
  await promisify(execFile)('ffmpeg', ['-y', '-loglevel', 'error', '-i', folha, '-vf', `untile=${cols}x${lin},trim=end_frame=${n},setpts=N/${fps}/TB,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none`, '-r', String(fps), base + '.gif']);
  rmSync(folha);
  console.log(`${nome}: png e gif`);
}
let falhou = false;
const args = process.argv.slice(2);
if (args[0] === '--folha') {
  const [, saida, cenas, colunas = '4', largura = '1760', altura = '900'] = args;
  try { await foto(path.resolve(saida), +largura, +altura, { cenas: existsSync(cenas) ? readFileSync(cenas, 'utf8') : cenas, colunas, rotulos: 1 }); } catch (e) { falhou = true; console.error(e.message); }
} else {
  mkdirSync(PASTA, { recursive: true });
  const fila = args.length ? args : [...Object.keys(ATAQUES), 'repouso'];
  await Promise.all([0, 1, 2].map(async () => { while (fila.length) { const p = fila.shift(); try { await previa(p); } catch (e) { falhou = true; console.error(p + ': ' + e.message); } } }));
}
servidor.close();
if (falhou) process.exit(1);

// rodar-tipos.mjs — roda todos os testes/tipos/*.mjs em processos paralelos (no máximo 4 ao mesmo tempo).
//
//   node testes/rodar-tipos.mjs [bird dragon …]     (sem argumentos: todos)
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PASTA = path.join(path.dirname(fileURLToPath(import.meta.url)), 'tipos'), MAX = 4;
const todos = readdirSync(PASTA).filter((f) => f.endsWith('.mjs')).sort();
const pedidos = process.argv.slice(2).map((a) => a.replace(/\.mjs$/, '') + '.mjs');
const fila = pedidos.length ? pedidos : todos;
const inicio = Date.now(), falhas = [];
function rodar(arq) {
  return new Promise((ok) => {
    const t0 = Date.now(); let saida = '';
    const p = spawn(process.execPath, [path.join(PASTA, arq)], { stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout.on('data', (d) => { saida += d; }); p.stderr.on('data', (d) => { saida += d; });
    p.on('close', (codigo) => {
      const ultima = saida.trim().split('\n').pop();
      console.log(`${codigo === 0 ? 'ok   ' : 'FALHOU'} ${arq} (${((Date.now() - t0) / 1000).toFixed(0)} s) ${codigo === 0 ? ultima : ''}`);
      if (codigo !== 0) { falhas.push(arq); console.log(saida.split('\n').map((l) => '    ' + l).join('\n')); }
      ok();
    });
  });
}
const livres = [...fila];
await Promise.all(Array.from({ length: Math.min(MAX, livres.length) }, async () => { while (livres.length) await rodar(livres.shift()); }));
console.log(`\n${fila.length - falhas.length}/${fila.length} arquivos ok em ${((Date.now() - inicio) / 1000).toFixed(0)} s`);
process.exit(falhas.length ? 1 : 0);

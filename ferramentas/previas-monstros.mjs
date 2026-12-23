// previas-monstros.mjs — prints da galeria de monstros.   node ferramentas/previas-monstros.mjs [pasta]
import { abrirNavegador } from './navegador.mjs';
const pasta = process.argv[2] || 'previas/monstros', nav = await abrirNavegador({ largura: 1600, altura: 900 }), pausa = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  await nav.abrir('exemplos/monstros.html'); await nav.esperar('window.galeria && galeria.monstros.length === 14', 60000); 
  for (const [clipe, u] of [['Idle', 0.2], ['Walk', 0.25], ['Attack', 0.56], ['Death', 1]]) { await nav.avaliar(`galeria.pose('${clipe}', ${u})`); await pausa(400); await nav.print(`${pasta}/${clipe}.png`); }
  // de perto: parado, andando, no golpe e morto
  if (process.argv.includes('--perto')) for (const n of await nav.avaliar('galeria.monstros.map((m) => m.nome)')) for (const [clipe, u] of [['Idle', 0.2], ['Walk', 0.25], ['Attack', 0.55], ['Death', 1]]) {
    await nav.avaliar(`galeria.pose('${clipe}', ${u}); galeria.monstros.forEach((m) => { m.pivo.visible = m.nome === '${n}'; }); galeria.focar(galeria.monstros.find((m) => m.nome === '${n}'))`); await pausa(150); await nav.print(`${pasta}/perto/${n}-${clipe}.png`);
  }
  if (nav.erros.length) { console.error(nav.erros.join('\n')); process.exitCode = 1; }
} finally { await nav.fechar(); }

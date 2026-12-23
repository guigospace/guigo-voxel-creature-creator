// previas-pagina.mjs — prints da página do criador (e da cena de exemplo) em previas/pagina/.
//
//   node ferramentas/previas-pagina.mjs
//
// Usa o chrome-headless-shell (ver navegador.mjs). Abre app/criaturas.html do disco, com dois tipos em janela larga e dois em
// janela estreita, e a cena de exemplo.
import { abrirNavegador } from './navegador.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const nav = await abrirNavegador({ largura: 1400, altura: 900 });
try {
  await nav.abrir('app/criaturas.html');
  await nav.esperar('window.criador && window.criador.criatura', 30000);
  await nav.esperar(`[...document.querySelectorAll('#tipos img, #predef img')].every((i) => i.src.startsWith('data:image/png'))`, 40000);
  const tipo = async (t, pre, anim, ms = 1400) => {
    await nav.avaliar(`document.querySelector('#tipos [data-tipo="${t}"]').click()`);
    if (pre) await nav.avaliar(`document.querySelector('#predef [data-pre="${pre}"]').click()`);
    if (anim) await nav.avaliar(`criador.tocar('${anim}')`);
    await nav.esperar(`[...document.querySelectorAll('#predef img')].every((i) => i.src.startsWith('data:image/png'))`, 40000);
    await pausa(ms);
  };
  await tipo('quadruped', 'horse', 'Run', 1200); await nav.print('previas/pagina/quadrupede.png');
  await tipo('dragon', 'ice', 'Attack', 700); await nav.avaliar(`document.getElementById('boneco').click()`); await pausa(1600);
  await nav.print('previas/pagina/dragao.png');
  await nav.avaliar(`document.getElementById('boneco').click()`);
  await tipo('octopus', 'common', 'Idle');
  await nav.avaliar(`(() => { for (const [e, id] of [['tentaculo1', 'sword1H'], ['tentaculo2', 'axe2H'], ['tentaculo8', 'shield']]) { const s = document.querySelector('#armas [data-encaixe="' + e + '"] select'); s.value = id; s.dispatchEvent(new Event('change')); } document.getElementById('secaoArmas').open = true; document.getElementById('secaoArmas').scrollIntoView({ block: 'center' }); })()`);
  await pausa(900); await nav.print('previas/pagina/armas.png');
  await nav.tamanho(390, 844, 2);
  await tipo('bird', 'eagle', 'Fly'); await nav.print('previas/pagina/estreita-ave.png');
  await nav.avaliar(`document.getElementById('painel').scrollTop = 520`); await pausa(300);
  await nav.print('previas/pagina/estreita-controles.png');
  await nav.abrir('exemplos/cena-criaturas.html');
  await nav.esperar('window.cena && window.cena.bando.length', 40000); await pausa(2500);
  await nav.print('previas/pagina/cena.png');
  if (nav.erros.length) { console.error(nav.erros.join('\n')); process.exitCode = 1; }
} finally { await nav.fechar(); }
console.log('previas/pagina/*.png');

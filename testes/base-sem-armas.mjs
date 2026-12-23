// base-sem-armas.mjs — impressão (hash de nós, malhas e clipes) de cada predefinição sem arma, como era antes das armas
// (commit 40568e7). `node testes/base-sem-armas.mjs --gravar` refaz a lista: só quando a criatura SEM arma mudar de propósito.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createCreature, BIRD_PRESETS, DRAGON_PRESETS, OCTOPUS_PRESETS, QUADRUPED_PRESETS, SERPENT_PRESETS } from '../src/index.js';
import { impressao } from './comum.mjs';

const ARQUIVO = fileURLToPath(new URL('./base-sem-armas.json', import.meta.url));
const PRESETS = { quadruped: QUADRUPED_PRESETS, dragon: DRAGON_PRESETS, serpent: SERPENT_PRESETS, octopus: OCTOPUS_PRESETS, bird: BIRD_PRESETS };
export const lerBase = () => JSON.parse(readFileSync(ARQUIVO, 'utf8'));
/** { 'tipo/predefinição': hash } das criaturas de agora. */
export const impressoes = () => Object.fromEntries(Object.entries(PRESETS).flatMap(([tipo, lista]) => Object.entries(lista).map(([id, cfg]) => {
  const c = createCreature(tipo, cfg), h = impressao(c); c.dispose();
  return [`${tipo}/${id}`, h];
})));
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === '--gravar') { writeFileSync(ARQUIVO, JSON.stringify(impressoes(), null, 2) + '\n'); console.log('gravado'); }

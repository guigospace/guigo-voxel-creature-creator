// colisao-armas.mjs — mede as armas em todos os clipes contra a cabeça, o tronco e o chão, com a margem (até 1 voxel, em
// quadros isolados). Importado por testes/armas.mjs; sozinho, lista tudo o que sai da margem:
//
//   node testes/colisao-armas.mjs [tipo] [--tudo]
import { validateAnimation } from 'guigo-voxel-rig';
import * as C from '../src/index.js';

const PRESETS = { quadruped: C.QUADRUPED_PRESETS, dragon: C.DRAGON_PRESETS, serpent: C.SERPENT_PRESETS, octopus: C.OCTOPUS_PRESETS, bird: C.BIRD_PRESETS };
/** Armas medidas em cada tipo de encaixe. */
export const ARMAS = { mouth: ['sword1H', 'axe2H', 'dagger'], tail: ['sword1H', 'axe2H'], tentacle: ['sword1H', 'dagger'], claw: ['dagger'], back: ['sword1H'] };

/** Mede um tipo; devolve [{ caso, clipe, par, voxels, tempo, ok }]. */
export function medir(tipo, { fps = 30 } = {}) {
  const out = [];
  for (const [preset, cfg] of Object.entries(PRESETS[tipo])) {
    const base = C.createCreature(tipo, cfg), tipos = Map.groupBy(base.sockets, (s) => s.type);
    base.dispose();
    for (const [encaixe, lista] of tipos) for (const id of ARMAS[encaixe]) {
      const usados = encaixe === 'tentacle' ? [...lista.slice(0, 2), ...lista.slice(-2)] : lista;
      const c = C.createCreature(tipo, { ...cfg, weapons: Object.fromEntries(usados.map((s) => [s.name, id])) });
      const regras = { groups: c.collision.groups, pairs: c.collision.pairs.filter((p) => p.weapon) };
      for (const clip of Object.values(c.clips)) {
        const { weapons } = validateAnimation(c, clip, { rules: /** @type {any} */ (regras), fps });
        for (const [par, w] of Object.entries(weapons)) out.push({ caso: `${preset}/${encaixe}/${id}`, clipe: clip.name, par, voxels: w.depth / 0.025, quando: w.time, contato: w.longest, ok: w.ok });
      }
      c.dispose();
    }
  }
  return out;
}
if (process.argv[1] && process.argv[1].endsWith('colisao-armas.mjs')) {
  const tipos = PRESETS[process.argv[2]] ? [process.argv[2]] : Object.keys(PRESETS);
  for (const tipo of tipos) {
    const r = medir(tipo), fora = r.filter((x) => !x.ok);
    console.log(`${tipo}: ${r.length} medidas, ${fora.length} fora da margem`);
    for (const x of fora) console.log(`  ${x.caso} ${x.clipe} ${x.par}: ${x.voxels.toFixed(2)} vx em ${x.quando.toFixed(2)} s, contato ${x.contato.toFixed(2)} s`);
  }
}

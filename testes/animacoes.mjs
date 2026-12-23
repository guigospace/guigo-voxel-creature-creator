// animacoes.mjs — confere os clipes de cada tipo de criatura: chão, colisão entre partes, laço fechado e faces
// coplanares em repouso, com configurações normais e extremas.
//
//   node testes/animacoes.mjs [tipo]
import assert from 'node:assert/strict';
import { findCoplanarFaces, lowestPoint, sweepClip, validateAnimation } from 'guigo-voxel-rig';
import { createCreature } from '../src/index.js';
import { fim, ok } from './comum.mjs';

/** Configurações conferidas de cada tipo (um tipo novo acrescenta as suas aqui). */
const CASOS = {
  quadruped: [{}, { build: 'slim', legs: 6, tail: 0, ears: false }, { build: 'heavy', legs: 24, neck: 6, tail: 10, body: 36 }, { legs: 7, body: 16 }, { build: 'slim', legs: 24, body: 16 }],
};
const PASSO = 1 / 20;

for (const [tipo, casos] of Object.entries(CASOS)) {
  if (process.argv[2] && process.argv[2] !== tipo) continue;
  console.log(tipo);
  for (const cfg of casos) {
    const c = createCreature(tipo, cfg), id = JSON.stringify(cfg);
    assert.deepEqual(findCoplanarFaces(c), [], id + ': faces coplanares');
    assert.ok(Math.abs(lowestPoint(c)) < 1e-6, id + ': deveria estar apoiada no chão');
    for (const clip of Object.values(c.clips)) {
      const r = validateAnimation(c, clip, { rules: c.collision, step: PASSO, groundTolerance: 0.005 });
      assert.ok(r.ok, `${id} ${clip.name}: ${JSON.stringify(r.problems.slice(0, 3))}`);
      if (clip.userData.loop) for (const t of clip.tracks) {   // o último quadro emenda no primeiro
        const k = t.getValueSize(), v = t.values;
        for (let i = 0; i < k; i++) assert.ok(Math.abs(v[i] - v[v.length - k + i]) < 1e-5, `${id} ${clip.name}: ${t.name} não fecha o laço`);
      }
      if (clip.name === 'Idle' || clip.name === 'Walk') sweepClip(c, clip, Array.from({ length: 20 }, (_, i) => i / 20 * clip.duration), (f) => {
        assert.ok(lowestPoint(c) < 0.0125, `${id} ${clip.name}: sem nenhum pé no chão (quadro ${f})`);
      });
    }
    ok(id);
  }
}
fim();

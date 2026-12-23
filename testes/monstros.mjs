// monstros.mjs — testes dos monstros de exemplo (exemplos/monstros.js): clipes, laços, chão, faces coplanares e GLB.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { findCoplanarFaces } from 'guigo-voxel-rig';
import { createCreature } from '../src/index.js';
import { MONSTERS } from '../exemplos/monstros.js';
import { fim, impressao, ok } from './comum.mjs';

globalThis.FileReader ??= /** @type {any} */ (class { readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); } });
const S = 0.025, LACO = new Set(['Idle', 'Walk', 'Run', 'Hide']), v = new THREE.Vector3(), falhas = [];
for (const [tipo, nome, cfg] of MONSTERS) {
  const avisos = [], c = createCreature(tipo, cfg, { warnings: avisos });
  assert.deepEqual(avisos, [], nome);
  assert.equal(impressao(createCreature(tipo, JSON.parse(JSON.stringify(c.config)))), impressao(c), nome + ': a config salva recria o mesmo');
  for (const f of findCoplanarFaces(c)) falhas.push(`${nome}: faces coplanares ${f.a.split('/').pop()} × ${f.b.split('/').pop()}`);
  for (const n of ['Idle', 'Walk', 'Attack', 'Hit', 'Death']) assert.ok(c.clips[n], `${nome}: falta ${n}`);
  const at = c.clips.Attack; assert.ok(at.userData.impact > 0 && at.userData.impact < at.duration, nome + ': impacto');
  const mixer = new THREE.AnimationMixer(c.group);
  let pior = 0, onde = '';
  for (const clip of Object.values(c.clips)) {
    assert.ok(clip.tracks.every((t) => t.values.every(Number.isFinite)), `${nome}.${clip.name}: valor inválido`);
    if (LACO.has(clip.name)) for (const t of clip.tracks) {
      const k = t.getValueSize(), a = t.values.slice(0, k), b = t.values.slice(-k), sg = k === 4 && a.reduce((q, x, i) => q + x * b[i], 0) < 0 ? -1 : 1;
      assert.ok(a.every((x, i) => Math.abs(x - sg * b[i]) < 1e-3), `${nome}.${clip.name}: ${t.name} não fecha o laço`);
    }
    mixer.stopAllAction(); const acao = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1); acao.clampWhenFinished = true; acao.reset().play();
    for (let i = 0; i <= 10; i++) {
      acao.paused = false; mixer.setTime(clip.duration * i / 10 * 0.9999); c.group.updateMatrixWorld(true);
      c.group.traverse((o) => { if (!o.isMesh || !o.visible) return; const p = o.geometry.getAttribute('position'); for (let j = 0; j < p.count; j++) { const y = v.fromBufferAttribute(p, j).applyMatrix4(o.matrixWorld).y / S; if (y < pior) { pior = y; onde = `${clip.name} ${i * 10}% ${o.name}`; } } });
    }
  }
  if (pior < -1.5) falhas.push(`${nome}: ${pior.toFixed(1)} voxels abaixo do chão (${onde})`);
  const glb = /** @type {ArrayBuffer} */ (await new GLTFExporter().parseAsync(createCreature(tipo, cfg, { bake: 0.04 }).group, { binary: true, animations: Object.values(c.clips) }));
  assert.ok(glb.byteLength > 1000);
  ok(`${nome}: ${Object.keys(c.clips).length} clipes; ponto mais baixo ${pior.toFixed(2)} voxel`);
}
assert.deepEqual(falhas, []);
fim();

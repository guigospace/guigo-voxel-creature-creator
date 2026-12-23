// octopus.mjs — testes do tipo `octopus`: presets e extremos montam, determinismo, sem faces coplanares em repouso, chão e
// colisão em todos os clipes (Swim fora do teste de chão), laços fechados, impacto do Attack, encaixes e ida e volta por GLB.
//
//   node testes/tipos/octopus.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { findCoplanarFaces, lowestPoint, loadClipsFromGLB, validateAnimation } from 'guigo-voxel-rig';
import { createCreature } from '../../src/index.js';
import { OCTOPUS_PRESETS } from '../../src/types/octopus.js';
import { fim, impressao, ok } from '../comum.mjs';

const CLIPES = ['Idle', 'Walk', 'Run', 'Swim', 'Attack', 'Grab', 'Hit', 'Death'];
const PRESETS = Object.entries(OCTOPUS_PRESETS).map(([id, { name, ...cfg }]) => [id, cfg]);
const EXTREMOS = [
  ['mínimo', { size: 5, tentacles: 4, segments: 3, thickness: 1 }],
  ['máximo', { size: 16, tentacles: 10, segments: 10, thickness: 4, mantle: 'pointed', fins: true, eyes: 'many', pattern: 'rings' }],
  ['4 curtos grossos', { tentacles: 4, segments: 3, thickness: 4, mantle: 'long', eyes: 'one', pattern: 'spots', beak: false }],
  ['10 finos longos', { tentacles: 10, segments: 10, thickness: 1, size: 5, mantle: 'pointed', fins: true }],
  ['7 tentáculos', { tentacles: 7, segments: 8, thickness: 3, size: 9, pattern: 'spots', eyes: 'many' }],
  ['5 tentáculos', { tentacles: 5, segments: 4, thickness: 2, size: 8, mantle: 'long', fins: true }],
];
const TODOS = [...PRESETS, ...EXTREMOS];
// node testes/tipos/octopus.mjs [nomes,separados,por,vírgula]: roda só esses casos nas verificações pesadas (para dividir em processos)
const ESCOLHA = process.argv[2] ? process.argv[2].split(',') : null;
const PESADOS = ESCOLHA ? TODOS.filter(([nome]) => ESCOLHA.includes(nome)) : TODOS;
const PASSO = 1 / 20;
const LACOS = ['Idle', 'Walk', 'Run', 'Swim'];

console.log('octopus: montagem');
for (const [nome, cfg] of PESADOS) {
  const c = createCreature('octopus', cfg);
  const n = c.config.tentacles;
  const ossos = [], malhas = [];
  c.group.traverse((o) => { if (o === c.group) return; (o.isMesh ? malhas : ossos).push(o); });
  assert.equal(ossos.filter((o) => /^Tentaculo[A-J]\d+$/.test(o.name)).length, n * c.config.segments, nome + ': segmentos');
  assert.equal(ossos.filter((o) => /^Base[A-J]$/.test(o.name)).length, n, nome + ': bases');
  assert.deepEqual(c.sockets.map((s) => s.name), Array.from({ length: n }, (_, k) => 'tentaculo' + (k + 1)), nome + ': encaixes');
  assert.ok(c.sockets.every((s) => s.type === 'tentacle'));
  assert.deepEqual(Object.keys(c.clips), CLIPES, nome + ': clipes');
  assert.ok(Math.abs(lowestPoint(c)) < 1e-6, `${nome}: apoiado no chão (${lowestPoint(c)})`);
  c.dispose();
  ok(`${nome}: ${ossos.length} ossos, ${malhas.length} malhas`);
}

console.log('octopus: determinismo e configuração salva');
{
  const a = impressao(createCreature('octopus', OCTOPUS_PRESETS.kraken)), b = impressao(createCreature('octopus', OCTOPUS_PRESETS.kraken));
  assert.equal(a, b);
  const c = createCreature('octopus', { tentacles: 9, skin: '336699' }), salvo = JSON.parse(JSON.stringify(c.config));
  assert.equal(impressao(createCreature(salvo.type, salvo)), impressao(c));
  const d = createCreature('octopus', { tentacles: 9, skin: 'AA3355' }, { cache: true }), e = createCreature('octopus', { tentacles: 9, skin: '336699' }, { cache: true });
  assert.equal(d.clips.Walk, e.clips.Walk, 'só a cor muda: os clipes são compartilhados');
  d.dispose(); e.dispose();
  ok('mesma config = mesma criatura; JSON salvo recria; cor não entra nos clipes');
}

console.log('octopus: troca de peças');
{
  const c = createCreature('octopus', {});
  const r = c.updateConfig({ tentacles: 5, segments: 4 });
  assert.ok(r.clipsChanged && c.sockets.length === 5 && !c.group.getObjectByName('BaseF'));
  c.setPart('tentacles', { tentacles: 8, segments: 7 });
  assert.equal(c.sockets.length, 8);
  assert.ok(Math.abs(lowestPoint(c)) < 1e-6 && findCoplanarFaces(c).length === 0);
  c.dispose();
  ok('updateConfig / setPart refazem tentáculos, encaixes e clipes');
}

console.log('octopus: faces coplanares, chão e colisão');
for (const [nome, cfg] of PESADOS) {
  const c = createCreature('octopus', cfg);
  assert.deepEqual(findCoplanarFaces(c), [], nome + ': faces coplanares');
  for (const clip of Object.values(c.clips)) {
    const r = validateAnimation(c, clip, { rules: c.collision, step: PASSO, groundTolerance: clip.name === 'Swim' ? Infinity : 0.005 });
    assert.ok(r.ok, `${nome} ${clip.name}: ${JSON.stringify(r.problems.slice(0, 3))}`);
    if (LACOS.includes(clip.name)) {
      assert.notEqual(clip.userData.loop, false, `${nome} ${clip.name}: deveria repetir`);
      for (const t of clip.tracks) {
        const k = t.getValueSize(), v = t.values;
        for (let i = 0; i < k; i++) assert.ok(Math.abs(v[i] - v[v.length - k + i]) < 1e-5, `${nome} ${clip.name}: ${t.name} não fecha o laço`);
      }
    } else assert.equal(clip.userData.loop, false, `${nome} ${clip.name}: é de uma vez só`);
  }
  const at = c.clips.Attack;
  assert.ok(at.userData.impact > 0.2 && at.userData.impact < at.duration, nome + ': impacto do Attack');
  c.dispose();
  ok(nome);
}

console.log('octopus: GLB');
if (!ESCOLHA || ESCOLHA.includes('glb')) {
  globalThis.FileReader ??= class { readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); } };
  for (const cfg of [{}, OCTOPUS_PRESETS.squid]) {
    const { name, ...resto } = cfg;
    const c = createCreature('octopus', resto, { bake: 0.04 });
    const glb = await new GLTFExporter().parseAsync(c.group, { binary: true, animations: Object.values(c.clips) });
    const g = await new GLTFLoader().parseAsync(glb, '');
    const ossos = [];
    c.group.traverse((o) => { if (o !== c.group && !o.isMesh) ossos.push(o); });
    for (const b of ossos) {
      const l = g.scene.getObjectByName(b.name);
      assert.ok(l && l.parent.name === b.parent.name, b.name);
      assert.ok(l.position.distanceTo(b.position) < 1e-6 && l.quaternion.angleTo(b.quaternion) < 1e-3, b.name);
    }
    assert.deepEqual(g.animations.map((a) => a.name), CLIPES);
    for (const clip of g.animations) assert.equal(clip.tracks.length, c.clips[clip.name].tracks.length, clip.name);
    // o clipe reaberto move os ossos como o original
    const pose = (raiz, clip) => { const mx = new THREE.AnimationMixer(raiz); mx.clipAction(clip).play(); mx.setTime(0.31); raiz.updateMatrixWorld(true); return raiz.getObjectByName('TentaculoA3').getWorldPosition(new THREE.Vector3()); };
    for (const nome of ['Walk', 'Attack', 'Swim']) assert.ok(pose(g.scene, g.animations.find((a) => a.name === nome)).distanceTo(pose(c.group, c.clips[nome])) < 1e-4, nome);
    const lidos = await loadClipsFromGLB(glb, { character: c });
    assert.deepEqual(Object.keys(lidos), CLIPES);
    c.dispose();
  }
  ok('GLB: ossos, hierarquia e os 8 clipes voltam iguais');
}
fim();

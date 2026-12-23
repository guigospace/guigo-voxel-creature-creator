// serpent.mjs — testes do tipo `serpent`: presets e extremos montam, determinismo, faces coplanares, chão e colisão
// em todos os clipes, curvas sem frestas, encaixes, troca de peças e GLB.
//
//   node testes/tipos/serpent.mjs [--rapido | --completo | --so=cobra,giant]
//     padrão: os 6 presets e 3 extremos nos clipes (~5 min); --rapido: 4 configurações (~1 min); --completo: os 6 extremos também (~8 min)
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { characterCache, findCoplanarFaces, loadClipsFromGLB, lowestPoint, validateAnimation } from 'guigo-voxel-rig';
import { createCreature, creatureType, normalizeCreature } from '../../src/index.js';
import { SERPENT_PRESETS } from '../../src/types/serpent.js';
import { fim, impressao, ok } from '../comum.mjs';

const rapido = process.argv.includes('--rapido'), completo = process.argv.includes('--completo');
const PASSO = 1 / 10, CLIPES = ['Idle', 'Walk', 'Run', 'Attack', 'Coil', 'Hit', 'Death'];
const LOOP = { Idle: true, Walk: true, Run: true, Coil: true, Attack: false, Hit: false, Death: false };
const EXTREMOS = [
  { length: 14, girth: 4, taper: 'whip', pattern: 'rings', head: 'triangular', fangs: false },
  { length: 14, girth: 12, taper: 'even', pattern: 'stripes', crest: 'spikes', hood: true, rattle: true },
  { length: 40, girth: 4, taper: 'even', pattern: 'diamonds', crest: 'fin', tailFin: true, hood: true },
  { length: 40, girth: 12, taper: 'whip', pattern: 'plain', crest: 'fin', head: 'triangular', rattle: true, tailFin: true },
  { length: 27, girth: 10, taper: 'gradual', hood: true, rattle: true, crest: 'spikes', pattern: 'diamonds' },
  { length: 20, girth: 8, head: 'round', fangs: true, hood: false, tailFin: true },
];
const TODOS = [...Object.entries(SERPENT_PRESETS).map(([id, cfg]) => [id, cfg]), ...EXTREMOS.map((cfg, i) => ['extremo ' + (i + 1), cfg])];

console.log('serpent: montagem');
const feitas = new Map();
for (const [id, cfg] of TODOS) {
  const c = createCreature('serpent', cfg);
  feitas.set(id, c);
  assert.deepEqual(Object.keys(c.clips).sort(), [...CLIPES].sort(), id + ': clipes');
  assert.deepEqual(findCoplanarFaces(c), [], id + ': faces coplanares no repouso');
  assert.ok(Math.abs(lowestPoint(c)) < 1e-6, id + ': apoiada no chão');
  for (const bone of ['Corpo', 'Cabeca', 'Mandibula', 'Lingua', 'PontaLingua', 'Cauda1', 'Frente1']) assert.ok(c.group.getObjectByName(bone), `${id}: falta ${bone}`);
  assert.equal(!!c.group.getObjectByName('CapeloD'), !!c.config.hood, id + ': capelo só com hood');
  assert.equal(!!c.group.getObjectByName('Chocalho2'), !!c.config.rattle, id + ': chocalho só com rattle');
  const caudaPai = c.group.getObjectByName(c.config.rattle ? 'Chocalho2' : 'Cauda' + (c.config.length - 1 - Math.max(4, Math.round(c.config.length * 0.45))));
  assert.ok(caudaPai, id + ': ponta da cauda');
  const s = Object.fromEntries(c.sockets.map((x) => [x.name, x]));
  assert.equal(s.boca.type, 'mouth'); assert.equal(s.cauda.type, 'tail');
  assert.equal(s.boca.bone, 'Cabeca'); assert.equal(s.cauda.bone, caudaPai.name, id + ': encaixe da cauda na ponta');
  ok(`${id}: monta, sem faces coplanares, no chão, encaixes boca e cauda`);
}

console.log('determinismo e cache');
{
  for (const [id, cfg] of TODOS.slice(0, 6)) assert.equal(impressao(createCreature('serpent', cfg)), impressao(createCreature('serpent', cfg)), id);
  const cache = characterCache();
  const a = createCreature('serpent', SERPENT_PRESETS.cobra, { cache }), b = createCreature('serpent', { ...SERPENT_PRESETS.cobra, name: 'Outra', scales: '3A3A44', belly: 'F4F1E6', mark: '1E1A1C', eyes: 'D8384C', tongue: '7A3A8C', fin: '000000' }, { cache });
  for (const k of CLIPES) assert.equal(a.clips[k], b.clips[k], `${k}: criaturas que só diferem em cor/nome devem dividir o clipe`);
  a.dispose(); b.dispose();
  ok('mesma configuração = mesma criatura; clipes divididos entre cores e nomes diferentes');
}

console.log('configuração');
{
  const avisos = [], c = normalizeCreature('serpent', { length: 99, girth: 7, taper: 'x', hood: 1, asas: 2 }, avisos);
  assert.equal(c.length, 40); assert.equal(c.girth, 8); assert.equal(c.taper, 'gradual'); assert.equal(avisos.length, 5);
  const r = creatureType('serpent');
  assert.deepEqual(Object.keys(r.groups).sort(), ['body', 'head', 'tail']);
  for (const [id, cfg] of Object.entries(SERPENT_PRESETS)) assert.equal(typeof cfg.name, 'string', id);
  assert.deepEqual(Object.keys(SERPENT_PRESETS), ['viper', 'cobra', 'rattlesnake', 'coral', 'seaSerpent', 'giant']);
  ok('normalize corrige valores e avisa; presets com nome em português');
}

console.log('curvas sem frestas (junta ≤ limite do avanço de cada segmento)');
{
  let pior = 0;
  for (const [id, c] of feitas) {
    const R0 = c.config.girth / 2, ext = c.measurements.ext, limite = Math.min(Math.asin(Math.min(1, ext / R0)), 50 * Math.PI / 180) * 0.95;
    const juntas = []; c.group.traverse((o) => { if (/^(Cauda|Frente)\d+$/.test(o.name) || o.name === 'Corpo') juntas.push(o.name); });
    for (const nome of CLIPES) for (const t of c.clips[nome].tracks) {
      const b = t.name.split('.')[0];
      if (!juntas.includes(b) || b === 'Corpo' || !t.name.endsWith('.quaternion')) continue;
      for (let i = 0; i < t.values.length; i += 4) {
        const ang = 2 * Math.acos(Math.min(1, Math.abs(t.values[i + 3])));
        pior = Math.max(pior, ang / limite);
        assert.ok(ang <= limite, `${id} ${nome} ${b}: junta de ${(ang * 180 / Math.PI).toFixed(1)}° passa de ${(limite * 180 / Math.PI).toFixed(1)}° (abre fresta)`);
      }
    }
  }
  ok(`nenhuma junta passa do limite (maior uso: ${(pior * 100).toFixed(0)}% do limite)`);
}

console.log('clipes: duração, laço, impacto, chão e colisão');
{
  const so = (process.argv.find((x) => x.startsWith('--so=')) || '').slice(5).split(',').filter(Boolean);   // --so=viper,cobra: só esses nos clipes (para dividir em processos)
  const nomesClipes = so.length ? so : rapido ? ['cobra', 'giant', 'extremo 1', 'extremo 4'] : completo ? [...feitas.keys()] : [...Object.keys(SERPENT_PRESETS), 'extremo 1', 'extremo 2', 'extremo 4'];
  const t0 = Date.now();
  for (const id of nomesClipes) {
    const c = feitas.get(id);
    for (const nome of CLIPES) {
      const clip = c.clips[nome];
      assert.equal(clip.userData.loop, LOOP[nome], `${id} ${nome}: loop`);
      assert.ok(clip.duration > 0.5 && clip.duration < 4, `${id} ${nome}: duração`);
      if (LOOP[nome]) for (const t of clip.tracks) {
        const k = t.getValueSize(), v = t.values;
        for (let i = 0; i < k; i++) assert.ok(Math.abs(v[i] - v[v.length - k + i]) < 1e-5, `${id} ${nome}: ${t.name} não fecha o laço`);
      } else {   // volta ao repouso em guarda: começa e termina na mesma pose
        for (const t of clip.tracks) {
          if (t.name.endsWith('.position')) continue;
          const k = t.getValueSize(), v = t.values;
          if (nome !== 'Death') for (let i = 0; i < k; i++) assert.ok(Math.abs(v[i] - v[v.length - k + i]) < 1e-4, `${id} ${nome}: ${t.name} não volta à pose inicial`);
        }
      }
      const r = validateAnimation(c, clip, { rules: c.collision, step: nome === 'Coil' ? 0.5 : PASSO, groundTolerance: 0.005 });
      assert.ok(r.ok, `${id} ${nome}: ${JSON.stringify(r.problems.slice(0, 3))}`);
      if (nome === 'Death') assert.ok(r.finalGroundDistance < 0.005, `${id}: Death termina no chão`);
    }
    const at = c.clips.Attack, im = at.userData.impact;
    assert.ok(typeof im === 'number' && im > 0.3 && im < at.duration - 0.3, `${id}: Attack.userData.impact`);
    ok(`${id}: clipes ok`);
  }
  console.log(`  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}

console.log('Attack: o impacto é o ponto mais avançado da cabeça');
{
  const c = feitas.get('cobra'), at = c.clips.Attack, mx = new THREE.AnimationMixer(c.group);
  mx.clipAction(at).play();
  const frente = (t) => { mx.setTime(t); c.group.updateMatrixWorld(true); return c.group.getObjectByName('Cabeca').getWorldPosition(new THREE.Vector3()).z; };
  let melhor = 0, tm = 0;
  for (let t = 0; t <= at.duration; t += 1 / 60) { const z = frente(t); if (z > melhor) { melhor = z; tm = t; } }
  assert.ok(Math.abs(tm - at.userData.impact) < 0.12, `cabeça mais avançada em ${tm.toFixed(2)} s, impacto ${at.userData.impact}`);
  mx.stopAllAction(); mx.uncacheRoot(c.group);
  ok(`impacto em ${at.userData.impact} s coincide com a cabeça mais à frente (${tm.toFixed(2)} s)`);
}

console.log('troca de peças');
{
  const c = createCreature('serpent', SERPENT_PRESETS.cobra), mixer = new THREE.AnimationMixer(c.group);
  mixer.clipAction(c.clips.Idle).play();
  c.setPart('tail', { rattle: true }, { mixer });
  assert.ok(c.group.getObjectByName('Chocalho1') && c.hasClip('Idle'));
  c.updateConfig({ length: 32, girth: 8, hood: false }, { mixer });
  assert.equal(c.config.length, 32); assert.ok(!c.group.getObjectByName('CapeloD'));
  assert.deepEqual(findCoplanarFaces(c), []);
  assert.ok(c.clips.Walk.tracks.some((t) => t.name === 'Cauda17.quaternion'), 'clipes refeitos para o novo comprimento');
  c.dispose();
  ok('setPart e updateConfig refazem ossos e clipes');
}

console.log('GLB');
{
  globalThis.FileReader ??= class { readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); } };
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  for (const id of ['cobra', 'extremo 2']) {
    const c = feitas.get(id);
    const glb = await new GLTFExporter().parseAsync(c.group, { binary: true, animations: Object.values(c.clips) });
    const g = await new GLTFLoader().parseAsync(glb, '');
    const bones = []; c.group.traverse((o) => { if (o !== c.group && !o.isMesh) bones.push(o); });
    for (const b of bones) {
      const l = g.scene.getObjectByName(b.name);
      assert.ok(l && l.parent.name === b.parent.name, `${id}: ${b.name}`);
      assert.ok(l.position.distanceTo(b.position) < 1e-6 && l.quaternion.angleTo(b.quaternion) < 1e-3, `${id}: ${b.name} em repouso`);
    }
    assert.deepEqual(g.animations.map((a) => a.name).sort(), [...CLIPES].sort());
    for (const a of g.animations) assert.equal(a.tracks.length, c.clips[a.name].tracks.length, `${id} ${a.name}: trilhas`);
    const pose = (raiz, clip) => { const mx = new THREE.AnimationMixer(raiz); mx.clipAction(clip).play(); mx.setTime(0.43); raiz.updateMatrixWorld(true); return raiz.getObjectByName('Cabeca').getWorldPosition(new THREE.Vector3()); };
    for (const nome of ['Walk', 'Attack', 'Coil']) assert.ok(pose(g.scene, g.animations.find((a) => a.name === nome)).distanceTo(pose(c.group, c.clips[nome])) < 1e-4, `${id} ${nome}: a cabeça reaberta anda como a original`);
    const lidos = await loadClipsFromGLB(glb, { character: c, onWarning: () => {} });
    assert.deepEqual(Object.keys(lidos).sort(), [...CLIPES].sort());
    ok(`${id}: exporta e reabre com ossos, hierarquia e os 7 clipes`);
  }
}
fim();

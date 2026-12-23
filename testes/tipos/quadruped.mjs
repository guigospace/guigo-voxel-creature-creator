// quadruped.mjs — testes do tipo quadruped: predefinições, extremos de configuração, determinismo, faces coplanares,
// chão e colisão em todos os clipes, encaixes e ida e volta por GLB.
//
//   node testes/tipos/quadruped.mjs          (completo, alguns minutos)
//   node testes/tipos/quadruped.mjs rapido   (só montagem, faces coplanares e clipes das predefinições)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { findCoplanarFaces, lowestPoint, loadClipsFromGLB, sweepClip, validateAnimation } from 'guigo-voxel-rig';
import { createCreature, creatureType } from '../../src/index.js';
import { QUADRUPED_PRESETS } from '../../src/types/quadruped.js';
import { fim, impressao, ok } from '../comum.mjs';

if (process.argv[2] === '--impressao') { console.log(impressao(createCreature('quadruped', QUADRUPED_PRESETS.fox))); process.exit(0); }
const RAPIDO = process.argv[2] === 'rapido';
const CLIPES = ['Idle', 'Walk', 'Run', 'Attack', 'Hit', 'Death', 'Jump', 'Sit'];
const LOOP = ['Idle', 'Walk', 'Run'];
const IMPACTO = { Attack: 0.5 };
/** Margem de chão: 1 voxel (2,5 cm) em quadros isolados; o apoio em si é medido à parte em Idle e Walk. */
const CHAO = 0.025;

/** Extremos de configuração (cada um troca vários campos de uma vez). */
const EXTREMOS = {
  'curto e baixo': { build: 'slim', body: 16, legs: 6, neck: 2, tail: 0, muzzle: 'short', earShape: 'round' },
  'longo e alto': { build: 'heavy', body: 36, legs: 24, neck: 6, tail: 10, muzzle: 'long', limbs: 'slender', paws: 'hooves', tailStyle: 'horse', mane: 'mane' },
  'pernas altas, corpo curto': { build: 'slim', body: 16, legs: 24, neck: 5, muzzle: 'long', earShape: 'long', limbs: 'slender', horns: 'antlers' },
  'pernas curtas, corpo longo': { build: 'heavy', body: 36, legs: 6, neck: 3, tail: 6, tailStyle: 'bushy', mane: 'ruff', earShape: 'droopy', horns: 'horns' },
  'gola e cauda curta': { build: 'medium', body: 24, legs: 12, mane: 'ruff', tailStyle: 'stub', tail: 5, coat: 'spots', socks: 'light' },
  'sem orelhas': { ears: false, coat: 'patches', tail: 1, neck: 4 },
  'forma nenhuma': { earShape: 'none', coat: 'stripes', socks: 'dark', legs: 7, body: 18 },
};
const todos = { ...Object.fromEntries(Object.entries(QUADRUPED_PRESETS).map(([k, v]) => ['predefinição ' + k, v])), ...EXTREMOS };

console.log('montagem');
{
  const rig = creatureType('quadruped');
  for (const campo of ['limbs', 'paws', 'socks', 'coat', 'muzzle', 'earShape', 'mane', 'horns', 'tailStyle']) {
    for (const [valor] of rig.fields[campo].options) {
      const c = createCreature('quadruped', { [campo]: valor });
      assert.deepEqual(findCoplanarFaces(c), [], `${campo} = ${valor}: faces coplanares`);
      assert.ok(Math.abs(lowestPoint(c)) < 1e-6, `${campo} = ${valor}: fora do chão`);
      c.dispose();
    }
  }
  for (const muzzle of ['flat', 'short', 'long']) for (const [earShape] of rig.fields.earShape.options) for (const mane of ['none', 'ruff']) {
    const c = createCreature('quadruped', { muzzle, earShape, mane, horns: 'horns' });
    assert.deepEqual(findCoplanarFaces(c), [], `${muzzle} × ${earShape} × ${mane}: faces coplanares`);
    c.dispose();
  }
  ok('todas as opções de cada campo montam, apoiadas no chão e sem faces coplanares');

  for (const [nome, cfg] of Object.entries(todos)) {
    const c = createCreature('quadruped', cfg);
    assert.deepEqual(findCoplanarFaces(c), [], nome + ': faces coplanares');
    assert.ok(Math.abs(lowestPoint(c)) < 1e-6, nome + ': deveria estar apoiada no chão');
    assert.deepEqual(Object.keys(c.clips).sort(), [...CLIPES].sort(), nome + ': clipes');
    c.dispose();
  }
  ok(`${Object.keys(todos).length} predefinições e extremos: sem faces coplanares, no chão, com os 8 clipes`);

  // combinações: um campo de cada vez em todos os valores, sobre o cachorro e o cavalo
  for (const base of [QUADRUPED_PRESETS.dog, QUADRUPED_PRESETS.horse]) for (const campo of ['build', 'body', 'legs', 'neck', 'tail']) {
    const f = rig.fields[campo];
    for (const valor of f.type === 'option' ? f.options.map((o) => o[0]) : [f.min, f.max]) {
      const c = createCreature('quadruped', { ...base, [campo]: valor });
      assert.deepEqual(findCoplanarFaces(c), [], `${base.name} ${campo} = ${valor}: faces coplanares`);
      c.dispose();
    }
  }
  ok('limites de build, body, legs, neck e tail sobre o cachorro e o cavalo');
}

console.log('determinismo');
{
  const cfg = QUADRUPED_PRESETS.fox;
  const h = impressao(createCreature('quadruped', cfg));
  createCreature('quadruped', QUADRUPED_PRESETS.horse);
  assert.equal(impressao(createCreature('quadruped', cfg)), h);
  assert.equal(execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--impressao'], { encoding: 'utf8' }).trim(), h, 'em outro processo');
  assert.notEqual(impressao(createCreature('quadruped', QUADRUPED_PRESETS.wolf)), h);
  assert.equal(impressao(createCreature('quadruped', { ...cfg, name: 'Outra', fur: '8C9096' })) === h, false);
  // as cores não entram nos clipes: duas criaturas que só diferem nelas dividem os mesmos clipes (e as formas)
  const a = createCreature('quadruped', cfg, { cache: true }), b = createCreature('quadruped', { ...cfg, fur: '2B2B33', eyes: '3F6FB5', coatColor: '111111' }, { cache: true });
  assert.equal(a.clips.Walk, b.clips.Walk);
  a.dispose(); b.dispose();
  ok('determinístico (também em outro processo) e com clipes compartilhados entre cores');
}

console.log('encaixes');
{
  for (const [nome, cfg] of Object.entries(QUADRUPED_PRESETS)) {
    const c = createCreature('quadruped', cfg), por = Object.fromEntries(c.sockets.map((s) => [s.name, s]));
    assert.equal(por.boca.type, 'mouth'); assert.equal(por.boca.bone, 'Cabeca');
    assert.equal(por.costas.type, 'back'); assert.equal(por.costas.bone, 'Corpo');
    // a boca fica entre os dentes: na altura da linha da boca e dentro do comprimento do focinho
    const ml = c.measurements.ml;
    assert.deepEqual([...por.boca.position], [0, -1, 3 + ml], nome);
    c.dispose();
  }
  ok('boca (mouth, na cabeça, na linha da boca) e costas (back, no corpo)');
}

console.log('clipes: chão e colisão');
{
  const casos = RAPIDO ? Object.entries(QUADRUPED_PRESETS) : Object.entries(todos);
  for (const [nome, cfg] of casos) {
    const c = createCreature('quadruped', cfg);
    for (const clip of Object.values(c.clips)) {
      const r = validateAnimation(c, clip, { rules: c.collision, step: 1 / 20, groundTolerance: CHAO });
      assert.ok(r.ok, `${nome} ${clip.name}: ${JSON.stringify(r.problems.slice(0, 3))}`);
      assert.equal(clip.userData.loop, LOOP.includes(clip.name), `${nome} ${clip.name}: loop`);
      if (clip.userData.loop) for (const t of clip.tracks) {   // o último quadro emenda no primeiro
        const k = t.getValueSize(), v = t.values;
        for (let i = 0; i < k; i++) assert.ok(Math.abs(v[i] - v[v.length - k + i]) < 1e-5, `${nome} ${clip.name}: ${t.name} não fecha o laço`);
      }
      if (clip.name in IMPACTO) {
        const t = clip.userData.impact;
        assert.ok(typeof t === 'number' && t > 0.1 && t < clip.duration - 0.1, `${nome}: impact ${t}`);
      } else assert.equal(clip.userData.impact, undefined);
      // sempre há um pé no chão em Idle e Walk (o corpo é apoiado pelo ponto mais baixo)
      if (clip.name === 'Idle' || clip.name === 'Walk') sweepClip(c, clip, Array.from({ length: 20 }, (_, i) => i / 20 * clip.duration), (f) => {
        assert.ok(Math.abs(lowestPoint(c)) < 0.0125, `${nome} ${clip.name}: fora do chão (quadro ${f})`);
      });
    }
    c.dispose();
  }
  ok(`${casos.length} configurações × 8 clipes: chão (±1 voxel), colisão entre partes, laços, impacto`);
}

console.log('animações: conteúdo');
{
  const c = createCreature('quadruped', QUADRUPED_PRESETS.dog);
  const dur = Object.fromEntries(Object.entries(c.clips).map(([k, v]) => [k, v.duration]));
  assert.deepEqual(dur, { Idle: 3, Walk: 1, Run: 0.55, Attack: 0.95, Hit: 0.5, Death: 1.8, Jump: 1, Sit: 1.3 });
  // a morte termina deitada: o corpo girado ~90° em torno do eixo longo
  const mx = new THREE.AnimationMixer(c.group); mx.clipAction(c.clips.Death).play(); mx.setTime(c.clips.Death.duration - 1e-3);
  c.group.updateMatrixWorld(true);
  const corpo = c.group.getObjectByName('Corpo'), cima = new THREE.Vector3(0, 1, 0).applyQuaternion(corpo.quaternion);
  assert.ok(Math.abs(cima.y) < 0.2, 'Death termina de lado: ' + cima.y);
  mx.stopAllAction();
  // a mordida fecha a boca no impacto: a mandíbula está aberta antes e fechada depois
  const mand = c.group.getObjectByName('Mandibula'), ang = (t) => { const m2 = new THREE.AnimationMixer(c.group); m2.clipAction(c.clips.Attack).play(); m2.setTime(t); return mand.quaternion.angleTo(new THREE.Quaternion()) * 180 / Math.PI; };
  const t0 = c.clips.Attack.userData.impact;
  assert.ok(ang(t0 - 0.08) > 25 && ang(t0) < 3, `mandíbula: ${ang(t0 - 0.08)} → ${ang(t0)}`);
  // cavalo e veado (cascos, pernas longas) deitam com as pernas dobradas sob o corpo; o cachorro senta
  const pata = (cr, t) => { const m2 = new THREE.AnimationMixer(cr.group); m2.clipAction(cr.clips.Sit).play(); m2.setTime(t); const q = cr.group.getObjectByName('PataDF').quaternion; return new THREE.Euler().setFromQuaternion(q).x * 180 / Math.PI; };
  const cavalo = createCreature('quadruped', QUADRUPED_PRESETS.horse), veado = createCreature('quadruped', QUADRUPED_PRESETS.deer);
  for (const cr of [cavalo, veado]) {
    assert.equal(cr.clips.Sit.duration, 1.7);
    assert.ok(pata(cr, cr.clips.Sit.duration - 1e-3) < -60, 'Sit deitado: pata da frente dobrada');
    assert.ok(Math.abs(lowestPoint(cr)) < 1e-6);
  }
  assert.equal(c.clips.Sit.duration, 1.3);
  assert.ok(pata(c, 1.29) > 0, 'Sit sentado: pata da frente esticada');
  cavalo.dispose(); veado.dispose();
  // o galope tem as quatro patas bem distintas: as da frente se afastam das de trás em ao menos 20° entre a fase esticada e a recolhida
  {
    const mx2 = new THREE.AnimationMixer(c.group); mx2.clipAction(c.clips.Run).play();
    const hip = (t, n) => { mx2.setTime(t); return new THREE.Euler().setFromQuaternion(c.group.getObjectByName(n).quaternion).x * 180 / Math.PI; };
    const dif = [0, 0.1, 0.2, 0.3, 0.4, 0.5].map((t) => hip(t, 'PataDF') - hip(t, 'PataDT'));
    assert.ok(Math.max(...dif) - Math.min(...dif) > 20, 'galope: ' + dif.map((v) => v.toFixed(0)));
    mx2.stopAllAction();
  }
  ok('durações, Death de lado, mordida no impacto, Sit deitado (cavalo e veado) e galope com fases distintas');
  c.dispose();
}

console.log('GLB');
{
  globalThis.FileReader ??= class { readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); } };
  for (const nome of ['dog', 'horse']) {
    const c = createCreature('quadruped', QUADRUPED_PRESETS[nome], { bake: 0.04 });
    const glb = await new GLTFExporter().parseAsync(c.group, { binary: true, animations: Object.values(c.clips) });
    const g = await new GLTFLoader().parseAsync(glb, '');
    const bones = [];
    c.group.traverse((o) => { if (o !== c.group && !o.isMesh) bones.push(o); });
    for (const b of bones) {
      const l = g.scene.getObjectByName(b.name);
      assert.ok(l && l.parent.name === b.parent.name, b.name);
      assert.ok(l.position.distanceTo(b.position) < 1e-6 && l.quaternion.angleTo(b.quaternion) < 1e-3, b.name);
    }
    assert.deepEqual(g.animations.map((a) => a.name).sort(), [...CLIPES].sort());
    for (const a of g.animations) assert.equal(a.tracks.length, c.clips[a.name].tracks.length, a.name);
    const pose = (raiz, clip) => { const mx = new THREE.AnimationMixer(raiz); mx.clipAction(clip).play(); mx.setTime(0.37); raiz.updateMatrixWorld(true); return raiz.getObjectByName('CanelaDF').getWorldPosition(new THREE.Vector3()); };
    for (const k of ['Walk', 'Attack']) assert.ok(pose(g.scene, g.animations.find((a) => a.name === k)).distanceTo(pose(c.group, c.clips[k])) < 1e-4, k);
    const lidos = await loadClipsFromGLB(glb, { character: c });
    assert.deepEqual(Object.keys(lidos).sort(), [...CLIPES].sort());
    c.dispose();
  }
  ok('GLB: exporta e reabre com ossos, hierarquia e os 8 clipes (cachorro e cavalo)');
}
fim();

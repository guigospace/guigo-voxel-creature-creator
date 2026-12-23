// dragon.mjs — testes do dragão: presets e extremos montam sem erro, determinismo, faces coplanares, chão, colisão,
// laço fechado, encaixes, tempos de ataque, cache e GLB.
//
//   node testes/tipos/dragon.mjs              (os casos rodam em alguns processos ao mesmo tempo)
//   node testes/tipos/dragon.mjs --caso fire  (um caso só, com as medidas de cada clipe)
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Voxels } from 'guigo-voxel-engine';
import { characterCache, findCoplanarFaces, loadClipsFromGLB, lowestPoint, sweepClip, validateAnimation } from 'guigo-voxel-rig';
import { CREATURE_TYPES, createCreature, createCreatureLOD, normalizeCreature } from '../../src/index.js';
import { DRAGON_PRESETS } from '../../src/types/dragon.js';
import { fim, impressao, ok } from '../comum.mjs';

/** Distâncias entre partes acima de 2 voxels não interessam (e medi-las custa quase todo o tempo do teste). */
const ALCANCE = 0.05;
const VOXEL = 0.025, PASSO = 1 / 20 /* o dobro no porte grande, que é mais lento e tem muito mais pontos */, ARQUIVO = fileURLToPath(import.meta.url);
const CLIPES = ['Idle', 'Walk', 'Run', 'Attack', 'TailAttack', 'Breath', 'Hit', 'Death'];
const CASOS = {
  ...DRAGON_PRESETS,
  menor: { size: 'hatchling', build: 'slim', neck: 2, tail: 3, wings: 'none', horns: 'none', crest: 'none', snout: 'short', tailTip: 'plain' },
  filhoteCheio: { size: 'hatchling', build: 'heavy', neck: 8, tail: 12, wingSize: 'large', horns: 'crown', crest: 'fin', snout: 'long', tailTip: 'club' },
  medioCurto: { build: 'heavy', neck: 2, tail: 3, wingSize: 'large', crest: 'plates', snout: 'broad', tailTip: 'club' },
  maior: { size: 'large', build: 'heavy', neck: 8, tail: 12, wingSize: 'large', horns: 'curved', crest: 'plates', snout: 'long', tailTip: 'club' },
  serpePequena: { size: 'hatchling', wings: 'wyvern', wingSize: 'small', neck: 2, tail: 3 },
  serpeGrande: { size: 'large', build: 'heavy', wings: 'wyvern', wingSize: 'large', neck: 8, tail: 12, snout: 'broad' },
};
if (process.argv[2] === '--impressao') { console.log(impressao(createCreature('dragon', DRAGON_PRESETS.wyvern))); process.exit(0); }
if (process.argv[2] === '--caso') { caso(process.argv[3]); process.exit(0); }

/** Confere uma configuração: repouso e todos os clipes. O chão tem 1 voxel de margem. */
function caso(id) {
  const c = createCreature('dragon', CASOS[id]), passo = CASOS[id].size === 'large' ? 2 * PASSO : PASSO, linhas = [], erros = [];
  const falha = (cond, texto) => { if (!cond) erros.push(texto); };
  const coplanares = findCoplanarFaces(c);
  falha(!coplanares.length, 'faces coplanares: ' + JSON.stringify(coplanares.slice(0, 3)));
  falha(abs(lowestPoint(c)) < 1e-6, 'repouso fora do chão: ' + lowestPoint(c));
  const nomes = Object.keys(c.clips);
  assert.deepEqual([...nomes].sort(), [...CLIPES, ...(c.config.wings === 'none' ? [] : ['Fly'])].sort());
  for (const clip of Object.values(c.clips)) {
    const voa = clip.name === 'Fly', r = validateAnimation(c, clip, { rules: c.collision, step: passo, reach: ALCANCE, groundTolerance: voa ? Infinity : VOXEL });
    // no fim da morte a cabeça repousa junto das patas (ou da asa caída): encostar ali não é erro
    const deitada = (p) => clip.name === 'Death' && /^cabeca×(patasFrente|asas)$/.test(p.pair);
    const toques = r.problems.filter((p) => p.kind === 'parts' && !deitada(p)), outros = r.problems.filter((p) => p.kind !== 'parts');
    falha(!outros.length, `${clip.name}: ${JSON.stringify(outros.slice(0, 2))}`);
    falha(!toques.length, `${clip.name}: ${toques.length} quadros com toque: ${[...new Set(toques.map((p) => p.pair + '@' + p.time.toFixed(2)))].slice(0, 6).join(' ')}`);
    if (clip.userData.loop) for (const t of clip.tracks) {
      const k = t.getValueSize(), v = t.values;
      for (let i = 0; i < k; i++) falha(abs(v[i] - v[v.length - k + i]) < 1e-5, `${clip.name}: ${t.name} não fecha o laço`);
    }
    if (!voa && clip.name !== 'Run') sweepClip(c, clip, Array.from({ length: 20 }, (_, i) => i / 20 * clip.duration), (f) => falha(lowestPoint(c) < VOXEL / 2, `${clip.name}: nada no chão no quadro ${f}: ${lowestPoint(c).toFixed(3)}`));
    linhas.push(`${clip.name} chão ${(r.minGroundDistance / VOXEL).toFixed(2)} v, partes ${r.minPartDistance ? r.minPartDistance.pair + ' ' + (r.minPartDistance.distance / VOXEL).toFixed(1) + ' v' : '-'}`);
  }
  if (erros.length) { console.error(`${id}:\n  ` + erros.join('\n  ')); process.exit(1); }
  console.log(linhas.join('\n'));
}
function abs(v) { return Math.abs(v); }

console.log('montagem');
{
  const f = CREATURE_TYPES.dragon.fields;
  // cada opção e cada extremo, um de cada vez, em cada porte e tipo de asa
  let n = 0;
  for (const size of ['hatchling', 'medium', 'large']) for (const wings of ['back', 'wyvern', 'none']) {
    const base = { size, wings };
    for (const [k, d] of Object.entries(f)) for (const v of d.type === 'option' ? d.options.map((o) => o[0]) : d.type === 'number' ? [d.min, d.max] : []) {
      const avisos = [], cfg = { ...base, [k]: v }, sk = CREATURE_TYPES.dragon.resolve(normalizeCreature('dragon', cfg, avisos));
      assert.deepEqual(avisos, []); n++;
      for (const b of sk.bones) if (b.draw) { const x = new Voxels(); b.draw(x, b.ctx); assert.ok(x.cells.size > 0, `${JSON.stringify(cfg)} ${b.name}: vazio`); }
    }
  }
  for (const [id, cfg] of Object.entries(DRAGON_PRESETS)) { const avisos = []; createCreature('dragon', cfg, { warnings: avisos }); assert.deepEqual(avisos, [], id); }
  ok(`${n} configurações desenham todas as partes e ${Object.keys(DRAGON_PRESETS).length} presets montam sem erro nem aviso`);

  const h = impressao(createCreature('dragon', DRAGON_PRESETS.wyvern));
  createCreature('dragon', { size: 'large' });
  assert.equal(impressao(createCreature('dragon', DRAGON_PRESETS.wyvern)), h);
  assert.equal(execFileSync(process.execPath, [ARQUIVO, '--impressao'], { encoding: 'utf8' }).trim(), h, 'em outro processo');
  assert.notEqual(impressao(createCreature('dragon', { ...DRAGON_PRESETS.wyvern, scales: '4F8A3D' })), h);
  ok('determinístico: mesma configuração, mesmo hash (também em outro processo)');
}

console.log('encaixes, tempos e cache');
{
  for (const [id, cfg] of Object.entries(CASOS)) {
    const c = createCreature('dragon', cfg), s = Object.fromEntries(c.sockets.map((x) => [x.name, x]));
    assert.deepEqual([s.boca.type, s.costas.type, s.cauda.type], ['mouth', 'back', 'tail'], id);
    assert.equal(s.cauda.bone, 'Cauda' + c.config.tail);
    c.group.updateMatrixWorld(true);
    const mundo = (x) => c.group.getObjectByName(x.bone).localToWorld(new THREE.Vector3(...x.position).multiplyScalar(VOXEL));
    assert.ok(mundo(s.boca).z > mundo(s.costas).z && mundo(s.cauda).z < mundo(s.costas).z, id);
    for (const k of ['Attack', 'TailAttack', 'Breath']) { const u = c.clips[k].userData; assert.ok(u.impact > 0.1 && u.impact < c.clips[k].duration && u.loop === false, `${id} ${k}`); }
    const b = c.clips.Breath.userData;
    assert.ok(b.breathStart === b.impact && b.breathEnd - b.breathStart >= 1 && b.breathEnd < c.clips.Breath.duration, id);
  }
  const dur = (size, k) => createCreature('dragon', { size }).clips[k].duration;
  for (const k of CLIPES) assert.ok(dur('hatchling', k) < dur('medium', k) && dur('medium', k) < dur('large', k), k);
  ok('encaixes boca, costas e cauda; impact, breathStart e breathEnd; o porte grande é mais lento');

  // a mordida acontece com a boca fechando e a cabeça lá na frente
  const c = createCreature('dragon'), z = [];
  const atk = c.clips.Attack, pos = new THREE.Vector3();
  sweepClip(c, atk, [0, atk.userData.impact], () => { c.group.updateMatrixWorld(true); z.push(c.group.getObjectByName('Cabeca').getWorldPosition(pos).z); });
  assert.ok(z[1] > z[0] + 0.15, String(z));
  ok('no impacto da mordida a cabeça está à frente');

  const cache = characterCache(), a = createCreature('dragon', DRAGON_PRESETS.fire, { cache }), b = createCreature('dragon', { ...DRAGON_PRESETS.fire, scales: '4F8A3D', name: 'Outro' }, { cache });
  assert.equal(a.clips.Walk, b.clips.Walk, 'só a cor e o nome mudam: mesmos clipes');
  const mixer = new THREE.AnimationMixer(a.group); mixer.clipAction(a.clips.Walk).play(); mixer.update(0.3);
  a.updateConfig({ wings: 'wyvern', tail: 10 }, { mixer }); a.updateConfig({ wings: 'none' }, { mixer }); mixer.stopAllAction();
  assert.equal(impressao(a), impressao(createCreature('dragon', { ...DRAGON_PRESETS.fire, wings: 'none', tail: 10 })), 'troca de asas = criar de novo');
  a.dispose(); b.dispose();
  assert.equal(cache.stats().geometries.references, 0);
  const l = createCreatureLOD('dragon', DRAGON_PRESETS.fire, { cache }); assert.equal(l.lod.count, 3); assert.ok(l.lod.triangles[2] < l.lod.triangles[0]); l.dispose();
  ok('cache, troca de peças e LOD');
}

console.log('GLB');
{
  globalThis.FileReader ??= class { readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); } };
  for (const id of ['hatchling', 'wyvern']) {
    const c = createCreature('dragon', DRAGON_PRESETS[id], { bake: 0.04 });
    const glb = await new GLTFExporter().parseAsync(c.group, { binary: true, animations: Object.values(c.clips) });
    const g = await new GLTFLoader().parseAsync(glb, '');
    c.group.traverse((o) => { if (o !== c.group && !o.isMesh) { const l = g.scene.getObjectByName(o.name); assert.ok(l && l.parent.name === o.parent.name && l.position.distanceTo(o.position) < 1e-6, o.name); } });
    assert.deepEqual(g.animations.map((x) => x.name), Object.keys(c.clips));
    const pose = (raiz, clip) => { const mx = new THREE.AnimationMixer(raiz); mx.clipAction(clip).play(); mx.setTime(0.31); raiz.updateMatrixWorld(true); const p = ['PeDT', 'Mandibula', 'MembranaAsaE2'].map((n) => raiz.getObjectByName(n).getWorldPosition(new THREE.Vector3())); mx.stopAllAction(); return p; };
    for (const clip of g.animations) { const x = pose(g.scene, clip), y = pose(c.group, c.clips[clip.name]); x.forEach((p, i) => assert.ok(p.distanceTo(y[i]) < 1e-3, `${id} ${clip.name}`)); }
    assert.deepEqual(Object.keys(await loadClipsFromGLB(glb, { character: c })), Object.keys(c.clips));
  }
  ok('exporta e reabre com ossos, hierarquia e todos os clipes');
}

console.log('chão, colisão, laço e faces coplanares');
{
  const fila = Object.keys(CASOS), erros = [];
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, os.cpus().length - 2)) }, async () => {
    while (fila.length) { const id = fila.shift(); try { await promisify(execFile)(process.execPath, [ARQUIVO, '--caso', id]); ok(id); } catch (e) { erros.push(e.stderr || e.message); } }
  }));
  assert.ok(!erros.length, '\n' + erros.join('\n'));
}
fim();

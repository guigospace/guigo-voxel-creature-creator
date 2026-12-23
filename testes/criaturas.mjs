// criaturas.mjs — testes da API do pacote: tipos, normalização, montagem, cadeias, troca de peças, cache, LOD e GLB.
//
//   node testes/criaturas.mjs      (as animações de cada tipo: testes/animacoes.mjs)
import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { characterCache, defineRig, loadClipsFromGLB, pathOf, sharedCharacterCache } from 'guigo-voxel-rig';
import { CREATURE_TYPES, createCreature, createCreatureLOD, creatureType, normalizeCreature, registerCreatureType } from '../src/index.js';
import { fim, impressao, ok, osso } from './comum.mjs';

const S = 0.025;
const CFG = { tail: 6, neck: 3, build: 'heavy', fur: '6B4423' };
if (process.argv[2] === '--impressao') { console.log(impressao(createCreature('quadruped', CFG))); process.exit(0); }

console.log('tipos e configuração');
{
  assert.ok(CREATURE_TYPES.quadruped && creatureType('quadruped').name === 'Quadrúpede');
  assert.throws(() => createCreature('dragao'), /tipo de criatura não registrado: "dragao" \(há: quadruped\)/);
  assert.throws(() => createCreature('toString'), /não registrado/);
  const def = { id: 'x', bones: [{ name: 'Corpo', pivot: [0, 1, 0], draw: (v) => v.box(-1, 0, -1, 1, 2, 1, 'FFFFFF') }] };
  assert.throws(() => registerCreatureType('ruim', { ...def, bones: [{ name: 'Corpo', parent: 'Nada', pivot: [0, 0, 0] }] }), /rig "ruim" inválido:[\s\S]*osso "Nada" não existe[\s\S]*falta o osso raiz/);
  assert.throws(() => registerCreatureType('', def), /id ausente/);
  assert.ok(!('ruim' in CREATURE_TYPES), 'uma definição inválida não é registrada');
  const bloco = registerCreatureType('bloco', def);
  assert.ok(bloco.id === 'bloco' && createCreature('bloco').config.type === 'bloco');
  assert.equal(registerCreatureType('bloco', bloco), bloco);
  assert.equal(registerCreatureType('outro', bloco).id, 'outro');
  assert.equal(registerCreatureType('x', defineRig(def)).id, 'x');
  for (const id of ['bloco', 'outro', 'x']) delete CREATURE_TYPES[id];
  ok('registerCreatureType: definição ou rig, id do registro, erros claros');

  const avisos = [], c = normalizeCreature('quadruped', { tail: 99, body: 21, asas: 2 }, avisos);
  assert.ok(c.type === 'quadruped' && c.tail === 10 && c.body === 22 && !('asas' in c));
  assert.equal(avisos.length, 3);
  const salvo = JSON.parse(JSON.stringify(createCreature('quadruped', CFG).config));
  assert.equal(impressao(createCreature(salvo.type, salvo)), impressao(createCreature('quadruped', CFG)), 'config salva em JSON recria a mesma criatura');
  ok('normalizeCreature e configuração salva');
}

console.log('montagem');
{
  const c = createCreature('quadruped', CFG), h = impressao(c);
  createCreature('quadruped', { body: 30 });
  assert.equal(impressao(createCreature('quadruped', CFG)), h);
  assert.equal(execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--impressao'], { encoding: 'utf8' }).trim(), h, 'em outro processo');
  assert.notEqual(impressao(createCreature('quadruped', { ...CFG, fur: '8C9096' })), h);
  ok('determinística: mesma configuração, mesmo hash (também em outro processo)');

  const m = c.measurements, lugar = (n) => osso(c, n).position.toArray().map((v) => v / S);
  const perto = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} ≠ ${b}`));
  assert.equal(pathOf(osso(c, 'Cabeca'), c.group), 'Corpo/Pescoco1/Pescoco2/Pescoco3/Cabeca');
  assert.equal(pathOf(osso(c, 'CanelaET'), c.group), 'Corpo/PataET/CanelaET');
  perto(lugar('Corpo'), [0, m.leg, 0]);
  perto(lugar('PataDF'), [-(m.width / 2 - 1), 2, m.half - 4]);   // direita = -X, frente = +Z
  perto(lugar('PataET'), [m.width / 2 - 1, 2, -(m.half - 4)]);
  perto(lugar('CanelaDF'), [-0.5, -m.upper - 2, -0.5]);
  for (const tail of [0, 1, 4, 10]) for (const neck of [2, 6]) {
    const x = createCreature('quadruped', { tail, neck }), nomes = [];
    x.group.traverse((o) => { if (/^(Cauda|Pescoco)\d+$/.test(o.name)) nomes.push(o.name); });
    assert.equal(nomes.length, tail + neck);
    assert.equal(x.sockets.some((s) => s.name === 'cauda'), tail > 0);
    if (tail) assert.equal(x.sockets.find((s) => s.name === 'cauda').bone, 'Cauda' + tail);
  }
  ok('hierarquia, pivôs e cadeias de tamanho variável');
}

console.log('troca, cache e LOD');
{
  const cache = characterCache();
  const a = createCreature('quadruped', CFG, { cache }), b = createCreature('quadruped', { ...CFG, eyes: '3F6FB5' }, { cache });
  const s = cache.stats();
  assert.ok(s.geometries.entries < s.geometries.references / 2, JSON.stringify(s.geometries));
  assert.equal(osso(a, 'PataDF').children[0].geometry, osso(b, 'PataET').children[0].geometry);
  assert.equal(a.clips.Walk, b.clips.Walk);
  const mixer = new THREE.AnimationMixer(a.group); mixer.clipAction(a.clips.Walk).play(); mixer.update(0.3);
  const r = a.setPart('body', { legs: 16 }, { mixer });
  assert.ok(r.changedClips.includes('Walk') && [...r.actions.values()][0].time === 0.3);
  mixer.stopAllAction();
  assert.equal(impressao(a), impressao(createCreature('quadruped', { ...CFG, legs: 16 })));
  a.dispose(); b.dispose(); b.dispose();
  const f = cache.stats();
  assert.deepEqual([f.geometries.entries, f.geometries.references, f.clips.sets, f.clips.unique], [0, 0, 0, 0]);
  const antes = sharedCharacterCache().stats().geometries.references;
  createCreature('quadruped', {}, { cache: true }).dispose();
  assert.equal(sharedCharacterCache().stats().geometries.references, antes);
  ok('cache divide geometrias e clipes; setPart devolve as velhas; dispose libera tudo');

  const c = createCreatureLOD('quadruped', CFG, { cache, distances: [10, 30] });
  assert.equal(c.lod.count, 3);
  // o nível 1 pode ter mais triângulos que o completo (as cores médias juntam menos faces): o ganho dele são os desenhos
  assert.ok(c.lod.triangles[2] < c.lod.triangles[0], String(c.lod.triangles));
  assert.deepEqual(c.lod.drawCalls, [1 + 3 + 1 + 3 + 6 + 8, 1, 1]);   // corpo, pescoço, cabeça, mandíbula e 2 orelhas, cauda, patas
  assert.equal(c.lod.update(new THREE.Vector3(0, 0, 20)), 1);
  c.setPart('tail', { tail: 2 });
  assert.equal(c.lod.level, 1);
  assert.equal(c.group.getObjectByName('LOD1').skeleton.bones.length, 1 + 3 + 1 + 3 + 2 + 8);
  c.dispose();
  assert.equal(cache.stats().geometries.references, 0);
  ok('createCreatureLOD: níveis, troca por distância, refeito em setPart, liberado');
}

console.log('GLB');
{
  globalThis.FileReader ??= class { readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); } };
  const c = createCreature('quadruped', CFG, { bake: 0.04 });
  const glb = await new GLTFExporter().parseAsync(c.group, { binary: true, animations: Object.values(c.clips) });
  const g = await new GLTFLoader().parseAsync(glb, '');
  const bones = [];
  c.group.traverse((o) => { if (o !== c.group && !o.isMesh) bones.push(o); });
  for (const b of bones) {
    const l = g.scene.getObjectByName(b.name);
    assert.ok(l && l.parent.name === b.parent.name, b.name);
    assert.ok(l.position.distanceTo(b.position) < 1e-6 && l.quaternion.angleTo(b.quaternion) < 1e-3, b.name);
  }
  assert.deepEqual(g.animations.map((a) => a.name), Object.keys(c.clips));
  assert.equal(g.animations[1].tracks.length, c.clips.Walk.tracks.length);
  // o clipe reaberto move os ossos reabertos como o original
  const pose = (raiz, clip) => { const mx = new THREE.AnimationMixer(raiz); mx.clipAction(clip).play(); mx.setTime(0.37); raiz.updateMatrixWorld(true); return raiz.getObjectByName('CanelaDF').getWorldPosition(new THREE.Vector3()); };
  assert.ok(pose(g.scene, g.animations[1]).distanceTo(pose(c.group, c.clips.Walk)) < 1e-4);
  const lidos = await loadClipsFromGLB(glb, { character: c });
  assert.deepEqual(Object.keys(lidos), Object.keys(c.clips));
  ok('GLB: exporta e reabre com ossos, hierarquia e clipes');
}

console.log('dependências');
{
  const raiz = fileURLToPath(new URL('..', import.meta.url));
  const arvore = JSON.parse(execSync('npm ls three guigo-voxel-engine guigo-voxel-rig --all --json', { cwd: raiz, encoding: 'utf8' }));
  const copias = {};
  (function anda(no) { for (const [nome, d] of Object.entries(no.dependencies || {})) { (copias[nome] ||= new Set()).add(d.version + (d.overridden || '')); anda(d); } })(arvore);
  const instalados = Object.keys(JSON.parse(readFileSync(raiz + 'node_modules/.package-lock.json', 'utf8')).packages);
  for (const nome of ['three', 'guigo-voxel-engine', 'guigo-voxel-rig']) {
    assert.equal(copias[nome].size, 1, nome);
    assert.deepEqual(instalados.filter((p) => p.endsWith('node_modules/' + nome)), ['node_modules/' + nome]);
  }
  ok('uma única cópia de three, motor e rig');
}
fim();

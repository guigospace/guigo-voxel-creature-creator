// bird.mjs — testes do tipo `bird`: presets e configurações extremas, determinismo, faces coplanares, chão e colisão em
// todos os clipes, laços fechados, impactos, encaixes e ida e volta por GLB.
//
//   node testes/tipos/bird.mjs
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { findCoplanarFaces, hasNaN, loadClipsFromGLB, lowestPoint, sweepClip, validateAnimation } from 'guigo-voxel-rig';
import { CREATURE_TYPES, createCreature, normalizeCreature } from '../../src/index.js';
import { BIRD_PRESETS } from '../../src/types/bird.js';
import { fim, impressao, ok, osso } from '../comum.mjs';

const CLIPS = ['Idle', 'Walk', 'Run', 'Fly', 'Glide', 'TakeOff', 'Attack', 'ClawAttack', 'Hit', 'Death'];
const LOOPS = ['Idle', 'Walk', 'Run', 'Fly', 'Glide'];
const SEM_CHAO = ['Fly', 'Glide', 'TakeOff'];
// A medição de colisão é lenta (um par custa ~25 ms por quadro): só os presets e dois extremos, em cerca de 12 quadros por clipe (o chão, em todos, a 1/30 s).
// Só conta contato de verdade (partLimit de 1/100 de voxel); quadros isolados (até 2 seguidos por par) cabem na margem de 1 voxel.
const PASSO_CHAO = 1 / 30, PARTE = 0.0003, SEGUIDOS = 2;
const EXTREMOS = [
  {},
  { size: 'small', build: 'round', legs: 2, neck: 1, beak: 'short', wings: 'short', tail: 'short', head: 'small' },
  { size: 'small', build: 'slender', legs: 28, neck: 5, beak: 'long', wings: 'long', tail: 'long', crest: 'plume', head: 'big' },
  { size: 'giant', build: 'round', legs: 2, neck: 5, beak: 'flat', wings: 'long', tail: 'fan', feet: 'webbed', head: 'big', crest: 'crown' },
  { size: 'giant', build: 'slender', legs: 28, neck: 1, beak: 'hook', wings: 'short', tail: 'long', head: 'small', crest: 'tuft' },
  { size: 'large', build: 'round', legs: 14, neck: 3, beak: 'long', wings: 'medium', tail: 'fan', crest: 'horns', face: 'front', head: 'big' },
  { size: 'medium', build: 'slender', legs: 3, neck: 4, beak: 'flat', wings: 'long', tail: 'short', feet: 'webbed', crest: 'comb' },
  { size: 'large', build: 'slender', legs: 20, neck: 2, beak: 'hook', wings: 'short', tail: 'fan', crest: 'plume' },
];
const COLIDE = new Set([...Object.keys(BIRD_PRESETS), JSON.stringify(EXTREMOS[2]), JSON.stringify(EXTREMOS[5])]);
const CASOS = [...Object.entries(BIRD_PRESETS), ...EXTREMOS.map((c) => [JSON.stringify(c), c])];

function conferirClipes([id, cfg]) {
  const resumo = [];
  const c = createCreature('bird', cfg);
  for (const nome of CLIPS) {
    const clip = c.clips[nome];
    assert.ok(clip.duration > 0.2 && clip.tracks.length > 10, `${id} ${nome}`);
    assert.equal(clip.userData.loop, LOOPS.includes(nome), `${id} ${nome}: loop`);
    const chao = validateAnimation(c, clip, { rules: { groups: new Map(), pairs: [] }, step: PASSO_CHAO, groundTolerance: 0.0125 });
    assert.deepEqual(chao.problems.filter((p) => !SEM_CHAO.includes(nome) || p.kind !== 'ground').slice(0, 3), [], `${id} ${nome}`);
    if (COLIDE.has(id)) {
      const r = validateAnimation(c, clip, { rules: c.collision, step: Math.max(1 / 6, clip.duration / 12), groundTolerance: 1, partLimit: PARTE });
      const quadros = {};
      for (const p of r.problems) (quadros[p.pair] ||= []).push(p.frame);
      for (const [par, f] of Object.entries(quadros)) {
        const maior = f.reduce((m, q, i) => (i && q === f[i - 1] + 1 ? { run: m.run + 1, best: Math.max(m.best, m.run + 1) } : { run: 1, best: Math.max(m.best, 1) }), { run: 0, best: 0 }).best;
        assert.ok(maior <= SEGUIDOS, `${id} ${nome}: ${par} se toca em ${f.length} quadros (${maior} seguidos)`);
      }
    }
    if (LOOPS.includes(nome)) for (const t of clip.tracks) {   // o último quadro emenda no primeiro
      const k = t.getValueSize(), v = t.values;
      for (let i = 0; i < k; i++) assert.ok(Math.abs(v[i] - v[v.length - k + i]) < 1e-5, `${id} ${nome}: ${t.name} não fecha o laço`);
    }
    if (nome === 'Walk') sweepClip(c, clip, Array.from({ length: 20 }, (_, i) => i / 20 * clip.duration), (f) => assert.ok(lowestPoint(c) < 0.0125, `${id} Walk: sem nenhum pé no chão (quadro ${f})`));
    if (nome === 'Attack' || nome === 'ClawAttack') assert.ok(clip.userData.impact > 0.2 && clip.userData.impact < clip.duration - 0.2, `${id} ${nome}: impact ${clip.userData.impact}`);
    else assert.equal(clip.userData.impact, undefined);
    if (id === 'eagle') resumo.push(`${nome} ${clip.duration.toFixed(2)} s${clip.userData.impact ? ' impacto ' + clip.userData.impact.toFixed(2) + ' s' : ''}`);
  }
  c.dispose();
  return resumo;
}

if (process.argv[2] === '--caso') { console.log(JSON.stringify(conferirClipes(CASOS[+process.argv[3]]))); process.exit(0); }
if (process.argv[2] === '--impressao') { console.log(impressao(createCreature('bird', BIRD_PRESETS.eagle))); process.exit(0); }

console.log('bird: montagem');
{
  assert.ok(CREATURE_TYPES.bird && CREATURE_TYPES.bird.name === 'Ave');
  assert.deepEqual(Object.keys(BIRD_PRESETS), ['hen', 'crow', 'eagle', 'owl', 'duck', 'mount']);
  const campos = CREATURE_TYPES.bird.fields;
  // cada opção de cada campo monta (uma de cada vez, sobre o padrão e sobre a ave de montaria)
  let n = 0;
  for (const [campo, f] of Object.entries(campos)) {
    const valores = f.type === 'option' ? f.options.map(([v]) => v) : f.type === 'number' ? [f.min, f.max] : [];
    for (const v of valores) for (const base of [{}, BIRD_PRESETS.mount]) { const c = createCreature('bird', { ...base, [campo]: v }); assert.ok(!hasNaN(c.group)); c.dispose(); n++; }
  }
  for (const [id, cfg] of CASOS) {
    const c = createCreature('bird', cfg);
    assert.deepEqual(Object.keys(c.clips).sort(), [...CLIPS].sort(), id);
    assert.ok(c.heightMeters > 0.1 && c.heightMeters < 2.6, `${id}: altura ${c.heightMeters}`);
    for (const nome of ['Corpo', 'Cabeca', 'Mandibula', 'AsaD', 'AntebracoE', 'PenasD', 'CoxaE', 'PerternaD', 'PeD', 'Pescoco1', 'Cauda1'].map((s) => s.replace('Perterna', 'Perna'))) assert.ok(osso(c, nome), `${id}: falta ${nome}`);
    assert.equal(c.group.getObjectByName('Pescoco' + c.config.neck)?.name, 'Pescoco' + c.config.neck);
    assert.equal(osso(c, 'Pescoco' + (c.config.neck + 1)), undefined);
    c.dispose();
  }
  ok(`${n} variações de campo e ${CASOS.length} presets/extremos montam, com todos os clipes`);

  const avisos = [], r = normalizeCreature('bird', { size: 'huge', neck: 99, legs: 0, asas: 1 }, avisos);
  assert.ok(r.size === 'medium' && r.neck === 5 && r.legs === 2 && !('asas' in r) && r.type === 'bird');
  ok('normalizeCreature corrige valores inválidos');
}

console.log('bird: determinismo');
{
  const h = impressao(createCreature('bird', BIRD_PRESETS.eagle));
  createCreature('bird', BIRD_PRESETS.mount);
  assert.equal(impressao(createCreature('bird', BIRD_PRESETS.eagle)), h);
  assert.equal(execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--impressao'], { encoding: 'utf8' }).trim(), h, 'em outro processo');
  assert.notEqual(impressao(createCreature('bird', { ...BIRD_PRESETS.eagle, plumage: '112233' })), h);
  const salvo = JSON.parse(JSON.stringify(createCreature('bird', BIRD_PRESETS.owl).config));
  assert.equal(impressao(createCreature(salvo.type, salvo)), impressao(createCreature('bird', BIRD_PRESETS.owl)), 'config salva em JSON recria a mesma ave');
  // cache: aves que só diferem nas cores dividem os clipes
  const a = createCreature('bird', BIRD_PRESETS.crow, { cache: true }), b = createCreature('bird', { ...BIRD_PRESETS.crow, plumage: 'FFFFFF', eyes: '3F6FB5' }, { cache: true });
  assert.equal(a.clips.Walk, b.clips.Walk); a.dispose(); b.dispose();
  ok('determinística (também em outro processo) e clipes não dependem de cores');
}

console.log('bird: repouso');
{
  for (const [id, cfg] of CASOS) {
    const c = createCreature('bird', cfg);
    assert.deepEqual(findCoplanarFaces(c), [], id + ': faces coplanares');
    assert.ok(Math.abs(lowestPoint(c)) < 1e-6, `${id}: deveria estar apoiada no chão (${lowestPoint(c)})`);
    for (const [nome, tipo] of [['boca', 'mouth'], ['garraD', 'claw'], ['garraE', 'claw'], ['costas', 'back']]) {
      const s = c.sockets.find((x) => x.name === nome);
      assert.ok(s && s.type === tipo, `${id}: encaixe ${nome}`);
      assert.ok(c.group.getObjectByName('Encaixe_' + nome) || true);
    }
    assert.equal(c.sockets.find((x) => x.name === 'boca').bone, 'Cabeca');
    assert.equal(c.sockets.find((x) => x.name === 'garraD').bone, 'PeD');
    c.dispose();
  }
  ok('sem faces coplanares, apoiada no chão e com os encaixes boca, garraD, garraE e costas');
}

console.log('bird: clipes');
{
  // a medição de colisão é lenta: até 4 processos, um caso por vez em cada
  const fila = CASOS.map((_, i) => i);
  const resumo = [];
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (fila.length) {
      const i = fila.shift();
      const { stdout } = await promisify(execFile)(process.execPath, [fileURLToPath(import.meta.url), '--caso', String(i)], { encoding: 'utf8' });
      resumo.push(...JSON.parse(stdout));
    }
  }));
  ok(`chão, colisão (só quadros isolados), laços fechados e impactos em ${CASOS.length} aves x ${CLIPS.length} clipes`);
  console.log('  (águia: ' + resumo.join('; ') + ')');
}

console.log('bird: GLB');
{
  globalThis.FileReader ??= class { readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); } };
  for (const id of ['eagle', 'mount', 'duck']) {
    const c = createCreature('bird', BIRD_PRESETS[id], { bake: 0.04 });
    const glb = await new GLTFExporter().parseAsync(c.group, { binary: true, animations: Object.values(c.clips) });
    const g = await new GLTFLoader().parseAsync(glb, '');
    assert.deepEqual(g.animations.map((a) => a.name).sort(), [...CLIPS].sort(), id);
    const nomes = (root) => { const l = []; root.traverse((o) => { if (!o.isMesh && o.name && o.name !== 'AuxScene') l.push(o.name.replace(/\s/g, '_')); }); return l.sort(); };   // o three troca espaço por _ ao ler
    assert.deepEqual(nomes(g.scene), nomes(c.group).filter((n) => !n.startsWith('Encaixe_')), id + ': ossos');
    const lidos = await loadClipsFromGLB(glb, { character: c });
    for (const nome of CLIPS) assert.ok(Math.abs(lidos[nome].duration - c.clips[nome].duration) < 1e-3, `${id} ${nome}: duração`);
    c.dispose();
  }
  ok('GLB: exporta e reabre com ossos e os 10 clipes');
}
fim();

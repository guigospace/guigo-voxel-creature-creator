// armas.mjs — armas nas criaturas: configuração, troca em jogo, armas do jogo, LOD, GLB, ataques, colisão e a criatura sem arma.
//
//   node testes/armas.mjs            → tudo (a colisão mede os cinco tipos em processos paralelos)
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Voxels } from 'guigo-voxel-engine';
import { ARCHETYPES, characterCache, findCoplanarFaces, registerWeapon } from 'guigo-voxel-rig';
import * as C from '../src/index.js';
import { ok, fim, impressao } from './comum.mjs';
import { impressoes, lerBase } from './base-sem-armas.mjs';
import { medir } from './colisao-armas.mjs';

if (process.argv[2] === '--medir') { console.log(JSON.stringify(medir(process.argv[3]))); process.exit(0); }
const medicoes = Promise.all(['quadruped', 'dragon', 'serpent', 'octopus', 'bird'].map((tipo) => new Promise((certo, erro) => execFile(process.execPath, [fileURLToPath(import.meta.url), '--medir', tipo], { maxBuffer: 1e8 },
  (e, saida) => (e ? erro(e) : certo(JSON.parse(saida)))))));

const { createCreature, createCreatureLOD, equipWeapons, normalizeCreature } = C;
const novo = (tipo, cfg, o) => createCreature(tipo, cfg, { warnings: [], ...o });
const V = 0.025, ponto = new THREE.Vector3();

console.log('sem arma');
{
  assert.deepEqual(impressoes(), lerBase());
  const c = novo('quadruped', { weapons: { boca: null } });
  assert.ok(!('weapons' in c.config)); assert.deepEqual(c.weapons, {});
  assert.ok(!novo('serpent', {}).clips.TailAttack, 'TailAttack da serpente só com arma na cauda');
  ok('as 30 predefinições são idênticas às de antes das armas (nós, malhas e clipes)');
}

console.log('configuração');
{
  const av = [], c = normalizeCreature('quadruped', { weapons: { boca: { id: 'sword1H', color1: '#c8ced6' }, costas: 'bow', cauda: { id: 'sumiu', archetype: 'dagger' } } }, av);
  assert.deepEqual(c.weapons, { boca: { id: 'sword1H', archetype: 'sword1H', color1: 'C8CED6' }, costas: { id: 'bow', archetype: 'bow' }, cauda: { id: 'dagger', archetype: 'dagger' } });
  assert.equal(av.length, 1); assert.match(av[0], /"sumiu" não registrada: usando a básica "dagger"/);
  for (const [tipo, armas, motivo] of [['quadruped', { boca: 'bow' }, /não vai no encaixe boca/], ['dragon', { boca: 'shield' }, /não vai/], ['serpent', { boca: 'crossbow' }, /não vai/], ['bird', { garraD: 'spear' }, /não vai/],
    ['octopus', { tentaculo9: 'dagger' }, /encaixe inexistente: tentaculo9/], ['quadruped', { boca: 'nada' }, /sem arma/]]) {
    const w = []; assert.ok(!('weapons' in normalizeCreature(tipo, { weapons: armas }, w))); assert.equal(w.length, 1); assert.match(w[0], motivo);
  }
  ok('normalização: cores, id desconhecido vira a básica do arquétipo, encaixes e arquétipos incompatíveis com aviso');

  const a = novo('dragon', { ...C.DRAGON_PRESETS.ice, weapons: { boca: 'dagger', cauda: { id: 'axe2H', color2: '5A3A2A', seed: 3 } } });
  const json = JSON.stringify(a.config), avisos = [], b = createCreature('dragon', JSON.parse(json), { warnings: avisos });
  assert.deepEqual(avisos, []); assert.equal(JSON.stringify(b.config), json); assert.equal(impressao(b), impressao(a));
  ok('ida e volta por JSON: a mesma criatura armada');

  for (const [tipo, ids] of Object.entries(C.SOCKET_ARCHETYPES)) for (const id of ids) assert.ok(C.acceptedArchetypes(tipo).includes(id));
  assert.ok(!C.acceptedArchetypes('mouth').some((id) => ['bow', 'crossbow', 'shield'].includes(id)));
  assert.deepEqual(C.weaponsForSocket('claw').sort(), ['dagger', 'sword1H', 'wand']);
  ok('arquétipos aceitos por tipo de encaixe');
}

console.log('troca em jogo');
{
  const c = novo('quadruped', C.QUADRUPED_PRESETS.dog), mixer = new THREE.AnimationMixer(c.group), corpo = c.group.getObjectByName('Malha_Corpo') || c.group.getObjectByName('Corpo').children.find((o) => o.isMesh);
  const antes = impressao(c), walk = mixer.clipAction(c.clips.Walk); walk.play(); mixer.update(0.4);
  const r = equipWeapons(c, { boca: 'sword1H' }, { mixer }), depois = r.actions.get(walk);
  assert.ok(depois && depois.isRunning() && Math.abs(depois.time - 0.4) < 1e-9);
  assert.equal(c.weapons.boca.name, 'Arma_sword1H'); assert.equal(c.group.getObjectByName('Corpo').children.find((o) => o.isMesh), corpo);
  const parado = novo('quadruped', C.QUADRUPED_PRESETS.dog); equipWeapons(parado, { boca: 'sword1H' });   // sem mixer: comparável em repouso
  assert.equal(impressao(parado), impressao(novo('quadruped', { ...C.QUADRUPED_PRESETS.dog, weapons: { boca: 'sword1H' } })), 'equipar = criar armado');
  equipWeapons(parado, { boca: null }); assert.equal(impressao(parado), antes, 'desarmar devolve a criatura de antes');
  const clipes = c.clips; equipWeapons(c, { boca: { id: 'sword1H', color1: 'AA0000' } }, { mixer }); assert.equal(c.clips.Attack, clipes.Attack, 'só a cor: os clipes ficam');
  equipWeapons(c, { costas: 'sword2H' }, { mixer }); assert.deepEqual(Object.keys(c.weapons).sort(), ['boca', 'costas'], 'só os encaixes citados mudam');
  equipWeapons(c, { boca: null, costas: null }, { mixer }); assert.deepEqual(c.weapons, {});
  ok('equipWeapons: animação em andamento, malhas do corpo mantidas, igual a criar armado, desarma por completo');

  const s = novo('serpent', { weapons: { cauda: 'dagger' } }); assert.ok(s.clips.TailAttack.userData.impact > 0);
  equipWeapons(s, { cauda: null }); assert.ok(!s.clips.TailAttack);
  const o = novo('octopus', { weapons: { tentaculo8: 'dagger' } }), w = []; o.updateConfig({ tentacles: 5 }, { warnings: w }); assert.ok(!o.config.weapons && w.length === 1);
  ok('TailAttack da serpente vem e vai com a arma; tentáculo que some leva a arma');
}

console.log('arma do jogo');
{
  registerWeapon({ id: 'ossoAfiado', archetype: 'sword1H', name: 'Osso afiado', colors: ['EDE6D0', '8A7A5A'], build: ({ color1, color2 }) => ({ voxels: new Voxels().box(-1, -4, -1, 1, 3, 1, color2).box(-1, 3, -1, 1, 20, 2, color1), points: { tip: [0, 20, 0] } }) });
  for (const [tipo, encaixe] of [['quadruped', 'boca'], ['dragon', 'cauda'], ['octopus', 'tentaculo1'], ['bird', 'garraD'], ['serpent', 'costas']]) {
    const c = novo(tipo, { weapons: { [encaixe]: { id: 'ossoAfiado' } } });
    if (encaixe === 'costas') { assert.ok(!c.config.weapons); continue; }   // a serpente não tem costas
    assert.equal(c.weapons[encaixe].name, 'Arma_ossoAfiado');
    const basica = novo(tipo, { weapons: { [encaixe]: 'sword1H' } }), nome = tipo === 'dragon' ? 'TailAttack' : tipo === 'bird' ? 'ClawAttack' : 'Attack';
    assert.equal(c.clips[nome].userData.impact, basica.clips[nome].userData.impact, 'mesmo golpe do arquétipo');
  }
  ok('arma registrada pelo jogo entra na pose e nos ataques do arquétipo');
}

console.log('ataques');
{
  const casos = [['quadruped', 'boca', 'sword1H', 'Attack'], ['dragon', 'boca', 'sword1H', 'Attack'], ['serpent', 'boca', 'sword1H', 'Attack'], ['bird', 'boca', 'dagger', 'Attack'], ['dragon', 'cauda', 'axe2H', 'TailAttack'],
    ['serpent', 'cauda', 'dagger', 'TailAttack'], ['octopus', 'tentaculo1', 'sword1H', 'Attack'], ['bird', 'garraD', 'dagger', 'ClawAttack']];
  const presets = { quadruped: C.QUADRUPED_PRESETS, dragon: C.DRAGON_PRESETS, serpent: C.SERPENT_PRESETS, octopus: C.OCTOPUS_PRESETS, bird: C.BIRD_PRESETS };
  for (const [tipo, encaixe, id, nome] of casos) for (const [p, cfg] of Object.entries(presets[tipo])) {
    const c = novo(tipo, { ...cfg, weapons: { [encaixe]: id } }), clip = c.clips[nome], mixer = new THREE.AnimationMixer(c.group), acao = mixer.clipAction(clip), arma = c.weapons[encaixe], imp = clip.userData.impact;
    acao.setLoop(THREE.LoopOnce); acao.clampWhenFinished = true; acao.play();
    const onde = (t) => { acao.paused = false; mixer.setTime(t); c.group.updateMatrixWorld(true); return arma.localToWorld(new THREE.Vector3(0, ARCHETYPES[id].envelope.max[1] * V, 0)); };
    const vel = (t) => onde(t + 0.01).distanceTo(onde(t - 0.01)) / 0.02;
    assert.ok(imp > 0.2 && imp < clip.duration * 0.75, `${tipo}/${p} ${nome}: impacto ${imp}`);
    let pico = 0; for (let t = imp - 0.12; t < imp; t += 0.01) pico = Math.max(pico, vel(t));
    let calma = Infinity; for (let t = 0.05; t < imp - 0.05; t += 0.01) calma = Math.min(calma, vel(t));
    assert.ok(pico > 1.5 && pico > 4 * calma, `${tipo}/${p} ${nome}: golpe a ${pico.toFixed(2)} m/s, antecipação a ${calma.toFixed(2)}`);
    // corte lateral: no contato a ponta anda para o lado do fio (+Z da arma)
    if (encaixe === 'boca' || encaixe === 'cauda') {
      const t = imp - 0.03, anda = onde(t + 0.01).sub(onde(t - 0.01)).normalize(), fio = new THREE.Vector3(0, 0, 1).applyQuaternion(arma.getWorldQuaternion(new THREE.Quaternion()));
      assert.ok(anda.dot(fio) > 0.5, `${tipo}/${p} ${nome}: fio × movimento ${anda.dot(fio).toFixed(2)}`);
    }
  }
  const o = novo('octopus', { weapons: { tentaculo1: 'dagger', tentaculo2: 'dagger', tentaculo7: 'dagger', tentaculo8: 'dagger' } }).clips.Attack;
  assert.equal(o.userData.impacts.length, 2); assert.equal(o.userData.impacts[0], o.userData.impact);
  ok('impacto gravado, antecipação e golpe rápido, fio na direção do movimento, em todas as predefinições');
}

console.log('cache, LOD, GLB e faces');
{
  const cache = characterCache(), armado = (cor) => novo('quadruped', { fur: cor, weapons: { boca: 'sword1H' } }, { cache }), a = armado('A0703A'), b = armado('222222'), d = novo('quadruped', {}, { cache });
  assert.equal(a.clips.Attack, b.clips.Attack); assert.notEqual(a.clips.Attack, d.clips.Attack);
  for (const x of [a, b, d]) x.dispose();
  const l = createCreatureLOD('quadruped', { weapons: { boca: 'sword1H' } }, { distances: [10, 30], cache });
  for (const nivel of [0, 1, 2]) { l.lod.setLevel(nivel); assert.ok(l.weapons.boca.visible, 'a arma aparece em todos os níveis'); }
  const chamadas = l.lod.drawCalls[2]; equipWeapons(l, { boca: null }); assert.equal(l.lod.drawCalls[2], chamadas - 1);
  equipWeapons(l, { boca: 'dagger' }); l.lod.setLevel(2); assert.ok(l.weapons.boca.visible && l.weapons.boca.name === 'Arma_dagger'); l.dispose();
  ok('cache separa armados de desarmados; LOD com a arma, trocada em jogo');

  globalThis.FileReader ||= class { readAsArrayBuffer(blob) { blob.arrayBuffer().then((r) => { this.result = r; this.onloadend(); }); } };
  const c = novo('quadruped', { ...C.QUADRUPED_PRESETS.dog, weapons: { boca: 'sword1H' } }, { bake: 1 });
  const glb = await new GLTFExporter().parseAsync(c.group, { binary: true, animations: Object.values(c.clips) });
  const g = await new Promise((certo, erro) => new GLTFLoader().parse(glb, '', certo, erro));
  assert.ok(g.scene.getObjectByName('Encaixe_boca').getObjectByName('Arma_sword1H'));
  const mixer = new THREE.AnimationMixer(g.scene); mixer.clipAction(g.animations.find((x) => x.name === 'Attack')).play(); mixer.setTime(0.49); g.scene.updateMatrixWorld(true);
  const m2 = new THREE.AnimationMixer(c.group); m2.clipAction(c.clips.Attack).play(); m2.setTime(0.49); c.group.updateMatrixWorld(true);
  assert.ok(g.scene.getObjectByName('Arma_sword1H').getWorldPosition(ponto).distanceTo(c.weapons.boca.getWorldPosition(new THREE.Vector3())) < 1e-3);
  ok('GLB: arma presa no encaixe, com a animação');

  for (const [tipo, armas] of [['quadruped', { boca: 'sword1H', costas: 'sword2H', cauda: 'dagger' }], ['dragon', { boca: 'axe2H', costas: 'shield', cauda: 'sword1H' }], ['serpent', { boca: 'dagger', cauda: 'dagger' }], ['octopus', { tentaculo1: 'sword1H', tentaculo2: 'shield' }], ['bird', { boca: 'dagger', garraD: 'dagger', garraE: 'dagger', costas: 'staff' }]]) {
    const x = novo(tipo, { weapons: armas }), faces = findCoplanarFaces(x);
    assert.equal(faces.length, findCoplanarFaces(novo(tipo, {})).length, `${tipo}: ${JSON.stringify(faces.slice(0, 2))}`);
  }
  ok('sem faces no mesmo plano entre a arma e o corpo');
}

console.log('colisão');
{
  const c = novo('quadruped', { weapons: { boca: 'sword1H' } });
  assert.ok(c.collision.pairs.some((p) => p.a === 'arma_boca' && p.b === 'corpo' && p.weapon));
  c.collision.registerPair('arma_boca', 'patasFrente', undefined, { weapon: true });
  // contatos rasos (menos de 1 voxel) que duram mais que alguns quadros: tolerados até 0,35 voxel; acima disso, só os conhecidos
  const todas = (await medicoes).flat(), fundas = todas.filter((x) => x.voxels > 1.001), longas = todas.filter((x) => !x.ok && x.voxels <= 1.001);
  assert.deepEqual(fundas.map((x) => `${x.caso} ${x.clipe} ${x.par} ${x.voxels.toFixed(2)}`), []);
  const CONHECIDOS = /^(duck\/claw\/|cat\/tail\/axe2H)/;   // pés palmados do pato rente à barriga; machado na cauda do gato sentado
  assert.deepEqual(longas.filter((x) => !CONHECIDOS.test(x.caso) && x.voxels > 0.35).map((x) => `${x.caso} ${x.clipe} ${x.par} ${x.voxels.toFixed(2)}`), []);
  ok(`${todas.length} medidas em todas as predefinições: nenhuma passa de 1 voxel; ${longas.length} contatos rasos demorados (${longas.filter((x) => CONHECIDOS.test(x.caso)).length} nos casos conhecidos)`);
}
fim();

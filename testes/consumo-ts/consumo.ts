// Confere que um projeto em TypeScript enxerga os tipos do pacote, do rig e do motor juntos.
import * as THREE from 'three';
import {
  createCreature, createCreatureLOD, registerCreatureType, normalizeCreature, creatureType, CREATURE_TYPES,
  type Creature, type CreatureOptions, type CreatureWithLOD, equipWeapons, weaponsForSocket, SOCKET_ARCHETYPES } from 'guigo-voxel-creature-creator';
import { characterCache, chainPose, validateAnimation, mountWeapons, type Rig, type RigDefinition, type RigSwapResult } from 'guigo-voxel-rig';
import { Voxels, mix } from 'guigo-voxel-engine';

const minhoca: RigDefinition = {
  id: 'minhoca',
  fields: { n: { type: 'number', default: 6, min: 2, max: 20 }, skin: { type: 'color', default: 'D88A8A' } },
  colors: ({ colors }) => ({ ring: mix(colors.skin, 'FFFFFF', 0.3) }),
  bones: [
    { name: 'Cabeca', pivot: [0, 0, 0], draw: (v: Voxels, { colors }) => v.box(-1, 0, 0, 1, 2, 3, colors.skin) },
    { chain: 'Corpo', parent: 'Cabeca', count: ({ cfg }) => cfg.n, pivot: [0, 0, 0], step: [0, 0, -2], draw: (v, { i, colors }) => v.box(-1, 0, -2, 1, 2, 0, i % 2 ? colors.ring : colors.skin) },
  ],
  clips: [{ create: ({ clip, chains }) => ({ Walk: clip('Walk', 1, [{ t: 0, p: chainPose(chains.Corpo, (t, i) => [0, 10 * Math.sin(i), 0]) }]) }) }],
};
const rig: Rig = registerCreatureType('minhoca', minhoca);
const opcoes: CreatureOptions = { cache: characterCache(), bake: 0 };
const c: Creature = createCreature('minhoca', { n: 9 }, opcoes);
const cena = new THREE.Scene(); cena.add(c.group);
const mixer = new THREE.AnimationMixer(c.group);
mixer.clipAction(c.clips.Walk).play();
const r: RigSwapResult = c.setPart('body', { n: 4 }, { mixer });
const cachorro: CreatureWithLOD = createCreatureLOD('quadruped', { tail: 3 }, { distances: [10, 30] });
const nivel: number = cachorro.lod.update(new THREE.PerspectiveCamera());
const presas: Record<string, THREE.Mesh | null> = mountWeapons(cachorro.group, cachorro.sockets, { boca: null });
const certo: boolean = validateAnimation(cachorro, cachorro.clips.Walk, { rules: cachorro.collision }).ok;
const cfg: Record<string, any> = normalizeCreature('quadruped', {});
console.log(rig.fields.n.max, r.changedClips, nivel, presas, certo, cfg.type, creatureType('quadruped').groups, Object.keys(CREATURE_TYPES));
// @ts-expect-error o tipo é obrigatório
createCreature();
// armas
const troca = equipWeapons(cachorro, { boca: { id: 'sword1H', color1: 'C8CED6' }, costas: null }, { mixer });
const lamina: THREE.Mesh | undefined = cachorro.weapons.boca;
const ids: string[] = [...weaponsForSocket('mouth'), ...SOCKET_ARCHETYPES.claw];
console.log(troca.changedClips, lamina, ids);

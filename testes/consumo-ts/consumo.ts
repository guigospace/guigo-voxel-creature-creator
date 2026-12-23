// Confere que um projeto em TypeScript enxerga os tipos do pacote, do rig e do motor juntos: os cinco tipos, as
// predefinições, um tipo próprio, o cache, o LOD, os encaixes e o que a interface usa (campos, grupos, paletas).
import * as THREE from 'three';
import {
  createCreature, createCreatureLOD, registerCreatureType, normalizeCreature, creatureType, CREATURE_TYPES,
  QUADRUPED_PRESETS, DRAGON_PRESETS, BIRD_PRESETS, SERPENT_PRESETS, OCTOPUS_PRESETS,
  type Creature, type CreatureOptions, type CreatureWithLOD, equipWeapons, weaponsForSocket, SOCKET_ARCHETYPES,
} from 'guigo-voxel-creature-creator';
import { characterCache, chainPose, validateAnimation, mountWeapons, type Rig, type RigDefinition, type RigField, type RigSwapResult } from 'guigo-voxel-rig';
import { Voxels, mix } from 'guigo-voxel-engine';

// ---------- um tipo próprio ----------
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

// ---------- os cinco tipos e as predefinições ----------
const TIPOS = ['quadruped', 'dragon', 'bird', 'serpent', 'octopus'] as const;
const predefinicoes: Record<(typeof TIPOS)[number], Record<string, Record<string, string | number | boolean>>> = {
  quadruped: QUADRUPED_PRESETS, dragon: DRAGON_PRESETS, bird: BIRD_PRESETS, serpent: SERPENT_PRESETS, octopus: OCTOPUS_PRESETS,
};
const nomes: string[] = [];
for (const tipo of TIPOS) {
  for (const [id, preset] of Object.entries(predefinicoes[tipo])) {
    const criatura: Creature = createCreature(tipo, preset, { cache: true });
    const mx = new THREE.AnimationMixer(criatura.group);
    for (const [clipe, clip] of Object.entries(criatura.clips)) {
      const umaVez: boolean = clip.userData.loop === false, impacto = clip.userData.impact as number | undefined;
      nomes.push(`${tipo}/${id}/${clipe}/${umaVez}/${impacto}`);
    }
    mx.clipAction(criatura.clips.Idle).play();
    nomes.push(criatura.config.name, String(criatura.config.type));
    criatura.dispose();
  }
}
const cavalo: Creature = createCreature('quadruped', QUADRUPED_PRESETS.horse);
const aguia: Creature = createCreature('bird', { ...BIRD_PRESETS.eagle, crest: 'plume' });
const serpente: Creature = createCreature('serpent', SERPENT_PRESETS.cobra);
const polvo: Creature = createCreature('octopus', OCTOPUS_PRESETS.kraken);
const dragao: Creature = createCreature('dragon', DRAGON_PRESETS.fire);
const alturas: number[] = [cavalo, aguia, serpente, polvo, dragao].map((x) => x.heightMeters);

// ---------- o que a interface usa: campos, grupos, paletas ----------
for (const [id, tipo] of Object.entries(CREATURE_TYPES)) {
  const campos: [string, RigField][] = Object.entries(tipo.fields);
  const grupos: [string, string[]][] = Object.entries(tipo.groups);
  const rotulos: Record<string, string> = { ...tipo.groupLabels };
  const paletas: Record<string, string[]> = { ...tipo.palettes };
  nomes.push(id, tipo.name, String(campos.length + grupos.length), Object.keys(rotulos).join(), Object.keys(paletas).join());
}
const campoNumero: RigField = creatureType('bird').fields.legs;
const limites: [number | undefined, number | undefined] = [campoNumero.min, campoNumero.max];
const padrao: Record<string, any> = creatureType('octopus').defaults;

// ---------- LOD, encaixes, validação, normalização ----------
const cachorro: CreatureWithLOD = createCreatureLOD('quadruped', { tail: 3 }, { distances: [10, 30] });
const nivel: number = cachorro.lod.update(new THREE.PerspectiveCamera());
const presas: Record<string, THREE.Mesh | null> = mountWeapons(cachorro.group, cachorro.sockets, { boca: null });
const certo: boolean = validateAnimation(cachorro, cachorro.clips.Walk, { rules: cachorro.collision }).ok;
const avisos: string[] = [];
const cfg: Record<string, any> = normalizeCreature('quadruped', { tail: 99, inventado: 1 }, avisos);
console.log(rig.fields.n.max, r.changedClips, nivel, presas, certo, cfg.type, creatureType('quadruped').groups, Object.keys(CREATURE_TYPES), nomes.length, alturas, limites, padrao, avisos);
// @ts-expect-error o tipo é obrigatório
createCreature();
// armas
const troca = equipWeapons(cachorro, { boca: { id: 'sword1H', color1: 'C8CED6' }, costas: null }, { mixer });
const lamina: THREE.Mesh | undefined = cachorro.weapons.boca;
const ids: string[] = [...weaponsForSocket('mouth'), ...SOCKET_ARCHETYPES.claw];
console.log(troca.changedClips, lamina, ids);

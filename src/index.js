// guigo-voxel-creature-creator — API pública.
/** @typedef {import('./creature.js').Creature} Creature */
/** @typedef {import('./creature.js').CreatureOptions} CreatureOptions */
/** @typedef {import('./lod.js').CreatureWithLOD} CreatureWithLOD */
import './types/builtin.js';   // registra os tipos do pacote

export { CREATURE_TYPES, creatureType, registerCreatureType, normalizeCreature, createCreature } from './creature.js';
export { createCreatureLOD } from './lod.js';
export { equipWeapons, SOCKET_ARCHETYPES, acceptedArchetypes, weaponsForSocket } from './weapons.js';
export { DRAGON_PRESETS } from './types/dragon.js';
export { BIRD_PRESETS } from './types/bird.js';
export { QUADRUPED_PRESETS } from './types/quadruped.js';
export { SERPENT_PRESETS } from './types/serpent.js';
export { OCTOPUS_PRESETS } from './types/octopus.js';

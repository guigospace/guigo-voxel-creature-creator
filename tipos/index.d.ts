export { createCreatureLOD } from "./lod.js";
export { DRAGON_PRESETS } from "./types/dragon.js";
export { BIRD_PRESETS } from "./types/bird.js";
export type Creature = import("./creature.js").Creature;
export type CreatureOptions = import("./creature.js").CreatureOptions;
export type CreatureWithLOD = import("./lod.js").CreatureWithLOD;
export { CREATURE_TYPES, creatureType, registerCreatureType, normalizeCreature, createCreature } from "./creature.js";

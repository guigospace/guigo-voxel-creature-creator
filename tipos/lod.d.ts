/** @typedef {import('guigo-voxel-rig').LODOptions} LODOptions */
/** @typedef {import('./creature.js').Creature & { lod: import('guigo-voxel-rig').CharacterLOD }} CreatureWithLOD */
/**
 * Como createCreature, com `lod`. Usa o cache compartilhado do rig, salvo `cache: false` (ou outro cache).
 * @param {string} type
 * @param {object} [cfg]
 * @param {LODOptions & { warnings?: string[] }} [options]
 * @returns {CreatureWithLOD}
 */
export function createCreatureLOD(type: string, cfg?: object, { warnings, ...options }?: LODOptions & {
    warnings?: string[];
}): CreatureWithLOD;
export type LODOptions = import("guigo-voxel-rig").LODOptions;
export type CreatureWithLOD = import("./creature.js").Creature & {
    lod: import("guigo-voxel-rig").CharacterLOD;
};

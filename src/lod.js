// lod.js — criaturas com níveis de detalhe, trocados pela distância à câmera (buildCharacterLOD, do rig).
//
//   const c = createCreatureLOD('quadruped', {}, { distances: [12, 35] });   // 3 níveis: completo, ½, ¼
//   c.lod.update(camera);                                                      // a cada quadro (ou a cada ~0,1 s)

import { buildCharacterLOD } from 'guigo-voxel-rig';
import { createCreature } from './creature.js';

/** @typedef {import('guigo-voxel-rig').LODOptions} LODOptions */
/** @typedef {import('./creature.js').Creature & { lod: import('guigo-voxel-rig').CharacterLOD }} CreatureWithLOD */

/**
 * Como createCreature, com `lod`. Usa o cache compartilhado do rig, salvo `cache: false` (ou outro cache).
 * @param {string} type
 * @param {object} [cfg]
 * @param {LODOptions & { warnings?: string[] }} [options]
 * @returns {CreatureWithLOD}
 */
export function createCreatureLOD(type, cfg = {}, { warnings, ...options } = {}) {
  return buildCharacterLOD((o) => createCreature(type, cfg, { ...o, warnings }), options);
}

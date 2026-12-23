// creature.js — registro dos tipos de criatura e a criação delas.
//
//   import { createCreature } from 'guigo-voxel-creature-creator';
//   const c = createCreature('quadruped', { tail: 6, fur: '6B4423' });
//   cena.add(c.group);
//   const mixer = new THREE.AnimationMixer(c.group);
//   mixer.clipAction(c.clips.Walk).play();
//
// Um tipo de criatura é um rig (defineRig, do guigo-voxel-rig): campos, medidas, ossos, partes voxel, encaixes, colisão
// e clipes. A criatura tem o mesmo formato do personagem humanoide: o jogo trata os dois do mesmo jeito.

import { buildRig, defineRig, isRig } from 'guigo-voxel-rig';

/** @typedef {import('guigo-voxel-rig').Rig} Rig */
/** @typedef {import('guigo-voxel-rig').RigDefinition} RigDefinition */
/**
 * Criatura montada: `group`, `clips`, `config` (com `type`), `measurements`, `heightMeters`, `sockets`, `collision`,
 * `setPart`, `updateConfig`, `addClip`, `removeClip`, `hasClip`, `cache` e `dispose`.
 * @typedef {import('guigo-voxel-rig').RigCharacter} Creature
 */
/** @typedef {import('guigo-voxel-rig').BuildRigOptions} CreatureOptions */

/**
 * Tipos registrados: id → rig (`fields`, `groups`, `palettes`, `defaults`… servem para montar a interface). Acrescente
 * com registerCreatureType.
 * @type {Record<string, Rig>}
 */
export const CREATURE_TYPES = {};

/**
 * Registra um tipo de criatura (ou substitui o de mesmo id; as criaturas já criadas não mudam).
 * @param {string} id usado em createCreature e gravado em `config.type`
 * @param {RigDefinition | Rig} rigDef definição (é conferida por defineRig) ou o resultado de defineRig
 * @returns {Rig}
 */
export function registerCreatureType(id, rigDef) {
  if (typeof id !== 'string' || !id) throw new TypeError('registerCreatureType: id ausente');
  if (typeof rigDef !== 'object' || rigDef === null) throw new TypeError(`registerCreatureType: "${id}" sem definição`);
  const rig = isRig(rigDef) && rigDef.id === id
    ? /** @type {Rig} */ (rigDef)
    : defineRig({ .../** @type {RigDefinition} */ (isRig(rigDef) ? /** @type {Rig} */ (rigDef).definition : rigDef), id });
  CREATURE_TYPES[id] = rig;
  return rig;
}

/**
 * Rig de um tipo registrado; lança um erro com os tipos disponíveis se não existir.
 * @param {string} type
 * @returns {Rig}
 */
export function creatureType(type) {
  if (!Object.prototype.hasOwnProperty.call(CREATURE_TYPES, type)) throw new Error(`tipo de criatura não registrado: "${type}" (há: ${Object.keys(CREATURE_TYPES).join(', ')})`);
  return CREATURE_TYPES[type];
}

/**
 * Completa e corrige uma configuração (um JSON salvo, por exemplo): campos ausentes ficam no padrão, valores inválidos
 * são ajustados e campos desconhecidos saem, com aviso. O resultado traz `type` e `name`.
 * @param {string} type
 * @param {object} [cfg]
 * @param {string[]} [warnings] se dado, recebe os avisos (senão eles vão para console.warn)
 * @returns {Record<string, any>}
 */
export function normalizeCreature(type, cfg = {}, warnings) {
  return creatureType(type).normalize(cfg, warnings);
}

/**
 * Cria uma criatura.
 * @param {string} type tipo registrado (CREATURE_TYPES), ex.: 'quadruped'
 * @param {object} [cfg]
 * @param {CreatureOptions} [options] bake, cache, warnings
 * @returns {Creature}
 */
export function createCreature(type, cfg = {}, options = {}) {
  return buildRig(creatureType(type), cfg, options);
}

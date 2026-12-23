/**
 * Registra um tipo de criatura (ou substitui o de mesmo id; as criaturas já criadas não mudam).
 * @param {string} id usado em createCreature e gravado em `config.type`
 * @param {RigDefinition | Rig} rigDef definição (é conferida por defineRig) ou o resultado de defineRig
 * @returns {Rig}
 */
export function registerCreatureType(id: string, rigDef: RigDefinition | Rig): Rig;
/**
 * Rig de um tipo registrado; lança um erro com os tipos disponíveis se não existir.
 * @param {string} type
 * @returns {Rig}
 */
export function creatureType(type: string): Rig;
/**
 * Completa e corrige uma configuração (um JSON salvo, por exemplo): campos ausentes ficam no padrão, valores inválidos
 * são ajustados e campos desconhecidos saem, com aviso. O resultado traz `type` e `name`.
 * @param {string} type
 * @param {object} [cfg]
 * @param {string[]} [warnings] se dado, recebe os avisos (senão eles vão para console.warn)
 * @returns {Record<string, any>}
 */
export function normalizeCreature(type: string, cfg?: object, warnings?: string[]): Record<string, any>;
/**
 * Cria uma criatura.
 * @param {string} type tipo registrado (CREATURE_TYPES), ex.: 'quadruped'
 * @param {object} [cfg]
 * @param {CreatureOptions} [options] bake, cache, warnings
 * @returns {Creature}
 */
export function createCreature(type: string, cfg?: object, options?: CreatureOptions): Creature;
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
export const CREATURE_TYPES: Record<string, Rig>;
export type Rig = import("guigo-voxel-rig").Rig;
export type RigDefinition = import("guigo-voxel-rig").RigDefinition;
/**
 * Criatura montada: `group`, `clips`, `config` (com `type`), `measurements`, `heightMeters`, `sockets`, `collision`,
 * `setPart`, `updateConfig`, `addClip`, `removeClip`, `hasClip`, `cache` e `dispose`.
 */
export type Creature = import("guigo-voxel-rig").RigCharacter;
export type CreatureOptions = import("guigo-voxel-rig").BuildRigOptions;

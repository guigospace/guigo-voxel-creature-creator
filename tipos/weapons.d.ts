/**
 * Troca armas de uma criatura (ou de uma criatura com LOD) sem recriá-la. Só os encaixes citados mudam; os clipes que
 * dependem da arma são refeitos e, com `mixer`, as ações em andamento passam para os novos no mesmo tempo e peso.
 * @template {import('guigo-voxel-rig').RigCharacter} C
 * @param {C} creature
 * @param {Record<string, SocketWeapon | string | null>} weapons encaixe → arma (`{ id, color1, color2, seed }` ou só o id); null desarma
 * @param {{ mixer?: THREE.AnimationMixer, warnings?: string[] }} [options]
 * @returns {ReturnType<C['updateConfig']>} como em `updateConfig` (`clips`, `actions`…)
 */
export function equipWeapons<C extends import("guigo-voxel-rig").RigCharacter>(creature: C, weapons: Record<string, SocketWeapon | string | null>, options?: {
    mixer?: THREE.AnimationMixer;
    warnings?: string[];
}): ReturnType<C["updateConfig"]>;
/**
 * Chave (graus) do osso `last` para ele ficar com a orientação `world` [inclinação, guinada, giro] em relação à criatura,
 * dadas as chaves `p` dos ossos acima dele. Serve para a lâmina na boca cortar na altura certa com o pescoço em qualquer pose.
 * @param {THREE.Object3D} root
 * @param {Record<string, number[]>} p
 * @param {string} last
 * @param {number[]} world
 * @returns {number[]}
 */
export function aimBone(root: THREE.Object3D, p: Record<string, number[]>, last: string, world: number[]): number[];
/**
 * Arquétipos básicos que cada tipo de encaixe aceita. Um arquétipo novo do jogo entra com `setArchetypePose(id, tipo, …)`
 * (do rig); `acceptedArchetypes(tipo)` lista tudo o que está valendo.
 * @type {Readonly<Record<'mouth' | 'tail' | 'tentacle' | 'claw' | 'back', readonly string[]>>}
 */
export const SOCKET_ARCHETYPES: Readonly<Record<"mouth" | "tail" | "tentacle" | "claw" | "back", readonly string[]>>;
export function acceptedArchetypes(type: string): string[];
export function weaponsForSocket(type: string): string[];
export function withWeapons(create: (ctx: RigClipContext) => Record<string, THREE.AnimationClip>): (ctx: RigClipContext) => Record<string, THREE.AnimationClip>;
export type SocketWeapon = import("guigo-voxel-rig").SocketWeapon;
export type RigClipContext = import("guigo-voxel-rig").RigClipContext;
export type Vec3 = [number, number, number];
import * as THREE from 'three';

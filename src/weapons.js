// weapons.js — armas nas criaturas: o que cada encaixe aceita, a pose de cada arquétipo nele e a troca em jogo.
//
//   const lobo = createCreature('quadruped', { ...QUADRUPED_PRESETS.wolf, weapons: { boca: { id: 'sword1H', color1: 'C8CED6' } } });
//   equipWeapons(lobo, { boca: 'dagger' }, { mixer });      // troca sem recriar; a animação continua
//   equipWeapons(lobo, { boca: null }, { mixer });          // desarma
//
// O combate é do jogo: o pacote prende a arma, segura e ataca (`clip.userData.impact`, em segundos). Uma arma do jogo
// (registerWeapon, do rig) entra nas poses e nos clipes do arquétipo dela. Sem armas, a criatura não muda em nada.
//
// Encaixes, por tipo (`socket.type`):
//   mouth     atravessada entre os dentes: cabo na boca, lâmina para a direita da criatura, fio para a frente
//   tail      na ponta, no prolongamento da cauda; fio para o lado em que o golpe varre
//   tentacle  no prolongamento do tentáculo; fio para baixo (o lado das ventosas)
//   claw      entre os dedos, com a ponta para a frente e a lâmina deitada
//   back      guardada: deitada na diagonal sobre o dorso, cabo para o lado da cabeça

import * as THREE from 'three';
import { ARCHETYPES, ARCHETYPE_IDS, listWeapons, setArchetypePose } from 'guigo-voxel-rig';
import 'guigo-voxel-rig/basic-weapons';

/** @typedef {import('guigo-voxel-rig').SocketWeapon} SocketWeapon */
/** @typedef {import('guigo-voxel-rig').RigClipContext} RigClipContext */
/** @typedef {[number, number, number]} Vec3 */

const VOXEL = 0.025, RAD = Math.PI / 180;
const BLADES = ['sword1H', 'sword2H', 'axe2H', 'spear', 'staff', 'dagger', 'wand'];

/**
 * Arquétipos básicos que cada tipo de encaixe aceita. Um arquétipo novo do jogo entra com `setArchetypePose(id, tipo, …)`
 * (do rig); `acceptedArchetypes(tipo)` lista tudo o que está valendo.
 * @type {Readonly<Record<'mouth' | 'tail' | 'tentacle' | 'claw' | 'back', readonly string[]>>}
 */
export const SOCKET_ARCHETYPES = Object.freeze({
  mouth: Object.freeze(BLADES),
  tail: Object.freeze([...BLADES]),
  tentacle: Object.freeze([...BLADES, 'shield']),
  claw: Object.freeze(['sword1H', 'dagger', 'wand']),
  back: Object.freeze(['sword1H', 'sword2H', 'shield', 'spear', 'axe2H', 'bow', 'crossbow', 'staff', 'dagger', 'wand']),
});

/** @param {string} type @returns {string[]} arquétipos (básicos e do jogo) com pose para o tipo de encaixe */
export const acceptedArchetypes = (type) => ARCHETYPE_IDS.filter((id) => ARCHETYPES[id].sockets && ARCHETYPES[id].sockets[type]);
/** @param {string} type @returns {string[]} ids das armas registradas que vão num tipo de encaixe */
export const weaponsForSocket = (type) => { const ids = acceptedArchetypes(type); return listWeapons().filter((w) => ids.includes(w.archetype)).map((w) => w.id); };

// ---------- poses (sistema do encaixe: X direita-esquerda, Y cima, Z frente; as frações evitam faces no mesmo plano) ----------
/** Cabo comprido para trás (lança, cajado): na ponta da cauda e do tentáculo, a arma avança para só 5 voxels dele ficarem por dentro. */
const butt = (id) => Math.max(0, -ARCHETYPES[id].envelope.min[1] - 5);
/** @type {Record<string, (id: string) => import('guigo-voxel-rig').SocketPose>} */
const POSES = {
  mouth: () => ({ mount: { x: [0, 1, 0], y: [-1, 0, 0], z: [0, 0, 1] }, offset: [-0.2, -0.88, -1.2] }),
  tail: (id) => ({ mount: { x: [0, -1, 0], y: [0, 0, -1], z: [1, 0, 0] }, offset: [0.07, 0.11, -2.5 - butt(id)] }),
  tentacle: (id) => ({ mount: { x: [1, 0, 0], y: [0, 0, 1], z: [0, -1, 0] }, offset: id === 'shield' ? [0.07, -1.2, 0.3] : [0.07, 0.11, 1.3 + butt(id)] }),   // em guarda, o escudo fica de frente
  claw: () => ({ mount: { x: [0, -1, 0], y: [0, 0, 1], z: [-1, 0, 0] }, offset: [0, 0, 0] }),
  back: (id) => {   // sistema das costas: -Z para fora do dorso, +Y para a cabeça
    if (id === 'shield') return { mount: { x: [-1, 0, 0], y: [0, 1, 0], z: [0, 0, -1] }, offset: [0.13, -4.11, 3.57] };
    const { min, max } = ARCHETYPES[id].envelope, a = 24 * RAD, s = Math.sin(a), c = Math.cos(a), grip = Math.min(10, 0.3 * (max[1] - min[1])) + min[1];   // quanto a pegada fica atrás do encaixe: a ponta do cabo não chega ao pescoço
    const y = /** @type {Vec3} */ ([-s, -c, 0]), flat = id === 'crossbow';
    // deitada: a espessura (x) sai do dorso; a besta fica de barriga para baixo
    return flat ? { mount: { x: [c, -s, 0], y, z: [0, 0, -1] }, offset: [-y[0] * grip, -y[1] * grip, -2.4] }
      : { mount: { x: [0, 0, -1], y, z: [-c, s, 0] }, offset: [-y[0] * grip, -y[1] * grip, id === 'staff' ? -1.6 : -1.15] };
  },
};
for (const [type, ids] of Object.entries(SOCKET_ARCHETYPES)) for (const id of ids) {
  if (!(ARCHETYPES[id].sockets && ARCHETYPES[id].sockets[type])) setArchetypePose(id, type, POSES[type](id));   // o que o jogo já definiu fica
}

/**
 * Troca armas de uma criatura (ou de uma criatura com LOD) sem recriá-la. Só os encaixes citados mudam; os clipes que
 * dependem da arma são refeitos e, com `mixer`, as ações em andamento passam para os novos no mesmo tempo e peso.
 * @template {import('guigo-voxel-rig').RigCharacter} C
 * @param {C} creature
 * @param {Record<string, SocketWeapon | string | null>} weapons encaixe → arma (`{ id, color1, color2, seed }` ou só o id); null desarma
 * @param {{ mixer?: THREE.AnimationMixer, warnings?: string[] }} [options]
 * @returns {ReturnType<C['updateConfig']>} como em `updateConfig` (`clips`, `actions`…)
 */
export function equipWeapons(creature, weapons, options = {}) {
  const next = { ...creature.config.weapons, ...weapons };
  return /** @type {any} */ (creature.updateConfig({ weapons: next }, options));
}

// ======================================================================================
// clipes de criatura armada: o que é comum a todos os tipos
// ======================================================================================
/**
 * Embrulha a fábrica de clipes de um tipo. Desarmada, devolve os clipes dela como são. Armada:
 *  - a boca que segura uma arma fica entreaberta na medida do cabo, em todos os clipes;
 *  - a arma nunca atravessa o chão: gira na boca, na garra ou na ponta da cauda o que faltar;
 *  - em Death ela tomba e fica deitada no chão.
 * @param {(ctx: RigClipContext) => Record<string, THREE.AnimationClip>} create
 * @returns {(ctx: RigClipContext) => Record<string, THREE.AnimationClip>}
 */
export const withWeapons = (create) => (ctx) => {
  const clips = create(ctx), held = Object.values(ctx.weapons);
  if (!held.length) return clips;
  const saved = [];
  ctx.root.traverse((o) => { if (o !== ctx.root) saved.push([o, o.position.clone(), o.quaternion.clone()]); });
  try { for (const clip of Object.values(clips)) settle(ctx, clip, held); }
  finally { for (const [o, p, q] of saved) { o.position.copy(p); o.quaternion.copy(q); } ctx.root.updateMatrixWorld(true); }
  return clips;
};

/**
 * Chave (graus) do osso `last` para ele ficar com a orientação `world` [inclinação, guinada, giro] em relação à criatura,
 * dadas as chaves `p` dos ossos acima dele. Serve para a lâmina na boca cortar na altura certa com o pescoço em qualquer pose.
 * @param {THREE.Object3D} root
 * @param {Record<string, number[]>} p
 * @param {string} last
 * @param {number[]} world
 * @returns {number[]}
 */
export function aimBone(root, p, last, world) {
  const quat = (r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * RAD, r[1] * RAD, r[2] * RAD, 'YXZ'));
  const key = (r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * RAD, r[1] * RAD, r[2] * RAD));
  const bone = root.getObjectByName(last), above = [], q = new THREE.Quaternion();
  for (let b = bone.parent; b && b !== root; b = b.parent) above.unshift(b);
  for (const b of above) { q.multiply(b.quaternion); if (p[b.name]) q.multiply(key(p[b.name])); }
  const e = new THREE.Euler().setFromQuaternion(q.multiply(bone.quaternion).invert().multiply(quat(world)));
  return [e.x / RAD, e.y / RAD, e.z / RAD];
}

const UP = new THREE.Vector3(0, 1, 0);
/** Contorno da arma (metros, no sistema do nó dela): os cantos da seção em cada altura do cabo à ponta. */
function outline(node) {
  const mesh = /** @type {THREE.Mesh} */ (node.children.find((c) => /** @type {any} */ (c).isMesh)), p = mesh.geometry.getAttribute('position'), rows = new Map();
  for (let i = 0; i < p.count; i++) {
    const y = Math.round(p.getY(i) / VOXEL), r = rows.get(y) || [Infinity, -Infinity, Infinity, -Infinity];
    rows.set(y, [Math.min(r[0], p.getX(i)), Math.max(r[1], p.getX(i)), Math.min(r[2], p.getZ(i)), Math.max(r[3], p.getZ(i))]);
  }
  mesh.updateMatrix();
  return [...rows].flatMap(([y, [x0, x1, z0, z1]]) => [[x0, z0], [x0, z1], [x1, z0], [x1, z1]].map(([x, z]) => new THREE.Vector3(x, y * VOXEL, z).applyMatrix4(mesh.matrix)));
}

function settle({ root }, clip, held) {
  const loop = clip.userData.loop !== false, dur = clip.duration;
  const bound = clip.tracks.map((track) => {
    const dot = track.name.lastIndexOf('.'), o = root.getObjectByName(track.name.slice(0, dot));
    return o && { track, o, prop: track.name.slice(dot + 1), at: /** @type {any} */ (track).createInterpolant() };
  }).filter(Boolean);
  const pose = (t) => { for (const { o, prop, at } of bound) o[prop].fromArray(at.evaluate(t)); root.updateMatrixWorld(true); };

  // a mandíbula segura o cabo: abertura fixa, na medida dele
  const mouth = held.find((w) => w.type === 'mouth'), jaw = bound.find((b) => b.track.name === 'Mandibula.quaternion');
  if (mouth && jaw) {
    const node = root.getObjectByName(mouth.node), far = Math.max(2, (node.position.z - jaw.o.position.z) / VOXEL - 1.2);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.min(0.6, Math.atan(1.9 / far)));
    const v = jaw.track.values;
    for (let i = 0; i < v.length; i += 4) q.toArray(v, i);
  }

  const world = new THREE.Quaternion(), origin = new THREE.Vector3(), v = new THREE.Vector3(), turn = new THREE.Quaternion(), axis = new THREE.Vector3();
  for (const w of held) {
    const b = bound.find((x) => x.o.name === w.node);
    if (!b) continue;
    const points = outline(b.o), times = new Set(b.track.times);
    for (let k = 0, n = Math.max(1, Math.round(dur * 60)); k <= n; k++) times.add(Math.fround(k / n * dur));
    const list = [...times].sort((x, y) => x - y).filter((t, i, a) => !i || t - a[i - 1] > 1e-4), values = [];
    const lowest = (q) => { let low = Infinity, at = null; for (const p of points) { v.copy(p).applyQuaternion(q); if (v.y < low) { low = v.y; at = p; } } return { low, at }; };
    /** Ergue a arma em torno da pegada até ela não passar do chão. */
    const lift = (q, floor) => {
      const { low, at } = lowest(q);
      if (origin.y + low >= floor) return q;
      axis.copy(at).applyQuaternion(q).cross(UP).normalize();
      if (axis.lengthSq() < 0.5) return q;
      const base = q.clone(), ax = axis.clone(), h = origin.y;
      const height = (a) => h + lowest(q.copy(base).premultiply(turn.setFromAxisAngle(ax, a))).low;
      // o menor giro que basta; se nenhum bastar (pegada rente ao chão), o que afunda menos
      let hi = 0, best = -Infinity, found = false;
      for (let a = 0; a <= 150 * RAD && !found; a += 5 * RAD) { const y = height(a); if (y > best + 1e-5) { best = y; hi = a; } found = y >= floor; }
      if (found) { let lo = hi - 5 * RAD; for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2; if (height(mid) >= floor) hi = mid; else lo = mid; } }
      return q.copy(base).premultiply(turn.setFromAxisAngle(ax, hi));
    };
    // Death: a orientação final, deitada no chão, no sistema do osso
    let lying = null;
    if (!loop && clip.name === 'Death' && w.type !== 'back') { pose(dur); lying = lieDown(b.o, w, lift, origin, world); }
    for (const t of list) {
      pose(t);
      if (lying) { const u = THREE.MathUtils.smoothstep(t / dur, w.archetype === 'shield' ? 0.05 : 0.3, w.archetype === 'shield' ? 0.32 : 0.62); b.o.quaternion.slerp(lying, u); b.o.updateMatrixWorld(true); }
      b.o.getWorldQuaternion(world); b.o.getWorldPosition(origin);
      const q = lift(world.clone(), 0.25 * VOXEL);
      if (q.angleTo(world) > 1e-5) b.o.quaternion.copy(b.o.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
      const n = values.length;
      if (n && b.o.quaternion.x * values[n - 4] + b.o.quaternion.y * values[n - 3] + b.o.quaternion.z * values[n - 2] + b.o.quaternion.w * values[n - 1] < 0) values.push(-b.o.quaternion.x, -b.o.quaternion.y, -b.o.quaternion.z, -b.o.quaternion.w);
      else values.push(b.o.quaternion.x, b.o.quaternion.y, b.o.quaternion.z, b.o.quaternion.w);
    }
    clip.tracks[clip.tracks.indexOf(b.track)] = new THREE.QuaternionKeyframeTrack(b.track.name, list, values);
  }
}

/** Orientação (no osso) de uma arma deitada de chapa no chão, com a ponta para onde ela já aponta (ou para a frente da cabeça). */
function lieDown(node, w, lift, origin, world) {
  const mesh = node.children.find((c) => /** @type {any} */ (c).isMesh);
  node.getWorldPosition(origin); node.getWorldQuaternion(world);
  const full = world.clone().multiply(mesh.quaternion), tip = UP.clone().applyQuaternion(full);
  if (w.type === 'mouth' && w.envelope.min[1] < -8) {   // cabo comprido: de través em relação à linha corpo-pegada, para não voltar pelo corpo
    let body = node; while (body.parent && body.parent.parent && body.parent.name !== 'Raiz' && body.name !== 'Corpo') body = body.parent;
    const out = body.getWorldPosition(new THREE.Vector3()).sub(origin).setY(0).cross(UP);
    if (out.lengthSq() > 1e-6) tip.copy(out.dot(tip) < 0 ? out.negate() : out);
  }
  else if (w.type === 'mouth') { tip.set(0, 0, 1).applyQuaternion(node.parent.getWorldQuaternion(new THREE.Quaternion())).addScaledVector(UP.clone().applyQuaternion(full).setY(0), 0.6); }
  tip.y = 0; if (tip.lengthSq() < 1e-4) tip.set(0, 0, 1);
  tip.normalize();
  const len = w.envelope.max[1] * VOXEL, shield = w.archetype === 'shield', droop = shield ? 0 : Math.asin(THREE.MathUtils.clamp(origin.y / len, 0, 0.9));
  tip.multiplyScalar(Math.cos(droop)).setY(-Math.sin(droop));
  const flat = new THREE.Vector3(1, 0, 0).applyQuaternion(full), side = new THREE.Vector3().crossVectors(UP, tip).normalize(), x = new THREE.Vector3().crossVectors(tip, side);
  if (x.dot(flat) < 0) { x.negate(); side.negate(); }
  if (shield) x.crossVectors(tip, UP);   // com a face para cima
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, tip, new THREE.Vector3().crossVectors(x, tip))).multiply(mesh.quaternion.clone().invert());
  lift(q, 0.25 * VOXEL);
  return node.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q);
}

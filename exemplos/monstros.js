// monstros.js — monstros clássicos de RPG feitos como um jogo faria: tipos novos registrados com registerCreatureType.
//
//   import './exemplos/monstros.js';
//   const m = createCreature('slime', { crown: true });     // slime, spider, mimic, eye, golem, skeleton, hydra
//
// Todos têm Idle, Walk, Attack (com userData.impact), Hit e Death. A galeria é exemplos/monstros.html.

import * as THREE from 'three';
import { mix, darken, hash } from 'guigo-voxel-engine';
import { chainPose } from 'guigo-voxel-rig';
import { registerCreatureType } from 'guigo-voxel-creature-creator';

const VOXEL = 0.025, TAU = 2 * Math.PI, RAD = Math.PI / 180;
const SIDES = /** @type {[string, number][]} */ ([['D', -1], ['E', 1]]);   // o lado direito da criatura é -X
const lighten = (c, t) => mix(c, 'FFFFFF', t);
const smooth = (a, b, u) => { const t = Math.min(1, Math.max(0, (u - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Curva por pontos [[u, valor]…], suave entre eles. */
const curve = (pts, u) => { let i = 1; while (i < pts.length - 1 && u > pts[i][0]) i++; const [a, x] = pts[i - 1], [b, y] = pts[i]; return x + (y - x) * smooth(a, b, u); };
/** Pinta o voxel mais à frente da coluna (x, y): rostos sem relevo. */
function paint(v, cells, c, glow = false) {
  for (const [x, y] of cells) { let z = -Infinity; for (const q of v.cells.values()) if (q.x === x && q.y === y && q.z > z) z = q.z; if (z > -Infinity) v.set(x, y, z, c, glow); }
}
const rect = (x0, y0, x1, y1) => { const r = []; for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) r.push([x, y]); return r; };
const color = (label, value, palette, group = 'body') => ({ type: 'color', label, group, default: value, palette });

/** Clipe amostrado: fn(u) → { p, lift, x, z, air }. A raiz sobe ou desce até o ponto mais baixo da pose ficar no chão
 *  (+ lift voxels); com `air`, lift é só o deslocamento da altura de repouso. */
function sampler({ root, clip, bones }) {
  const nodes = bones.map((n) => root.getObjectByName(n)), rest = new Map(nodes.map((o) => [o.name, o.quaternion.clone()]));
  const base = nodes[0], y0 = base.position.y, v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const lowest = (p) => {
    for (const o of nodes) { const r = p[o.name] || [0, 0, 0]; o.quaternion.copy(rest.get(o.name)).multiply(q.setFromEuler(e.set(r[0] * RAD, r[1] * RAD, r[2] * RAD))); }
    root.updateMatrixWorld(true);
    let low = Infinity;
    for (const o of nodes) for (const c of o.children) {
      if (!c.isMesh || !c.geometry.getAttribute('position')) continue;
      const a = c.geometry.getAttribute('position');
      for (let i = 0; i < a.count; i++) low = Math.min(low, v.fromBufferAttribute(a, i).applyMatrix4(c.matrixWorld).y);
    }
    for (const o of nodes) o.quaternion.copy(rest.get(o.name));
    root.updateMatrixWorld(true);
    return low;
  };
  return (name, dur, fn, { loop = true, impact, scale } = {}) => {
    const n = Math.round(dur * 20), keys = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, k = fn(u);
      keys.push({ t: u * dur, x: (k.x || 0) * VOXEL, z: (k.z || 0) * VOXEL, y: (k.air ? 0 : -lowest(k.p)) + (k.lift || 0) * VOXEL, p: k.p });
    }
    const c = clip(name, dur, keys, loop);
    if (impact) c.userData.impact = impact * dur;
    for (const [bone, f] of Object.entries(scale || {})) c.tracks.push(new THREE.VectorKeyframeTrack(bone + '.scale', keys.map((k) => k.t), keys.flatMap((k) => f(k.t / dur))));
    return c;
  };
}

// ====================================================================================== slime
registerCreatureType('slime', {
  id: 'slime', name: 'Slime',
  fields: {
    size: { type: 'number', label: 'Tamanho', group: 'body', default: 9, min: 6, max: 20 },
    crown: { type: 'boolean', label: 'Coroa', group: 'body', default: false },
    skin: color('Gosma', '5BC25A', 'skin'),
  },
  groups: { body: 'Corpo' }, palettes: { skin: ['5BC25A', '4FA3E0', 'E0608A', 'E8A53C', '8A5CC8', '4A4A5A'] },
  bones: [
    { name: 'Corpo', pivot: [0, 0, 0], draw: (v, { cfg, colors }) => {
      const R = cfg.size, c = colors.skin, h = R * 0.4;
      v.cylinder(0, 0, 0, 1, R + 0.6, darken(c, 0.72));
      v.ellipsoid(0, h, 0, R, R, R, (x, y, z) => (y < 0 ? null : hash(x, y, z) > 0.985 ? lighten(c, 0.45) : mix(darken(c, 0.78), lighten(c, 0.22), y / (R + h))));
      const e = Math.max(1, Math.round(R / 7)), ey = Math.round(h * 0.9), ex = Math.round(R * 0.32);
      for (const s of [-1, 1]) {
        const x0 = s < 0 ? -ex - e : ex; paint(v, rect(x0, ey, x0 + e, ey + 2 * e + 1), '1B2A1E'); paint(v, [[x0 + (s < 0 ? 0 : e - 1), ey + 2 * e]], 'FFFFFF');
      }
      paint(v, rect(-e, ey - e - 1, e, ey - 1), '1B2A1E'); paint(v, rect(-e, ey - e - 1, e, ey - e), 'D8506A');
      paint(v, rect(-Math.round(R * 0.5), Math.round(h + R * 0.55), -Math.round(R * 0.5) + 2 * e, Math.round(h + R * 0.55) + e), 'F4FFF2');
    } },
    { name: 'Coroa', parent: 'Corpo', when: ({ cfg }) => cfg.crown, pivot: ({ cfg }) => [0.02, Math.round(cfg.size * 1.4) - 1.03, 0.02], draw: (v, { cfg }) => {
      const r = Math.max(3, cfg.size * 0.42);
      v.cylinder(0, 0, 0, 5, r, (x, y, z) => (Math.hypot(x + 0.5, z + 0.5) < r - 1.3 ? null : y > 2 && Math.floor((Math.atan2(z + 0.5, x + 0.5) + 7) * 2.6) % 2 ? null : y === 1 && (x + z) % 3 === 0 ? 'D83A4A' : 'E8B931'));
    } },
  ],
  clips: [{ name: 'base', create: (ctx) => {
    const S = sampler(ctx), sq = (s) => [1 / Math.sqrt(s), s, 1 / Math.sqrt(s)], still = { p: {}, air: true };
    const hop = [[0, 1], [0.18, 0.7], [0.36, 1.25], [0.55, 1.05], [0.74, 0.68], [0.88, 1.1], [1, 1]];
    const melt = (u) => { const s = curve([[0, 1], [0.2, 1.3], [0.55, 0.16], [1, 0.1]], u), w = curve([[0, 1], [0.2, 0.88], [0.55, 1.45], [1, 1.6]], u); return [w, s, w]; };
    const tilt = (u) => curve([[0, 0], [0.2, -14], [0.5, 22], [0.7, 0], [1, 0]], u), slam = (u) => curve([[0, 1], [0.2, 0.55], [0.38, 1.4], [0.6, 1.1], [0.72, 0.5], [0.88, 1.15], [1, 1]], u);
    const air = (u) => (u > 0.24 && u < 0.7 ? Math.sin(Math.PI * (u - 0.24) / 0.46) : 0);
    return {
      Idle: S('Idle', 1.6, () => still, { scale: { Corpo: (u) => sq(1 + 0.07 * Math.sin(TAU * u)) } }),
      Walk: S('Walk', 0.9, (u) => ({ ...still, lift: 7 * air(u) }), { scale: { Corpo: (u) => sq(curve(hop, u)) } }),
      Attack: S('Attack', 1.1, (u) => { const a = tilt(u); return { air: true, lift: Math.max(13 * air(u), (ctx.cfg.size + 1.6) * Math.sin(Math.abs(a) * RAD) / Math.sqrt(slam(u))), z: curve([[0, 0], [0.24, -3], [0.62, 16], [0.75, 16], [1, 0]], u), p: { Corpo: [a, 0, 0] } }; },   // inclinado, a beirada não afunda no chão
        { loop: false, impact: 0.66, scale: { Corpo: (u) => sq(slam(u)) } }),
      Hit: S('Hit', 0.5, (u) => ({ air: true, z: -4 * Math.sin(Math.PI * u), p: {} }), { loop: false, scale: { Corpo: (u) => sq(1 - 0.35 * Math.sin(TAU * 1.5 * u) * (1 - u)) } }),
      Death: S('Death', 1.4, (u) => ({ air: true, p: {} }), { loop: false, scale: { Corpo: (u) => melt(u), ...(ctx.has('Coroa') ? { Coroa: (u) => melt(u).map((x) => 1 / x) } : {}) } }),   // a coroa fica inteira sobre a poça
    };
  } }],
});

// ====================================================================================== aranha gigante
const LEGS = [1, 2, 3, 4];
registerCreatureType('spider', {
  id: 'spider', name: 'Aranha gigante',
  fields: { skin: color('Corpo', '3A2E3A', 'skin'), mark: color('Marca', 'C8323A', 'mark'), eyes: color('Olhos', 'FF4A3A', 'mark') },
  groups: { body: 'Corpo' }, palettes: { skin: ['3A2E3A', '5A3B22', '2E4A3A', '8A7A6A'], mark: ['C8323A', 'E8B931', '7ACB4A', 'B04AE0', 'FF4A3A'] },
  bones: [
    { name: 'Corpo', pivot: [0, 10, 0], draw: (v, { colors: c }) => {
      v.ellipsoid(0, 0, 0, 6, 4, 7, (x, y, z) => (hash(x, y, z) > 0.86 ? lighten(c.skin, 0.12) : y > 1 && Math.abs(x + 0.5) < 1.2 ? darken(c.skin, 0.75) : c.skin));
      paint(v, [...rect(-3, 0, -1, 2), ...rect(1, 0, 3, 2)], c.eyes, true); paint(v, [[-4, 2], [3, 2], [-2, 3], [1, 3], [-5, 0], [4, 0]], c.eyes, true);
    } },
    { name: 'Abdomen', parent: 'Corpo', pivot: [0.03, 1.03, -5], rotation: [16, 0, 0], draw: (v, { colors: c }) => {
      v.ellipsoid(0, 3, -9, 9, 8, 10, (x, y, z) => {
        const w = Math.abs(x + 0.5), k = -z - 9;
        if (y > 5 && (w < 1.2 + Math.abs(k) * 0.55 && Math.abs(k) < 6)) return c.mark;   // ampulheta
        return hash(x, y, z) > 0.88 ? lighten(c.skin, 0.18) : (Math.floor((z + 40) / 3) % 2 && y < 5 ? darken(c.skin, 0.8) : c.skin);
      });
      v.box(-1, 1, -21, 1, 3, -18, darken(c.skin, 0.6));
    } },
    ...SIDES.map(([id, s]) => ({ name: 'Presa' + id, parent: 'Corpo', pivot: [s * 2.05, -1.5, 5.5], draw: (v, { colors: c }) => {
      v.box(-1, -3, -1, 1, 1, 2, lighten(c.skin, 0.15)); v.box(s < 0 ? 0 : -1, -6, 0, s < 0 ? 1 : 0, -3, 1, 'E8DCC0');
    } })),
    ...SIDES.flatMap(([id, s]) => LEGS.flatMap((i) => [
      { name: `Quadril${id}${i}`, parent: 'Corpo', pivot: [s * 4.5, 0.1 * i, 5 - 2.6 * (i - 1) - 0.5], rotation: [0, -s * [52, 18, -18, -50][i - 1], 0] },
      { name: `Femur${id}${i}`, parent: `Quadril${id}${i}`, pivot: [0, 0, 0], rotation: [0, 0, s * 42], draw: (v, { colors: c }) => v.box(s < 0 ? -12 : 0, -1, -1, s < 0 ? 0 : 12, 1, 1, (x) => (Math.abs(x) > 9 ? c.mark : c.skin)) },
      { name: `Tibia${id}${i}`, parent: `Femur${id}${i}`, pivot: [s * 11.5, 0.05, 0.05], rotation: [0, 0, -s * 108], draw: (v, { colors: c }) => {
        v.box(s < 0 ? -12 : -1, -1, -1, s < 0 ? 1 : 12, 1, 1, (x) => (Math.abs(x) % 6 < 2 ? lighten(c.skin, 0.25) : c.skin)); v.box(s < 0 ? -19 : 12, 0, 0, s < 0 ? -12 : 19, 1, 1, darken(c.skin, 0.7));
      } },
    ])),
  ],
  sockets: [{ name: 'costas', type: 'back', bone: 'Abdomen', position: [0, 11, -9] }],
  clips: [{ name: 'base', create: (ctx) => {
    const S = sampler(ctx);
    const legs = (p, f) => { for (const [id, s] of SIDES) for (const i of LEGS) { const [yaw, up, knee] = f(s, i); p[`Quadril${id}${i}`] = [0, s * yaw, 0]; p[`Femur${id}${i}`] = [0, 0, s * up]; p[`Tibia${id}${i}`] = [0, 0, -s * knee]; } return p; };
    const step = (u, sw, h) => legs({ Corpo: [0, 0, 1.5 * Math.sin(TAU * u)], Abdomen: [3 * Math.sin(2 * TAU * u), 0, 0], PresaD: [8 * Math.sin(TAU * u), 0, 0], PresaE: [-8 * Math.sin(TAU * u), 0, 0] },
      (s, i) => { const w = TAU * (u + ((i % 2 === 0) === (s > 0) ? 0 : 0.5) + 0.04 * i); return [sw * Math.cos(w), Math.max(0, -Math.sin(w)) * -h * -1, 0]; });
    return {
      Idle: S('Idle', 2.4, (u) => ({ p: legs({ Corpo: [1.5 * Math.sin(TAU * u), 0, 0], Abdomen: [4 * Math.sin(TAU * u + 1), 0, 0], PresaD: [-6 + 6 * Math.sin(2 * TAU * u), 0, 4], PresaE: [-6 + 6 * Math.sin(2 * TAU * u + 2), 0, -4] }, (s, i) => [0, 2 * Math.sin(TAU * u), 4 * Math.sin(TAU * u)]) })),
      Walk: S('Walk', 0.7, (u) => ({ p: step(u, 17, 22) })),
      Run: S('Run', 0.4, (u) => ({ p: step(u, 25, 28) })),
      Attack: S('Attack', 1.1, (u) => {   // empina com as patas da frente erguidas e crava as presas
        const r = curve([[0, 0], [0.38, 1], [0.46, 1], [0.58, -0.25], [0.72, -0.25], [1, 0]], u), o = curve([[0, 0], [0.4, 1], [0.56, 0], [1, 0]], u);
        return { z: curve([[0, 0], [0.4, -4], [0.56, 11], [0.72, 11], [1, 0]], u), p: legs({ Corpo: [-30 * r, 0, 0], Abdomen: [22 * r, 0, 0], PresaD: [-45 * o, 0, -18 * o], PresaE: [-45 * o, 0, 18 * o] },
          (s, i) => (i === 1 ? [-14 * r, 48 * Math.max(0, r), -45 * Math.max(0, r)] : i === 2 ? [0, 12 * r, 0] : [0, -16 * r, -14 * r])) };
      }, { loop: false, impact: 0.57 }),
      Hit: S('Hit', 0.45, (u) => { const h = Math.sin(Math.PI * u); return { z: -4 * h, p: legs({ Corpo: [-10 * h, 0, 7 * h], Abdomen: [-10 * h, 0, 0] }, () => [0, 12 * h, 14 * h]) }; }, { loop: false }),
      Death: S('Death', 1.5, (u) => {   // vira de barriga para cima e encolhe as patas
        const t = smooth(0.05, 0.5, u), k = smooth(0.35, 0.85, u);
        return { lift: 9 * Math.sin(Math.PI * t), p: legs({ Corpo: [0, 0, 180 * t], Abdomen: [-14 * t, 0, 0] }, (s, i) => [0, 28 * k + 5 * Math.sin(20 * u + i) * (1 - k), 42 * k]) };
      }, { loop: false }),
    };
  } }],
});

// ====================================================================================== mímico
registerCreatureType('mimic', {
  id: 'mimic', name: 'Mímico',
  fields: { wood: color('Madeira', '7A4E2A', 'wood'), metal: color('Ferragens', 'C9A227', 'metal'), tongue: color('Língua', 'C8466A', 'flesh') },
  groups: { body: 'Corpo' }, palettes: { wood: ['7A4E2A', '4A3324', '5A2A2E', '6A6A72'], metal: ['C9A227', '9AA3AD', '3A3A42'], flesh: ['C8466A', '7A4AB0', '5AA04A'] },
  bones: [
    { name: 'Corpo', pivot: [0, 0, 0], draw: (v, { colors: c }) => {
      v.box(-11, 0, -7, 11, 11, 8, (x, y, z) => {
        const metal = x < -9 || x > 8 || y === 0 || y === 10;
        if (x > -10 && x < 9 && z > -6 && z < 7 && y > 5) return null;
        return metal ? ((x + y + z) % 5 === 0 ? lighten(c.metal, 0.3) : c.metal) : y % 4 === 3 ? darken(c.wood, 0.7) : hash(x >> 2, y >> 2, z >> 2) > 0.6 ? lighten(c.wood, 0.07) : c.wood;
      });
      v.box(-9, 5, -5, 9, 7, 7, (x, y, z) => mix('3A1020', '7A2040', hash(x, y, z)));   // goela
      for (let x = -9; x < 8; x += 3) { v.box(x, 11, 6, x + 2, 13, 7, 'F2EAD0'); v.set(x + (x < 0 ? 1 : 0), 13, 6, 'FFFFFF'); }
      for (const x of [-11, 10]) for (let z = -4; z < 6; z += 4) v.box(x, 11, z, x + 1, 13, z + 2, 'F2EAD0');
    } },
    { name: 'Tampa', parent: 'Corpo', pivot: [0.03, 11.05, -6.95], draw: (v, { colors: c }) => {
      v.box(-11, 0, 0, 11, 8, 15, (x, y, z) => {
        const d = Math.hypot((z - 7) / 7.6, y / 7.6); if (d > 1.02) return null;
        if (x > -10 && x < 9 && y < 4 && z > 0 && z < 14) return y === 3 ? '4A1428' : null;
        return x < -9 || x > 8 || y === 0 || (x > -6 && x < -3) || (x > 1 && x < 4) ? c.metal : Math.floor(z / 4) % 2 ? darken(c.wood, 0.8) : c.wood;
      });
      v.box(-2, -3, 14, 2, 3, 16, c.metal); v.box(-1, -2, 15, 1, 1, 16, '1A1214');
      for (let x = -8; x < 8; x += 3) if (x < -3 || x > 1) v.box(x, -2, 13, x + 1, 0, 14, 'F2EAD0');
      for (const x of [-5, 3]) { v.box(x - 1, 0, 9, x + 3, 3, 12, 'F6F1E6'); v.box(x, 0, 12, x + 2, 2, 13, 'FFD23A', true); v.box(x + (x < 0 ? 1 : 0), 0, 13, x + (x < 0 ? 2 : 1), 2, 14, '1A1214'); }   // olhos sob a tampa
    } },
    { chain: 'Lingua', parent: 'Corpo', count: 7, pivot: [0.05, 8, 0.09], step: ({ i }) => [i % 2 ? 0.04 : -0.04, 0.03, 4], draw: (v, { colors: c, i, last }) => {
      const w = last ? 2 : 3; v.box(-w, 0, -1, w, 2, last ? 3 : 4, (x, y) => (y && Math.abs(x + 0.5) < 1 ? darken(c.tongue, 0.75) : i % 2 ? c.tongue : lighten(c.tongue, 0.08)));
    } },
  ],
  clips: [{ name: 'base', create: (ctx) => {
    const S = sampler(ctx), L = ctx.chains.Lingua;
    const tongue = (out, sway = 0, up = 0) => chainPose(L, (t, i) => (i === 0 ? [-28 - up, sway * 6, 0] : i < 3 ? [(18 + up * 0.3) * (1 - out), sway * 5, 0] : [(26 - 30 * t) * (1 - out), sway * 9, 0]));
    const f = (open, out, sway, body = [0, 0, 0]) => ({ Corpo: body, Tampa: [-open, 0, 0], ...tongue(out, sway) });
    return {
      Idle: S('Idle', 2.4, (u) => ({ p: f(38 + 7 * Math.sin(TAU * u), 0, Math.sin(TAU * u), [0, 0, 1.2 * Math.sin(TAU * u)]) })),
      Hide: S('Hide', 2, () => ({ p: {} }), { scale: { Lingua1: () => [0.01, 0.01, 0.01] } }),   // baú inocente
      Walk: S('Walk', 0.8, (u) => { const s = Math.sin(TAU * u); return { lift: 3.5 * Math.abs(s), p: f(34 + 16 * Math.abs(s), 0, s, [-6 * Math.cos(2 * TAU * u), 9 * s, 7 * s]) }; }),
      Attack: S('Attack', 1.2, (u) => ({ z: curve([[0, 0], [0.3, -4], [0.5, 13], [0.7, 13], [1, 0]], u), lift: 7 * Math.max(0, Math.sin(Math.PI * smooth(0.28, 0.52, u))),
        p: f(curve([[0, 38], [0.3, 92], [0.44, 96], [0.54, 14], [0.7, 14], [0.8, 50], [1, 38]], u), curve([[0, 0], [0.3, 0.3], [0.46, 1], [0.7, 0.7], [1, 0]], u), 0, [curve([[0, 0], [0.3, -20], [0.52, 16], [0.7, 8], [1, 0]], u), 0, 0]) }), { loop: false, impact: 0.53 }),
      Hit: S('Hit', 0.5, (u) => { const h = Math.sin(Math.PI * u); return { z: -4 * h, p: f(38 - 26 * h, 0, 2 * h, [-13 * h, 0, 5 * h]) }; }, { loop: false }),
      Death: S('Death', 1.6, (u) => { const k = smooth(0.1, 0.55, u); return { lift: 3 * Math.sin(Math.PI * k), p: { ...f(38 + 108 * k + 8 * Math.sin(16 * u) * (1 - u), 0, 0, [0, 0, 8 * Math.sin(Math.PI * k)]), ...chainPose(L, (t, i) => (i === 0 ? [-28 + 6 * k, 5 * k, 0] : i < 3 ? [18, 5 * k, 0] : i < 5 ? [26 - 30 * t, 7 * k, 0] : [(26 - 30 * t) - 24 * k, 12 * k, 0])) } }; }, { loop: false }),
    };
  } }],
});

// ====================================================================================== olho flutuante
const STALKS = 'ABCDEFGHIJ';
registerCreatureType('eye', {
  id: 'eye', name: 'Olho flutuante',
  fields: { stalks: { type: 'number', label: 'Hastes', group: 'body', default: 7, min: 3, max: 10 }, skin: color('Pele', '8A4A6A', 'skin'), iris: color('Íris', 'E8C22A', 'iris') },
  groups: { body: 'Corpo' }, palettes: { skin: ['8A4A6A', '5A7A3A', '4A5A8A', 'A8623A'], iris: ['E8C22A', '5ADB6A', 'E0403A', '5AC8F0'] },
  bones: [
    { name: 'Corpo', pivot: [0, 26, 0], draw: (v, { colors: c }) => {
      v.ellipsoid(0, 0, 0, 12, 12, 12, (x, y, z) => (hash(x >> 1, y >> 1, z >> 1) > 0.8 ? darken(c.skin, 0.8) : y < -6 ? lighten(c.skin, 0.15) : c.skin));
      const at = (r0, r1, sx = 1) => rect(-9, -6, 9, 12).filter(([x, y]) => { const d = Math.hypot((x + 0.5) / sx, y + 0.5 - 2); return d >= r0 && d < r1; });
      paint(v, at(0, 7.2), darken(c.skin, 0.6)); paint(v, at(0, 6.2), 'F6F1E6'); paint(v, at(0, 4), c.iris, true); paint(v, at(3.1, 4), darken(c.iris, 0.65)); paint(v, at(0, 3, 0.42), '120E14'); paint(v, rect(1, 4, 3, 6), 'FFFFFF', true);
      const mouth = rect(-7, -9, 7, -6); paint(v, mouth, '3A0F1E');
      paint(v, mouth.filter(([x, y]) => (y === -7 && (x + 20) % 3 !== 0) || (y === -9 && (x + 21) % 3 === 0)), 'F2EAD0');
    } },
    { name: 'Palpebra', parent: 'Corpo', pivot: [0.02, 0.02, 0.02], rotation: [-42, 0, 0], draw: (v, { colors: c }) => {
      v.ellipsoid(0, 0, 0, 13.2, 13.2, 13.2, (x, y, z) => { const d = Math.hypot(x + 0.5, y + 0.5, z + 0.5); return d < 12 || z < 2 || y < -1 || Math.abs(x + 0.5) > 9.2 ? null : y < 1 ? darken(c.skin, 0.55) : darken(c.skin, 0.88); });
    } },
    ...[...STALKS].flatMap((L, k) => {
      const ang = (n) => (n > 1 ? 360 * k / n + 18 : 0);
      return [
        { name: 'Raiz' + L, parent: 'Corpo', when: ({ cfg }) => cfg.stalks > k, pivot: ({ cfg }) => [6 * Math.sin(ang(cfg.stalks) * RAD), 8.6, 6 * Math.cos(ang(cfg.stalks) * RAD) - 2], rotation: ({ cfg }) => [0, ang(cfg.stalks), 0] },
        { chain: 'Haste' + L, parent: 'Raiz' + L, count: 4, pivot: [0, 0, 0], step: [0.03, 4, 0.03], rotation: ({ i }) => [i ? 6 : 26, 0, 0], draw: (v, { colors: c, last }) => {
          if (!last) { v.box(-1, 0, -1, 1, 5, 1, (x, y) => (y % 3 ? c.skin : darken(c.skin, 0.78))); return; }
          v.ellipsoid(0, 2, 0, 3, 3, 3, (x, y, z) => (z > 1 ? 'F6F1E6' : darken(c.skin, 0.85))); paint(v, rect(-1, 1, 1, 3), c.iris, true);
        } },
      ];
    }),
  ],
  clips: [{ name: 'base', create: (ctx) => {
    const S = sampler(ctx), on = [...STALKS].filter((L) => ctx.chains['Haste' + L].length);
    const st = (p, u, a = 1, droop = 0) => { on.forEach((L, k) => Object.assign(p, chainPose(ctx.chains['Haste' + L], (t, i) => [a * 9 * Math.sin(TAU * u + k * 1.7 - i * 0.6) + droop * (i ? 24 : 60), 0, a * 9 * Math.cos(TAU * u + k * 2.3 - i * 0.6)]))); return p; };
    const blink = (u) => 78 * Math.max(0, 1 - Math.abs(u - 0.62) / 0.05);
    const fl = (u) => 1.8 * Math.sin(TAU * u);
    return {
      Idle: S('Idle', 3, (u) => ({ air: true, lift: fl(u), p: st({ Corpo: [2 * Math.sin(TAU * u), 7 * Math.sin(TAU * u), 0], Palpebra: [blink(u), 0, 0] }, u) })),
      Walk: S('Walk', 1.6, (u) => ({ air: true, lift: fl(u), p: st({ Corpo: [11, 0, 5 * Math.sin(TAU * u)], Palpebra: [0, 0, 0] }, u, 1, -0.2) })),
      Attack: S('Attack', 1.4, (u) => {   // cerra o olho, arregala e avança
        const g = curve([[0, 0], [0.4, 1], [0.5, -0.5], [0.75, -0.5], [1, 0]], u);
        return { air: true, z: curve([[0, 0], [0.4, -5], [0.52, 7], [0.75, 6], [1, 0]], u), lift: 2 * g, p: st({ Corpo: [-14 * g, 0, 0], Palpebra: [52 * g, 0, 0] }, u * 2, 0.6, -0.45 * Math.max(0, g) + 0.55 * Math.max(0, -g)) };
      }, { loop: false, impact: 0.52 }),
      Hit: S('Hit', 0.5, (u) => { const h = Math.sin(Math.PI * u); return { air: true, z: -6 * h, p: st({ Corpo: [-20 * h, 0, 9 * h], Palpebra: [80 * h, 0, 0] }, u, 1, 0.3 * h) }; }, { loop: false }),
      Death: S('Death', 1.6, (u) => { const k = Math.min(1, (u / 0.5) ** 2), b = u > 0.5 ? Math.abs(Math.sin(TAU * (u - 0.5) * 2)) * (1 - u) * 6 : 0; return { air: true, lift: -14.4 * k + b, p: st({ Corpo: [-16 * k, 0, 24 * smooth(0.3, 0.9, u)], Palpebra: [80 * smooth(0.1, 0.45, u), 0, 0] }, 0, 0.4, 0.5 * k) }; }, { loop: false }),
    };
  } }],
});

// ====================================================================================== golem de pedra
registerCreatureType('golem', {
  id: 'golem', name: 'Golem de pedra',
  fields: { stone: color('Pedra', '8A8A88', 'stone'), rune: color('Runas', '4AD8E8', 'rune'), moss: { type: 'boolean', label: 'Musgo', group: 'body', default: true } },
  groups: { body: 'Corpo' }, palettes: { stone: ['8A8A88', '7A5A44', '4A4650', 'B8C8D8'], rune: ['4AD8E8', 'FF8A2A', '8AE04A', 'E04AC8'] },
  bones: (() => {
    const rock = ({ cfg, colors: c }, top) => (x, y, z) => {
      const h = hash(Math.floor((x + (Math.floor(y / 4) % 2) * 2) / 4), Math.floor(y / 4), Math.floor(z / 4));
      if (cfg.moss && y >= top - 1 && hash(x >> 1, 7, z >> 1) > 0.4) return hash(x, y, z) > 0.5 ? '5E8C3A' : '4A7430';
      return darken(c.stone, 0.74 + 0.36 * h);
    };
    /** Bloco com as quinas lascadas. */
    const block = (v, ctx, x0, y0, z0, x1, y1, z1, top = 999) => { const f = rock(ctx, top); v.box(x0, y0, z0, x1, y1, z1, (x, y, z) => (((x === x0 || x === x1 - 1) + (y === y0 || y === y1 - 1) + (z === z0 || z === z1 - 1)) >= 2 ? null : f(x, y, z))); };
    return [
      { name: 'Quadril', pivot: [0, 17, 0], draw: (v, ctx) => block(v, ctx, -7, -4, -5, 7, 4, 5) },
      { name: 'Tronco', parent: 'Quadril', pivot: [0.04, 2.5, 0.04], draw: (v, ctx) => {
        block(v, ctx, -9, 0, -6, 9, 8, 6); block(v, ctx, -14, 6, -8, 14, 21, 8, 21);
        const r = ctx.colors.rune; paint(v, [...rect(-1, 9, 1, 17), ...rect(-4, 15, 4, 17), ...rect(-4, 11, -2, 13), ...rect(2, 11, 4, 13)], r, true);
      } },
      { name: 'Cabeca', parent: 'Tronco', pivot: [0.03, 18.5, 4], draw: (v, ctx) => {
        block(v, ctx, -5, 0, -4, 5, 9, 6, 9); v.box(-5, 5, 5, 5, 7, 7, darken(ctx.colors.stone, 0.7)); paint(v, [...rect(-4, 3, -1, 5), ...rect(1, 3, 4, 5)], ctx.colors.rune, true); paint(v, rect(-3, 1, 3, 2), '2A2A2E');
      } },
      ...SIDES.flatMap(([id, s]) => [
        { name: 'Braco' + id, parent: 'Tronco', pivot: [s * 16, 17, 0], rotation: [0, 0, s * 7], draw: (v, ctx) => { block(v, ctx, -5, -4, -5, 5, 6, 5, 6); block(v, ctx, -3, -11, -3, 3, -3, 3); } },
        { name: 'Antebraco' + id, parent: 'Braco' + id, pivot: [0.05, -10, 0.05], rotation: [-14, 0, -s * 5], draw: (v, ctx) => { block(v, ctx, -5, -10, -5, 5, 1, 5); block(v, ctx, -6, -18, -6, 6, -9, 7); paint(v, [...rect(-1, -7, 1, -2), ...rect(-3, -5, 3, -4)], ctx.colors.rune, true); } },
        { name: 'Perna' + id, parent: 'Quadril', pivot: [s * 5.5, -2, 0.05], draw: (v, ctx) => { block(v, ctx, -4, -9, -4, 4, 2, 4); block(v, ctx, -5, -15, -5, 5, -8, 7); } },
      ]),
    ];
  })(),
  sockets: [{ name: 'costas', type: 'back', bone: 'Tronco', position: [0, 14, -8] }],
  clips: [{ name: 'base', create: (ctx) => {
    const S = sampler(ctx);
    return {
      Idle: S('Idle', 3.2, (u) => { const s = Math.sin(TAU * u); return { p: { Tronco: [2 + 1.5 * s, 0, 0], Cabeca: [-2 * s, 8 * Math.sin(TAU * u + 1), 0], BracoD: [2 * s, 0, -1.5 * s], BracoE: [2 * s, 0, 1.5 * s] } }; }),
      Walk: S('Walk', 1.5, (u) => { const s = Math.sin(TAU * u), c = Math.cos(TAU * u); return { p: { Quadril: [0, 7 * s, 5 * c], Tronco: [6, -14 * s, -4 * c], Cabeca: [-4, 7 * s, 0], PernaD: [25 * s, 0, -5 * c], PernaE: [-25 * s, 0, -5 * c], BracoD: [-24 * s, 0, 0], BracoE: [24 * s, 0, 0], AntebracoD: [-10, 0, 0], AntebracoE: [-10, 0, 0] } }; }),
      Attack: S('Attack', 1.7, (u) => {   // ergue os dois punhos e esmaga o chão
        const a = curve([[0, 0], [0.42, -168], [0.5, -168], [0.6, -46], [0.78, -46], [1, 0]], u), b = curve([[0, 0], [0.42, -20], [0.5, -22], [0.6, 40], [0.78, 40], [1, 0]], u), c = smooth(0.1, 0.42, u) * (1 - smooth(0.78, 1, u));
        return { z: curve([[0, 0], [0.45, -3], [0.6, 5], [0.78, 5], [1, 0]], u), p: { Tronco: [b, 0, 0], Cabeca: [-b * 0.6, 0, 0], BracoD: [a, 0, 9 * c], BracoE: [a, 0, -9 * c], AntebracoD: [-6 * c, 0, 0], AntebracoE: [-6 * c, 0, 0], PernaD: [-14 * c, 0, 0], PernaE: [14 * c, 0, 0] } };
      }, { loop: false, impact: 0.6 }),
      Hit: S('Hit', 0.5, (u) => { const h = Math.sin(Math.PI * u); return { z: -2 * h, p: { Tronco: [-9 * h, 12 * h, 0], Cabeca: [-8 * h, 0, 0], BracoD: [10 * h, 0, -10 * h], BracoE: [10 * h, 0, 10 * h] } }; }, { loop: false }),
      Death: S('Death', 2, (u) => {   // desaba para a frente
        const k = smooth(0.05, 0.3, u), f = smooth(0.35, 0.62, u) , b = u > 0.62 ? 1.5 * Math.abs(Math.sin(12 * (u - 0.62))) * (1 - u) * 2 : 0;
        return { lift: b, z: 8 * f, p: { Quadril: [12 * k + 77 * f, 0, 4 * f], Tronco: [8 * k * (1 - f), 0, 0], Cabeca: [18 * k - 40 * f, 26 * f, 0], PernaD: [-12 * k + 14 * f, 0, -4 * f], PernaE: [-12 * k + 20 * f, 0, 6 * f], BracoD: [-20 * k + 6 * f, 0, -34 * f], BracoE: [-20 * k + 8 * f, 0, 26 * f], AntebracoD: [14 * f, 0, 0], AntebracoE: [14 * f, 0, 0] } };
      }, { loop: false }),
    };
  } }],
});

// ====================================================================================== esqueleto
registerCreatureType('skeleton', {
  id: 'skeleton', name: 'Esqueleto',
  fields: { bone: color('Ossos', 'E6DCC0', 'bone'), glow: color('Olhos', '5AE0F0', 'glow'), cloth: color('Trapos', '5A3238', 'cloth'), hood: { type: 'boolean', label: 'Capuz', group: 'body', default: false } },
  groups: { body: 'Corpo' }, palettes: { bone: ['E6DCC0', 'B8AE98', '6A6468'], glow: ['5AE0F0', 'FF4A3A', '8AE04A', 'E8C22A'], cloth: ['5A3238', '2E3A4A', '3A4A2E', '2B2B33'] },
  bones: [
    { name: 'Quadril', pivot: [0, 21, 0], draw: (v, { colors: c }) => {
      v.box(-4, -2, -2, 4, 1, 2, (x, y) => (y === -2 && Math.abs(x + 0.5) > 2 ? null : c.bone));
      v.box(-5, -1, -3, 5, 1, 3, (x, y, z) => (Math.abs(x + 0.5) > 4 || z < -2 || z > 1 ? c.cloth : null));
      for (const z of [-3, 2]) v.box(-3, -9, z, 3, 0, z + 1, (x, y) => (y < -5 && hash(x, 1, z) > 0.2 + (y + 9) * 0.25 ? null : (y + x) % 5 === 0 ? darken(c.cloth, 0.75) : c.cloth));
    } },
    { name: 'Tronco', parent: 'Quadril', pivot: [0.03, 0.5, 0.03], draw: (v, { colors: c }) => {
      v.box(-1, 0, -2, 1, 16, 0, (x, y) => (y % 3 === 2 ? darken(c.bone, 0.7) : c.bone));
      for (let k = 0; k < 4; k++) { const y = 5 + 3 * k, w = [4, 5, 5, 4][k]; v.box(-w, y, -3, w, y + 2, 3, (x, yy, z) => ((x === -w || x === w - 1 || z === 2 || z === -3) && !(yy === y + 1 && z === 2) && !((x === -w || x === w - 1) && (z === 2 || z === -3)) ? (z < 0 ? darken(c.bone, 0.82) : c.bone) : null)); }
      v.box(-1, 7, 2, 1, 15, 3, c.bone); v.box(-7, 15, -1, 7, 17, 1, c.bone);
    } },
    { name: 'Cabeca', parent: 'Tronco', pivot: [0.03, 16.5, 0], draw: (v, { cfg, colors: c }) => {
      v.box(-6, 2, -6, 6, 13, 6, (x, y, z) => (((x === -6 || x === 5) + (y === 12) + (z === -6 || z === 5)) >= 2 ? null : (y < 5 && z < -3) ? null : darken(c.bone, 0.92 + 0.08 * hash(x, y, z))));
      for (const s of [-1, 1]) { const x = s < 0 ? -5 : 2; paint(v, rect(x, 5, x + 3, 9), '1A1418'); paint(v, rect(x + 1, 6, x + 2, 8), c.glow, true); }
      paint(v, [[-1, 4], [0, 4], [-1, 5], [0, 5]], '1A1418'); paint(v, rect(-4, 2, 4, 3).filter(([x]) => (x + 8) % 2), '4A4038');
      paint(v, [[3, 11], [2, 10], [3, 10], [4, 9]], darken(c.bone, 0.55));   // rachadura
      if (cfg.hood) v.box(-7, 1, -7, 7, 15, 6, (x, y, z) => (x > -7 && x < 6 && y < 13 && z > -7 ? null : ((x === -7 || x === 6) + (y > 12) + (z === -7)) >= 2 && (y === 14 || y < 13) ? null : (x + y + z) % 6 === 0 ? darken(c.cloth, 0.8) : c.cloth));
    } },
    { name: 'Mandibula', parent: 'Cabeca', pivot: [0.02, 2, -1.9], draw: (v, { colors: c }) => v.box(-4, -2, 1, 4, 0, 7, (x, y, z) => (y === -1 && z < 6 && Math.abs(x + 0.5) < 3 ? '2A2024' : y === -1 && z === 6 && x % 2 ? '4A4038' : darken(c.bone, 0.88))) },
    ...SIDES.flatMap(([id, s]) => [
      { name: 'Braco' + id, parent: 'Tronco', pivot: [s * 7.5, 15.5, 0.07], rotation: [0, 0, s * 5], draw: (v, { colors: c }) => { v.box(-1, -8, -1, 1, 1, 1, c.bone); v.box(-2, -1, -2, 2, 2, 2, (x, y, z) => ((Math.abs(x + 0.5) > 1) + (Math.abs(z + 0.5) > 1) + (y !== 0) > 1 ? null : c.bone)); } },
      { name: 'Antebraco' + id, parent: 'Braco' + id, pivot: [0.04, -8, 0.04], rotation: [-16, 0, 0], draw: (v, { colors: c }) => { v.box(-1, -8, -1, 1, 1, 1, (x, y, z) => (y > -7 && y < 0 && x === 0 && z === 0 ? null : darken(c.bone, 0.93))); v.box(-2, -11, -2, 2, -7, 2, (x, y, z) => (y === -11 && (x + z) % 2 ? null : c.bone)); } },
      { name: 'Perna' + id, parent: 'Quadril', pivot: [s * 3, -1.5, 0.04 * s], draw: (v, { colors: c }) => { v.box(-1, -9, -1, 1, 1, 1, c.bone); } },
      { name: 'Canela' + id, parent: 'Perna' + id, pivot: [0.04, -9, 0.04], draw: (v, { colors: c }) => { v.box(-2, -1, -1, 2, 1, 2, c.bone); v.box(-1, -9, -1, 1, 0, 1, darken(c.bone, 0.93)); v.box(-2, -10.5 | 0, -2, 2, -8, 4, (x, y, z) => (z > 1 && x % 2 ? darken(c.bone, 0.75) : c.bone)); } },
    ]),
  ],
  sockets: [
    { name: 'maoD', type: 'hand', bone: 'AntebracoD', position: [0, -8.95, 0], side: 'right' },
    { name: 'maoE', type: 'hand', bone: 'AntebracoE', position: [0, -8.95, 0], side: 'left' },
  ],
  clips: [{ name: 'base', create: (ctx) => {
    const S = sampler(ctx), shield = ctx.weapons.maoE ? 1 : 0;
    const guard = shield ? { BracoE: [-24, 0, 8], AntebracoE: [-46, 0, 0] } : {};
    const wrist = ctx.weapons.maoD ? { [ctx.weapons.maoD.node]: [0, 0, 0] } : {};
    return {
      Idle: S('Idle', 1.8, (u) => { const s = Math.sin(TAU * u); return { p: { ...wrist, Tronco: [5 + 2 * s, 0, 1.5 * Math.sin(TAU * u + 1)], Cabeca: [-3 * s, 7 * s, 4], Mandibula: [6 + 6 * Math.sin(3 * TAU * u), 0, 0], BracoD: [-8 + 3 * s, 0, 0], BracoE: [3 * s, 0, 0], AntebracoD: [-28, 0, 0], PernaD: [-10, 0, 0], PernaE: [-6, 0, 3], CanelaD: [16, 0, 0], CanelaE: [12, 0, 0], ...guard } }; }),
      Walk: S('Walk', 0.95, (u) => { const s = Math.sin(TAU * u), c = Math.cos(TAU * u); return { p: { Quadril: [0, 6 * s, 3 * c], Tronco: [9, -10 * s, -4 * c], Cabeca: [-5, 5 * s, 5 * c], Mandibula: [8 + 8 * Math.sin(2 * TAU * u), 0, 0], PernaD: [30 * s, 0, 0], PernaE: [-30 * s, 0, 0], CanelaD: [8 + 30 * Math.max(0, c * -1), 0, 0], CanelaE: [8 + 30 * Math.max(0, c), 0, 0], BracoD: [-24 * s, 0, 0], BracoE: [24 * s, 0, 0], AntebracoD: [-24, 0, 0], AntebracoE: [-24, 0, 0], ...guard } }; }),
      Attack: S('Attack', 1, (u) => {   // corte de cima para baixo
        const a = curve([[0, -8], [0.38, -172], [0.46, -176], [0.58, -34], [0.74, -30], [1, -8]], u), y = curve([[0, 0], [0.4, -28], [0.58, 30], [0.74, 30], [1, 0]], u), l = smooth(0.35, 0.56, u) * (1 - smooth(0.74, 1, u));
        return { z: 9 * l, p: { Quadril: [0, y * 0.3, 0], Tronco: [curve([[0, 5], [0.4, -12], [0.58, 26], [0.74, 24], [1, 5]], u), y * 0.7, 0], Cabeca: [-12 * l, -y * 0.8, 0], Mandibula: [curve([[0, 6], [0.45, 30], [0.75, 24], [1, 6]], u), 0, 0], BracoD: [a, 0, 0], AntebracoD: [curve([[0, -28], [0.4, -62], [0.56, -10], [0.74, -10], [1, -28]], u), 0, 0], PernaD: [-10 + 34 * l, 0, 0], PernaE: [-6 - 34 * l, 0, 3], CanelaD: [16, 0, 0], CanelaE: [12 + 26 * l, 0, 0], BracoE: [24 * l, 0, 16 * l], ...guard } };
      }, { loop: false, impact: 0.57 }),
      Hit: S('Hit', 0.5, (u) => { const h = Math.sin(Math.PI * u); return { z: -4 * h, p: { Tronco: [5 - 24 * h, 16 * h, 0], Cabeca: [-22 * h, 0, 14 * h], Mandibula: [6 + 26 * h, 0, 0], BracoD: [26 * h, 0, -22 * h], BracoE: [26 * h, 0, 22 * h], PernaE: [22 * h, 0, 0], PernaD: [-10, 0, 0], CanelaD: [16, 0, 0] } }; }, { loop: false }),
      Death: S('Death', 1.4, (u) => {   // cai de joelhos e desmonta para trás
        const k = smooth(0, 0.35, u), f = smooth(0.35, 0.75, u);
        return { z: -7 * f, p: { Quadril: [-88 * f, 0, 0], Tronco: [22 * k * (1 - f), 0, 5 * f], Cabeca: [26 * k - 26 * f, 46 * f, 0], Mandibula: [30 * f, 0, 0], PernaD: [-62 * k + 58 * f, 0, -12 * f], PernaE: [-62 * k + 44 * f, 0, 15 * f], CanelaD: [118 * k - 104 * f, 0, 0], CanelaE: [118 * k - 78 * f, 0, 0], BracoD: [12 * k, 0, -58 * f], BracoE: [12 * k, 0, 74 * f], AntebracoD: [16 * f, 0, 0], AntebracoE: [16 * f, 0, 0] } };
      }, { loop: false }),
    };
  } }],
});

// ====================================================================================== hidra
const HEADS = 'ABCDEFG';
/** Ângulo (graus, + = esquerda) do pescoço k de n; os ímpares ficam mais altos. */
const neckYaw = (k, n) => (n > 1 ? (k / (n - 1) - 0.5) * Math.min(130, 34 * (n - 1)) : 0);
registerCreatureType('hydra', {
  id: 'hydra', name: 'Hidra',
  fields: { heads: { type: 'number', label: 'Cabeças', group: 'body', default: 5, min: 2, max: 7 }, neck: { type: 'number', label: 'Pescoço', group: 'body', default: 6, min: 4, max: 9 }, skin: color('Escamas', '3E7A5A', 'skin'), belly: color('Barriga', 'D8C98A', 'belly'), eyes: color('Olhos', 'FFC22A', 'eyes') },
  groups: { body: 'Corpo' }, palettes: { skin: ['3E7A5A', '4A4A8A', '8A3A3A', '3A3A42'], belly: ['D8C98A', 'B8D8C8', 'E0A878'], eyes: ['FFC22A', 'FF4A3A', '5AE0F0'] },
  bones: (() => {
    const scale = (c, top) => (x, y, z) => ((x + Math.floor(y / 2) + z * 2) % 7 === 0 ? darken(c.skin, 0.72) : y > top && Math.abs(x + 0.5) < 1.2 ? darken(c.skin, 0.6) : c.skin);
    return [
      { name: 'Corpo', pivot: [0, 14, 0], draw: (v, { colors: c }) => { const f = scale(c, 7); v.ellipsoid(0, 0, 0, 11, 9, 16, (x, y, z) => (y < -4 ? (z % 3 ? c.belly : darken(c.belly, 0.8)) : f(x, y, z))); for (let z = -12; z < 8; z += 5) v.box(-1, 7, z, 1, 11 - Math.abs(z + 2) * 0.2 | 0, z + 2, darken(c.skin, 0.55)); } },
      ...[['F', 9], ['T', -9]].flatMap(([f, z]) => SIDES.map(([id, s]) => ({ name: `Pata${f}${id}`, parent: 'Corpo', pivot: [s * 9.06, -0.94, z + 0.06], draw: (v, { colors: c }) => { v.box(-3, -10, -4, 3, 3, 3, (x, y, zz) => (((x === -3 || x === 2) + (y === 2) + (zz === -4 || zz === 2)) > 1 ? null : scale(c, 99)(x, y, zz))); v.box(-4, -13, -4, 4, -9, 5, scale(c, 99)); for (const x of [-4, -1, 2]) v.box(x, -13, 5, x + 2, -11, 7, 'EDE4C8'); } }))),
      { chain: 'Cauda', parent: 'Corpo', count: 8, pivot: [0.02, 0, -13], step: ({ i }) => [i % 2 ? 0.05 : -0.05, i % 2 ? 0.04 : -0.04, -5], rotation: ({ i }) => [i ? -3 : 24, 0, 0], draw: (v, { colors: c, i, n }) => { const r = Math.max(1, Math.round(6 * (1 - i / n))); v.box(-r, -r, -6, r, r, 1, (x, y, z) => (r > 1 && (x === -r || x === r - 1) && (y === -r || y === r - 1) ? null : y < -r / 2 ? c.belly : scale(c, 99)(x, y, z))); if (r > 1) v.box(-1, r, -4, 1, r + 2, -2, darken(c.skin, 0.55)); } },
      ...[...HEADS].flatMap((L, k) => {
        const when = ({ cfg }) => cfg.heads > k;
        return [
          { name: 'Base' + L, parent: 'Corpo', when, pivot: ({ cfg }) => { const a = neckYaw(k, cfg.heads) * RAD; return [8 * Math.sin(a) + 0.03 * k, 2 + (k % 2) * 2.5, 6 + 6 * Math.cos(a) - (k % 2) * 4]; }, rotation: ({ cfg }) => [0, neckYaw(k, cfg.heads), 0] },
          { chain: 'Pescoco' + L, parent: 'Base' + L, when, count: ({ cfg }) => cfg.neck + (k % 2), pivot: [0, 0, 0], step: ({ i }) => [[0.05, 0.05, -0.1][i % 3], [0.04, 0.04, -0.08][i % 3], 5], rotation: ({ i, n }) => [i === 0 ? -34 : i < n * 0.45 ? -21 : i < n - 1 ? 17 : 30, 0, 0], draw: (v, { colors: c, i, n }) => { const r = i < n / 3 ? 4 : 3; v.box(-r, -r, -2, r, r, 6, (x, y, z) => ((x === -r || x === r - 1) && (y === -r || y === r - 1) ? null : y < -r + 2 && Math.abs(x + 0.5) < r - 1 ? (z % 3 ? c.belly : darken(c.belly, 0.8)) : scale(c, 99)(x, y, z))); v.box(-1, r, 0, 1, r + 2, 2, darken(c.skin, 0.55)); } },
          { name: 'Cabeca' + L, parent: `Pescoco${L}:last`, when, pivot: [0.03, 0, 4.5], rotation: [14, 0, 0], draw: (v, { colors: c }) => {
            v.box(-4, -1, 0, 4, 5, 7, (x, y, z) => ((x === -4 || x === 3) && y === 4 ? null : scale(c, 99)(x, y, z))); v.box(-3, -1, 7, 3, 3, 14, (x, y, z) => ((x === -3 || x === 2) && z === 13 ? null : c.skin));
            for (const s of [-1, 1]) { const x = s < 0 ? -5 : 4; v.box(x, 2, 4, x + 1, 4, 7, c.eyes, true); v.set(x, 2, 6, '1A1214'); v.set(x, 3, 6, '1A1214'); v.box(s < 0 ? -4 : 2, 4, 3, s < 0 ? -2 : 4, 6, 7, darken(c.skin, 0.7)); v.box(s < 0 ? -4 : 3, 5, -4, s < 0 ? -3 : 4, 7, 2, 'EDE4C8'); v.set(s < 0 ? -2 : 1, 3, 12, '1A1214'); }
            for (const z of [9, 12]) for (const x of [-3, 2]) v.box(x, -3, z, x + 1, -1, z + 1, 'FFFFFF');
          } },
          { name: 'Mandibula' + L, parent: 'Cabeca' + L, when, pivot: [0.04, -0.94, 1], draw: (v, { colors: c }) => v.box(-3, -2, 0, 3, 0, 11, (x, y, z) => (y === -1 ? (Math.abs(x + 0.5) < 2 ? 'C8466A' : darken(c.skin, 0.9)) : c.belly)) },
        ];
      }),
    ];
  })(),
  sockets: [{ name: 'costas', type: 'back', bone: 'Corpo', position: [0, 10, -4] }],
  clips: [{ name: 'base', create: (ctx) => {
    const S = sampler(ctx), on = [...HEADS].filter((L) => ctx.chains['Pescoco' + L].length), N = on.length;
    /** Cada cabeça serpenteia no seu tempo; `strike(k)` (−1 recolhe … 1 estica) dá o bote. */
    const necks = (p, u, a, strike = () => 0, jaw = () => 6) => { on.forEach((L, k) => { const f = k * 2.1, s = strike(k); Object.assign(p, chainPose(ctx.chains['Pescoco' + L], (t, i, n) => [a * 4 * Math.sin(TAU * u + f - i * 0.7) + (s > 0 ? s * (i === 0 ? 22 : i < n * 0.45 ? 19 : -13) : -s * (i < n * 0.45 ? -10 : 13)), a * 5 * Math.sin(TAU * u + f * 1.3 - i * 0.5), 0])); p['Cabeca' + L] = [s > 0 ? -10 * s : 0, a * 8 * Math.sin(TAU * u + f), a * 5 * Math.cos(TAU * u + f)]; p['Mandibula' + L] = [jaw(k), 0, 0]; }); return p; };
    const tail = (p, u, a) => Object.assign(p, chainPose(ctx.chains.Cauda, (t, i) => [0, a * Math.sin(TAU * u - i * 0.7), 0]));
    return {
      Idle: S('Idle', 3.6, (u) => ({ p: tail(necks({ Corpo: [Math.sin(TAU * u), 0, 0] }, u, 1, undefined, (k) => 8 + 8 * Math.max(0, Math.sin(2 * TAU * u + k * 1.9))), u, 5) })),
      Walk: S('Walk', 1.3, (u) => { const s = Math.sin(TAU * u), c = Math.cos(TAU * u); return { p: tail(necks({ Corpo: [0, 3 * s, 3 * c], PataFD: [24 * s, 0, -3 * c], PataTE: [24 * s, 0, -3 * c], PataFE: [-24 * s, 0, -3 * c], PataTD: [-24 * s, 0, -3 * c] }, u, 1.1), u, 8) }; }),
      Attack: S('Attack', 2, (u) => {   // as cabeças dão o bote uma depois da outra
        const s = (k) => { const d = (N > 1 ? k * 3 % N / N : 0) * 0.3; return curve([[0, 0], [0.22 + d, -1], [0.3 + d, -1], [0.38 + d, 1], [0.48 + d, 1], [0.7 + d, 0], [1.01 + d, 0]], u); };
        return { z: curve([[0, 0], [0.25, -3], [0.45, 5], [0.7, 5], [1, 0]], u), p: tail(necks({ Corpo: [curve([[0, 0], [0.25, -6], [0.45, 5], [1, 0]], u), 0, 0] }, u, 0.7, s, (k) => { const x = s(k); return x < 0 ? -40 * x + 6 : 6 + 28 * (x > 0.96 ? 0 : x); }), u, 9) };
      }, { loop: false, impact: 0.38 }),
      Hit: S('Hit', 0.6, (u) => { const h = Math.sin(Math.PI * u); return { z: -3 * h, p: tail(necks({ Corpo: [-6 * h, 0, 4 * h] }, u, 1, () => -h, () => 6 + 34 * h), u, 6 * h) }; }, { loop: false }),
      Death: S('Death', 2.4, (u) => {   // as patas cedem e os pescoços tombam um a um
        const f = smooth(0.1, 0.5, u), P = {}; for (const a of 'FT') for (const [id, s] of SIDES) P[`Pata${a}${id}`] = [(a === 'F' ? -78 : 78) * f, 0, s * 22 * f];
        necks(P, u, 1 - f); on.forEach((L, k) => { const g = smooth(0.12 + 0.05 * k, 0.6 + 0.05 * k, u); Object.assign(P, chainPose(ctx.chains['Pescoco' + L], (t, i, n) => [g * (i === 0 ? 36 : i < n * 0.45 ? 23 : i < n - 1 ? -16 : -24), g * 7 * (k % 2 ? 1 : -1), 0])); P['Cabeca' + L] = [-10 * g, 0, 14 * g * (k % 2 ? 1 : -1)]; P['Mandibula' + L] = [6 + 16 * g, 0, 0]; });
        return { p: tail(P, 0, 6 * (1 - f)) };
      }, { loop: false }),
    };
  } }],
});

/** Monstros prontos: os tipos acima e predefinições dos tipos do pacote. [tipo, nome, configuração] */
export const MONSTERS = /** @type {[string, string, object][]} */ ([
  ['slime', 'Slime', {}],
  ['slime', 'Rei Slime', { size: 17, crown: true, skin: '4FA3E0' }],
  ['skeleton', 'Esqueleto guerreiro', { weapons: { maoD: { id: 'sword1H', color1: 'A8A090' }, maoE: { id: 'shield' } } }],
  ['spider', 'Aranha gigante', {}],
  ['mimic', 'Mímico', {}],
  ['eye', 'Olho flutuante', {}],
  ['golem', 'Golem de pedra', {}],
  ['hydra', 'Hidra', {}],
]);

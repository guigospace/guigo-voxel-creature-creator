// octopus.js — polvo e parentes de tentáculos (lula, monstro marinho, criatura de um olho só): cabeça redonda, manto,
// olhos, bico e de 4 a 10 tentáculos em volta do corpo, que funciona em terra (rasteja apoiado neles) e na água (jato).
//
// Ossos: Corpo (raiz: a cabeça) > Manto > NadadeiraD / NadadeiraE; Corpo > BaseA…BaseJ (giro de cada tentáculo, sem
// malha) > TentaculoA1…N (A…J = 1º…10º tentáculo, de frente para o lado esquerdo e dando a volta; o lado direito é -X).
// Encaixes: tentaculo1…tentaculoN (tipo `tentacle`), na ponta de cada tentáculo.
//
// Juntas dos tentáculos: cada segmento entra `ext` voxels no anterior (os voxels de trás ficam dentro do segmento
// anterior), então a curva não abre frestas por fora. Pelo mesmo motivo os vizinhos são desencontrados em frações de
// voxel (SEAM em x e EY em y, diferentes em cada tentáculo): nenhuma face de mesma orientação cai no mesmo plano.
//
// Animações: os movimentos são funções do número de tentáculos e de segmentos. O corpo é levantado ou descido por uma
// sonda (makeProbe) que mede o ponto mais baixo da pose nas malhas de verdade: nada afunda no chão.

import * as THREE from 'three';
import { mix, darken, hash } from 'guigo-voxel-engine';
import { chainPose } from 'guigo-voxel-rig';
import { withWeapons } from '../weapons.js';

const VOXEL = 0.025;
/** Desencontro (voxels) em x entre segmentos vizinhos; em y é EY por tentáculo e por paridade do segmento. */
const SEAM = 0.04;
const EY = 0.01;
const LETTERS = 'ABCDEFGHIJ';
const RAD = Math.PI / 180;
const TAU = 2 * Math.PI;

/** Campos de cada preset (o que difere do padrão). */
export const OCTOPUS_PRESETS = {
  common: { name: 'Polvo comum' },
  ringed: { name: 'Polvo de anéis', size: 5, tentacles: 8, segments: 5, thickness: 1, pattern: 'rings', skin: 'E8C25A', suckers: 'F5E3A0', markings: '2F6BE0' },
  squid: { name: 'Lula', size: 6, tentacles: 10, segments: 7, thickness: 1, mantle: 'pointed', fins: true, pattern: 'spots', skin: 'E0A9B8', suckers: 'F6E6E6', markings: 'A85A78' },
  kraken: { name: 'Monstro marinho', size: 15, tentacles: 6, segments: 6, thickness: 4, mantle: 'long', eyes: 'many', pattern: 'spots', skin: '3F6F73', suckers: 'D8C9A0', markings: '1E3A44', iris: 'E0B02A' },
  cyclops: { name: 'Olho só', size: 7, tentacles: 5, segments: 4, thickness: 2, eyes: 'one', skin: '7FA23E', suckers: 'EAE0A8', markings: '4E6B22', iris: 'B02A2A' },
  baby: { name: 'Filhote', size: 5, tentacles: 6, segments: 3, thickness: 1, skin: 'F2A0B0', suckers: 'FBE4E4', markings: 'D77A92' },
};

/** Ângulo (graus, -180…180; 0 = de frente, + = lado esquerdo) do tentáculo k de n. */
const angleOf = (k, n) => {
  const a = 360 * (k + (n % 2 ? 0 : 0.5)) / n;
  return a > 180 ? a - 360 : a;
};

/** Medidas em voxels. */
function measure(cfg) {
  const n = cfg.segments, h0 = cfg.thickness + 1, size = cfg.size;
  const half = Array.from({ length: n }, (_, i) => Math.max(1, Math.round(h0 * (1 - 0.8 * (n > 1 ? i / (n - 1) : 0)))));
  const len = half.map((h) => Math.max(3, h + 1));
  const rx = size, ry = size * 0.8, rz = size * 0.9;
  const ring = size * 0.8;                                     // raio em que os tentáculos saem
  const yc = Math.max(2 * h0 + ry * Math.sqrt(1 - 0.64), ry + 1) + 0.013;   // centro da cabeça: a barriga apoia nos tentáculos
  const shape = cfg.mantle;
  const tilt = { round: 12, long: 38, pointed: 68 }[shape];
  const mw = { round: 0.78, long: 0.62, pointed: 0.52 }[shape] * size;
  const md = { round: 0.74, long: 0.58, pointed: 0.48 }[shape] * size;
  const ml = Math.round({ round: 1.35, long: 2.1, pointed: 2.6 }[shape] * size);
  const mantlePivot = { round: [0, 0.45 * ry, -0.3 * rz], long: [0, 0.3 * ry, -0.35 * rz], pointed: [0, 0.2 * ry, -0.5 * rz] }[shape];
  const ew = size <= 6 ? 3 : size <= 9 ? 4 : 5;                // olho
  return {
    n, half, len, h0, rx, ry, rz, ring, yc, tilt, mantleShape: shape, mw, md, ml, mantlePivot, ew,
    theta: Array.from({ length: cfg.tentacles }, (_, k) => angleOf(k, cfg.tentacles)),
  };
}

/** @type {import('guigo-voxel-rig').RigDefinition} */
export const OCTOPUS = {
  id: 'octopus', name: 'Polvo',
  fields: {
    size: { type: 'number', label: 'Tamanho da cabeça', group: 'body', default: 7, min: 5, max: 16 },
    mantle: { type: 'option', label: 'Manto', group: 'body', default: 'round', options: [['round', 'Redondo'], ['long', 'Alongado'], ['pointed', 'Pontudo (lula)']] },
    fins: { type: 'boolean', label: 'Nadadeiras', group: 'body', default: false },
    tentacles: { type: 'number', label: 'Tentáculos', group: 'tentacles', default: 8, min: 4, max: 10 },
    segments: { type: 'number', label: 'Segmentos por tentáculo', group: 'tentacles', default: 5, min: 3, max: 10 },
    thickness: { type: 'number', label: 'Grossura', group: 'tentacles', default: 2, min: 1, max: 4 },
    eyes: { type: 'option', label: 'Olhos', group: 'face', default: 'two', options: [['two', 'Dois grandes'], ['one', 'Um só'], ['many', 'Vários']] },
    beak: { type: 'boolean', label: 'Bico', group: 'face', default: true },
    pattern: { type: 'option', label: 'Padrão da pele', group: 'skin', default: 'plain', options: [['plain', 'Liso'], ['spots', 'Pintas'], ['rings', 'Anéis']] },
    skin: { type: 'color', label: 'Pele', group: 'skin', default: 'C8663C', palette: 'skin' },
    suckers: { type: 'color', label: 'Ventosas', group: 'skin', default: 'F0D2B0', palette: 'suckers' },
    markings: { type: 'color', label: 'Cor do padrão', group: 'skin', default: '8C3F26', palette: 'markings' },
    iris: { type: 'color', label: 'Olhos (pupila)', group: 'face', default: '1E1A1C', palette: 'iris' },
  },
  groups: { body: 'Corpo', tentacles: 'Tentáculos', face: 'Rosto', skin: 'Pele' },
  palettes: {
    skin: ['C8663C', 'E8C25A', 'E0A9B8', '3F6F73', '7FA23E', 'F2A0B0', '8A5CA8', '5A6B7A'],
    suckers: ['F0D2B0', 'F5E3A0', 'F6E6E6', 'D8C9A0'],
    markings: ['8C3F26', '2F6BE0', 'A85A78', '1E3A44', '4E6B22', 'D77A92'],
    iris: ['1E1A1C', 'B02A2A', 'E0B02A', '2F6BE0'],
  },
  measure,
  colors: ({ colors }) => ({
    belly: mix(colors.skin, 'FFFFFF', 0.3), shade: darken(colors.skin, 0.86), white: 'F6F1E6', pupil: '15110F', beak: 'D8A84A',
  }),

  bones: [
    { name: 'Corpo', pivot: ({ m }) => [0, m.yc, 0], draw: drawHead },
    { name: 'Manto', parent: 'Corpo', pivot: ({ m }) => [m.mantlePivot[0] + SEAM, m.mantlePivot[1], m.mantlePivot[2]], rotation: ({ m }) => [-m.tilt, 0, 0], draw: drawMantle },
    ...[['D', -1], ['E', 1]].map(([id, side]) => ({
      name: 'Nadadeira' + id, parent: 'Manto', when: ({ cfg }) => cfg.fins,
      pivot: ({ m }) => [side * Math.max(1, Math.round(m.mw * finRadius(m, 0.5) * 0.7)) + 0.03, finStart(m) + 0.02, 0.04 * side],
      draw: (v, ctx) => drawFin(v, ctx, side),
    })),
    ...[...LETTERS].flatMap((L, k) => [
      { name: 'Base' + L, parent: 'Corpo', when: ({ cfg }) => cfg.tentacles > k,
        pivot: ({ m }) => [m.ring * Math.sin(m.theta[k] * RAD), m.h0 - m.yc, m.ring * Math.cos(m.theta[k] * RAD)],
        rotation: ({ m }) => [0, m.theta[k], 0] },
      { chain: 'Tentaculo' + L, parent: 'Base' + L, count: ({ m }) => m.n,
        pivot: [0.02, 2 * EY * k, 0.017],
        step: ({ m, i }) => [i % 2 ? SEAM : -SEAM, m.half[i] - m.half[i - 1] + (i % 2 ? EY : -EY), m.len[i - 1]],
        draw: (v, ctx) => drawTentacle(v, ctx) },
    ]),
  ],

  sockets: ({ cfg, m }) => Array.from({ length: cfg.tentacles }, (_, k) => ({
    name: 'tentaculo' + (k + 1), type: 'tentacle', bone: 'Tentaculo' + LETTERS[k] + ':last', position: [0, 0, m.len[m.n - 1]],
  })),
  collision: {
    groups: {
      manto: ['Manto'], corpo: { only: ['Corpo'] },
      tentaculos: [...LETTERS].map((L) => 'Tentaculo' + L),
    },
    pairs: [['tentaculos', 'manto']],
    weapons: ['manto', 'corpo'],
  },
  clips: [{ name: 'base', create: withWeapons(octopusClips) }],
};

// ======================================================================================
// partes
// ======================================================================================
const finRadius = (m, t) => profile(m.mantleShape || 'round', t);
const finStart = (m) => Math.round(m.ml * 0.5);

/** Raio do manto (0…1) na posição t ao longo do eixo (0 = base, 1 = ponta). */
function profile(shape, t) {
  if (shape === 'pointed') return t < 0.2 ? 0.85 + 0.75 * t : Math.pow(Math.max(0, (1 - t) / 0.8), 0.75);
  if (shape === 'long') return Math.sqrt(Math.max(0, 1 - ((t - 0.4) / 0.62) ** 2));
  return Math.sqrt(Math.max(0, 1 - ((t - 0.45) / 0.57) ** 2));
}

/** Esta posição leva a cor do padrão? */
function marked(pattern, x, y, z, salt) {
  if (pattern === 'spots') return hash(x, y, z, salt) < 0.11;
  if (pattern === 'rings') {   // anéis: o contorno de uma célula de 3 voxels, a cada duas células
    const cx = Math.floor(x / 3), cy = Math.floor(y / 3), cz = Math.floor(z / 3);
    if (hash(cx, cy, cz, salt) > 0.4) return false;
    const d = Math.abs(x - 3 * cx - 1) + Math.abs(y - 3 * cy - 1) + Math.abs(z - 3 * cz - 1);
    return d === 1;
  }
  return false;
}

function drawHead(v, { cfg, m, colors }) {
  const { rx, ry, rz } = m, X = Math.ceil(rx), Y = Math.ceil(ry), Z = Math.ceil(rz);
  v.box(-X, -Y, -Z, X, Y, Z, (x, y, z) => {
    if (((x + 0.5) / rx) ** 2 + ((y + 0.5) / ry) ** 2 + ((z + 0.5) / rz) ** 2 > 1) return null;
    if (marked(cfg.pattern, x, y, z, 1)) return colors.markings;
    return y < -0.35 * ry ? colors.belly : colors.skin;
  });
  const surface = (x, y) => rz * Math.sqrt(Math.max(0, 1 - ((x + 0.5) / rx) ** 2 - ((y + 0.5) / ry) ** 2));
  /** Um olho de `w` voxels de lado com o centro em (fx·rx, fy·ry), no lado esquerdo (side > 0) ou no direito (o espelho). */
  const eye = (fx, fy, w, side) => {
    const x0 = Math.round(fx * rx - w / 2), y0 = Math.round(fy * ry - w / 2);
    const xs = side > 0 ? x0 : -(x0 + w);
    const zFront = Math.floor(surface(x0 + w / 2, y0 + w / 2)) + 1, zBack = Math.floor(Math.min(surface(x0, y0), surface(x0 + w, y0 + w))) - 1;
    v.box(xs, y0, zBack, xs + w, y0 + w, zFront, colors.white);
    const pw = Math.max(1, w - 1), px = side > 0 ? x0 : -(x0 + pw);   // a pupila olha para o centro
    v.box(px, y0, zFront - 1, px + pw, y0 + pw, zFront, colors.iris);
    if (w >= 3) v.set(side > 0 ? x0 + pw - 1 : -(x0 + pw), y0 + pw - 1, zFront - 1, colors.white);   // brilho
  };
  const ew = m.ew;
  if (cfg.eyes === 'two') { for (const s of [1, -1]) eye(0.4, 0.12, ew, s); }
  else if (cfg.eyes === 'one') {
    const w = ew + 2, xs = -Math.floor(w / 2), y0 = Math.round(ry * 0.12 - w / 2), zf = Math.floor(surface(0, y0 + w / 2)) + 1, zb = Math.floor(surface(w / 2, y0 + w)) - 1;
    v.box(xs, y0, zb, xs + w, y0 + w, zf, colors.white);
    v.box(xs + 1, y0, zf - 1, xs + w - 1, y0 + w - 1, zf, colors.iris);
    v.box(xs + 2, y0 + 1, zf - 1, xs + w - 2, y0 + w - 2, zf, colors.pupil);
    v.set(xs + 1, y0 + w - 2, zf - 1, colors.white);
  } else {
    const w = Math.max(2, ew - 1);
    for (const s of [1, -1]) { eye(0.2, 0.5, w, s); eye(0.58, 0.02, w, s); }
  }
  if (cfg.beak) {   // bico, na frente da barriga
    const zb = Math.floor(rz * 0.6), yb = -Math.round(ry * 0.8);
    v.box(-1, yb, zb, 1, yb + 2, zb + 2, colors.beak);
    v.box(-1, yb, zb + 2, 1, yb + 1, zb + 3, colors.shade);
  }
}

function drawMantle(v, { cfg, m, colors }) {
  const { mw, md, ml } = m, shape = cfg.mantle, X = Math.ceil(mw), Z = Math.ceil(md);
  for (let y = 0; y < ml; y++) {
    const t = (y + 0.5) / ml;
    if (t > 0.985) break;
    const r = Math.max(profile(shape, t), 0.75 / Math.min(mw, md));
    v.box(-X, y, -Z, X, y + 1, Z, (x, _, z) => {
      if (((x + 0.5) / (mw * r)) ** 2 + ((z + 0.5) / (md * r)) ** 2 > 1) return null;
      if (marked(cfg.pattern, x, y, z, 2)) return colors.markings;
      if (shape === 'round') return t > 0.6 ? colors.shade : colors.skin;
      return z >= 0.25 * md ? colors.shade : z < -0.55 * md ? colors.belly : colors.skin;
    });
  }
}

function drawFin(v, { cfg, m, colors }, side) {
  const fl = Math.max(4, Math.round(m.ml * 0.42)), fw = Math.max(2, Math.round(m.mw * (cfg.mantle === 'pointed' ? 0.95 : 0.7)));
  for (let y = 0; y < fl; y++) {
    const w = Math.max(1, Math.round(fw * (1 - Math.abs(((y + 0.5) / fl) * 2 - 1) ** 1.4)));
    v.box(side > 0 ? 0 : -w, y, 0, side > 0 ? w : 0, y + 1, 1, (x) => (marked(cfg.pattern, x, y, 0, 3) ? colors.markings : colors.shade));
  }
}

function drawTentacle(v, { cfg, m, colors, bone, i, last }) {
  const h = m.half[i], len = m.len[i], ext = len - 1, salt = 10 + bone.charCodeAt(9);
  const round = h >= 2;
  v.box(-h, -h, -ext, h, h, len, (x, y, z) => {
    const edgeX = x === -h || x === h - 1, edgeY = y === -h || y === h - 1;
    if (round && edgeX && edgeY) return null;                                   // arestas arredondadas
    if (round && last && z === len - 1 && (edgeX || edgeY)) return null;       // ponta arredondada
    if (y === -h && (z + ext) % 2 === 0 && z >= 0) return colors.suckers;       // ventosas por baixo
    if (cfg.pattern === 'rings' && i % 2 === 1 && z >= 0 && z <= 1) return colors.markings;
    if (cfg.pattern !== 'rings' && marked(cfg.pattern, x, y, z + 7 * i, salt)) return colors.markings;
    return y === -h + 1 && round ? colors.belly : colors.skin;
  });
}

// ======================================================================================
// clipes
// ======================================================================================
const sm = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const clamp01 = (u) => Math.min(1, Math.max(0, u));
const lerp = (a, b, u) => a + (b - a) * u;

/**
 * Sonda de pose: mede o ponto mais baixo (metros) das malhas numa pose, a partir do repouso do `root`. Usa as caixas das
 * malhas (cantos), então nunca erra para menos: o corpo levantado por ela não afunda no chão.
 */
function makeProbe(root) {
  const nodes = [], byName = new Map(), meshes = [];
  const visit = (o, parent) => {
    for (const c of o.children) {
      if (c.isMesh) { if (!c.geometry.boundingBox) c.geometry.computeBoundingBox(); const b = c.geometry.boundingBox; meshes.push({ node: parent, corners: [0, 1].flatMap((i) => [0, 1].flatMap((j) => [0, 1].map((k) => new THREE.Vector3(i ? b.max.x : b.min.x, j ? b.max.y : b.min.y, k ? b.max.z : b.min.z)))) }); continue; }
      if (!c.name || c.name.startsWith('Encaixe')) continue;
      const node = { name: c.name, parent, pos: c.position.clone(), quat: c.quaternion.clone(), world: new THREE.Matrix4() };
      nodes.push(node); byName.set(c.name, node);
      visit(c, node);
    }
  };
  visit(root, null);
  const e = new THREE.Euler(), q = new THREE.Quaternion(), local = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), pos = new THREE.Vector3();
  return function lowest(p, sink = 0) {
    for (const n of nodes) {
      q.copy(n.quat);
      const a = p[n.name];
      if (a) { e.set(a[0] * RAD, a[1] * RAD, a[2] * RAD); q.multiply(new THREE.Quaternion().setFromEuler(e)); }
      local.compose(sink && n.name.startsWith('Base') ? pos.copy(n.pos).setY(n.pos.y + sink * VOXEL) : n.pos, q, one);
      if (n.parent) n.world.multiplyMatrices(n.parent.world, local); else n.world.copy(local);
    }
    let low = Infinity;
    for (const me of meshes) for (const c of me.corners) { v.copy(c).applyMatrix4(me.node.world); if (v.y < low) low = v.y; }
    return low;
  };
}

/** @param {import('guigo-voxel-rig').RigClipContext} ctx */
function octopusClips({ clip, chains, m, cfg, root, weapons }) {
  const N = cfg.tentacles, lowest = makeProbe(root);
  const T = Array.from({ length: N }, (_, k) => {
    const th = m.theta[k];
    return { k, theta: th, s: Math.sin(th * RAD), c: Math.cos(th * RAD), base: 'Base' + LETTERS[k], chain: chains['Tentaculo' + LETTERS[k]], armed: !!weapons['tentaculo' + (k + 1)], shield: weapons['tentaculo' + (k + 1)]?.archetype === 'shield' };
  });
  const front = [...T].sort((a, b) => Math.abs(a.theta) - Math.abs(b.theta) || a.k - b.k);
  // armado, atacam os tentáculos com arma da frente e dos lados, aos pares, do meio para fora (um par logo depois do outro)
  const blades = front.filter((tt) => tt.armed && !tt.shield && Math.abs(tt.theta) <= 100);   // o escudo fica em guarda
  const attackers = blades.length ? blades : front.filter((tt) => !tt.shield).slice(0, N % 2 ? 1 : 2);
  const hasFins = cfg.fins;

  /**
   * Põe um tentáculo na pose: `pitch` (graus para cima) e `yaw` no osso de giro; `up(t, i, n)` curva cada junta para cima e
   * `side(t, i, n)` para o lado.
   */
  const arm = (p, tt, pitch, yaw, up, side, hold = tt.armed ? 1 : 0) => {
    const calm = 1 - 0.75 * hold;   // em guarda, ele balança menos
    p[tt.base] = [-pitch * calm, yaw * calm, 0];
    // com arma: a base continua no chão e o resto se ergue com ela em guarda (`hold`: quanto)
    const raise = (i, n) => (hold && i ? hold * HOLD / (n - 1) : 0);
    Object.assign(p, chainPose(tt.chain, (t, i, n) => [-up(t, i, n) * calm - raise(i, n), side(t, i, n) * calm, 0]));
  };
  const zero = () => 0, HOLD = 76;
  /** Compensação do giro do corpo (rx, rz, graus) nos tentáculos: eles seguem no chão mesmo com a cabeça inclinada. */
  const level = (tt, rx, rz) => rx * tt.c - rz * tt.s;
  const frame = (t, p, lift = 0, { z = 0, sink = 0 } = {}) => ({ t, y: -lowest(p, sink) + lift * VOXEL, z, p, sink });
  const sample = (dur, fps, fn) => { const n = Math.ceil(dur * fps - 1e-9); return Array.from({ length: n + 1 }, (_, f) => fn(dur * f / n, f / n)); };
  const fins = (p, a) => { if (hasFins) { p.NadadeiraD = [0, a, 0]; p.NadadeiraE = [0, -a, 0]; } };

  // ---------------------------------------------------------------- Idle
  const idleDur = 3;
  const Idle = clip('Idle', idleDur, sample(idleDur, 20, (t, u) => {
    const w = TAU * u, p = { Corpo: [0, 0, 1.2 * Math.sin(w - 0.4)], Manto: [3 * Math.sin(w), 0, 1.5 * Math.sin(w + 1)] };
    fins(p, 10 * Math.sin(2 * w));
    for (const tt of T) {
      const ph = w + 2.1 * tt.k;
      arm(p, tt, 1.5 * Math.max(0, Math.sin(ph)), 3 * Math.sin(ph + 1),
        (s, i) => 8 * s * Math.max(0, Math.sin(ph - 0.9 * i - 0.5)), (s, i) => (3 + 9 * s) * Math.sin(ph - 0.9 * i));
    }
    return frame(t, p);
  }), true);

  // ---------------------------------------------------------------- Walk / Run: rasteja, a onda passa de um tentáculo ao outro
  const crawl = (name, dur, { yaw, bend, lift, pitch, lean, bob }) => clip(name, dur, sample(dur, 24, (t, u) => {
    const w = TAU * u, p = { Manto: [-2 * lean * Math.sin(2 * w + 0.6), 0, 2 * Math.sin(w)], Corpo: [lean, 0, 2.5 * Math.sin(2 * w)] };
    fins(p, 14 * Math.sin(2 * w));
    for (const tt of T) {
      const f = (u + tt.k / N) % 1, SUP = 0.6;
      let g, up;
      if (f < SUP) { g = 1 - 2 * f / SUP; up = 0; } else { const s = (f - SUP) / (1 - SUP); g = -1 + 2 * sm(s); up = Math.sin(Math.PI * s); }
      const sg = tt.k % 2 ? 1 : -1, bendNow = bend * (1 - g * tt.c) / 2;
      const lf = cfg.mantle === 'round' || tt.c > -0.2 ? 1 : 0.2;   // os de trás não levantam sob um manto que vai para trás
      arm(p, tt, pitch * up * lf + level(tt, lean, 0), -yaw * g * tt.s, (s, i) => lift * up * lf * (0.4 + s), () => sg * bendNow);
    }
    return frame(t, p, bob * Math.sin(2 * w) ** 2);
  }), true);
  const Walk = crawl('Walk', 1.3, { yaw: 20, bend: 20, lift: 9, pitch: 10, lean: 3, bob: 0.3 });
  const Run = crawl('Run', 0.7, { yaw: 30, bend: 30, lift: 13, pitch: 16, lean: 8, bob: 0.6 });

  // ---------------------------------------------------------------- Swim: contrai e abre em jato
  // Polvo redondo: a cabeça vai à frente, inclinada, e os tentáculos arrastam atrás. Lula e alongado: o corpo fica reto,
  // os tentáculos se juntam à frente em feixe e o manto vai atrás.
  const swimDur = 1.5, bundle = cfg.mantle !== 'round';
  const Swim = clip('Swim', swimDur, sample(swimDur, 24, (t, u) => {
    const c = u < 0.28 ? sm(u / 0.28) : 1 - sm((u - 0.28) / 0.72);   // 1 = contraído (jato)
    const w = TAU * u, p = bundle ? { Corpo: [-4 + 3 * c, 0, 1.5 * Math.sin(w)], Manto: [-8 * c, 0, 0] } : { Corpo: [55 + 6 * c, 0, 2 * Math.sin(w)], Manto: [-10 * c, 0, 0] };
    fins(p, 28 * Math.sin(2 * w));
    for (const tt of T) {
      const wave = (s, i) => (4 + 10 * s) * Math.sin(w * 2 - 0.9 * i + tt.k);
      if (bundle) arm(p, tt, 16 - 6 * c, -tt.theta * (0.62 + 0.33 * c), (s) => 3 * s * (1 - c), wave, 0);
      else arm(p, tt, -(88 - 30 * (1 - c)), 0, (s) => (1 - c) * 6 * s, wave, 0);
    }
    return frame(t, p, 6 + 1.2 * c);
  }), true);

  // ---------------------------------------------------------------- Attack: recolhe e chicoteia para +Z
  // No impacto os tentáculos ficam esticados para +Z na altura do alvo (cerca de 9 voxels do chão), o corpo avança, e a
  // pose é segurada por 4 quadros (a 60 por segundo) antes de recuperar.
  const aTA = 0.42, aWhip = 0.11, aLag = 0.05, attackDur = 1.2, n = m.n;
  const impact = aTA + aLag * (n - 1) / n + aWhip, aHold = impact + 0.07;
  const pairOf = (tt) => (blades.length ? Math.floor(attackers.indexOf(tt) / 2) : 0), last = blades.length ? pairOf(attackers[attackers.length - 1]) : 0, aPair = 0.16;
  const reachLen = m.len.reduce((a, b) => a + b, 0), reachPitch = Math.asin(Math.min(0.75, 9 / reachLen)) / RAD;
  const Attack = clip('Attack', attackDur + aPair * last, sample(attackDur + aPair * last, 60, (t) => {
    const coil = sm(t / aTA), rec = sm((t - aHold - aPair * last) / (attackDur - aHold));
    const strike = (i, late = 0) => sm((t - late - aTA - aLag * i / n) / aWhip);
    const lunge = strike(0) * (1 - rec);
    const p = { Manto: [-10 * coil + 14 * lunge, 0, 0] };
    const bodyRx = -7 * coil * (1 - strike(0)) + 12 * lunge;
    p.Corpo = [bodyRx, 0, 0];
    fins(p, 12 * coil);
    for (const tt of T) {
      if (blades.includes(tt)) {   // golpe de cima para baixo: o tentáculo arma por cima e se estica com a lâmina na horizontal
        const late = aPair * pairOf(tt), cocked = (i) => coil * (1 - strike(i, late)), ext = (i) => strike(i, late) * (1 - rec), rise = Math.min(58, 1.5 * reachPitch);
        arm(p, tt, 26 * cocked(0) + rise * ext(0) + level(tt, bodyRx, 0) * (1 - ext(0)), -tt.theta * (Math.abs(tt.theta) > 30 ? 0.5 : 0) * ext(0),
          (s, i) => (64 / n) * cocked(i) - (i ? rise / (n - 1) : 0) * ext(i), (s, i) => 5 * cocked(i) * Math.sin(i), Math.max(1 - coil, rec));
      } else if (attackers.includes(tt)) {
        const cocked = (i) => (t < aTA ? coil : 1 - strike(i)), ext = (i) => strike(i) * (1 - rec);
        // esticado: a base sobe até a altura do alvo e as juntas ficam retas
        arm(p, tt, 48 * cocked(0) + reachPitch * ext(0) + level(tt, bodyRx, 0) * (1 - lunge), 0,
          (s, i) => (120 / n) * (0.6 + 0.8 * s) * cocked(i), (s, i) => 6 * cocked(i) * Math.sin(i));
      } else {
        arm(p, tt, level(tt, bodyRx, 0) - 2 * coil * tt.c, 0, zero, (s) => 10 * coil * (1 - strike(0) * 0.5) * s * (tt.k % 2 ? 1 : -1));
      }
    }
    return frame(t, p, 0, { z: 4 * lunge * VOXEL });
  }), false);
  Attack.userData.impact = Number(impact.toFixed(4));
  if (last) Attack.userData.impacts = Array.from({ length: last + 1 }, (_, j) => Number((impact + aPair * j).toFixed(4)));   // um por par

  // ---------------------------------------------------------------- Grab: envolve o alvo à frente e segura
  const grabDur = 1.8, free = front.filter((tt) => !tt.armed), grabbers = (free.length > 1 ? free : front).slice(0, Math.min(4, Math.max(2, Math.floor(N / 2))));
  const wrapJoint = Math.min(62, 300 / (n * 0.65));
  const Grab = clip('Grab', grabDur, sample(grabDur, 30, (t) => {
    const reach = sm(t / 0.55), wrap = sm((t - 0.5) / 0.55), squeeze = t > 1.1 ? 1.5 * Math.sin((t - 1.1) * 7) * sm((t - 1.1) / 0.2) : 0;
    const p = { Corpo: [6 * reach, 0, 0], Manto: [-5 * reach, 0, 0] };
    fins(p, 8 * reach);
    for (const tt of T) {
      if (grabbers.includes(tt)) {
        const sg = tt.theta >= 0 ? -1 : 1;
        arm(p, tt, 10 * reach * (1 - 0.6 * wrap) + level(tt, 6 * reach, 0), -tt.theta * 0.45 * reach, (s) => 3 * wrap + 4 * reach * (1 - wrap) * s,
          (s, i) => sg * (wrapJoint * wrap * clamp01((i - n * 0.25) / (n * 0.35)) + squeeze * (i > n * 0.4 ? 1 : 0)));
      } else arm(p, tt, level(tt, 6 * reach, 0), 0, zero, (s) => (tt.k % 2 ? 1 : -1) * 10 * wrap * s);
    }
    return frame(t, p);
  }), false);

  // ---------------------------------------------------------------- Hit
  const hitDur = 0.6;
  const Hit = clip('Hit', hitDur, sample(hitDur, 30, (t, u) => {
    const k = sm(t / 0.1) * (1 - sm((t - 0.1) / 0.5)), osc = Math.sin(TAU * 3 * t) * k;
    const p = { Corpo: [-13 * k, 0, 6 * osc], Manto: [12 * k, 0, 5 * osc] };
    fins(p, 25 * k);
    for (const tt of T) arm(p, tt, 6 * k + level(tt, -13 * k, 6 * osc), 0, (s) => 9 * k * (0.4 + s), (s, i) => (tt.k % 2 ? 1 : -1) * (12 * k + 5 * osc) * s);
    return frame(t, p, 0.8 * k);
  }), false);

  // ---------------------------------------------------------------- Death: murcha, tomba e se espalha no chão
  // Sem escala nos ossos: a cabeça desce porque os ossos de giro dos tentáculos sobem em relação a ela (trilha de posição
  // em Base*) enquanto o corpo desce o mesmo tanto; os tentáculos ficam onde estavam. O manto tomba para um lado.
  const deathDur = 2.4, sinkMax = Math.max(0, m.yc - m.ry - 0.5), roll = { round: 50, long: 22, pointed: 10 }[cfg.mantle];
  const deathKeys = sample(deathDur, 24, (t) => {
    const shudder = t < 0.35 ? Math.sin(TAU * 7 * t) * (1 - t / 0.35) * 3.5 : 0, d = sm((t - 0.15) / 1.5), settle = sm((t - 1.2) / 1);
    const tiltMax = Math.min(1, 2.4 / m.h0), rx = 20 * tiltMax * d, rz = 18 * tiltMax * d + shudder, sink = sinkMax * d * (cfg.mantle === 'round' ? 0.4 : 0.2);
    const p = { Corpo: [rx, 0, rz], Manto: [-6 * d - 8 * shudder, 0, roll * d] };
    fins(p, -40 * d);
    for (const tt of T) {
      const r = hash(tt.k, 3, 5), sg = r < 0.5 ? 1 : -1, ph = hash(tt.k, 9, 1) * TAU;
      arm(p, tt, level(tt, rx, rz) + 3 * shudder, sg * (10 + 22 * r) * d,
        (s) => -2 * d, (s, i) => sg * (8 + 20 * r) * d * (0.3 + 1.3 * s * s) + d * 9 * s * Math.sin(ph + 2.2 * t - 0.8 * i) * (1 - 0.6 * settle), tt.armed ? 1 - d : 0);
    }
    return frame(t, p, 0, { sink });
  });
  const Death = clip('Death', deathDur, deathKeys, false);

  // posição dos ossos de giro: só o Death a muda; os outros clipes a devolvem ao repouso (senão ela ficaria presa)
  const clips = { Idle, Walk, Run, Swim, Attack, Grab, Hit, Death };
  for (const tt of T) {
    const rest = root.getObjectByName(tt.base).position, name = tt.base + '.position';
    for (const c of Object.values(clips)) {
      if (c === Death) c.tracks.push(new THREE.VectorKeyframeTrack(name, deathKeys.map((k) => k.t), deathKeys.flatMap((k) => [rest.x, rest.y + k.sink * VOXEL, rest.z])));
      else c.tracks.push(new THREE.VectorKeyframeTrack(name, [0, c.duration], [rest.x, rest.y, rest.z, rest.x, rest.y, rest.z]));
    }
  }
  return clips;
}

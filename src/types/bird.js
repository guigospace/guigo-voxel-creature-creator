// bird.js — aves, das pequenas às de montaria: corpo redondo ou esguio, pescoço em cadeia, cabeça com bico (a parte de
// baixo é um osso próprio), asas com braço, antebraço e penas (painéis rígidos), cauda, pernas com coxa, canela e pé.
//
// Ossos: Corpo > Pescoco1…N > Cabeca > Mandibula; Corpo > Cauda1…N; Corpo > AsaD > AntebracoD > PenasD (D/E = direita/
// esquerda; o lado direito é -X); Corpo > CoxaD > PernaD > PeD.
//
// Juntas: uma malha que entra em outra não pode ter as laterais no mesmo plano dela. As peças ímpares (pescoço, coxa,
// pé, cauda) ficam em pivôs de meio voxel dentro das pares (corpo, cabeça, canela), e os segmentos que se sobrepõem
// (cadeias, asas) são desencontrados em 1 mm (SEAM).
//
// Animações: cada quadro é descrito por uma "pose" (ângulos de corpo, pescoço, cabeça, bico, asas, cauda e pernas) e o
// chão é achado medindo a malha de verdade (ver `author`): o corpo sobe ou desce o quanto for preciso para o ponto mais
// baixo tocar o chão, e as asas e o bico nunca o atravessam. As fábricas só leem medidas e a configuração (nunca cores).

import * as THREE from 'three';
import { darken, mix } from 'guigo-voxel-engine';
import { chainPose } from 'guigo-voxel-rig';
import { withWeapons } from '../weapons.js';

const VOXEL = 0.025;
const SEAM = 0.04;
const rad = (g) => g * Math.PI / 180;
const deg = (r) => r * 180 / Math.PI;
const SIZES = ['small', 'medium', 'large', 'giant'];
const WING_FACTOR = { short: 0.8, medium: 1, long: 1.35 };
/** Postura de repouso da perna (graus): coxa para trás, canela para a frente, pé no chão. */
const THIGH = 30, SHANK = -20;

/** Peças de lado: `s` = +1 esquerda, -1 direita; os voxels da direita são espelhados em X. */
function mirrored(v, s) {
  return {
    box: (x0, y0, z0, x1, y1, z1, c) => (s > 0 ? v.box(x0, y0, z0, x1, y1, z1, c) : v.box(-x1, y0, z0, -x0, y1, z1, c)),
    set: (x, y, z, c) => (s > 0 ? v.set(x, y, z, c) : v.set(-x - 1, y, z, c)),
  };
}
const sideOf = (bone) => (bone.endsWith('D') ? -1 : 1);

/** Medidas em voxels. */
function measure(cfg) {
  const k = SIZES.indexOf(cfg.size), round = cfg.build === 'round';
  const bw = (round ? [4, 5, 7, 9] : [3, 4, 5, 7])[k];
  const bh = (round ? [8, 10, 13, 17] : [7, 9, 11, 15])[k];
  const bl = (round ? [5, 7, 9, 12] : [6, 9, 11, 15])[k];
  const hw = Math.max(3, [3, 4, 4, 5][k] + { small: -1, normal: 0, big: 1 }[cfg.head]);
  const hh = 2 * hw, ext = round ? 0 : 1;
  const nw = Math.min([3, 5, 5, 7][k], 2 * hw - 3);
  // pernas: coxa e canela escolhidas para o pé ficar exatamente no chão em repouso
  const drop = cfg.legs + 2, thigh = Math.max(2, Math.round(drop * 0.38));
  const shank = Math.max(1, Math.round((drop - 1 - thigh * Math.cos(rad(THIGH))) / Math.cos(rad(SHANK))));
  const stand = thigh * Math.cos(rad(THIGH)) + shank * Math.cos(rad(SHANK)) + 1 + SEAM * Math.sin(rad(THIGH));
  const wl = Math.round(2 * bl * 0.6 * WING_FACTOR[cfg.wings]);
  const arm = Math.max(2, Math.round(wl * 0.34)), fore = Math.max(2, Math.round(wl * 0.33));
  const beakLen = { short: [2, 3, 4, 6], hook: [3, 4, 6, 9], long: [4, 6, 9, 13], flat: [3, 4, 6, 8] }[cfg.beak][k];
  // asa dobrada: cai até 22° abaixo da horizontal, menos se a ponta chegasse ao chão (pernas curtas, asas longas)
  const chordDown = Math.max(4, Math.round(bl * 0.9)) + 1 - Math.round(bl * 0.45), shoulder = stand - 2 + bh - 3, reach = Math.max(2, Math.round(wl * 0.34)) + Math.max(2, Math.round(wl * 0.33)) + Math.max(2, wl - Math.max(2, Math.round(wl * 0.34)) - Math.max(2, Math.round(wl * 0.33)));
  const droop = Math.round(Math.max(-24, Math.min(22, deg(Math.asin(Math.max(-1, Math.min(1, (shoulder - chordDown - 2.5) / reach)))))));
  return {
    fold: foldEuler(droop), k, round, bw, bh, bl, hw, hh, ext, z0: -(hw - 1), z1: hw + 1 + ext, nw, nl: [3, 3, 4, 5][k], neck: cfg.neck,
    thigh, shank, stand, c: [2, 3, 4, 6][k], tg: [3, 3, 5, 5][k], tw: [2, 2, 2, 4][k], fw: [3, 5, 5, 7][k], ft: [3, 4, 6, 8][k],
    hipZ: Math.round(bl * 0.15),
    arm, fore, prim: Math.max(2, wl - arm - fore), wchord: Math.max(4, Math.round(bl * 0.9)), wlead: Math.round(bl * 0.45),
    tailSeg: cfg.tail === 'long' ? 3 : 1, tailLen: [3, 4, 6, 8][k] * (cfg.tail === 'fan' ? 1.5 : 1), tailW: [3, 3, 5, 5][k],
    beakLen, beakW: beakWidth(cfg.beak, k), beakH: beakHeight(cfg.beak, k), beakY: hh / 2 - 3,
    crest: [2, 3, 4, 5][k], eye: k === 0 ? 1 : k === 3 ? 3 : 2, flat: cfg.beak === 'flat',
  };
}
const beakWidth = (type, k) => ({ short: [2, 2, 4, 4], hook: [2, 2, 2, 4], long: [2, 2, 2, 2], flat: [4, 6, 6, 8] }[type][k]);
const beakHeight = (type, k) => ({ short: [2, 2, 2, 4], hook: [2, 3, 3, 5], long: [1, 2, 2, 2], flat: [1, 1, 2, 2] }[type][k]);

/** Rotação de repouso (Euler XYZ, graus) da asa esquerda dobrada: o comprimento para trás (um pouco para baixo), a borda de ataque para cima. */
function foldEuler(droop) {
  const d = rad(droop), c = Math.cos(d), s = Math.sin(d);
  const x = new THREE.Vector3(0, -s, -c), z = new THREE.Vector3(0, c, -s), y = new THREE.Vector3().crossVectors(z, x);
  const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z), 'XYZ');
  return [deg(e.x), deg(e.y), deg(e.z)];
}
/** Dobra do antebraço e das penas (graus em torno da espessura: o cotovelo e o pulso fechados). */
const FOLD_BENDS = [0, 14, 0];

/** @type {import('guigo-voxel-rig').RigDefinition} */
export const BIRD = {
  id: 'bird', name: 'Ave',
  fields: {
    size: { type: 'option', label: 'Porte', group: 'body', default: 'medium', options: [['small', 'Pequeno'], ['medium', 'Médio'], ['large', 'Grande'], ['giant', 'Gigante (montaria)']] },
    build: { type: 'option', label: 'Corpo', group: 'body', default: 'round', options: [['round', 'Redondo'], ['slender', 'Esguio']] },
    legs: { type: 'number', label: 'Altura das pernas', group: 'legs', default: 6, min: 2, max: 28 },
    feet: { type: 'option', label: 'Pés', group: 'legs', default: 'claws', options: [['claws', 'Garras'], ['webbed', 'Palmados']] },
    neck: { type: 'number', label: 'Segmentos do pescoço', group: 'head', default: 2, min: 1, max: 5 },
    head: { type: 'option', label: 'Cabeça', group: 'head', default: 'normal', options: [['small', 'Pequena'], ['normal', 'Normal'], ['big', 'Grande']] },
    beak: { type: 'option', label: 'Bico', group: 'head', default: 'short', options: [['short', 'Curto'], ['hook', 'Gancho'], ['long', 'Longo'], ['flat', 'Chato']] },
    crest: { type: 'option', label: 'Crista', group: 'head', default: 'none', options: [['none', 'Nenhuma'], ['comb', 'Crista de galo'], ['tuft', 'Tufo'], ['crown', 'Coroa de penas'], ['horns', 'Chifres de penas'], ['plume', 'Penacho']] },
    face: { type: 'option', label: 'Olhos', group: 'head', default: 'side', options: [['side', 'Nos lados'], ['front', 'Na frente (disco facial)']] },
    wings: { type: 'option', label: 'Asas', group: 'wings', default: 'medium', options: [['short', 'Curtas'], ['medium', 'Médias'], ['long', 'Longas']] },
    tail: { type: 'option', label: 'Cauda', group: 'tail', default: 'short', options: [['short', 'Curta'], ['fan', 'Leque'], ['long', 'Longa']] },
    plumage: { type: 'color', label: 'Plumagem', group: 'body', default: '8A6A4A', palette: 'plumage' },
    belly: { type: 'color', label: 'Barriga', group: 'body', default: 'E8D8B8', palette: 'plumage' },
    wingColor: { type: 'color', label: 'Asas e cauda', group: 'wings', default: '5E4630', palette: 'plumage' },
    bill: { type: 'color', label: 'Bico e pés', group: 'head', default: 'E0A030', palette: 'bill' },
    detail: { type: 'color', label: 'Detalhes (crista, papo)', group: 'head', default: 'C8322B', palette: 'detail' },
    eyes: { type: 'color', label: 'Olhos', group: 'head', default: '1E1A1C', palette: 'eyes' },
  },
  groups: { body: 'Corpo', head: 'Cabeça', wings: 'Asas', tail: 'Cauda', legs: 'Pernas' },
  palettes: {
    plumage: ['8A6A4A', '2B2B33', 'EFE9DC', '6E7A8A', 'B5651D', '3F7F9E', 'C9A24A', '5A3A2A'],
    bill: ['E0A030', '1E1A1C', 'D9772B', 'B8B0A0', 'C8322B'],
    detail: ['C8322B', 'E0A030', '3F6FB5', 'EFE9DC', '4E8F4F'],
    eyes: ['1E1A1C', 'E0A030', '3F6FB5', '4E8F4F'],
  },
  measure,
  colors: ({ colors }) => ({
    tip: darken(colors.wingColor, 0.6), claw: darken(colors.bill, 0.55), shade: darken(colors.plumage, 0.8),
    pupil: '1E1A1C', glint: 'FFFFFF', coat: mix(colors.plumage, colors.wingColor, 0.5), cheek: mix(colors.belly, colors.plumage, 0.2),
  }),

  bones: [
    { name: 'Corpo', pivot: ({ m }) => [0, m.stand - 2, 0], draw: drawBody },
    {
      chain: 'Pescoco', parent: 'Corpo', count: ({ m }) => m.neck, pivot: ({ m }) => [-0.5, m.bh - 4, m.bl - 2], step: ({ m, i }) => [i % 2 ? SEAM : -SEAM, m.nl, i % 2 ? SEAM : -SEAM],
      rotation: ({ m, i, n }) => [neckRest(n)[i], 0, 0], draw: drawNeck,
    },
    { name: 'Cabeca', parent: 'Pescoco:last', pivot: ({ m }) => [0.5 + SEAM, m.nl + SEAM, SEAM], rotation: ({ m }) => [-neckRest(m.neck).reduce((a, b) => a + b, 0) + 6, 0, 0], draw: drawHead },
    { name: 'Mandibula', parent: 'Cabeca', pivot: ({ m }) => [0, m.beakY - SEAM, m.z1 - 1 + SEAM], draw: drawJaw },
    {
      chain: 'Cauda', parent: 'Corpo', count: ({ m }) => m.tailSeg, pivot: ({ m }) => [-0.5, Math.round(m.bh * 0.5), 2 - m.bl], step: ({ m, i }) => [i % 2 ? SEAM : -SEAM, i % 2 ? SEAM : -SEAM, -Math.round(m.tailLen) - (i % 2 ? SEAM : -SEAM)],
      rotation: ({ cfg, i }) => [cfg.tail === 'long' ? [14, -2, -12][i] : cfg.tail === 'fan' ? 34 : 22, 0, 0], draw: drawTail,
    },
    ...[['D', -1], ['E', 1]].flatMap(([id, s]) => [
      { name: 'Asa' + id, parent: 'Corpo', pivot: ({ m }) => [s * (m.bw + 1), m.bh - 3, 1], rotation: ({ m }) => [m.fold[0], s * m.fold[1], s * m.fold[2]], draw: drawArm },
      { name: 'Antebraco' + id, parent: 'Asa' + id, pivot: ({ m }) => [s * m.arm, SEAM, SEAM], rotation: [FOLD_BENDS[0], s * FOLD_BENDS[1], s * FOLD_BENDS[2]], draw: drawFore },
      { name: 'Penas' + id, parent: 'Antebraco' + id, pivot: ({ m }) => [s * m.fore, SEAM, -SEAM], rotation: [0, s * 6, 0], draw: drawPrimaries },
      { name: 'Coxa' + id, parent: 'Corpo', pivot: ({ m }) => [s * m.c - 0.5, 2, m.hipZ], rotation: [THIGH, 0, 0], draw: drawThigh },
      { name: 'Perna' + id, parent: 'Coxa' + id, pivot: ({ m }) => [0.5 + SEAM, -m.thigh, SEAM], rotation: [SHANK - THIGH, 0, 0], draw: drawShank },
      { name: 'Pe' + id, parent: 'Perna' + id, pivot: ({ m }) => [-0.5, -m.shank, 0], rotation: [-SHANK, 0, 0], draw: drawFoot },
    ]),
  ],

  sockets: ({ m }) => [
    { name: 'boca', type: 'mouth', bone: 'Cabeca', position: [0, m.beakY, m.z1 + m.beakLen] },
    { name: 'garraD', type: 'claw', bone: 'PeD', position: [-0.13, 0.32, m.ft - 1.4], side: 'right' },
    { name: 'garraE', type: 'claw', bone: 'PeE', position: [0.13, 0.32, m.ft - 1.4], side: 'left' },
    { name: 'costas', type: 'back', bone: 'Corpo', position: [0, m.bh, Math.min(-Math.round(m.bl * 0.3), m.bl - m.hw - 12)], rotation: [90, 0, 0] },
  ],
  collision: {
    groups: { cabeca: ['Cabeca'], corpo: { only: ['Corpo'] }, cauda: ['Cauda'], asas: ['AsaD', 'AsaE'], pernas: ['CoxaD', 'CoxaE'] },
    pairs: [['cabeca', 'corpo'], ['cabeca', 'asas'], ['cabeca', 'pernas'], ['asas', 'cauda'], ['asas', 'pernas'], ['pernas', 'cauda']],
    weapons: ['cabeca', 'corpo'],
  },
  clips: [{ name: 'base', create: withWeapons(baseClips) }],
};


/**
 * Aves prontas: `createCreature('bird', BIRD_PRESETS.eagle)`. Cada uma é uma config completa, com o nome em português (`name`).
 * @type {Record<'hen' | 'crow' | 'eagle' | 'owl' | 'duck' | 'mount', Record<string, string | number | boolean>>}
 */
export const BIRD_PRESETS = {
  hen: { name: 'Galinha', size: 'medium', build: 'round', head: 'small', legs: 5, neck: 2, beak: 'short', crest: 'comb', wings: 'short', tail: 'fan', feet: 'claws', face: 'side', plumage: 'EFE9DC', belly: 'F6F0E2', wingColor: 'D9CFB8', bill: 'E0A030', detail: 'C8322B', eyes: '1E1A1C' },
  crow: { name: 'Corvo', size: 'medium', build: 'slender', head: 'normal', legs: 7, neck: 1, beak: 'long', crest: 'none', wings: 'medium', tail: 'short', feet: 'claws', face: 'side', plumage: '2B2B33', belly: '4A4A5C', wingColor: '1B1B22', bill: '1E1A1C', detail: '55556A', eyes: 'E8E0C0' },
  eagle: { name: 'Águia', size: 'large', build: 'slender', head: 'normal', legs: 8, neck: 1, beak: 'hook', crest: 'none', wings: 'long', tail: 'fan', feet: 'claws', face: 'side', plumage: '5A3A2A', belly: 'A8825A', wingColor: '3D2818', bill: 'E0A030', detail: 'EFE9DC', eyes: '1E1A1C' },
  owl: { name: 'Coruja', size: 'medium', build: 'round', head: 'big', legs: 4, neck: 1, beak: 'short', crest: 'horns', wings: 'medium', tail: 'short', feet: 'claws', face: 'front', plumage: 'A07A52', belly: 'E8D3B0', wingColor: '6B4A30', bill: 'C9A24A', detail: 'C8322B', eyes: 'E0A030' },
  duck: { name: 'Pato', size: 'medium', build: 'round', head: 'normal', legs: 3, neck: 2, beak: 'flat', crest: 'none', wings: 'short', tail: 'short', feet: 'webbed', face: 'side', plumage: '8C7A5A', belly: 'EFE9DC', wingColor: '6A5A40', bill: 'E0B030', detail: '4E8F4F', eyes: '1E1A1C' },
  mount: { name: 'Ave de montaria', size: 'giant', build: 'slender', head: 'big', legs: 22, neck: 4, beak: 'hook', crest: 'plume', wings: 'medium', tail: 'long', feet: 'claws', face: 'side', plumage: '3F7F9E', belly: 'EFE9DC', wingColor: '2A5570', bill: 'D9772B', detail: 'E0A030', eyes: '1E1A1C' },
};

/** Curvatura de repouso do pescoço (graus de cada segmento): sobe para a frente e termina curvado para trás (S). */
function neckRest(n) {
  if (n === 1) return [14];
  return Array.from({ length: n }, (_, i) => 28 - 42 * i / (n - 1));
}

// ======================================================================================
// partes
// ======================================================================================
function drawBody(v, { m, colors }) {
  const { bw, bh, bl } = m;
  for (let x = -bw; x < bw; x++) for (let y = 0; y < bh; y++) for (let z = -bl; z < bl; z++) {
    const nz = (z + 0.5) / bl, ny = (y + 0.5 - bh / 2) / (bh / 2);
    const taper = 1 - 0.28 * Math.max(0, -nz) ** 1.5, nx = (x + 0.5) / (bw * taper);
    if (Math.abs(nx) ** 2.6 + Math.abs(ny) ** 2.6 + Math.abs(nz) ** 2.6 > 1.02) continue;
    const front = nz > 0.45 && ny < 0.45, low = ny < -0.28 && nz > -0.75;
    v.set(x, y, z, front || low ? colors.belly : y < 2 && nz < -0.4 ? colors.shade : colors.plumage);
  }
}

function drawNeck(v, { m, i, colors }) {
  const h = (m.nw - 1) / 2;
  v.box(-h, i ? -1 : -3, -h, h + 1, m.nl, h + 1, (x, y, z) => (z >= h && y < m.nl - 1 ? colors.belly : colors.plumage));
}

function drawHead(v, { cfg, m, colors }) {
  const { hw, hh, z0, z1, k } = m, top = hh - 2, center = Math.floor(hh / 2) - 2, front = cfg.face === 'front';
  for (let x = -hw; x < hw; x++) for (let y = -2; y < top; y++) for (let z = z0; z < z1; z++) {
    const ex = x === -hw || x === hw - 1, ey = y === -2 || y === top - 1, ez = z === z0 || z === z1 - 1;
    if (ex + ey + ez >= 2) continue;
    let c = y < 0 && z > z0 + 1 ? colors.cheek : colors.plumage;
    if (front && z === z1 - 1 && Math.abs(x + 0.5) < hw - 1 && y > -2 && y < top - 1) c = colors.belly;   // disco facial
    v.set(x, y, z, c);
  }
  // bico (a parte de cima)
  const { beakLen: len, beakW: w, beakH: bh, beakY: by } = m, half = w / 2;
  for (let j = 0; j < len; j++) {
    const ht = Math.max(1, bh - Math.floor(j * (bh - 1) / Math.max(1, len - 1) * (m.flat ? 0 : 0.7))), round = w > 2 && j === len - 1 ? 1 : 0;
    for (let x = -half + round; x < half - round; x++) for (let y = by; y < by + ht; y++) v.set(x, y, z1 + j, colors.bill);
  }
  if (cfg.beak === 'hook') for (let x = -half; x < half; x++) { v.set(x, by - 1, z1 + len - 1, colors.claw); v.set(x, by - 2, z1 + len - 1, colors.claw); }
  if (cfg.beak === 'short' && m.hw > 3) for (let x = -half; x < half; x++) v.set(x, by + bh, z1 - 1, colors.bill);
  // olhos
  const e = m.eye, ey = center + (front ? 0 : 1);
  if (front) {
    const s = Math.min(3, hw - 2), ex0 = 1;
    for (const sx of [-1, 1]) {
      for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) {
        const x = sx > 0 ? ex0 + a : -ex0 - 1 - a;
        if ((a === 0 || a === s - 1) && (b === 0 || b === s - 1) && s === 3) continue;
        v.set(x, ey + b, z1 - 1, colors.eyes);
      }
      const px = sx > 0 ? ex0 + Math.floor(s / 2) : -ex0 - 1 - Math.floor(s / 2);
      v.set(px, ey + Math.floor(s / 2), z1 - 1, colors.pupil);
    }
  } else {
    for (const sx of [-1, 1]) {
      const x = sx > 0 ? hw - 1 : -hw, ez = z1 - 3 - e;
      for (let a = 0; a < e; a++) for (let b = 0; b < (k === 0 ? 2 : e); b++) v.set(x, ey + b, ez + a, colors.eyes);
      if (k > 0) v.set(x, ey + e - 1, ez + e - 1, colors.glint);
    }
  }
  // papo de galo sob o bico
  if (cfg.crest === 'comb') for (let x = -1; x < 1; x++) for (let y = -3; y < -1; y++) v.set(x, y, z1 - 2, colors.detail);
  drawCrest(v, { cfg, m, colors });
}

function drawCrest(v, { cfg, m, colors }) {
  const { hw, hh, z0, z1, crest: ch } = m, top = hh - 2;
  if (cfg.crest === 'comb') {
    for (let z = z0 + 1; z < z1 - 3; z++) {
      const h = ch - ((z - z0) % 2 ? 1 : 0) - (z === z0 + 1 || z === z1 - 4 ? 1 : 0);
      for (let y = top - 1; y < top - 1 + Math.max(1, h); y++) for (let x = -1; x < 1; x++) v.set(x, y, z, colors.detail);
    }
  } else if (cfg.crest === 'tuft') {
    for (let j = 0; j < ch; j++) for (let x = -1; x < 1; x++) for (let z = z0 + 1 - Math.floor(j / 2); z < z0 + 3 - Math.floor(j / 2); z++) v.set(x, top - 1 + j, z, j > ch - 2 ? colors.coat : colors.plumage);
  } else if (cfg.crest === 'crown') {
    const heights = [2, 3, 4, 4, 3, 2].map((h) => Math.max(1, Math.round(h * ch / 4)));
    heights.forEach((h, i) => { for (let y = top - 1; y < top - 1 + h; y++) for (let z = z0 + 1; z < z0 + 3; z++) v.set(i - 3, y, z, i % 2 ? colors.detail : colors.plumage); });
  } else if (cfg.crest === 'horns') {
    for (const sx of [-1, 1]) for (let j = 0; j < ch; j++) {
      const x0 = sx > 0 ? hw - 3 + Math.floor(j / 2) : -hw + 1 - Math.floor(j / 2);
      for (let x = x0; x < x0 + 2; x++) for (let z = z1 - 5; z < z1 - 3; z++) v.set(x, top - 1 + j, z, j === ch - 1 ? colors.tip : colors.coat);
    }
  } else if (cfg.crest === 'plume') {
    for (let j = 0; j < ch * 2; j++) {
      const y = top - 1 + Math.min(ch - 1, Math.floor(j * 0.5)) + (j > ch ? 0 : 0);
      for (let x = -1; x < 1; x++) { v.set(x, y, z0 + 1 - j, j % 3 === 2 ? colors.detail : colors.plumage); v.set(x, y + 1, z0 + 1 - j, j % 2 ? colors.detail : colors.plumage); }
    }
  }
}

function drawJaw(v, { m, colors }) {
  const { beakLen: len, beakW: w } = m, mw = m.flat || w > 2 ? w - 2 : w, half = mw / 2;
  for (let j = -1; j < len - (m.beakH > 2 || m.beakLen > 6 ? 1 : 0) - 0; j++) {
    for (let x = -half; x < half; x++) v.set(x, -1, j, j === len - 2 && w > 2 ? colors.claw : colors.bill);
  }
}

function drawArm(v, { m, bone, colors }) {
  const s = sideOf(bone), w = mirrored(v, s), zl = m.wlead, ca = m.wchord;
  w.box(-2, -1, zl - ca, m.arm + 1, 2, zl, (x, y, z) => (z < zl - ca + 2 && x > 1 ? colors.coat : colors.plumage));
}
function drawFore(v, { m, bone, colors }) {
  const s = sideOf(bone), w = mirrored(v, s), zl = m.wlead, cf = m.wchord + 1, L = m.fore;
  for (let x = -2; x < L + 1; x++) {
    const trail = zl - cf - (x > 0 && x % 2 ? 1 : 0);
    for (let z = trail; z < zl; z++) for (let y = -1; y < 1; y++) {
      const feather = z < zl - 3;
      w.set(x, y, z, feather ? (z === trail ? colors.tip : colors.wingColor) : colors.plumage);
    }
  }
}
function drawPrimaries(v, { m, bone, colors }) {
  const s = sideOf(bone), w = mirrored(v, s), zl = m.wlead - 1, cp = m.wchord - 1, L = m.prim;
  for (let x = -2; x < L; x++) {
    const t = Math.max(0, x) / Math.max(1, L - 1);
    const lead = zl - Math.round(t * 2), trail = lead - cp + Math.round(t * t * (cp - 3)) + (x > L / 2 && x % 2 ? 2 : 0) + (x === L - 1 ? 1 : 0);
    for (let z = trail; z < lead; z++) w.set(x, -1, z, z <= trail + 1 ? colors.tip : colors.wingColor);
  }
}

function drawTail(v, { cfg, m, i, last, colors }) {
  const h = (m.tailW - 1) / 2, len = Math.round(m.tailLen);
  if (cfg.tail === 'fan') {
    for (let j = 0; j < len; j++) {
      const reach = h + Math.floor(j * 0.7), edge = j >= len - 2 ? 1 : 0;
      for (let x = -reach; x <= reach + 1 - 1; x++) {
        if (edge && Math.abs(x) > 0 && (Math.abs(x) + j) % 2) continue;
        for (let y = -1; y < (j < 2 ? 1 : 0) + (j < len - 1 ? 1 : 0); y++) v.set(x, y, -j - 1, j >= len - 2 ? colors.tip : j > len / 2 ? colors.wingColor : colors.plumage);
      }
    }
    return;
  }
  const thick = i === 2 ? 1 : 2;
  for (let j = 0; j < len; j++) for (let x = -h; x <= h; x++) for (let y = -1; y < -1 + thick; y++) {
    v.set(x, y, -j - 1, last && j >= len - 2 ? colors.tip : i === 0 && cfg.tail === 'short' ? colors.wingColor : colors.wingColor);
  }
  if (cfg.tail === 'long' && !last) return;
}

function drawThigh(v, { m, colors }) {
  const h = (m.tg - 1) / 2, d = (m.tg - 1) / 2;
  v.box(-h, -m.thigh, -d, h + 1, 3, d + 1, (x, y) => (y < -m.thigh + 1 ? colors.bill : colors.plumage));
}
function drawShank(v, { m, colors }) {
  const w = m.tw / 2;
  v.box(-w, -m.shank, -w, w, 1, w, colors.bill);
}
function drawFoot(v, { cfg, m, colors }) {
  const h = (m.fw - 1) / 2, ft = m.ft;
  v.box(-1, -1, -1, 2, 1, 2, colors.bill);   // calcanhar
  if (cfg.feet === 'webbed') {
    for (let z = 0; z < ft; z++) {
      const reach = Math.max(1, h - Math.floor(z / 2));
      for (let x = -reach; x <= reach; x++) v.set(x, -1, z, z >= ft - 1 ? colors.claw : colors.bill);
    }
    v.box(0, -1, -3, 1, 0, -1, colors.bill);
    return;
  }
  for (const x of [-h, 0, h]) for (let z = 0; z < ft - (x ? 1 : 0); z++) v.set(x, -1, z, z === ft - (x ? 1 : 0) - 1 ? colors.claw : colors.bill);
  for (let x = -h; x <= h; x++) v.set(x, -1, 0, colors.bill);
  v.box(0, -1, -3, 1, 0, -1, colors.claw);   // dedo de trás
}

// ======================================================================================
// clipes
// ======================================================================================
const smooth = (u) => u * u * (3 - 2 * u);
const EASE = { linear: (u) => u, in: (u) => u * u, out: (u) => 1 - (1 - u) ** 2, inOut: smooth, snap: (u) => 1 - (1 - smooth(u)) ** 2 };
const lerpArr = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);

/**
 * Cria o "autor" dos clipes de uma ave: um esqueleto de verdade onde cada pose é aplicada e medida (para achar o chão),
 * e as funções que viram quadros do clipe. O que ele lê do rig é só a forma (nada de cores).
 * @param {import('guigo-voxel-rig').RigClipContext} ctx
 */
function author(ctx) {
  const { root, chains, clip, has } = ctx;
  const bone = new Map(), rest = new Map(), meshes = [];
  const held = (o) => { for (let b = o; b && b !== root; b = b.parent) if (b.name.startsWith('Encaixe_')) return true; return false; };   // as armas não apoiam ninguém
  root.traverse((o) => {
    if (held(o)) return;
    if (o.isMesh) meshes.push({ mesh: o, pos: o.geometry.getAttribute('position').array });
    else if (o.name && o !== root) { bone.set(o.name, o); rest.set(o.name, o.quaternion.clone()); }
  });
  const body = bone.get('Corpo'), restPos = body.position.clone();
  const E = new THREE.Euler(), Q = new THREE.Quaternion();
  const quat = (r) => Q.clone().setFromEuler(E.set(rad(r[0]), rad(r[1]), rad(r[2]), 'XYZ'));
  const zero9 = new Array(9).fill(0);
  const m = ctx.m;
  const WING_REST = [m.fold[0], m.fold[1], m.fold[2], FOLD_BENDS[0], FOLD_BENDS[1], FOLD_BENDS[2], 0, 6, 0];

  /** Pose neutra: tudo em repouso (as asas dobradas). Valores são listas de números, para interpolar. */
  const neutral = () => ({
    y: [0], air: [0], x: [0], z: [0], body: [0, 0, 0], neck: [0, 0, 0], neckS: [0], head: [0, 0, 0], jaw: [0],
    wing: [...WING_REST], wingD: [...zero9], wingE: [...zero9], tail: [0, 0, 0], legD: [0, 0, 0], legE: [0, 0, 0],
  });

  /** Ângulos dos três ossos de uma perna (graus, somados ao repouso) para a coxa girar `hip`, o joelho `knee` e o pé ficar a `toe` do chão. */
  const leg = (hip, knee, toe = 0, pitch = 0) => [hip - pitch, knee, toe - hip - knee];

  /** Rotações (relativas ao repouso, Euler XYZ em graus) de todos os ossos para uma pose. */
  const lastEuler = new Map();
  const euler = (name, q) => {
    const e = new THREE.Euler().setFromQuaternion(q, 'XYZ'), a = [deg(e.x), deg(e.y), deg(e.z)];
    const prev = lastEuler.get(name);
    if (prev) {   // escolhe, entre as escritas equivalentes, a mais próxima da anterior (sem saltos de 180°)
      const alt = [a[0] + 180, 180 - a[1], a[2] + 180];
      const near = (b) => b.map((v, i) => { let d = v - prev[i]; d -= 360 * Math.round(d / 360); return prev[i] + d; });
      const A = near(a), B = near(alt), da = A.reduce((s, v, i) => s + (v - prev[i]) ** 2, 0), db = B.reduce((s, v, i) => s + (v - prev[i]) ** 2, 0);
      const pick = da <= db ? A : B;
      lastEuler.set(name, pick); return pick;
    }
    lastEuler.set(name, a); return a;
  };
  function rotations(P) {
    const out = {}, abs = {}, put = (name, r) => { if (has(name)) out[name] = r; };
    put('Corpo', P.body);
    const n = chains.Pescoco.length;
    chains.Pescoco.forEach((name, i) => put(name, [P.neck[0] / n + P.neckS[0] * (i - (n - 1) / 2) * 2 / n, P.neck[1] / n, P.neck[2] / n]));
    put('Cabeca', P.head); put('Mandibula', [P.jaw[0], 0, 0]);
    const nt = chains.Cauda.length;
    chains.Cauda.forEach((name, i) => put(name, [P.tail[0] / nt, P.tail[1] / nt, P.tail[2] / nt]));
    for (const [id, s, d, lg] of [['D', -1, P.wingD, P.legD], ['E', 1, P.wingE, P.legE]]) {
      ['Asa', 'Antebraco', 'Penas'].forEach((base, j) => {
        const a = [P.wing[3 * j] + d[3 * j], P.wing[3 * j + 1] + d[3 * j + 1], P.wing[3 * j + 2] + d[3 * j + 2]], name = base + id;
        const mir = [a[0], s * a[1], s * a[2]];
        const rel = rest.get(name).clone().invert().multiply(quat(mir));
        out[name] = euler(name, rel); abs[name] = quat(mir);
      });
      put('Coxa' + id, [lg[0], 0, 0]); put('Perna' + id, [lg[1], 0, 0]); put('Pe' + id, [lg[2], 0, 0]);
    }
    return { out, abs };
  }
  /** Aplica uma pose ao esqueleto (sem o osso raiz deslocado) e devolve o ponto mais baixo, em metros. */
  const saved = [...bone.values()].map((b) => [b, b.quaternion.clone(), b.position.clone()]);
  function lowest(P, only = null) {
    const { out, abs } = rotations(P);
    for (const [name, b] of bone) {
      if (abs[name]) b.quaternion.copy(abs[name]);
      else if (out[name]) b.quaternion.copy(rest.get(name)).multiply(quat(out[name]));
      else b.quaternion.copy(rest.get(name));
    }
    body.position.copy(restPos);
    root.updateMatrixWorld(true);
    let low = Infinity;
    for (const { mesh, pos } of meshes) {
      if (only && !only(mesh.parent.name)) continue;
      const e = mesh.matrixWorld.elements;
      for (let i = 0; i < pos.length; i += 3) {
        const y = e[1] * pos[i] + e[5] * pos[i + 1] + e[9] * pos[i + 2] + e[13];
        if (y < low) low = y;
      }
    }
    return low;
  }
  function restore() {
    for (const [b, q, p] of saved) { b.quaternion.copy(q); b.position.copy(p); }
    root.updateMatrixWorld(true);
  }

  /** Quadro do clipe de uma pose: rotações e deslocamento do corpo. `P.y` é a altura (voxels) acima do contato com o chão; com `air`, é a altura absoluta (limitada pelo chão). */
  function frame(t, P) {
    lastEuler.clear();
    const low = lowest(P), ground = -low / VOXEL;
    const contact = ground + P.y[0], free = Math.max(P.y[0], ground), y = contact + (free - contact) * P.air[0];
    const { out } = rotations(P);
    return { t, x: P.x[0] * VOXEL, y: y * VOXEL, z: P.z[0] * VOXEL, p: out };
  }

  const fps = 1 / 30;
  /** Clipe periódico: `pose(u)` com u ∈ [0, 1). */
  function loop(name, dur, pose, step = fps) {
    const n = Math.round(dur / step), keys = [];
    lastEuler.clear();
    for (let i = 0; i <= n; i++) keys.push(frame(i / n * dur, pose(i === n ? 0 : i / n)));
    return clip(name, dur, keys, true);
  }
  /** Clipe de uma vez: chaves `{ t, ease, ...pose }` (cada chave muda só o que cita; o resto vem da pose neutra). */
  function once(name, dur, keyList, { loop: looping = false, step = 1 / 60, hold = false } = {}) {
    const poses = [{ t: 0, P: neutral() }];
    for (const { t, ease = 'inOut', ...over } of keyList) {
      const prev = poses[poses.length - 1].P;
      poses.push({ t, ease, P: Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, over[k] || v])) });
    }
    if (poses[poses.length - 1].t < dur) poses.push({ t: dur, ease: 'inOut', P: hold ? poses[poses.length - 1].P : neutral() });
    const times = new Set(poses.map((q) => q.t));
    for (let t = 0; t < dur; t += step) times.add(Math.round(t * 1e4) / 1e4);
    const keys = [];
    lastEuler.clear();
    for (const t of [...times].sort((a, b) => a - b)) {
      let j = 1; while (j < poses.length - 1 && poses[j].t < t) j++;
      const a = poses[j - 1], b = poses[j], u = b.t === a.t ? 1 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))), f = (EASE[b.ease] || EASE.inOut)(u);
      const P = Object.fromEntries(Object.keys(a.P).map((k) => [k, lerpArr(a.P[k], b.P[k], f)]));
      keys.push(frame(t, P));
    }
    return clip(name, dur, keys, looping);
  }
  /** Maior valor de `a` em [lo, hi] (a função cai com o valor) tal que `ok(a)`: bisseção. */
  function fit(ok, lo, hi) {
    if (ok(hi)) return hi;
    for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; }
    return lo;
  }
  return { neutral, leg, loop, once, fit, lowest, restore, WING_REST, bone, ground: (P) => -lowest(P) / VOXEL, lowestOf: (P, only) => lowest(P, only) / VOXEL };
}

/** @param {import('guigo-voxel-rig').RigClipContext} ctx */
function baseClips(ctx) {
  const a = author(ctx);
  try {
    return makeClips(ctx, a);
  } finally { a.restore(); }
}

function makeClips(ctx, a) {
  const { neutral, leg, loop, once, WING_REST } = a;
  const TAU = 2 * Math.PI, sin = Math.sin, cos = Math.cos;
  const k = ctx.m.k;
  const clips = {};
  const wingPose = (arm, fore, prim) => [...arm, ...fore, ...prim];
  /** Asa aberta: voo (varredura `sw` para trás, `up` de diedro) – graus na forma da asa esquerda. */
  const open = (up, sweep, bend = 0, flex = 0) => wingPose([0, sweep, up], [0, sweep * 0.5 + flex, up * 0.6 + bend], [0, sweep * 0.3 + flex * 0.8, up * 0.4 + bend * 1.6]);

  // ---- Idle: olhares rápidos de ave, ajeitar as asas, abanar a cauda ----
  {
    const turn = (yaw, roll, pitch = 0) => ({ neck: [pitch * 0.5, yaw * 0.35, roll * 0.3], head: [pitch * 0.5, yaw * 0.65, roll * 0.7] });
    const keys = [
      { t: 0.5, ease: 'inOut', ...turn(0, 0), neckS: [1], jaw: [0] },
      { t: 0.62, ease: 'snap', ...turn(38, 8) },
      { t: 1.3, ease: 'inOut', ...turn(40, 6) },
      { t: 1.42, ease: 'snap', ...turn(0, 0) },
      { t: 1.9, ease: 'inOut', ...turn(0, 0, 2) },
      { t: 2.0, ease: 'snap', ...turn(-42, -10) },
      { t: 2.6, ease: 'inOut', ...turn(-44, -8) },
      { t: 2.72, ease: 'snap', ...turn(-8, 14, 5) },
      { t: 3.2, ease: 'inOut', ...turn(0, 0) },
      { t: 3.3, ease: 'in', ...turn(0, 0, 18), jaw: [0] },
      { t: 3.4, ease: 'out', ...turn(0, 0, 0) },
      { t: 3.9, ease: 'inOut', ...turn(0, 0) },
    ];
    // asas: ajeita as duas (abrem um pouco e fecham) entre 1,5 e 2,0 s e fazem um tremor curto às 3,5 s
    const flutter = (amt) => wingPose([0, 0, -amt], [0, 0, 0], [0, 0, 0]);
    const addWing = (t, amt, ease = 'inOut') => ({ t, ease, wingD: flutter(amt), wingE: flutter(amt) });
    const tailFlick = (t, a2, ease = 'inOut') => ({ t, ease, tail: [a2 * 0.5, a2 * 1.4, 0] });
    const timeline = [
      ...keys, addWing(1.75, 0), addWing(1.85, 28), addWing(2.0, 6), addWing(2.15, 0),
      tailFlick(2.9, 0), tailFlick(3.0, 16), tailFlick(3.1, -12), tailFlick(3.25, 0),
    ].sort((p, q) => p.t - q.t);
    // as chaves de ossos diferentes se combinam: cada instante recebe a última de cada grupo
    const groups = ['neck', 'head', 'neckS', 'jaw', 'wingD', 'wingE', 'tail'];
    const state = {}, merged = [];
    for (const key of timeline) {
      for (const g of groups) if (key[g]) state[g] = key[g];
      merged.push({ t: key.t, ease: key.ease, ...Object.fromEntries(Object.entries(state).map(([g, v]) => [g, v])) });
    }
    clips.Idle = once('Idle', 4.4, merged, { loop: true });
  }

  const talons = !!(ctx.weapons.garraD || ctx.weapons.garraE);   // com armas nas garras, o pé não ergue a ponta contra a barriga
  // ---- Walk e Run: passada em duas pernas, cabeça que vai e vem ----
  const gait = (name, dur, { reach, lift, lean, stance, bob, head, wingOpen = 0, hop = 0 }) => loop(name, dur, (u) => {
    const P = neutral();
    const legs = [['legD', 0], ['legE', 0.5]].map(([key, phase]) => {
      const f = (u + phase) % 1;
      let hip, knee, toe = 0;
      if (f < stance) { const s = f / stance; hip = -reach + 2 * reach * s; knee = 0; }
      else { const s = (f - stance) / (1 - stance), e = smooth(s); hip = reach - 2 * reach * e; knee = (talons ? 0.6 : 1) * lift * sin(Math.PI * s); toe = (talons ? 14 : -30) * sin(Math.PI * s); }
      return [key, leg(hip, knee, toe, lean)];
    });
    for (const [key, v] of legs) P[key] = v;
    P.body = [lean, 3 * sin(TAU * u), 4 * sin(TAU * u)];
    P.neck = [-lean * 0.8 + head * sin(TAU * 2 * u + 0.4) * 0.9, 0, 0]; P.head = [head * 0.5 * sin(TAU * 2 * u - 0.6), 0, 0]; P.neckS = [0];
    P.tail = [4 * sin(TAU * 2 * u + 1), 6 * sin(TAU * u), 0];
    if (wingOpen) P.wing = open(wingOpen + 8 * sin(TAU * 2 * u), 12);
    P.y = [(hop ? hop * Math.max(0, cos(TAU * 2 * (u - 0.25 - stance / 2))) ** 2 : 0) + bob];
    return P;
  }, 1 / 60);
  const dWalk = [0.8, 1, 1.2, 1.4][k], dRun = [0.36, 0.44, 0.52, 0.6][k];
  clips.Walk = gait('Walk', dWalk, { reach: 24, lift: 48, lean: 0, stance: 0.62, bob: 0, head: 14 });
  clips.Run = gait('Run', dRun, { reach: 38, lift: 80, lean: 14, stance: 0.42, bob: 0, head: 8, wingOpen: 32, hop: 2.2 + k * 0.6 });

  // ---- Fly e Glide ----
  const dFly = [0.4, 0.55, 0.75, 1][k];
  // com armas nas garras, os pés vão mais baixos e com as pontas para baixo
  const tuck = (extra = 0) => [...(talons ? (ctx.m.shank < 5 ? leg(4 + extra, 10, 52) : leg(28 + extra, 40, 32)) : leg(48 + extra, 60, 0))];
  const flyPose = (u, L0) => {
    const P = neutral(), s = sin(TAU * u), flex = Math.max(0, cos(TAU * u)), c = cos(TAU * u);
    P.wing = wingPose(
      [0, 8 + 6 * flex, 12 + 42 * s],
      [0, 5 + 22 * flex, 6 + 26 * sin(TAU * (u - 0.07))],
      [0, 3 + 16 * flex, 3 + 34 * sin(TAU * (u - 0.14))],
    );
    P.body = [3 + 3 * c, 0, 0]; P.neck = [30, 0, 0]; P.neckS = [0]; P.head = [-34 + 3 * c, 0, 0];
    P.tail = [-6 - 6 * c, 0, 0]; P.legD = tuck(); P.legE = tuck();
    P.y = [L0 - 1.6 * s]; P.air = [1]; P.z = [0];
    return P;
  };
  // altura de voo: a de baixo da asa no fim da batida passa pelo menos 4 voxels do chão
  let L0 = 0;
  for (let i = 0; i < 24; i++) { const P = flyPose(i / 24, 0); L0 = Math.max(L0, a.ground(P) + 5); }
  clips.Fly = loop('Fly', dFly, (u) => flyPose(u, L0));
  clips.Glide = loop('Glide', 3.2, (u) => {
    const P = neutral(), s = sin(TAU * u), c = cos(TAU * u);
    P.wing = wingPose([0, 6, 8 + 2 * s], [0, 4 + 2 * c, 6 + 3 * s], [0, 3, 3 + 7 * sin(TAU * u - 0.6)]);
    P.body = [2 + 1.5 * s, 2 * c, 7 * s]; P.neck = [30 + 2 * c, 3 * s, 0]; P.neckS = [0]; P.head = [-34, 4 * c, -3 * s];
    P.tail = [-4 + 3 * c, 5 * s, 0]; P.legD = tuck(-6); P.legE = tuck(-6);
    P.y = [L0 + 1.2 * c]; P.air = [1];
    return P;
  });

  // ---- TakeOff: agacha, salta e abre as asas até emendar com o Fly ----
  const dTake = 0.75 + dFly * 1.6;
  {
    const up = wingPose([0, 12, 62], [0, 10, 48], [0, 8, 36]), down = wingPose([0, 6, -34], [0, 4, -22], [0, 2, -14]);
    const crouch = leg(-36, 54, 0, 14), push = leg(26, 4, -10, -6), t1 = 0.34, t2 = 0.52, tF = dTake - dFly;
    clips.TakeOff = once('TakeOff', dTake, [
      { t: t1, ease: 'inOut', body: [14, 0, 0], legD: crouch, legE: crouch, neck: [-14, 0, 0], head: [10, 0, 0], wing: up, tail: [-8, 0, 0] },
      { t: t2, ease: 'in', body: [-10, 0, 0], legD: push, legE: push, neck: [20, 0, 0], head: [-8, 0, 0], wing: down, y: [3], air: [1], tail: [8, 0, 0] },
      { t: tF + dFly * 0.25, ease: 'out', ...flyPose(0.25, L0) },
      { t: tF + dFly * 0.5, ease: 'inOut', ...flyPose(0.5, L0) },
      { t: tF + dFly * 0.75, ease: 'inOut', ...flyPose(0.75, L0) },
      { t: dTake, ease: 'inOut', ...flyPose(0, L0) },
    ], { hold: true });
    if (tF + dFly * 0.25 <= t2) throw new Error('TakeOff: tempos fora de ordem');
  }

  // ---- Attack: bicada ----
  {
    const f = [0.9, 1, 1.1, 1.3][k] / 1, dur = 0.9 * f, imp = 0.44 * f;
    const legsOnly = (n) => /^(Coxa|Perna|Pe)[DE]$/.test(n), headOnly = (n) => n === 'Cabeca' || n === 'Mandibula';
    const lean = 12 - k;
    const strikePose = (p) => ({ ...neutral(), body: [lean, 0, 0], neck: [p, 0, 0], head: [-p * 0.3, 0, 0], jaw: [0], legD: leg(0, 0, 0, lean), legE: leg(0, 0, 0, lean), z: [2.5] });
    // maior mergulho do pescoço em que o bico não fica abaixo dos pés (o corpo não precisa subir)
    const p = a.fit((v) => { const P = strikePose(v); return a.lowestOf(P, headOnly) >= a.lowestOf(P, legsOnly) + (talons ? 5 : -0.02); }, 0, 48);
    const back = [-24, 0, 0], open = wingPose([0, 8, 22], [0, 6, 14], [0, 4, 8]);
    clips.Attack = once('Attack', dur, [
      { t: 0.22 * f, ease: 'inOut', body: [-6, 0, 0], neck: back, head: [12, 0, 0], jaw: [12], wing: open, tail: [14, 0, 0], z: [-1] },
      { t: 0.34 * f, ease: 'inOut', body: [-8, 0, 0], neck: [-30, 0, 0], head: [14, 0, 0], jaw: [26], z: [-1.5] },
      { t: imp - 0.04 * f, ease: 'in', body: [lean * 0.5, 0, 0], neck: [p * 0.55, 0, 0], head: [0, 0, 0], jaw: [30], z: [0.8] },
      { t: imp, ease: 'out', body: [lean, 0, 0], neck: [p, 0, 0], head: [-p * 0.3, 0, 0], jaw: [0], z: [2.5], legD: leg(0, 0, 0, lean), legE: leg(0, 0, 0, lean), wing: open },
      { t: imp + 0.1 * f, ease: 'inOut', body: [lean * 0.9, 0, 0], neck: [p * 0.95, 0, 0], jaw: [8] },
      { t: imp + 0.2 * f, ease: 'inOut', body: [0, 0, 0], neck: [-4, 0, 0], head: [0, 0, 0], jaw: [0], z: [0], wing: [...a.WING_REST], tail: [0, 0, 0], legD: [0, 0, 0], legE: [0, 0, 0] },
    ]);
    clips.Attack.userData.impact = imp;
    // arma no bico: vira a cabeça para o lado da lâmina e corta em arco, para a frente e para o outro lado
    if (ctx.weapons.boca) {
      const hit = 0.42 * f, still = [...a.WING_REST], step = leg(0, 0, 0, 8);
      clips.Attack = once('Attack', dur + 0.1 * f, [
        { t: 0.26 * f, ease: 'inOut', body: [-6, -8, 0], neck: [-14, -24, 0], head: [6, -36, 8], wing: open, tail: [12, 4, 0], z: [-1.2] },
        { t: 0.33 * f, ease: 'linear', body: [-7, -9, 0], neck: [-15, -26, 0], head: [6, -38, 9], z: [-1.4] },
        { t: hit, ease: 'in', body: [8, 7, 0], neck: [10, 20, 0], head: [-6, 32, -4], z: [2.5], legD: step, legE: step, wing: open, tail: [-4, -4, 0] },
        { t: hit + 0.07 * f, ease: 'linear', body: [8, 8, 0], neck: [10, 22, 0], head: [-6, 35, -4], z: [2.6] },
        { t: hit + 0.19 * f, ease: 'out', body: [6, 10, 0], neck: [6, 32, 0], head: [-4, 48, -6], z: [2.2] },
        { t: hit + 0.42 * f, ease: 'inOut', body: [0, 0, 0], neck: [-2, 4, 0], head: [0, 5, 0], z: [0], wing: still, tail: [0, 0, 0], legD: [0, 0, 0], legE: [0, 0, 0] },
      ]);
      clips.Attack.userData.impact = hit;
    }
  }

  // ---- ClawAttack: golpe de garras com as asas abertas ----
  {
    const f = [0.95, 1.1, 1.25, 1.45][k], dur = 1.2 * f, imp = 0.52 * f;
    const spread = wingPose([0, 6, 30], [0, 4, 20], [0, 3, 14]), high = wingPose([0, 8, 66], [0, 6, 50], [0, 4, 36]), low = wingPose([0, 6, -12], [0, 4, -6], [0, 3, -4]);
    const pull = talons ? (ctx.m.shank < 5 ? leg(-8, 6, 24, -18) : leg(6, 34, 14, -18)) : leg(34, 74, -14, -18);
    const thrust = talons ? leg(-62, 26, 6, -28) : leg(-62, 26, 50, -28), near = leg(-30, 52, talons ? 0 : 20, -24), after = leg(-48, 22, talons ? 4 : 36, -20);   // armada: o pé fica na horizontal e a ponta vai à frente
    clips.ClawAttack = once('ClawAttack', dur, [
      { t: 0.3 * f, ease: 'inOut', body: [-18, 0, 0], neck: [-10, 0, 0], head: [8, 0, 0], wing: high, legD: pull, legE: pull, y: [4], air: [1], tail: [-14, 0, 0], jaw: [10] },
      { t: imp - 0.05 * f, ease: 'in', body: [-24, 0, 0], neck: [6, 0, 0], head: [6, 0, 0], wing: spread, legD: near, legE: near, y: [5], air: [1], tail: [-8, 0, 0] },
      { t: imp, ease: 'out', body: [-30, 0, 0], neck: [12, 0, 0], head: [10, 0, 0], wing: low, legD: thrust, legE: thrust, y: [5], air: [1], jaw: [24], tail: [-18, 0, 0] },
      { t: imp + 0.15 * f, ease: 'inOut', body: [-20, 0, 0], wing: spread, legD: after, legE: after, y: [4.5], air: [1], jaw: [6] },
      { t: imp + 0.4 * f, ease: 'inOut', body: [-6, 0, 0], wing: low, legD: leg(-8, 6, 0, -6), legE: leg(-8, 6, 0, -6), y: [1.5], air: [1], neck: [0, 0, 0], head: [0, 0, 0], jaw: [0], tail: [0, 0, 0] },
    ]);
    clips.ClawAttack.userData.impact = imp;
  }

  // ---- Hit ----
  {
    const burst = wingPose([0, 10, 30], [0, 8, 20], [0, 6, 12]);
    clips.Hit = once('Hit', 0.6, [
      { t: 0.07, ease: 'out', body: [-14, 0, 6], z: [-2.5], neck: [-22, 0, 0], head: [-14, 6, 0], jaw: [26], wing: burst, tail: [18, 0, 0], legD: leg(-10, 12, 0, -14), legE: leg(-10, 12, 0, -14) },
      { t: 0.2, ease: 'inOut', body: [-6, 0, -3], z: [-1], neck: [-8, 0, 0], head: [-6, -4, 0], jaw: [8], wing: wingPose([0, 8, 14], [0, 6, 9], [0, 4, 5]), tail: [8, 0, 0] },
    ]);
  }

  // ---- Death: cai de lado, as pernas encolhem e as asas ficam soltas ----
  {
    const flare = wingPose([0, 10, 44], [0, 8, 30], [0, 6, 20]), slack = [...WING_REST]; slack[2] += 12; slack[8] += 6;
    const curled = talons ? leg(-22, 24, 6, 0) : leg(-54, 46, -10, 0);
    // com arma no bico, cai para o lado contrário ao da lâmina
    const side = (keys) => (ctx.weapons.boca ? keys.map((q) => ({ ...q, ...Object.fromEntries(['body', 'neck', 'head'].filter((n) => q[n]).map((n) => [n, [q[n][0], -q[n][1], -q[n][2]]])) })) : keys);
    clips.Death = once('Death', 1.8, side([
      { t: 0.12, ease: 'out', body: [-10, 0, 0], neck: [-14, 0, 0], head: [-6, 0, 0], jaw: [30], wing: flare, tail: [16, 0, 0], y: [1.2], air: [1] },
      { t: 0.5, ease: 'in', body: [-4, 8, 52], neck: [-14, 0, 22], head: [0, 0, 16], jaw: [14], wing: flare, legD: curled, legE: curled, y: [3], air: [1], z: [-1.5] },
      { t: 0.68, ease: 'in', body: [0, 12, 92], neck: [-6, 0, 32], head: [0, 6, 20], jaw: [20], wing: slack, y: [0], air: [0], z: [-3] },
      { t: 0.82, ease: 'out', body: [0, 12, 88], neck: [-4, 0, 30], head: [0, 6, 18], jaw: [30], y: [1.4], air: [0] },
      { t: 1.0, ease: 'in', body: [0, 12, 91], neck: [-4, 0, 34], head: [0, 8, 22], jaw: [22], y: [0], air: [0], wing: slack },
      { t: 1.35, ease: 'inOut', body: [0, 12, 91], jaw: [14], tail: [4, 10, 0] },
    ]), { hold: true });
  }

  return clips;
}

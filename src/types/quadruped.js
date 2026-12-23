// quadruped.js — quadrúpede completo: cachorro, lobo, raposa, gato, cavalo, veado e tudo o que fica entre eles.
//
// Ossos: Corpo > Pescoco1…N > Cabeca > Mandibula, OrelhaD/OrelhaE; Corpo > Cauda1…N; Corpo > PataDF > CanelaDF (D/E =
// direita/esquerda, F/T = frente/trás; o lado direito é -X). Orelhas e mandíbula só existem quando a configuração pede.
//
// Juntas: uma malha que entra em outra não pode ter as laterais no mesmo plano dela. A canela fica dentro da pata, o
// pescoço dentro da cabeça e a mandíbula dentro do focinho, por causa do pivô em meio voxel (largura ímpar dentro de uma
// par). Os segmentos de uma cadeia têm a mesma largura: ao dobrar, os vizinhos se sobrepõem, e por isso são
// desencontrados em 1 mm (SEAM). `findCoplanarFaces` confere o que sobrar.
//
// Animações: Idle, Walk, Run (galope), Attack (mordida com bote; `userData.impact`), Hit, Death, Jump e Sit. As fábricas
// medem a malha montada (ossos em repouso) para apoiar a criatura no chão em cada quadro: o osso raiz sobe e desce com
// a pata mais baixa, e as patas de apoio andam para trás em velocidade constante (não deslizam).

import * as THREE from 'three';
import { mix, darken, hash } from 'guigo-voxel-engine';
import { chainPose, EASINGS } from 'guigo-voxel-rig';
import { aimBone, withWeapons } from '../weapons.js';

const VOXEL = 0.025;
/** Desencontro (voxels) entre segmentos vizinhos de uma cadeia: invisível, mas tira as laterais do mesmo plano. */
const SEAM = 0.04;
const seam = ({ i }) => [i % 2 ? SEAM : -SEAM, i % 2 ? SEAM : -SEAM];
const rad = (g) => g * Math.PI / 180;
const deg = (r) => r * 180 / Math.PI;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (u) => u * u * (3 - 2 * u);
const lerp = (a, b, u) => a + (b - a) * u;

/** Patas: sufixo do osso, lado (x), ponta (z) e fase do passo (sequência lateral: uma pata no ar por vez, quase sempre). */
const LEGS = [
  { id: 'DT', side: -1, end: -1, phase: 0 },
  { id: 'DF', side: -1, end: 1, phase: 0.75 },
  { id: 'ET', side: 1, end: -1, phase: 0.5 },
  { id: 'EF', side: 1, end: 1, phase: 0.25 },
];

const MUZZLE = { flat: 1, short: 2, medium: 4, long: 6 };

/** Medidas em voxels. */
function measure(cfg) {
  const slender = cfg.limbs === 'slender';
  const upper = Math.ceil(cfg.legs / 2);
  const ml = MUZZLE[cfg.muzzle];
  const nw = cfg.mane === 'ruff' || cfg.build === 'heavy' ? 7 : cfg.build === 'slim' ? 3 : 5;   // largura (e altura) do pescoço
  const nwLast = cfg.mane !== 'ruff' && cfg.build === 'heavy' ? 5 : nw;                              // o pescoço pesado afina na cabeça
  const neckTilt = cfg.neck >= 4 ? 58 : cfg.neck === 3 ? 54 : 50;
  return {
    width: { slim: 8, medium: 10, heavy: 12 }[cfg.build], height: { slim: 7, medium: 8, heavy: 10 }[cfg.build], half: cfg.body / 2,
    leg: cfg.legs, upper, lower: cfg.legs - upper,   // da barriga ao joelho e do joelho ao chão
    slender, neck: cfg.neck, tailStyle: cfg.tailStyle, tail: cfg.tailStyle === 'stub' && cfg.tail > 0 ? Math.min(cfg.tail, 2) : cfg.tail,
    ml, hw: ml >= 6 && !(cfg.build === 'heavy' && cfg.mane === 'ruff') ? 3 : 4, nwLast, lieDown: cfg.paws === 'hooves' || cfg.legs >= 16, nw, neckTilt, headDown: ml >= 6 && cfg.neck >= 3 ? 28 : 0,
    earShape: cfg.ears ? cfg.earShape : 'none',
    earH: cfg.earShape === 'long' ? 8 : ml <= 1 ? 4 : 5,
  };
}

/** Marca de pelagem (manchas, listras) de um voxel; `salt` descorrelaciona as partes. */
function markOf(coat, salt) {
  if (coat === 'spots') return (x, y, z) => hash(x >> 1, y >> 1, z >> 1, salt) < 0.22;
  if (coat === 'patches') return (x, y, z) => hash(Math.floor(x / 3), Math.floor(y / 3), Math.floor(z / 3), salt) < 0.4;
  if (coat === 'stripes') return (x, y, z) => (((z + (y >> 1) + salt) % 3) + 3) % 3 === 0;
  return null;
}
/** Cor do pelo de um voxel, com as manchas ou listras. */
function furOf({ cfg, colors }, salt) {
  const mark = markOf(cfg.coat, salt);
  return mark ? (x, y, z) => (mark(x, y, z) ? colors.coatColor : colors.fur) : colors.fur;
}

const earsOn = ({ m }) => m.earShape !== 'none';
const earWidth = (m) => (m.hw === 4 && m.ml > 1 ? 3 : 2);

/** @type {import('guigo-voxel-rig').RigDefinition} */
export const QUADRUPED = {
  id: 'quadruped', name: 'Quadrúpede',
  fields: {
    build: { type: 'option', label: 'Porte', group: 'body', default: 'medium', options: [['slim', 'Magro'], ['medium', 'Médio'], ['heavy', 'Pesado']] },
    body: { type: 'number', label: 'Comprimento do corpo', group: 'body', default: 22, min: 16, max: 36, step: 2 },
    legs: { type: 'number', label: 'Altura das pernas', group: 'body', default: 11, min: 6, max: 24 },
    limbs: { type: 'option', label: 'Pernas', group: 'body', default: 'stout', options: [['stout', 'Grossas'], ['slender', 'Finas']] },
    paws: { type: 'option', label: 'Pés', group: 'body', default: 'paws', options: [['paws', 'Patas'], ['hooves', 'Cascos']] },
    socks: { type: 'option', label: 'Meias', group: 'body', default: 'none', options: [['none', 'Nenhuma'], ['dark', 'Escuras'], ['light', 'Claras']] },
    fur: { type: 'color', label: 'Pelo', group: 'body', default: 'A0703A', palette: 'fur' },
    belly: { type: 'color', label: 'Barriga e focinho', group: 'body', default: 'E8D3B0', palette: 'fur' },
    coat: { type: 'option', label: 'Pelagem', group: 'body', default: 'plain', options: [['plain', 'Lisa'], ['spots', 'Manchas'], ['patches', 'Placas'], ['stripes', 'Listras']] },
    coatColor: { type: 'color', label: 'Cor das marcas', group: 'body', default: '5A3A2A', palette: 'fur' },
    neck: { type: 'number', label: 'Segmentos do pescoço', group: 'head', default: 2, min: 2, max: 6 },
    muzzle: { type: 'option', label: 'Focinho', group: 'head', default: 'medium', options: [['flat', 'Plano'], ['short', 'Curto'], ['medium', 'Médio'], ['long', 'Longo']] },
    ears: { type: 'boolean', label: 'Orelhas', group: 'head', default: true },
    earShape: { type: 'option', label: 'Forma das orelhas', group: 'head', default: 'pointed', options: [['pointed', 'Pontudas'], ['droopy', 'Caídas'], ['round', 'Redondas'], ['long', 'Longas'], ['none', 'Nenhuma']] },
    mane: { type: 'option', label: 'Juba', group: 'head', default: 'none', options: [['none', 'Nenhuma'], ['mane', 'Crina'], ['ruff', 'Gola']] },
    maneColor: { type: 'color', label: 'Cor da crina', group: 'head', default: '5A3A2A', palette: 'fur' },
    horns: { type: 'option', label: 'Chifres', group: 'head', default: 'none', options: [['none', 'Nenhum'], ['horns', 'Chifres'], ['antlers', 'Galhada']] },
    hornColor: { type: 'color', label: 'Cor dos chifres', group: 'head', default: 'D9CBA3', palette: 'horn' },
    eyes: { type: 'color', label: 'Olhos', group: 'head', default: '2B1E1A', palette: 'eyes' },
    tail: { type: 'number', label: 'Segmentos da cauda', group: 'tail', default: 4, min: 0, max: 10 },
    tailStyle: { type: 'option', label: 'Cauda', group: 'tail', default: 'thin', options: [['thin', 'Fina'], ['bushy', 'Peluda'], ['stub', 'Curta'], ['horse', 'Crina de cavalo']] },
    tailTip: { type: 'boolean', label: 'Ponta clara', group: 'tail', default: true },
  },
  groups: { body: 'Corpo', head: 'Cabeça', tail: 'Cauda' },
  palettes: {
    fur: ['A0703A', '6B4423', '2B2B33', 'E8D3B0', 'EFE9DC', '8C9096', 'C9772E', '5A3A2A'],
    eyes: ['2B1E1A', '4E8F4F', '3F6FB5', 'B58A2A'],
    horn: ['D9CBA3', 'EFE9DC', '5A4A3A', '2B2B33'],
  },
  measure,
  colors: ({ colors, cfg }) => ({
    paw: darken(colors.fur, 0.6), shade: darken(colors.fur, 0.82), outer: darken(colors.fur, 0.7), nose: '1E1A1C',
    ear: mix(colors.fur, colors.belly, 0.4), hoof: '3A2E2A', tongue: 'D9737F', fang: 'F4EFE3', glint: 'FFFFFF',
    sock: cfg.socks === 'light' ? colors.belly : '2B2B33',
  }),

  bones: [
    { name: 'Corpo', pivot: ({ m }) => [0, m.leg, 0], draw: drawBody },
    {
      chain: 'Pescoco', parent: 'Corpo', count: ({ m }) => m.neck, pivot: ({ m }) => [neckX(m), m.height - 2, m.half - 2], step: (c) => [...seam(c), 3],
      rotation: ({ i, m }) => [i ? 0 : -m.neckTilt, 0, 0], draw: drawNeck,
    },
    { name: 'Cabeca', parent: 'Pescoco:last', pivot: ({ m }) => [-neckX(m), 0, 3], rotation: ({ m }) => [m.neckTilt + m.headDown, 0, 0], draw: drawHead },
    { name: 'Mandibula', parent: 'Cabeca', pivot: [-0.5, -1, 2], draw: drawJaw },
    ...[['D', -1], ['E', 1]].map(([id, s]) => ({
      name: 'Orelha' + id, parent: 'Cabeca', when: earsOn, pivot: ({ m }) => earPivot(m, s), rotation: ({ m }) => earRest(m, s), draw: (v, ctx) => drawEar(v, ctx, s),
    })),
    {
      chain: 'Cauda', parent: 'Corpo', when: ({ m }) => m.tail > 0, count: ({ m }) => m.tail, pivot: ({ m, cfg }) => [tailX(cfg), m.height - 2, 1 - m.half],
      step: (c) => [...seam(c), -(c.cfg.tailStyle === 'stub' ? 2 : 3)], rotation: tailRest, draw: drawTail,
    },
    ...LEGS.flatMap(({ id, side, end }) => [
      {
        name: 'Pata' + id, parent: 'Corpo',
        pivot: ({ m }) => [side * (m.width / 2 - 1) - (m.slender ? 0.5 : 0), 2, end * (m.half - (m.slender ? 3 : 4)) - (m.slender ? 0.5 : 0)],
        draw: (v, ctx) => drawThigh(v, ctx),
      },
      {
        name: 'Canela' + id, parent: 'Pata' + id, pivot: ({ m }) => [m.slender ? 0.5 : -0.5, -m.upper - 2, m.slender ? 0.5 : -0.5],
        draw: (v, ctx) => drawShank(v, ctx),
      },
    ]),
  ],

  sockets: ({ m }) => [
    { name: 'boca', type: 'mouth', bone: 'Cabeca', position: [0, -1, 3 + m.ml] },
    { name: 'costas', type: 'back', bone: 'Corpo', position: [0, m.height, -2], rotation: [90, 0, 0] },
    { name: 'cauda', type: 'tail', bone: 'Cauda:last', position: [0, 0, -3] },
  ],
  collision: {
    groups: {
      cabeca: ['Cabeca'], corpo: { only: ['Corpo'] }, cauda: ['Cauda'],
      patasFrente: ['PataDF', 'PataEF'], patasTras: ['PataDT', 'PataET'],
    },
    pairs: [['cabeca', 'corpo'], ['cabeca', 'patasFrente'], ['cauda', 'patasTras'], ['patasFrente', 'patasTras'], ['cauda', 'cabeca']],
    weapons: ['cabeca', 'corpo'],
  },
  clips: [{ name: 'base', create: withWeapons(baseClips) }],
};

// ======================================================================================
// predefinições
// ======================================================================================
/**
 * Configurações prontas (passe a `createCreature('quadruped', QUADRUPED_PRESETS.horse)`; cada campo pode ser trocado
 * depois com `updateConfig`).
 * @type {Record<'dog' | 'wolf' | 'fox' | 'cat' | 'horse' | 'deer', Record<string, string | number | boolean>>}
 */
export const QUADRUPED_PRESETS = {
  dog: { name: 'Cachorro', build: 'medium', body: 22, legs: 10, neck: 2, muzzle: 'medium', earShape: 'droopy', tail: 4, tailStyle: 'thin', fur: 'B07A44', belly: 'EFE2C6', eyes: '2B1E1A' },
  wolf: { name: 'Lobo', build: 'heavy', body: 26, legs: 14, neck: 2, muzzle: 'long', earShape: 'pointed', mane: 'ruff', maneColor: 'B4B8BE', tail: 6, tailStyle: 'bushy', fur: '7A7F86', belly: 'D9D6CC', eyes: 'B58A2A' },
  fox: { name: 'Raposa', build: 'slim', body: 20, legs: 10, neck: 2, muzzle: 'long', earShape: 'pointed', tail: 6, tailStyle: 'bushy', socks: 'dark', fur: 'D2792B', belly: 'F3EBDD', eyes: '2B1E1A' },
  cat: { name: 'Gato', build: 'slim', body: 18, legs: 6, neck: 2, muzzle: 'flat', earShape: 'pointed', tail: 9, tailStyle: 'thin', tailTip: false, coat: 'stripes', coatColor: 'A5662B', fur: 'DCA866', belly: 'F6EEDF', eyes: '4E8F4F' },
  horse: { name: 'Cavalo', build: 'heavy', body: 32, legs: 22, limbs: 'slender', paws: 'hooves', neck: 4, muzzle: 'long', earShape: 'pointed', mane: 'mane', maneColor: 'E2D2A8', tail: 7, tailStyle: 'horse', fur: 'A5683A', belly: 'B77B4A', eyes: '2B1E1A' },
  deer: { name: 'Veado', build: 'slim', body: 24, legs: 20, limbs: 'slender', paws: 'hooves', neck: 3, muzzle: 'medium', earShape: 'long', horns: 'antlers', hornColor: 'D9CBA3', tail: 2, tailStyle: 'stub', fur: 'B27B45', belly: 'F0E4CB', eyes: '2B1E1A' },
};

// ======================================================================================
// partes
// ======================================================================================
/** Deslocamento x do pivô do pescoço: largura ímpar fica em meio voxel. */
const neckX = (m) => (m.nw % 2 ? -0.5 : 0);
const tailX = (cfg) => (cfg.tailStyle === 'thin' ? 0 : -0.5);

function drawBody(v, ctx) {
  const { m, colors } = ctx, fur = furOf(ctx, 1);
  const w = m.width / 2, h = m.height, l = m.half;
  v.box(-w, 0, -l, w, h, l, (x, y, z) => {
    const ex = x === -w || x === w - 1, ey = y === 0 || y === h - 1, ez = z === -l || z === l - 1;
    if (ex + ey + ez >= 2) return null;   // arestas arredondadas
    if (y < 2 || (z >= l - 2 && y < h - 3)) return colors.belly;
    return typeof fur === 'function' ? fur(x, y, z) : fur;
  });
}

function drawNeck(v, ctx) {
  const { i, m, colors, cfg } = ctx, fur = furOf(ctx, 2 + i);
  const nw = ctx.last ? m.nwLast : m.nw, lo = -Math.floor(nw / 2), hi = nw + lo, tall = nw;
  const z0 = i ? 0 : -1, top = (tall - 1) / 2;
  const ruff = cfg.mane === 'ruff';
  v.box(lo, top - tall, z0, hi, top, 3, (x, y, z) => {
    if (y === top - tall) return colors.belly;
    return ruff ? colors.maneColor : typeof fur === 'function' ? fur(x, y, z) : fur;
  });
  if (cfg.mane === 'mane') {   // crina sobre o pescoço
    const a = Math.max(lo + 1, -1), b = Math.min(hi - 1, a + (nw === 3 ? 1 : 3));
    v.box(a, top, z0, b, top + (nw >= 5 ? 3 : 2), 3, colors.maneColor);
  }
}

function drawHead(v, ctx) {
  const { cfg, colors, m } = ctx, fur = furOf(ctx, 9), hw = m.hw, ml = m.ml;
  v.box(-hw, -2, -3, hw, 5, 4, (x, y, z) => {
    if ((x === -hw || x === hw - 1) && (y === -2 || y === 4)) return null;
    if (ml <= 1 && (x === -hw || x === hw - 1) && (z === -3 || z === 3) || ml <= 1 && (y === -2 || y === 4) && (z === -3 || z === 3)) return null;   // cabeça arredondada
    if (y < 0 && z > 1) return colors.belly;
    return typeof fur === 'function' ? fur(x, y, z) : fur;
  });
  // focinho (a mandíbula é outro osso) e nariz
  v.box(-2, -1, 4, 2, ml <= 1 ? 0 : 1, 4 + ml, colors.belly);
  v.box(-1, ml <= 1 ? -1 : 0, 3 + ml, 1, ml <= 1 ? 0 : 1, 4 + ml, colors.nose);
  for (const x of [-2, 1]) v.set(x, -1, 3 + ml, colors.fang);
  if (ml >= 6) v.box(-2, 1, 4, 2, 2, 3 + ml, colors.fur);   // o focinho comprido tem o dorso do pelo
  // olhos: dois voxels de largura e dois de altura com um brilho, na frente da cabeça; de lado quando o focinho é largo demais
  if (hw === 4) {
    for (const x of [-4, 2]) {
      v.box(x, 1, 3, x + 2, 3, 4, colors.eyes);
      v.set(x === -4 ? -3 : 2, 2, 3, colors.glint);
    }
  } else {
    for (const x of [-hw, hw - 1]) {
      v.box(x, 1, 1, x + 1, 3, 3, colors.eyes);
      v.set(x, 2, 2, colors.glint);
    }
  }
  if (cfg.mane === 'mane') v.box(-1, 5, 0, 1, 7, 4, colors.maneColor);   // topete
  if (cfg.mane === 'ruff') {   // bochechas de pelo
    v.box(-hw - 1, -1, -2, -hw, 3, 1, colors.maneColor);
    v.box(hw, -1, -2, hw + 1, 3, 1, colors.maneColor);
  }
  if (cfg.horns === 'horns') {
    for (const flip of [false, true]) {
      const X = (x) => (flip ? -1 - x : x);
      v.box(X(1), 5, 1, X(1) + (flip ? -2 : 2), 7, 3, colors.hornColor);
      for (const [x, y] of [[3, 7], [3, 8]]) v.set(X(x - 1), y, 1, colors.hornColor);
      v.set(X(3), 8, 2, colors.hornColor);
    }
  }
  if (cfg.horns === 'antlers') {
    const parts = [[1, 5, 0], [1, 6, 0], [1, 7, 0], [1, 8, 0], [2, 8, 0], [2, 9, 0], [2, 7, 0], [3, 7, 0], [3, 8, 0], [1, 9, 0], [1, 8, 1], [1, 9, 1], [1, 10, 1]];
    for (const [x, y, z] of parts) { v.set(x, y, z + 1, colors.hornColor); v.set(-1 - x, y, z + 1, colors.hornColor); }
  }
}

function drawJaw(v, { colors, m }) {
  v.box(-1, -2, 0, 2, 0, 2 + m.ml, (x, y, z) => (y === -1 && z > 1 && z < 1 + m.ml ? colors.tongue : colors.belly));
}

function earPivot(m, s) {
  switch (m.earShape) {
    case 'droopy': return [s * m.hw, 3, -0.5];
    case 'round': return [s * 2.5, 4, m.ml <= 1 ? -0.5 : -1];
    case 'long': return [s * (m.hw === 4 ? 2.5 : 1.75), 4, m.ml <= 1 ? -0.5 : -1];
    default: return m.ml <= 1 ? [s * 2.5, 4, 0] : m.hw === 4 ? [s * 2 - 0.5, 4, 0] : [s * 1.5, 4, 0];
  }
}
function earRest(m, s) {
  if (m.earShape === 'droopy') return [0, 0, s * 12];
  if (m.earShape === 'long') return [-8, 0, -s * 38];
  return [0, 0, 0];
}
function drawEar(v, { m, colors }, s) {
  const outer = colors.shade, inner = colors.ear;
  switch (m.earShape) {
    case 'droopy': {
      const x0 = s < 0 ? -2 : 0;
      v.box(x0, -5, -1, x0 + 2, 0, 2, (x, y, z) => (y === -5 && x === (s < 0 ? -2 : 1) ? null : colors.outer));
      break;
    }
    case 'round':
      v.box(-2, 0, -1, 2, 4, 1, (x, y, z) => {
        if ((x === -2 || x === 1) && (y === 0 || y === 3)) return null;
        return z === 0 && x >= -1 && x <= 0 && y >= 1 && y <= 2 ? inner : outer;
      });
      break;
    case 'long':
      v.box(-1, 0, -1, 1, m.earH, 1, (x, y, z) => (y === m.earH - 1 && (x === (s < 0 ? -1 : 0)) ? null : z === 0 && y >= 1 && y < m.earH - 1 ? inner : outer));
      break;
    default: {   // pontuda
      const w = earWidth(m), x0 = w === 3 ? -1 : -1, x1 = w === 3 ? 2 : 1;
      for (let y = 0; y < m.earH; y++) {
        const top = y === m.earH - 1;
        v.box(top ? 0 : x0, y, -1, top ? 1 : x1, y + 1, top ? 0 : 1, (x, yy, z) => (z === 0 && yy >= 1 && yy < m.earH - 1 && x >= (w === 3 ? 0 : 0) && x < (w === 3 ? 1 : 1) ? inner : outer));
      }
    }
  }
}

function tailRest({ i, n, cfg }) {
  switch (cfg.tailStyle) {
    case 'bushy': return [i ? -5 : 18, 0, 0];
    case 'stub': return [i ? 0 : 30, 0, 0];
    case 'horse': return [i ? -(95 / Math.max(1, n - 1)) : 12, 0, 0];
    default: return [i ? -7 : 42, 0, 0];
  }
}
function drawTail(v, ctx) {
  const { i, n, last, cfg, colors } = ctx, style = cfg.tailStyle, fur = furOf(ctx, 20 + i);
  const tip = last && cfg.tailTip && style !== 'horse' ? colors.belly : null;
  const col = (x, y, z) => tip || (style === 'horse' && i ? colors.maneColor : typeof fur === 'function' ? fur(x, y, z) : fur);
  if (style === 'thin') { v.box(-1, -1, -3, 1, 1, 0, col); return; }
  if (style === 'horse' && i) {   // crina da cauda: uma cortina larga e fina que cai
    const w = last ? 3 : 5, lo = -(w - 1) / 2;
    v.box(lo, -1, -3, lo + w, 1, 0, col);
    return;
  }
  const stub = style === 'stub', len = stub ? 2 : 3;
  const wide = style === 'horse' ? (i === 0 || last ? 3 : 5) : stub ? 3 : (i === 0 || last ? 3 : 5);
  const lo = -(wide - 1) / 2, hi = lo + wide;
  v.box(lo, lo, -len, hi, hi, 0, col);
}

function drawThigh(v, ctx) {
  const { m, cfg, colors } = ctx, fur = furOf(ctx, 30);
  const lo = m.slender ? -1 : -2, hi = m.slender ? 2 : 2;
  v.box(lo, -m.upper - 2, lo, hi, 2, hi, (x, y, z) => (y < -m.upper ? colors.shade : typeof fur === 'function' ? fur(x, y, z) : fur));
}
function drawShank(v, { m, cfg, colors }) {
  const lo = m.slender ? -1 : -1, hi = m.slender ? 1 : 2;
  const sock = cfg.socks !== 'none' ? colors.sock : colors.shade;
  v.box(lo, -m.lower, lo, hi, 1, hi, sock);
  if (cfg.paws === 'hooves') {   // casco: duas fileiras, mais largo que a canela
    const a = m.slender ? -2 : -2, b = m.slender ? 2 : 3;
    v.box(a, -m.lower, a, b, 2 - m.lower, b, colors.hoof);
  } else {                       // pata: pé comprido para a frente
    v.box(lo, -m.lower, -1, hi, 2 - m.lower, 3, cfg.socks !== 'none' ? colors.sock : colors.paw);
  }
}

// ======================================================================================
// cinemática: as fábricas medem a malha pronta para apoiar a criatura no chão
// ======================================================================================
/** Mede o ponto mais baixo (m) da malha em qualquer pose, sem alterar o que está montado. */
function makeGrounder(root, rootName) {
  const bones = [], meshes = [];
  const visit = (o) => { for (const c of o.children) if (!c.name.startsWith('Encaixe_')) { (c.isMesh ? meshes : bones).push(c); visit(c); } };   // as armas não apoiam ninguém
  visit(root);
  const rest = bones.map((b) => ({ b, q: b.quaternion.clone(), p: b.position.clone() }));
  const hub = bones.find((b) => b.name === rootName), hubRest = hub.position.clone();
  const positions = meshes.map((mesh) => mesh.geometry.getAttribute('position').array);
  const e = new THREE.Euler(), q = new THREE.Quaternion();
  return (pose, dx = 0, dz = 0) => {
    for (const { b, q: r } of rest) {
      const a = pose[b.name];
      if (a) { e.set(rad(a[0]), rad(a[1]), rad(a[2])); b.quaternion.setFromEuler(e).premultiply(r); } else b.quaternion.copy(r);
    }
    hub.position.set(hubRest.x + dx, hubRest.y, hubRest.z + dz);
    root.updateMatrixWorld(true);
    let low = Infinity;
    meshes.forEach((mesh, k) => {
      const el = mesh.matrixWorld.elements, pos = positions[k];
      for (let j = 0; j < pos.length; j += 3) {
        const y = el[1] * pos[j] + el[5] * pos[j + 1] + el[9] * pos[j + 2] + el[13];
        if (y < low) low = y;
      }
    });
    for (const { b, q: r, p } of rest) { b.quaternion.copy(r); b.position.copy(p); }
    root.updateMatrixWorld(true);
    return low;
  };
}

/** Quadros densos entre as chaves (30 por segundo), com a curva de cada trecho (`ease`; padrão inOut). */
function densify(keys, rate = 30) {
  const out = [keys[0]];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i], f = EASINGS[b.ease || 'inOut'] || EASINGS.linear;
    const n = Math.max(1, Math.ceil((b.t - a.t) * rate - 1e-9));
    for (let j = 1; j < n; j++) {
      const u = f(j / n), p = {};
      for (const name of new Set([...Object.keys(a.p), ...Object.keys(b.p)])) {
        const ra = a.p[name] || [0, 0, 0], rb = b.p[name] || [0, 0, 0];
        p[name] = ra.map((x, k) => x + (rb[k] - x) * u);
      }
      const L = (c) => (a[c] || 0) + ((b[c] || 0) - (a[c] || 0)) * u;
      out.push({ t: a.t + (b.t - a.t) * j / n, x: L('x'), y: L('y'), z: L('z'), p });
    }
    out.push({ t: b.t, x: b.x, y: b.y, z: b.z, p: b.p });
  }
  return out;
}

/**
 * Cinemática das pernas. T = coxa (do quadril ao joelho), S = canela (do joelho à sola). Um ângulo positivo leva o pé
 * para trás; o joelho positivo dobra a canela para trás.
 */
function legKinematics(m) {
  const T = m.upper + 2, S = m.lower;
  /** Ângulos [quadril, joelho] (graus) que põem a sola em (b para trás, h para baixo) do quadril (voxels), com o corpo inclinado `pitch` graus. */
  const ik = (b, h, pitch = 0) => {
    const d = clamp(Math.hypot(b, h), Math.abs(T - S) + 0.05, T + S - 0.02);
    const psi = Math.atan2(b, h) - rad(pitch);
    const alpha = Math.acos(clamp((T * T + d * d - S * S) / (2 * T * d), -1, 1));
    const beta = Math.acos(clamp((S * S + d * d - T * T) / (2 * S * d), -1, 1));
    return [deg(psi - alpha), deg(alpha + beta)];
  };
  /** Perna de apoio: o joelho compensa `c` do quadril (o pé fica mais plano); devolve o quadril para a sola ficar `b` atrás do quadril. */
  const stance = (b, c = 0.45) => {
    let lo = -70, hi = 70;
    for (let k = 0; k < 40; k++) {
      const a = (lo + hi) / 2, back = T * Math.sin(rad(a)) + S * Math.sin(rad(a * (1 - c)));
      if (back < b) lo = a; else hi = a;
    }
    const a = (lo + hi) / 2;
    return [a, -c * a];
  };
  return { T, S, ik, stance };
}

/** @param {import('guigo-voxel-rig').RigClipContext} ctx */
function baseClips({ root, clip, chains, m, has, weapons }) {
  const held = !!weapons.cauda, flag = held && m.tailStyle === 'horse' ? 75 / Math.max(1, m.tail - 1) : 0;   // cauda de crina armada: erguida, para a arma não bater nas pernas
  const turn = 2 * Math.PI;
  const hasEars = has('OrelhaD'), earsD = ['OrelhaD', 'OrelhaE'];
  const ground = makeGrounder(root, 'Corpo');
  const { ik, stance, T, S } = legKinematics(m);
  const L = T + S;
  const legIds = LEGS.map((l) => l.id);
  const front = ['DF', 'EF'], hind = ['DT', 'ET'];

  /** Quadros uniformes de uma função de fase u ∈ [0, 1], com o último igual ao primeiro. */
  const wave = (n, dur, make) => Array.from({ length: n + 1 }, (_, k) => ({ ...make(k / n), t: k / n * dur }));
  /** Apoia no chão (y do osso raiz de cada quadro) e monta o clipe. `lift` (m) é a altura sobre o chão. */
  const build = (name, dur, keys, loop, dense = true) => {
    if (dense) keys = densify(keys);
    const done = keys.map((k) => ({ t: k.t, x: k.x || 0, z: k.z || 0, y: (k.y || 0) - ground(k.p, k.x || 0, k.z || 0), p: k.p }));
    return clip(name, dur, done, loop);
  };
  const legs = (fn) => Object.fromEntries(legIds.flatMap((id) => { const [a, k] = fn(id); return [['Pata' + id, [a, 0, 0]], ['Canela' + id, [k, 0, 0]]]; }));
  const neck = (total) => chainPose(chains.Pescoco, () => [total / m.neck, 0, 0]);
  const ears = (r) => (hasEars ? Object.fromEntries(earsD.map((n, i) => [n, r(i ? 1 : -1)])) : {});
  const tail = (fn) => chainPose(chains.Cauda, held ? (t, i, n) => { const r = fn(t, i, n); return [r[0] * (r[0] < 0 ? 0.08 : 1) + (i ? flag : 0), r[1], r[2]]; } : fn);   // armada, quase não baixa
  const sw = { thin: 1, bushy: 0.8, stub: 0.4, horse: 0.9 };

  // ---- Idle: respira, olha em volta, mexe a orelha e a cauda (3 s)
  const idleDur = 3;
  const Idle = build('Idle', idleDur, wave(36, idleDur, (u) => {
    const breath = Math.sin(turn * u), look = Math.sin(turn * u - 0.6);
    const flick = Math.max(0, Math.sin(turn * (u * 1 - 0.45) * 2.4)) * (u > 0.45 && u < 0.62 ? 1 : 0);
    return {
      p: {
        Corpo: [0.6 * breath, 0, 0],
        ...chainPose(chains.Pescoco, () => [(1.6 * breath) / m.neck, 5 * Math.sin(turn * u) / m.neck, 0]),
        Cabeca: [-1.5 * look, 6 * Math.sin(turn * u + 0.4), 0],
        Mandibula: [1.2 + 1.2 * breath, 0, 0],
        ...ears((s) => [-4 * flick, 0, s * 9 * flick + s * 1.5 * look]),
        ...tail((t, i) => [0, sw[m.tailStyle] * (8 + 8 * t) * Math.sin(2 * turn * u - 0.6 * i), 2 * Math.sin(turn * u - i * 0.5)]),
      },
    };
  }), true);

  // ---- Walk: quatro tempos; a pata de apoio anda para trás com velocidade constante e a de ar dobra o joelho (1 s)
  const room = 2 * (m.half - (m.slender ? 3 : 4)) - 4 - 3 - 3;                    // folga entre a pata da frente e a de trás, em voxels
  const reach = clamp(Math.min(0.36 * L, room / 2), 0.5, 9);
  const liftK = clamp(deg(Math.asin(clamp((room / 2 + 0.5) / Math.max(1, S), 0, 1))) + 6, 10, 52);
  const gait = (f, reach_, lift_) => {
    if (f < 0.6) return stance(-reach_ + 2 * reach_ * f / 0.6);   // o pé começa à frente do quadril e termina atrás
    const u = smooth((f - 0.6) / 0.4), a = stance(reach_), b = stance(-reach_);
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u) + lift_ * Math.sin(Math.PI * clamp((f - 0.6) / 0.4, 0, 1))];
  };
  const walkDur = 1;
  const Walk = build('Walk', walkDur, wave(24, walkDur, (u) => ({
    p: {
      Corpo: [0, 1.2 * Math.sin(turn * u), 1.4 * Math.sin(turn * u)],
      ...neck(2.5 * Math.sin(2 * turn * u)),
      Cabeca: [-2.5 * Math.sin(2 * turn * u - 0.5), 3 * Math.sin(turn * u), 0],
      Mandibula: [1, 0, 0],
      ...ears((s) => [-3 * Math.sin(2 * turn * u), 0, s * 3 * Math.sin(2 * turn * u + 1)]),
      ...tail((t, i) => [0, sw[m.tailStyle] * (6 + 8 * t) * Math.sin(turn * u - 0.6 * i), 0]),
      ...legs((id) => gait((u + LEGS.find((l) => l.id === id).phase) % 1, reach, liftK)),
    },
  })), true);

  // ---- Run: galope; as patas de trás e as da frente trabalham em pares (o segundo de cada par 0,07 do ciclo depois), com a
  // fase esticada (frente à frente, trás atrás) e a recolhida (as quatro sob o corpo) bem distintas; o dorso arqueia e há
  // duas fases aéreas (0,55 s)
  const runDur = 0.55;
  const ks = clamp(Math.min(0.5 * L, room / 2 + 1.5) / 14, 0.05, 1.1) * clamp((room + 1) / 4, 0.1, 1);   // encolhe os ângulos quando as patas se atrapalham
  const kf = clamp(0.35 + ks, 0.25, 1) * clamp((room + 3) / 6, 0.25, 1);                                   // e a dobra dos joelhos
  const hop = Math.min(0.13, 0.05 + 0.0024 * m.leg);
  // [fase, quadril, joelho] de cada perna num ciclo (o quadril positivo leva o pé para trás)
  const HIND = [[0, -24, 62], [0.1, -28, 12], [0.34, 22, 0], [0.48, 32, 34], [0.74, 4, 78], [1, -24, 62]];
  const FRONT = [[0, -30, 4], [0.3, 14, 0], [0.45, 30, 44], [0.7, 12, 88], [0.88, -14, 40], [1, -30, 4]];
  const track = (keys, f) => {
    for (let i = 1; i < keys.length; i++) {
      if (f <= keys[i][0]) {
        const A = keys[i - 1], B = keys[i], u = smooth((f - A[0]) / (B[0] - A[0]));
        return [lerp(A[1], B[1], u), lerp(A[2], B[2], u)];
      }
    }
    return [keys[0][1], keys[0][2]];
  };
  const bump = (u, c, w) => { const d = Math.abs(((u - c + 0.5) % 1 + 1) % 1 - 0.5); return d < w ? Math.cos(Math.PI * d / (2 * w)) ** 2 : 0; };
  const Run = build('Run', runDur, wave(22, runDur, (u) => {
    const arch = Math.cos(turn * u);               // 1 no recolhido (dorso arqueado, focinho para baixo), -1 no esticado
    const p = {
      Corpo: [9 * arch + 1, 0, 1.2 * Math.sin(turn * u)],
      ...neck(-6 * arch - 6),
      Cabeca: [3 * arch + 2, 0, 0],
      Mandibula: [8 - 5 * arch, 0, 0],
      ...ears((s) => [-30, 0, s * 4]),
      ...tail((t, i) => [-4 * arch - 6 * t, sw[m.tailStyle] * 5 * Math.sin(turn * u - i), 0]),
    };
    for (const { id } of LEGS) {
      const hindLeg = id[1] === 'T', ph = (hindLeg ? 0 : 0.45) + (id[0] === 'E' ? 0.07 : 0);
      const [a, k] = track(hindLeg ? HIND : FRONT, (((u - ph) % 1) + 1) % 1);
      p['Pata' + id] = [a * ks, 0, 0]; p['Canela' + id] = [k * kf, 0, 0];
    }
    return { p, y: hop * (bump(u, 0.62, 0.14) + 0.45 * bump(u, 0.99, 0.1)) };
  }), true);

  // ---- poses de apoio com o corpo deslocado (bote, recuo) ou agachado
  /** Patas apoiadas: o corpo andou `dz` voxels (para a frente +) e baixou `crouch`. */
  const planted = (dz, crouch, pitch = 0, hindExtra = 0) => legs((id) => {
    const hindL = id[1] === 'T';
    return ik(dz, L - (crouch + (hindL ? hindExtra : 0)), pitch);
  });

  // ---- Attack: antecipa, dá um bote curto e morde; o contato é o instante em que a boca fecha (0,95 s)
  const biteZ = 3;
  const attackKeys = [
    { t: 0, p: {} },
    { t: 0.3, ease: 'inOut', z: -1 * VOXEL, p: { Corpo: [-4, 0, 0], ...neck(-16), Cabeca: [-8, 0, 0], Mandibula: [22, 0, 0], ...ears(() => [-26, 0, 0]), ...tail((t, i) => [6 + 4 * t, 0, 0]), ...planted(-1, 2.5, -4, 1.5) } },
    { t: 0.42, ease: 'in', z: biteZ * VOXEL, p: { Corpo: [8, 0, 0], ...neck(20), Cabeca: [12, 0, 0], Mandibula: [46, 0, 0], ...ears(() => [-34, 0, 0]), ...tail((t, i) => [-10 - 6 * t, 0, 0]), ...planted(biteZ, 1.5, 9) } },
    { t: 0.5, ease: 'in', z: (biteZ + 0.4) * VOXEL, p: { Corpo: [9, 0, 0], ...neck(26), Cabeca: [16, 0, 0], Mandibula: [0, 0, 0], ...ears(() => [-34, 0, 0]), ...tail((t, i) => [-12 - 6 * t, 0, 0]), ...planted(biteZ + 0.4, 1.8, 11) } },
    { t: 0.6, ease: 'out', z: (biteZ - 0.2) * VOXEL, p: { Corpo: [7, 0, 0], ...neck(20), Cabeca: [12, 0, 0], Mandibula: [3, 0, 0], ...ears(() => [-30, 0, 0]), ...tail((t) => [-8, 0, 0]), ...planted(biteZ - 0.2, 1.5, 8) } },
    { t: 0.95, ease: 'inOut', p: {} },
  ];
  const Attack = build('Attack', 0.95, attackKeys, false);
  Attack.userData.impact = 0.5;
  // ---- Attack com arma na boca: vira a cabeça para o lado da lâmina, avança e corta em arco para a frente e para a
  // esquerda; a lâmina para um instante no contato (0,49 a 0,56 s) e segue até o fim do arco (1,1 s)
  const Slash = () => {
    const turnNeck = (pitch, yaw) => chainPose(chains.Pescoco, () => [pitch / m.neck, yaw / m.neck, 0]);
    const at = (t, ease, { z, crouch, body, neckTo, head, ear = -30, tailUp = 0, hindDrop = 0 }) => ({ t, ease, z: z * VOXEL, p: { Corpo: body, ...turnNeck(...neckTo), Cabeca: aimBone(root, { Corpo: body, ...turnNeck(...neckTo) }, 'Cabeca', head), ...ears(() => [ear, 0, 0]), ...tail((k) => [tailUp, -0.5 * body[1] - 0.12 * neckTo[1] * (1 + k), 0]), ...planted(z, crouch, body[0], hindDrop) } });
    const c = build('Attack', 1.1, [
      { t: 0, p: {} },
      at(0.3, 'inOut', { z: -1.6, crouch: 2.5, body: [-4, -5, 0], neckTo: [-8, -26], head: [-4, -50, -12], tailUp: 6, hindDrop: 1.5 }),
      at(0.38, 'linear', { z: -1.8, crouch: 2.7, body: [-4, -5.5, 0], neckTo: [-9, -28], head: [-4, -54, -13], tailUp: 7, hindDrop: 1.5 }),
      at(0.49, 'in', { z: 3.2, crouch: 1.6, body: [6, 5, 0], neckTo: [12, 24], head: [6, 52, 3], tailUp: -8 }),
      at(0.56, 'linear', { z: 3.4, crouch: 1.7, body: [6, 5.5, 0], neckTo: [12, 27], head: [6, 56, 4], tailUp: -8 }),
      at(0.68, 'out', { z: 3, crouch: 1.6, body: [5, 7, 0], neckTo: [10, 40], head: [4, 86, 8], tailUp: -6 }),
      { t: 1.1, ease: 'inOut', p: {} },
    ], false);
    c.userData.impact = 0.49;
    return c;
  };

  // ---- Hit: recua e se encolhe, depois volta (0,5 s)
  const Hit = build('Hit', 0.5, [
    { t: 0, p: {} },
    { t: 0.07, ease: 'out', z: -1.6 * VOXEL, p: { Corpo: [-7, 0, 4], ...neck(-6), Cabeca: [-8, 8, 0], Mandibula: [16, 0, 0], ...ears((s) => [-30, 0, s * 6]), ...tail((t) => [22 * (1 - t) + 6, 0, 0]), ...planted(-1.6, 0.5, -7) } },
    { t: 0.2, ease: 'inOut', z: -1.2 * VOXEL, p: { Corpo: [-4, 0, 2], ...neck(-3), Cabeca: [-5, 5, 0], Mandibula: [8, 0, 0], ...ears((s) => [-24, 0, s * 4]), ...tail((t) => [14 * (1 - t) + 4, 0, 0]), ...planted(-1.2, 0.9, -4) } },
    { t: 0.5, ease: 'inOut', p: {} },
  ], false);

  // ---- Death: cambaleia, as pernas cedem e cai de lado (o esquerdo), e fica (1,8 s)
  const dead = (hips) => ({
    ...Object.fromEntries(legIds.flatMap((id) => [['Pata' + id, [hips[id][0], 0, hips[id][1]]], ['Canela' + id, [hips[id][2], 0, 0]]])),
  });
  const DEAD_LEGS = {
    DF: [-28, -22, 30], EF: [-12, 28, 24], DT: [34, -26, 36], ET: [18, 24, 28],
  };
  const Death = build('Death', 1.8, [
    { t: 0, p: {} },
    { t: 0.12, ease: 'out', z: -1.2 * VOXEL, p: { Corpo: [-6, 0, 3], ...neck(-5), Cabeca: [-8, 6, 0], Mandibula: [24, 0, 0], ...ears((s) => [-30, 0, s * 8]), ...planted(-1.2, 0.5, -6) } },
    { t: 0.5, ease: 'inOut', z: -0.5 * VOXEL, p: { Corpo: [4, 0, -6], ...neck(18), Cabeca: [14, 10, 0], Mandibula: [14, 0, 0], ...ears((s) => [-8, 0, s * 18]), ...tail(() => [-10, 0, 0]), ...planted(0, 4.5, 4, 1.2) } },
    { t: 0.85, ease: 'in', p: { Corpo: [2, 0, -52], ...neck(8), Cabeca: [10, 14, -10], Mandibula: [18, 0, 0], ...ears((s) => [0, 0, s * 26]), ...tail(() => [-14, 0, 0]), ...dead(DEAD_LEGS) } },
    { t: 1.1, ease: 'out', p: { Corpo: [0, 0, -96], ...neck(6), Cabeca: [8, 12, -6], Mandibula: [22, 0, 0], ...ears((s) => [0, 0, s * 34]), ...tail((t) => [-18 - 10 * t, 0, 0]), ...dead(DEAD_LEGS) } },
    { t: 1.35, ease: 'inOut', p: { Corpo: [0, 0, -88], ...neck(6), Cabeca: [8, 12, -6], Mandibula: [22, 0, 0], ...ears((s) => [0, 0, s * 34]), ...tail((t) => [-18 - 10 * t, 0, 0]), ...dead(DEAD_LEGS) } },
    { t: 1.8, ease: 'inOut', p: { Corpo: [0, 0, -90], ...neck(6), Cabeca: [8, 12, -6], Mandibula: [22, 0, 0], ...ears((s) => [0, 0, s * 34]), ...tail((t) => [-18 - 10 * t, 0, 0]), ...dead(DEAD_LEGS) } },
  ], false);

  // ---- Jump: agacha, salta, voa com as patas esticadas e amortece na volta (1 s)
  const hover = Math.min(0.22, 0.1 + 0.004 * m.leg);
  const air = (fa, ha, fk, hk) => legs((id) => (id[1] === 'F' ? [fa, fk] : [ha, hk]));
  const Jump = build('Jump', 1, [
    { t: 0, p: {} },
    { t: 0.22, ease: 'inOut', z: 0, p: { Corpo: [6, 0, 0], ...neck(-10), Cabeca: [-6, 0, 0], Mandibula: [6, 0, 0], ...ears(() => [-14, 0, 0]), ...tail((t) => [8, 0, 0]), ...planted(0, 4, 6, 1.5) } },
    { t: 0.34, ease: 'out', y: 0.04, p: { Corpo: [-14, 0, 0], ...neck(18), Cabeca: [-4, 0, 0], Mandibula: [12, 0, 0], ...ears(() => [-30, 0, 0]), ...tail((t) => [-6, 0, 0]), ...air(-62, 48, 8, 14) } },
    { t: 0.52, ease: 'out', y: hover, p: { Corpo: [-4, 0, 0], ...neck(10), Cabeca: [-2, 0, 0], Mandibula: [10, 0, 0], ...ears(() => [-34, 0, 0]), ...tail((t) => [14, 0, 0]), ...air(-50, 40, 30, 22) } },
    { t: 0.74, ease: 'in', y: hover * 0.4, p: { Corpo: [8, 0, 0], ...neck(-4), Cabeca: [4, 0, 0], Mandibula: [8, 0, 0], ...ears(() => [-24, 0, 0]), ...tail((t) => [4, 0, 0]), ...air(-40, 24, 14, 20) } },
    { t: 0.84, ease: 'out', p: { Corpo: [6, 0, 0], ...neck(-8), Cabeca: [-3, 0, 0], Mandibula: [4, 0, 0], ...ears(() => [-12, 0, 0]), ...tail((t) => [8, 0, 0]), ...planted(0, 3.5, 5, 1) } },
    { t: 1, ease: 'inOut', p: {} },
  ], false);

  // ---- Sit: recua o peso, dobra as patas de trás e senta com o peito erguido; fica sentada (1,3 s)
  // a coxa vai para a frente até onde o corpo deixa (corpo curto ou perna comprida: pouco) e a canela fica meio deitada
  const avail = 2 * (m.half - (m.slender ? 3 : 4)) - 4, fold = clamp(0.5 * avail / T, 0.05, 1) ** 2;
  const sitHip = (a) => -a * fold, tilt = 0.3 + 0.7 * Math.sqrt(fold);
  const sitLegs = (hipH, kneeH) => legs((id) => (id[1] === 'T' ? [sitHip(-hipH), 32 + Math.abs(sitHip(-hipH))] : [33 * tilt, 0]));
  // pernas longas e cascos: deita com as pernas dobradas sob o corpo, em vez de sentar como cachorro
  const lie = (fa, ka, ha, kh) => legs((id) => (id[1] === 'F' ? [fa, ka] : [ha, kh]));
  const reachH = clamp(avail / (T * 1.4), 0.3, 1);
  const LieDown = () => build('Sit', 1.7, [
    { t: 0, p: {} },
    { t: 0.4, ease: 'inOut', p: { Corpo: [5, 0, 0], ...neck(-4), Cabeca: [4, 0, 0], ...ears(() => [-8, 0, 0]), ...tail(() => [-3, 0, 0]), ...lie(-24, 52, 14, 20) } },
    { t: 0.9, ease: 'inOut', p: { Corpo: [7, 0, 0], ...neck(-6), Cabeca: [5, 0, 0], ...ears(() => [-10, 0, 0]), ...tail(() => [-6, 0, 0]), ...lie(-74, 148, -26 * reachH, 70) } },
    { t: 1.35, ease: 'inOut', p: { Corpo: [4, 0, 0], ...neck(2), Cabeca: [8, 0, 0], Mandibula: [2, 0, 0], ...ears(() => [0, 0, 0]), ...tail(() => [-10, 0, 0]), ...lie(-80, 156, -58 * reachH, 134) } },
    { t: 1.7, ease: 'out', p: { Corpo: [3, 0, 0], ...neck(0), Cabeca: [10, 0, 0], Mandibula: [2, 0, 0], ...ears(() => [-3, 0, 0]), ...tail(() => [-12, 0, 0]), ...lie(-80, 156, -60 * reachH, 136) } },
  ], false);
  const Sit = m.lieDown ? LieDown() : build('Sit', 1.3, [
    { t: 0, p: {} },
    { t: 0.32, ease: 'inOut', p: { Corpo: [-8, 0, 0], ...neck(8), Cabeca: [-4, 0, 0], ...ears(() => [-10, 0, 0]), ...tail(() => [-4, 0, 0]), ...legs((id) => (id[1] === 'T' ? [sitHip(34), 24 + Math.abs(sitHip(34))] : [8, 0])) } },
    { t: 0.8, ease: 'inOut', p: { Corpo: [-36 * tilt, 0, 0], ...neck(30), Cabeca: [-10, 0, 0], Mandibula: [2, 0, 0], ...ears(() => [4, 0, 0]), ...tail(() => [-12, 0, 0]), ...sitLegs(-96, 128) } },
    { t: 1.05, ease: 'out', p: { Corpo: [-33 * tilt, 0, 0], ...neck(28), Cabeca: [-6, 0, 0], ...ears(() => [0, 0, 0]), ...tail(() => [-14, 0, 0]), ...sitLegs(-92, 122) } },
    { t: 1.3, ease: 'inOut', p: { Corpo: [-34 * tilt, 0, 0], ...neck(29), Cabeca: [-8, 0, 0], Mandibula: [2, 0, 0], ...ears(() => [-2, 0, 0]), ...tail(() => [-13, 0, 0]), ...sitLegs(-94, 125) } },
  ], false);


  return { Idle, Walk, Run, Attack: weapons.boca ? Slash() : Attack, Hit, Death, Jump, Sit };
}

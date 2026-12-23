// quadruped.js — quadrúpede básico: corpo, pescoço e cauda em cadeia, cabeça e quatro patas com joelho. É o tipo que
// prova a base e serve de modelo para os outros.
//
// Ossos: Corpo > Pescoco1…N > Cabeca; Corpo > Cauda1…N; Corpo > PataDF > CanelaDF (D/E = direita/esquerda,
// F/T = frente/trás; o lado direito é -X).
//
// Juntas: uma malha que entra em outra não pode ter as laterais no mesmo plano dela. A canela (3 de largura) fica dentro
// da pata (4), e o pescoço (5) dentro da cabeça, por causa do pivô em meio voxel. Os segmentos de uma cadeia têm a
// mesma largura: ao dobrar, os vizinhos se sobrepõem, e por isso são desencontrados em 1 mm (SEAM).

import { mix, darken } from 'guigo-voxel-engine';
import { chainPose } from 'guigo-voxel-rig';

const VOXEL = 0.025;
/** Desencontro (voxels) entre segmentos vizinhos de uma cadeia: invisível, mas tira as laterais do mesmo plano. */
const SEAM = 0.04;
const seam = ({ i }) => [i % 2 ? SEAM : -SEAM, i % 2 ? SEAM : -SEAM];
const rad = (g) => g * Math.PI / 180;
/** Patas: sufixo do osso, lado (x), ponta (z) e fase do passo (sequência lateral: uma pata no ar por vez, quase sempre). */
const LEGS = [
  { id: 'DT', side: -1, end: -1, phase: 0 },
  { id: 'DF', side: -1, end: 1, phase: 0.75 },
  { id: 'ET', side: 1, end: -1, phase: 0.5 },
  { id: 'EF', side: 1, end: 1, phase: 0.25 },
];

/** Medidas em voxels. */
function measure(cfg) {
  const width = { slim: 8, medium: 10, heavy: 12 }[cfg.build];
  const upper = Math.ceil(cfg.legs / 2);
  return {
    width, height: { slim: 7, medium: 8, heavy: 10 }[cfg.build], half: cfg.body / 2,
    leg: cfg.legs, upper, lower: cfg.legs - upper,   // da barriga ao joelho e do joelho ao chão
    neck: cfg.neck, tail: cfg.tail,
  };
}

/** @type {import('guigo-voxel-rig').RigDefinition} */
export const QUADRUPED = {
  id: 'quadruped', name: 'Quadrúpede',
  fields: {
    build: { type: 'option', label: 'Porte', group: 'body', default: 'medium', options: [['slim', 'Magro'], ['medium', 'Médio'], ['heavy', 'Pesado']] },
    body: { type: 'number', label: 'Comprimento do corpo', group: 'body', default: 22, min: 16, max: 36, step: 2 },
    legs: { type: 'number', label: 'Altura das pernas', group: 'body', default: 11, min: 6, max: 24 },
    neck: { type: 'number', label: 'Segmentos do pescoço', group: 'head', default: 2, min: 2, max: 6 },
    ears: { type: 'boolean', label: 'Orelhas', group: 'head', default: true },
    tail: { type: 'number', label: 'Segmentos da cauda', group: 'tail', default: 4, min: 0, max: 10 },
    fur: { type: 'color', label: 'Pelo', group: 'body', default: 'A0703A', palette: 'fur' },
    belly: { type: 'color', label: 'Barriga e focinho', group: 'body', default: 'E8D3B0', palette: 'fur' },
    eyes: { type: 'color', label: 'Olhos', group: 'head', default: '2B1E1A', palette: 'eyes' },
  },
  groups: { body: 'Corpo', head: 'Cabeça', tail: 'Cauda' },
  palettes: {
    fur: ['A0703A', '6B4423', '2B2B33', 'E8D3B0', 'EFE9DC', '8C9096', 'C9772E', '5A3A2A'],
    eyes: ['2B1E1A', '4E8F4F', '3F6FB5', 'B58A2A'],
  },
  measure,
  colors: ({ colors }) => ({ paw: darken(colors.fur, 0.6), shade: darken(colors.fur, 0.82), nose: '1E1A1C', ear: mix(colors.fur, colors.belly, 0.4) }),

  bones: [
    { name: 'Corpo', pivot: ({ m }) => [0, m.leg, 0], draw: drawBody },
    {
      chain: 'Pescoco', parent: 'Corpo', count: ({ m }) => m.neck, pivot: ({ m }) => [-0.5, m.height - 2, m.half - 2], step: (c) => [...seam(c), 3],
      rotation: ({ i }) => [i ? 0 : -50, 0, 0],
      draw: (v, { i, colors }) => v.box(-2, -3, i ? 0 : -1, 3, 2, 3, (x, y) => (y === -3 ? colors.belly : colors.fur)),
    },
    { name: 'Cabeca', parent: 'Pescoco:last', pivot: [0.5, 0, 3], rotation: [50, 0, 0], draw: drawHead },
    {
      chain: 'Cauda', parent: 'Corpo', when: ({ m }) => m.tail > 0, count: ({ m }) => m.tail, pivot: ({ m }) => [0, m.height - 2, 1 - m.half], step: (c) => [...seam(c), -3],
      rotation: ({ i }) => [i ? -7 : 42, 0, 0],
      draw: (v, { last, colors }) => v.box(-1, -1, -3, 1, 1, 0, last ? colors.belly : colors.fur),
    },
    ...LEGS.flatMap(({ id, side, end }) => [
      {
        name: 'Pata' + id, parent: 'Corpo', pivot: ({ m }) => [side * (m.width / 2 - 1), 2, end * (m.half - 4)],
        draw: (v, { m, colors }) => v.box(-2, -m.upper - 2, -2, 2, 2, 2, (x, y) => (y < -m.upper ? colors.shade : colors.fur)),
      },
      {
        name: 'Canela' + id, parent: 'Pata' + id, pivot: ({ m }) => [-0.5, -m.upper - 2, -0.5],
        draw: (v, { m, colors }) => v.box(-1, -m.lower, -1, 2, 1, 2, colors.shade).box(-1, -m.lower, -1, 2, 2 - m.lower, 3, colors.paw),
      },
    ]),
  ],

  sockets: ({ m }) => [
    { name: 'boca', type: 'mouth', bone: 'Cabeca', position: [0, 0, 8] },
    { name: 'costas', type: 'back', bone: 'Corpo', position: [0, m.height, 0] },
    { name: 'cauda', type: 'tail', bone: 'Cauda:last', position: [0, 0, -3] },
  ],
  collision: {
    groups: {
      cabeca: ['Cabeca'], corpo: { only: ['Corpo'] }, cauda: ['Cauda'],
      patasFrente: ['PataDF', 'PataEF'], patasTras: ['PataDT', 'PataET'],
    },
    pairs: [['cabeca', 'corpo'], ['cabeca', 'patasFrente'], ['cauda', 'patasTras'], ['patasFrente', 'patasTras']],
  },
  clips: [{ name: 'base', create: baseClips }],
};

// ======================================================================================
// partes
// ======================================================================================
function drawBody(v, { m, colors }) {
  const w = m.width / 2, h = m.height, l = m.half;
  v.box(-w, 0, -l, w, h, l, (x, y, z) => {
    const ex = x === -w || x === w - 1, ey = y === 0 || y === h - 1, ez = z === -l || z === l - 1;
    if (ex + ey + ez >= 2) return null;   // arestas arredondadas
    return y < 2 || (z >= l - 2 && y < h - 3) ? colors.belly : colors.fur;
  });
}

function drawHead(v, { cfg, colors }) {
  v.box(-4, -2, -3, 4, 5, 4, (x, y, z) => ((x === -4 || x === 3) && (y === -2 || y === 4) ? null : y < 0 && z > 1 ? colors.belly : colors.fur));
  v.box(-2, -2, 4, 2, 1, 8, colors.belly);          // focinho
  v.box(-1, 0, 7, 1, 1, 8, colors.nose);
  for (const x of [-3, 2]) v.set(x, 2, 3, colors.eyes);
  if (cfg.ears) for (const x of [-4, 2]) v.box(x, 4, -1, x + 2, 8, 1, (vx, y, z) => (y === 7 && z === -1 ? null : z === 0 && y > 4 ? colors.ear : colors.shade));
}

// ======================================================================================
// clipes
// ======================================================================================
/** Ângulos [pata, canela] (graus) na fase f ∈ [0, 1) do passo: 60% no chão, indo para trás, e 40% no ar. */
function step(f, reach, lift) {
  if (f < 0.6) return [-reach + 2 * reach * f / 0.6, 0];
  const u = (f - 0.6) / 0.4;
  return [reach - 2 * reach * u * u * (3 - 2 * u), lift * Math.sin(Math.PI * u)];
}
/** Distância vertical (voxels) do pivô da pata ao ponto mais baixo do pé. */
function footDepth(m, hip, knee) {
  let depth = 0;
  for (const [y, z] of [[-m.lower, -1], [-m.lower, 3]]) {   // calcanhar e ponta do pé, no sistema da canela
    const ky = y * Math.cos(rad(knee)) - z * Math.sin(rad(knee)) - m.upper - 2, kz = y * Math.sin(rad(knee)) + z * Math.cos(rad(knee)) - 0.5;
    depth = Math.max(depth, kz * Math.sin(rad(hip)) - ky * Math.cos(rad(hip)));
  }
  return depth;
}

/** @param {import('guigo-voxel-rig').RigClipContext} ctx */
function baseClips({ clip, chains, m }) {
  const turn = 2 * Math.PI;
  const wave = (n, make) => Array.from({ length: n + 1 }, (_, k) => make(k / n));

  // parado: respira pelo pescoço e abana a cauda
  const idle = 3;
  const Idle = clip('Idle', idle, wave(24, (u) => ({
    t: u * idle,
    p: {
      ...chainPose(chains.Pescoco, () => [2 * Math.sin(turn * u) / m.neck, 0, 0]),
      Cabeca: [-1.5 * Math.sin(turn * u - 0.6), 5 * Math.sin(turn * u), 0],
      ...chainPose(chains.Cauda, (t, i) => [0, (8 + 6 * t) * Math.sin(2 * turn * u - 0.6 * i), 0]),
    },
  })));

  // andar no lugar: o corpo sobe e desce com a pata mais esticada, que fica no chão
  const walk = 1;
  // o passo e o joelho são limitados pela folga entre as patas da frente e as de trás (corpo curto, pernas compridas)
  const room = 2 * m.half - 14, limit = (length) => Math.asin(Math.min(1, room / length)) * 180 / Math.PI;
  const reach = Math.min(22, limit(2 * (m.leg + 2))), lift = Math.min(45, limit(m.lower));
  const Walk = clip('Walk', walk, wave(20, (u) => {
    const p = {
      ...chainPose(chains.Pescoco, () => [3 * Math.sin(2 * turn * u) / m.neck, 0, 0]),
      Cabeca: [-2 * Math.sin(2 * turn * u - 0.5), 0, 0],
      ...chainPose(chains.Cauda, (t, i) => [0, (6 + 6 * t) * Math.sin(turn * u - 0.6 * i), 0]),
    };
    let depth = 0;
    for (const { id, phase } of LEGS) {
      const [hip, knee] = step((u + phase) % 1, reach, lift);
      p['Pata' + id] = [hip, 0, 0]; p['Canela' + id] = [knee, 0, 0];
      depth = Math.max(depth, footDepth(m, hip, knee));
    }
    return { t: u * walk, y: (depth - m.leg - 2) * VOXEL, p };
  }));
  return { Idle, Walk };
}

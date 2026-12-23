// dragon.js — dragão: quatro patas e asas, sem asas, ou serpe (as asas no lugar das patas da frente).
//
// Ossos (D/E = direita/esquerda, F/T = frente/trás; o lado direito é -X):
//   Corpo > Pescoco1…N > Cabeca > Mandibula;  Corpo > Cauda1…N;  Corpo > CoxaDF > CanelaDF > PeDF
//   Corpo > BracoAsaD > AntebracoAsaD > MembranaAsaD1…3 (e MaoD, na serpe, que anda apoiada no punho da asa)
//
// Asa: tudo gira no mesmo plano (o do braço), e cada painel de membrana é um setor preso ao SEU dedo que passa um pouco
// por baixo do dedo seguinte, como num leque. Abrir vai só até a largura do setor e dobrar só aumenta a sobreposição:
// não há fresta em nenhuma abertura. Os painéis ficam desencontrados em 0,22 voxel na espessura, para as faces não
// brigarem quando estão empilhados.
//
// Animações: as poses são escritas no mundo (altura do corpo, direção do pescoço e da cauda, lugar de cada pé) e as
// pernas saem por cinemática inversa: o pé apoiado não escorrega, com qualquer porte. Tudo é gravado a 30 quadros/s.

import * as THREE from 'three';
import { mix, darken, hash } from 'guigo-voxel-engine';
import { withWeapons } from '../weapons.js';

const VOXEL = 0.025;
/** Desencontro (voxels) entre peças vizinhas de mesma largura: invisível, mas tira as laterais do mesmo plano. */
const SEAM = 0.04;
/** Espessura (voxels) entre os painéis da asa. */
const LAYER = 0.22;
const RAD = Math.PI / 180, TURN = 2 * Math.PI;
const { sin, cos, PI, abs, min, max, round, floor, hypot, atan2, acos, asin } = Math;
const clamp = (v, a, b) => min(b, max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };

/** Patas: sufixo do osso, lado (x) e ponta (z). */
const LEGS = [{ id: 'DF', side: -1, end: 1 }, { id: 'EF', side: 1, end: 1 }, { id: 'DT', side: -1, end: -1 }, { id: 'ET', side: 1, end: -1 }];
const SIDES = [{ id: 'D', side: -1 }, { id: 'E', side: 1 }];

// ======================================================================================
// medidas
// ======================================================================================
/** Medidas-base (voxels) de cada porte. neck/tail: [comprimento do segmento, meia largura na base, na ponta]. */
const SIZES = {
  hatchling: { length: 16, width: 10, height: 10, upper: 4, lower: 4, foot: 2, limb: 2, neck: [3, 3, 3], tail: [3, 2, 1], skull: [6, 9, 9], snout: [4, 4, 3], wing: [5, 6, 13], tempo: 0.8, weight: 0 },
  medium: { length: 28, width: 14, height: 14, upper: 8, lower: 8, foot: 3, limb: 3, neck: [5, 5, 3], tail: [6, 4, 1], skull: [6, 9, 9], snout: [4, 8, 4], wing: [9, 13, 27], tempo: 1, weight: 0.5 },
  large: { length: 42, width: 22, height: 20, upper: 12, lower: 11, foot: 4, limb: 4, neck: [7, 7, 5], tail: [8, 7, 2], skull: [8, 12, 12], snout: [6, 11, 5], wing: [13, 19, 40], tempo: 1.4, weight: 1 },
};
const TIP = { spear: 2, club: 3, plain: 1 };

function measure(cfg) {
  const s = SIZES[cfg.size], bulk = { slim: -2, medium: 0, heavy: 2 }[cfg.build] * (cfg.size === 'large' ? 2 : 1);
  const wyvern = cfg.wings === 'wyvern', wings = cfg.wings !== 'none';
  const width = s.width + bulk, height = s.height + (bulk > 0 ? 2 : 0), hh = height / 2;
  const hl = s.length / 2 + (bulk > 0 && cfg.size !== 'hatchling' ? 2 : 0);          // pernas mais grossas pedem mais corpo
  const [sh0, sl0, sv0] = s.snout, sn = cfg.snout;
  const m = {
    width, height, hh, hl, foot: s.foot, limb: s.limb + (cfg.build === 'heavy' && cfg.size !== 'hatchling' ? 1 : 0), upper: s.upper, lower: s.lower,
    neck: cfg.neck, neckLen: s.neck[0], neck0: min(s.neck[1], hh - 1), neck1: s.neck[2],
    tail: cfg.tail, tailLen: s.tail[0], tail0: s.tail[1], tail1: s.tail[2],
    tipLen: cfg.tailTip === 'plain' ? 2 : round(s.tail[0] * 1.1) + 1, tipR: TIP[cfg.tailTip] + s.tail[2],
    skullW: s.skull[0], skullH: s.skull[1], skullD: s.skull[2],
    snoutW: sh0 + (sn === 'broad' ? 1 : 0), snoutL: sn === 'short' ? max(3, round(sl0 * 0.6)) : sn === 'long' ? round(sl0 * 1.4) : sl0, snoutH: sv0 + (sn === 'broad' && cfg.size !== 'hatchling' ? 1 : 0),
    jawH: cfg.size === 'hatchling' ? 2 : 3,
    wings, wyvern, tempo: s.tempo, weight: s.weight,
  };
  m.hipY = -hh + round(height * 0.35);                         // no sistema do corpo (pivô no centro)
  m.hipX = width / 2 - m.limb + 1.27;
  m.hipF = hl - m.limb - (cfg.size === 'hatchling' ? 0 : 1); m.hipT = -m.hipF;
  m.gap = 2 * m.hipF + 2 - 2 * m.limb - (m.limb > 2 ? 5 : 3);   // folga entre as garras de trás e o calcanhar da frente
  m.stand = m.foot + (cfg.size === 'hatchling' ? 0.95 : 0.88) * (m.upper + m.lower) - m.hipY;      // altura do centro do corpo
  m.neckY = hh - m.neck0 - 0.5; m.neckZ = hl - 3;
  m.tailY = hh - m.tail0 - 1.5; m.tailZ = -hl + 3;
  // asa
  const k = { small: 0.75, medium: 1, large: 1.25 }[cfg.wingSize];
  m.shoulderX = width / 2 - (wyvern ? 1 : 3) + 0.13; m.shoulderY = wyvern ? round(height * 0.1) : hh - 3; m.shoulderZ = round(hl * 0.55);
  const drop = m.stand + m.shoulderY - m.foot;
  m.arm = wyvern ? round(drop * 0.55) : round(s.wing[0] * k); m.forearm = wyvern ? round(drop * 0.6) : round(s.wing[1] * k);
  m.layer = wyvern ? LAYER : -LAYER;                           // os dedos ficam do lado de fora da asa dobrada
  m.finger = round(s.wing[2] * k); m.chord = round(min(m.finger * 0.62, wyvern ? drop * 0.6 : Infinity));   // na serpe a membrana não arrasta no chão
  return m;
}

// ======================================================================================
// rotações
// ======================================================================================
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const about = (axis, deg) => new THREE.Quaternion().setFromAxisAngle(axis, deg * RAD);
const mul = (...q) => q.reduce((a, b) => a.multiply(b), new THREE.Quaternion());
const inv = (q) => q.clone().invert();
/** Direção no mundo: guinada, depois inclinação (positiva = desce para a frente), depois giro. */
const heading = (pitch, yaw = 0, roll = 0) => mul(about(Y, yaw), about(X, pitch), about(Z, roll));
const degrees = (q) => { const e = new THREE.Euler().setFromQuaternion(q); return [e.x / RAD, e.y / RAD, e.z / RAD]; };
/** Espelha uma rotação do lado esquerdo (+X) para o direito. */
const mirror = (q, side) => (side > 0 ? q : new THREE.Quaternion(q.x, -q.y, -q.z, q.w));

/** Rotações [coxa, canela] que levam o tornozelo a `d` (a partir do quadril, no sistema do corpo). bend 1: joelho para a frente. */
function legIK(m, d, bend) {
  const a = m.upper, b = m.lower, D = clamp(d.length(), abs(a - b) + 0.5, a + b - 0.01);
  const k = bend * acos(clamp((D * D - a * a - b * b) / (2 * a * b), -1, 1));
  const vy = -a - b * cos(k), vz = -b * sin(k);
  const rz = asin(clamp(-d.x / vy, -0.99, 0.99));
  return [mul(about(X, (atan2(d.z, d.y) - atan2(vz, vy * cos(rz))) / RAD), about(Z, rz / RAD)), about(X, k / RAD)];
}
/** Rotação do braço da asa esquerda: `roll` ergue o plano da asa, `sweep` leva o braço à frente, `twist` inclina a borda. */
const armQ = (roll, sweep, twist = 0) => mul(about(Z, roll), about(X, twist), about(Y, -sweep));
/** Rotação dentro do plano da asa (`angle` negativo = dobra para trás), com flexão para fora do plano. */
const foldQ = (angle, flex = 0) => mul(about(Z, flex), about(Y, -angle));
/** Asa da serpe como perna: [roll, sweep, cotovelo] que põem o punho em `d` (a partir do ombro, lado esquerdo). */
function wingIK(m, d) {
  const u = hypot(d.x, d.y), a = m.arm, b = m.forearm, D = clamp(hypot(u, d.z), abs(a - b) + 0.5, a + b - 0.01);
  const elbow = -(180 - acos(clamp((a * a + b * b - D * D) / (2 * a * b), -1, 1)) / RAD);
  const lead = acos(clamp((a * a + D * D - b * b) / (2 * a * D), -1, 1)) / RAD;
  return [atan2(d.y, d.x) / RAD, atan2(d.z, u) / RAD + lead, elbow];
}
/** Ângulo de cada dedo em relação ao antebraço: aberto e dobrado. */
const FINGERS = { open: [-10, -46, -82], shut: [-112, -118, -124] };
/** Serpe apoiada: direção de cada dedo no plano da asa (0 = para baixo), fixa seja qual for o ângulo do antebraço. */
const standFinger = (k, forearm) => clamp(-114 - 6 * k - forearm, -140 - 2 * k, -84 - 2 * k);
const SECTOR = 36;
const REACH = [1, 0.9, 0.76];          // comprimento de cada dedo
/** Asa fechada sobre as costas: [roll, sweep, cotovelo]. */
const SHUT = [74, 42, -66];
const OPEN = [8, 18, -22];

/** As patas de trás ficam um triz mais para fora: laterais em planos diferentes das da frente. */
const hipSide = (m, end) => m.hipX + (end < 0 ? 0.17 : 0);
/** Ponto de apoio (tornozelo) de cada pata em repouso, no sistema do corpo. */
function anchor(m, { side, end }) {
  if (m.wyvern && end > 0) return new THREE.Vector3(side * (m.shoulderX + 4), m.foot - m.stand, m.shoulderZ + 2);
  return new THREE.Vector3(side * hipSide(m, end), m.foot - m.stand, end > 0 ? m.hipF + 1 : m.hipT - 1);
}
const hipOf = (m, { side, end }) => new THREE.Vector3(side * hipSide(m, end), m.hipY, end > 0 ? m.hipF : m.hipT);
const shoulderOf = (m, side) => new THREE.Vector3(side * m.shoulderX, m.shoulderY, m.shoulderZ);

/** Inclinação (no mundo) de cada segmento do pescoço: de `p0` na base a `p1` na ponta. Negativa = para cima. */
const NECK = { rest: [-72, -28], head: 6 };
const neckPitch = (m, i, [p0, p1]) => lerp(p0, p1, m.neck > 1 ? i / (m.neck - 1) : 0.5);
const tailRadius = (m, i) => max(m.tail1, round(lerp(m.tail0, m.tail1, m.tail > 1 ? i / (m.tail - 1) : 0)));

/**
 * Inclinação (no mundo) de cada segmento da cauda, com a base na altura `base` (voxels do chão): desce até `clear`
 * voxels do chão e ergue a ponta em `curl` graus. Nunca passa do chão.
 */
function tailPitches(m, base, { clear = 2.5, curl = 26, steep = 38 } = {}) {
  const out = [];
  let y = base, last = null;
  for (let i = 0; i < m.tail; i++) {
    const t = (i + 1) / m.tail, end = i === m.tail - 1, r = end ? m.tipR : tailRadius(m, i);
    const goal = r + clear, len = m.tailLen + (end ? m.tipLen : 0);
    let a = asin(clamp((goal - y) / len, -0.99, 0.99)) / RAD;       // direção -Z: inclinação positiva sobe
    a = clamp(a, -steep, 60);
    if (last !== null) a = clamp(a, last - 26, last + 26);
    if (y > goal - 0.5) a += curl * max(0, t - 0.55) / 0.45;
    out.push(a); last = a;
    y += m.tailLen * sin(a * RAD);
  }
  return out;
}

/** Rotações de repouso, todas a partir das mesmas funções que as animações usam. */
function restPose(m) {
  const q = {};
  let parent = new THREE.Quaternion();
  for (let i = 0; i < m.neck; i++) { const w = heading(neckPitch(m, i, NECK.rest)); q['Pescoco' + (i + 1)] = mul(inv(parent), w); parent = w; }
  q.Cabeca = mul(inv(parent), heading(NECK.head));
  parent = new THREE.Quaternion();
  tailPitches(m, m.stand + m.tailY).forEach((a, i) => { const w = heading(a); q['Cauda' + (i + 1)] = mul(inv(parent), w); parent = w; });
  for (const leg of LEGS) {
    if (m.wyvern && leg.end > 0) continue;
    const [hip, knee] = legIK(m, anchor(m, leg).sub(hipOf(m, leg)), -leg.end);
    q['Coxa' + leg.id] = hip; q['Canela' + leg.id] = knee; q['Pe' + leg.id] = inv(mul(hip, knee));
  }
  if (m.wings) for (const { id, side } of SIDES) Object.assign(q, wingPose(m, id, side, m.wyvern ? standWing(m, side, anchor(m, { side, end: 1 })) : { pose: SHUT, open: 0 }));
  return q;
}
/** Asa de apoio da serpe, com o punho em `target` (sistema do corpo). */
function standWing(m, side, target) {
  const d = target.clone().sub(shoulderOf(m, side)); d.x *= side;
  return { pose: wingIK(m, d), open: 0, stand: 1 };
}
/** Rotações dos ossos de uma asa. open: 0 dobrada, 1 aberta; flex: curvatura para fora do plano (graus). */
function wingPose(m, id, side, { pose: [roll, sweep, elbow], open = 0, stand = 0, twist = 0, flex = 0 }) {
  const arm = armQ(roll, sweep, twist), fore = foldQ(elbow, flex), q = {};
  q['BracoAsa' + id] = mirror(arm, side); q['AntebracoAsa' + id] = mirror(fore, side);
  for (let k = 0; k < 3; k++) q[`MembranaAsa${id}${k + 1}`] = mirror(foldQ(lerp(lerp(FINGERS.shut[k], standFinger(k, sweep + elbow), stand), FINGERS.open[k], open), flex * 0.8), side);
  if (m.wyvern) q['Mao' + id] = stand ? inv(mirror(mul(arm, fore), side)) : mirror(about(Z, 0), side);
  return q;
}
/** Rotação de repouso (graus) de um osso; guardada por objeto de medidas. */
const restCache = new WeakMap();
const restOf = (m) => { let r = restCache.get(m); if (!r) restCache.set(m, r = restPose(m)); return r; };
const rest = ({ m, bone }) => degrees(restOf(m)[bone]);

// ======================================================================================
// definição
// ======================================================================================
/** @type {import('guigo-voxel-rig').RigDefinition} */
export const DRAGON = {
  id: 'dragon', name: 'Dragão',
  fields: {
    size: { type: 'option', label: 'Porte', group: 'body', default: 'medium', options: [['hatchling', 'Filhote'], ['medium', 'Médio'], ['large', 'Grande']] },
    build: { type: 'option', label: 'Constituição', group: 'body', default: 'medium', options: [['slim', 'Esguio'], ['medium', 'Médio'], ['heavy', 'Robusto']] },
    crest: { type: 'option', label: 'Crista', group: 'body', default: 'spikes', options: [['spikes', 'Espinhos'], ['fin', 'Barbatana'], ['plates', 'Placas'], ['none', 'Nenhuma']] },
    neck: { type: 'number', label: 'Segmentos do pescoço', group: 'head', default: 4, min: 2, max: 8 },
    horns: { type: 'option', label: 'Chifres', group: 'head', default: 'curved', options: [['straight', 'Retos'], ['curved', 'Curvos'], ['crown', 'Coroa'], ['none', 'Nenhum']] },
    snout: { type: 'option', label: 'Focinho', group: 'head', default: 'medium', options: [['short', 'Curto'], ['medium', 'Médio'], ['long', 'Longo'], ['broad', 'Largo']] },
    wings: { type: 'option', label: 'Asas', group: 'wings', default: 'back', options: [['back', 'Nas costas'], ['wyvern', 'Serpe (no lugar das patas da frente)'], ['none', 'Sem asas']] },
    wingSize: { type: 'option', label: 'Tamanho das asas', group: 'wings', default: 'medium', options: [['small', 'Pequenas'], ['medium', 'Médias'], ['large', 'Grandes']] },
    tail: { type: 'number', label: 'Segmentos da cauda', group: 'tail', default: 7, min: 3, max: 12 },
    tailTip: { type: 'option', label: 'Ponta da cauda', group: 'tail', default: 'spear', options: [['spear', 'Lança'], ['club', 'Clava'], ['plain', 'Lisa']] },
    scales: { type: 'color', label: 'Escamas', group: 'body', default: 'B5342C', palette: 'scales' },
    belly: { type: 'color', label: 'Barriga', group: 'body', default: 'E9B45C', palette: 'belly' },
    membrane: { type: 'color', label: 'Membrana', group: 'wings', default: 'E07B32', palette: 'scales' },
    detail: { type: 'color', label: 'Chifres, garras e crista', group: 'body', default: 'EADFC4', palette: 'detail' },
    eyes: { type: 'color', label: 'Olhos', group: 'head', default: 'F2C230', palette: 'eyes' },
  },
  groups: { body: 'Corpo', head: 'Cabeça e pescoço', wings: 'Asas', tail: 'Cauda' },
  palettes: {
    scales: ['B5342C', 'E07B32', '4F8A3D', '2F6B5A', '6FA8D6', 'A9D3EA', '3A3548', '7A4B9A', 'C98A3A', '8C9096'],
    belly: ['E9B45C', 'E8D9A8', 'EAF4F8', 'B9C98A', '8A7F9C', 'D8A08A'],
    detail: ['EADFC4', '4A3A33', 'F4F8FA', '8A6A42', 'C9CDD6', '2B2730'],
    eyes: ['F2C230', '3FA9E0', '57B84A', 'D83A3A', 'B063E0', 'F08A2A'],
  },
  measure,
  colors: ({ colors }) => ({
    shade: darken(colors.scales, 0.7), deep: darken(colors.scales, 0.48), light: mix(colors.scales, 'FFFFFF', 0.12),
    bellyShade: darken(colors.belly, 0.78), membraneShade: darken(colors.membrane, 0.74),
    detailShade: darken(colors.detail, 0.62), ink: '1E1820', white: 'FBF7EC', mouth: '7A2632', tongue: 'D9606A',
    eyeShade: darken(colors.eyes, 0.6),
  }),

  bones: [
    { name: 'Corpo', pivot: ({ m }) => [0, m.stand, 0], draw: drawBody },
    { chain: 'Pescoco', parent: 'Corpo', count: ({ m }) => m.neck, pivot: ({ m }) => [0.11, m.neckY, m.neckZ], step: ({ m, i }) => [...seam(i), m.neckLen - 0.07], rotation: rest, draw: drawNeck },
    { name: 'Cabeca', parent: 'Pescoco:last', pivot: ({ m }) => [0.09, 0.07, m.neckLen], rotation: rest, draw: drawHead },
    { name: 'Mandibula', parent: 'Cabeca', pivot: ({ m }) => [0, -headDrop(m) - 0.03, 0.5], draw: drawJaw },
    { chain: 'Cauda', parent: 'Corpo', count: ({ m }) => m.tail, pivot: ({ m }) => [-0.11, m.tailY, m.tailZ], step: ({ m, i }) => [...seam(i), 0.07 - m.tailLen], rotation: rest, draw: drawTail },
    ...LEGS.flatMap((leg) => [
      { name: 'Coxa' + leg.id, parent: 'Corpo', when: ({ m }) => leg.end < 0 || !m.wyvern, pivot: ({ m }) => hipOf(m, leg).toArray(), rotation: rest, draw: (v, c) => drawThigh(v, c, leg) },
      { name: 'Canela' + leg.id, parent: 'Coxa' + leg.id, pivot: ({ m }) => [0.06, -m.upper, 0], rotation: rest, draw: drawShin },
      { name: 'Pe' + leg.id, parent: 'Canela' + leg.id, pivot: ({ m }) => [0.05, -m.lower, 0], rotation: rest, draw: drawFoot },
    ]),
    ...SIDES.flatMap(({ id, side }) => [
      { name: 'BracoAsa' + id, parent: 'Corpo', when: ({ m }) => m.wings, pivot: ({ m }) => shoulderOf(m, side).toArray(), rotation: rest, draw: (v, c) => drawArm(v, c, side) },
      { name: 'AntebracoAsa' + id, parent: 'BracoAsa' + id, pivot: ({ m }) => [side * m.arm, m.layer, 0], rotation: rest, draw: (v, c) => drawForearm(v, c, side) },
      ...[0, 1, 2].map((k) => ({ name: `MembranaAsa${id}${k + 1}`, parent: 'AntebracoAsa' + id, pivot: ({ m }) => [side * m.forearm, m.layer * (k + 1), 0], rotation: rest, draw: (v, c) => drawFinger(v, c, side, k) })),
      { name: 'Mao' + id, parent: 'AntebracoAsa' + id, when: ({ m }) => m.wyvern, pivot: ({ m }) => [side * m.forearm, -m.layer, 0], rotation: rest, draw: drawFoot },
    ]),
  ],

  sockets: ({ m }) => [
    { name: 'boca', type: 'mouth', bone: 'Cabeca', position: [2 - m.snoutW, -headDrop(m), m.skullD - 3 + m.snoutL] },
    { name: 'costas', type: 'back', bone: 'Corpo', position: [0, m.hh, m.tempo < 1 ? -5 : -2], rotation: [90, 0, 0] },
    { name: 'cauda', type: 'tail', bone: 'Cauda:last', position: [0, 0, -m.tailLen - m.tipLen] },
  ],
  collision: {
    groups: {
      cabeca: ['Cabeca'], corpo: { only: ['Corpo'] },
      cauda: (mesh, path, segs) => /^Cauda([4-9]|1\d)$/.test(segs[segs.length - 2]),
      patasFrente: (mesh, path, segs) => segs.some((s) => /^(Coxa[DE]F|Mao[DE])$/.test(s)), patasTras: ['CoxaDT', 'CoxaET'],
      asas: (mesh, path, segs) => segs.some((s) => /^AntebracoAsa[DE]$/.test(s)) && !segs.some((s) => /^Mao[DE]$/.test(s)),
    },
    pairs: [['cabeca', 'corpo'], ['cabeca', 'patasFrente'], ['cabeca', 'asas'], ['cabeca', 'cauda'], ['cauda', 'patasTras'], ['cauda', 'corpo'], ['cauda', 'asas'], ['patasFrente', 'patasTras']],
    weapons: ['cabeca', 'corpo'],
  },
  clips: [{ name: 'base', create: withWeapons(baseClips) }],
};

/** Configurações prontas: `createCreature('dragon', DRAGON_PRESETS.fire)`. */
export const DRAGON_PRESETS = {
  fire: { name: 'Dragão de fogo' },
  ice: { name: 'Dragão de gelo', build: 'slim', neck: 5, tail: 8, horns: 'straight', crest: 'fin', snout: 'long', tailTip: 'spear', scales: '6FA8D6', belly: 'EAF4F8', membrane: 'A9D3EA', detail: 'F4F8FA', eyes: '3FA9E0' },
  forest: { name: 'Dragão da floresta', build: 'heavy', neck: 3, tail: 6, wings: 'none', horns: 'crown', crest: 'plates', snout: 'broad', tailTip: 'club', scales: '4F8A3D', belly: 'E8D9A8', membrane: 'C98A3A', detail: '8A6A42', eyes: 'F08A2A' },
  shadow: { name: 'Dragão das sombras', size: 'large', neck: 5, tail: 8, wingSize: 'medium', horns: 'crown', crest: 'spikes', snout: 'medium', tailTip: 'spear', scales: '3A3548', belly: '8A7F9C', membrane: '7A4B9A', detail: 'C9CDD6', eyes: 'D83A3A' },
  hatchling: { name: 'Filhote', size: 'hatchling', neck: 2, tail: 5, horns: 'straight', crest: 'spikes', snout: 'short', tailTip: 'plain', scales: '57A88A', belly: 'F1E3B4', membrane: 'F0A05A', detail: 'F7EBCB', eyes: '57B84A' },
  wyvern: { name: 'Serpe', build: 'slim', neck: 5, tail: 8, wings: 'wyvern', horns: 'curved', crest: 'fin', snout: 'medium', tailTip: 'spear', scales: '7A4B9A', belly: 'E3C6A0', membrane: 'C25B8C', detail: 'EADFC4', eyes: '57B84A' },
};

// ======================================================================================
// partes
// ======================================================================================
function seam(i) { return i % 2 ? [SEAM, SEAM] : [-SEAM, -SEAM]; }
/** Dentro da seção (superelipse) de meias medidas a × b? */
const inside = (x, y, a, b, e = 2.8) => a > 0 && b > 0 && (abs(x) / a) ** e + (abs(y) / b) ** e <= 1;
/** Escamas: cor principal, com o dorso mais escuro (`up` de 0 a 1) e escamas soltas mais claras e mais escuras. */
function scale(colors, up, x, y, z) {
  const h = hash(x, y, z, 7);
  if (up > 0.8) return h < 0.25 ? colors.deep : colors.shade;
  if (up > 0.6 && (x + y + z) % 2 === 0) return colors.shade;
  return h < 0.05 ? colors.shade : h > 0.97 ? colors.light : colors.scales;
}
const plate = (colors, k) => (((k % 3) + 3) % 3 === 0 ? colors.bellyShade : colors.belly);

/** Crista: altura em cada posição k ao longo do dorso. `size` é a altura máxima. */
function crestHeight(kind, k, size) {
  const p = ((k % 5) + 5) % 5;
  if (kind === 'spikes') return p === 4 ? 0 : [size * 0.35, size * 0.7, size, size * 0.6][p];
  if (kind === 'plates') return p === 4 ? 0 : [size * 0.8, size * 1.1, size * 1.1, size * 0.8][p];
  if (kind === 'fin') return size * (p === 0 ? 1.15 : 0.85);
  return 0;
}
function drawCrest(v, { cfg, colors }, x0, x1, k, top, z, size) {
  const h = round(crestHeight(cfg.crest, k, size)), fin = cfg.crest === 'fin';
  for (let y = 0; y < h; y++) for (let x = x0; x < x1; x++) {
    const tip = y >= h - 1;
    v.set(x, top + y, z, fin ? (((k % 5) + 5) % 5 === 0 ? colors.detail : tip ? colors.membraneShade : colors.membrane) : tip && h > 1 ? colors.detail : colors.detailShade);
  }
}
const crestSize = (m, cfg) => (cfg.crest === 'none' ? 0 : m.skullH > 9 ? 4 : m.tempo < 1 ? 2 : 3);

function drawBody(v, { cfg, m, colors }) {
  const { hl, hh } = m, w = m.width / 2;
  for (let z = -hl; z < hl; z++) {
    const u = (z + 0.5) / hl;                                          // -1 atrás, 1 no peito
    const end = Math.pow(max(0, 1 - Math.pow(abs(u), 3.2)), 0.42);       // pontas arredondadas
    const a = w * (0.9 + 0.1 * cos((u - 0.35) * 4)) * (0.45 + 0.55 * end);
    const top = hh * (0.55 + 0.45 * end), bottom = -hh * (0.5 + 0.5 * end) + (u < 0.15 ? hh * 0.22 * sin(clamp((0.15 - u) / 1.15, 0, 1) * PI) : 0);
    const cy = (top + bottom) / 2, b = (top - bottom) / 2;
    let roof = -hh;
    for (let x = -w; x < w; x++) for (let y = -hh; y < hh; y++) {
      if (!inside(x + 0.5, y + 0.5 - cy, a, b)) continue;
      const up = (y + 0.5 - bottom) / (top - bottom), under = up < 0.24 || (u > 0.5 && up < 0.6 && abs(x + 0.5) < w * 0.55);
      if (x === 0) roof = max(roof, y + 1);
      v.set(x, y, z, under ? plate(colors, u > 0.5 ? y : z) : scale(colors, up, x, y, z));
    }
    const saddle = abs(z) < max(2, hl * 0.22);                          // lugar da sela: crista rente
    if (roof > -hh) drawCrest(v, { cfg, colors }, -1, 1, z + 100, roof, z, saddle ? 1 : crestSize(m, cfg));
  }
}

/** Segmento de cadeia ao longo de Z: seção r0 → r1, com as pontas arredondadas para a junta não abrir ao dobrar. */
function drawLink(v, ctx, { r0, r1, len, dir, crest, k0 }) {
  const { colors } = ctx, back = max(1, round(r0 * 0.6));
  for (let k = -back; k < len; k++) {
    const r = k < 0 ? r0 * Math.sqrt(max(0, 1 - ((k + 0.5) / (back + 0.6)) ** 2)) : lerp(r0, r1, (k + 0.5) / len);
    const z = dir > 0 ? k : -1 - k, R = Math.ceil(r);
    let roof = 0;
    for (let x = -R; x < R; x++) for (let y = -R; y < R; y++) {
      if (!inside(x + 0.5, y + 0.5, r + 0.2, r + 0.2, 2.6)) continue;
      const up = (y + 0.5 + r) / (2 * r);
      if (x === 0) roof = max(roof, y + 1);
      v.set(x, y, z, up < 0.3 ? plate(colors, k0 + k) : scale(colors, up, x + k0, y, z));
    }
    if (k >= 0 && crest) drawCrest(v, ctx, -1, 1, k0 + k, roof, z, crest);
  }
}
function drawNeck(v, ctx) {
  const { m, cfg, i, n } = ctx, r = (k) => lerp(m.neck0, m.neck1, k / n);
  drawLink(v, ctx, { r0: r(i), r1: r(i + 1), len: m.neckLen, dir: 1, crest: i ? crestSize(m, cfg) : 1, k0: i * m.neckLen });
}
function drawTail(v, ctx) {
  const { m, cfg, colors, i, last } = ctx, r0 = tailRadius(m, i), r1 = last ? m.tail1 : tailRadius(m, i + 1);
  drawLink(v, ctx, { r0, r1, len: m.tailLen, dir: -1, crest: i ? max(1, round(crestSize(m, cfg) * (1 - 0.6 * ctx.t))) * (cfg.crest === 'none' ? 0 : 1) : 1, k0: i * m.tailLen });
  if (!last) return;
  const L = m.tipLen, R = m.tipR, z0 = -m.tailLen;
  if (cfg.tailTip === 'plain') v.box(-1, -1, z0 - L, 1, 1, z0, colors.shade);
  if (cfg.tailTip === 'spear') for (let k = 0; k < L; k++) {               // folha de lança deitada
    const u = (k + 0.5) / L, w = max(1, round(R * 1.15 * (u < 0.35 ? u / 0.35 : (1 - u) / 0.65)));
    for (let x = -w; x < w; x++) v.box(x, -1, z0 - k - 1, x + 1, abs(x + 0.5) < 1 ? 1 : 0, z0 - k, abs(x + 0.5) > w - 1 ? colors.detail : colors.detailShade);
  }
  if (cfg.tailTip === 'club') {
    const c = z0 - L / 2, h = R - 1;
    v.ellipsoid(0, 0, c, R, h, L / 2, (x, y, z) => (hash(x, y, z, 3) < 0.2 ? colors.deep : colors.shade));
    for (const s of [-1, 1]) for (const dz of [-1, 2]) { const x = s > 0 ? R - 1 : -R; v.box(x, -1, floor(c) + dz - 1, x + 1, 1, floor(c) + dz, colors.detail); v.set(x + s, 0, floor(c) + dz - 1, colors.detail); }
    for (const dz of [-1, 2]) v.box(-1, h - 1, floor(c) + dz - 1, 1, h + 1, floor(c) + dz, colors.detail);
  }
}

/** Quanto a linha da boca fica abaixo do pivô da cabeça. */
const headDrop = (m) => (m.skullH > 9 ? 3 : 2);
function drawHead(v, ctx) {
  const { m, cfg, colors } = ctx, W = m.skullW, H = m.skullH, z0 = -3, z1 = m.skullD - 3, y0 = -headDrop(m), top = y0 + H;
  const eyeY = y0 + m.snoutH, tall = 3;
  // crânio
  v.box(-W, y0, z0, W, top, z1, (x, y, z) => {
    const ex = x === -W || x === W - 1, ey = y === y0 || y === top - 1, ez = z === z0 || z === z1 - 1;
    if ((ex && ey) || (ez && ey) || (ex && z === z0)) return null;
    if (y < y0 + 2 && !ex) return z > z0 + 2 && y === y0 ? colors.mouth : colors.scales;
    return scale(colors, (y - y0) / H, x, y, z);
  });
  // focinho
  const sw = m.snoutW, sz = z1 + m.snoutL;
  for (let z = z1; z < sz; z++) {
    const u = (z - z1 + 1) / m.snoutL, h = m.snoutH - (u > 0.35 ? 1 : 0), w = z === sz - 1 ? sw - 1 : sw;
    for (let x = -w; x < w; x++) for (let y = 0; y < h; y++) {
      if (y === h - 1 && (x === -w || x === w - 1)) continue;
      const lip = y === 0 && abs(x + 0.5) < w - 1 && z < sz - 1;
      v.set(x, y0 + y, z, lip ? colors.mouth : y === h - 1 ? colors.shade : scale(colors, 0.3, x, y, z));
    }
  }
  const nose = y0 + m.snoutH - 1;
  for (const x of [-sw + 1, sw - 2]) { v.set(x, nose, sz - 2, colors.shade); v.set(x, nose - 1, sz - 1, colors.ink); if (m.snoutL > 4) v.set(x, nose, sz - 3, colors.shade); }
  // presas, por fora da mandíbula
  if (m.snoutL > 3) for (const x of [-sw, sw - 1]) v.box(x, y0 - (m.skullH > 9 ? 2 : 1), sz - 3, x + 1, y0, sz - 2, colors.white);
  // olhos: na frente e dobrando para o lado
  for (const s of [-1, 1]) {
    const at = (c) => (s > 0 ? W - 1 - c : -W + c);                          // coluna c a partir do canto de fora
    for (let r = 0; r < tall; r++) {
      v.set(at(0), eyeY + r, z1 - 1, r === 2 ? colors.eyes : colors.eyeShade);
      v.set(at(1), eyeY + r, z1 - 1, colors.ink);
      v.set(at(2), eyeY + r, z1 - 1, r === 2 ? colors.white : colors.eyes);
      v.set(at(0), eyeY + r, z1 - 2, r === 2 ? colors.eyes : colors.eyeShade);
      v.set(at(0), eyeY + r, z1 - 3, colors.ink);
    }
    // sobrancelha saliente
    for (let c = 0; c < 4; c++) v.set(at(c), eyeY + tall + (c < 1 ? 1 : 0), z1, colors.deep);
    for (let c = 0; c < 4; c++) if (c < 1) v.set(at(c), eyeY + tall, z1, colors.deep);
    // barbatana da bochecha
    const fx = s > 0 ? W : -W - 1;
    const n = m.skullH > 9 ? 5 : 4;
    for (let k = 0; k < n; k++) v.box(fx, eyeY - 2 + floor(k / 2), z0 + 2 - k, fx + 1, eyeY + 1 + floor(k / 2) - (k === n - 1 ? 1 : 0), z0 + 3 - k, k % 2 ? colors.membrane : colors.membraneShade);
  }
  drawHorns(v, ctx, W, top, z0);
}
function drawHorns(v, { m, cfg, colors }, W, top, z0) {
  const g = m.skullH > 9 ? 1.4 : m.tempo < 1 ? 0.65 : 1;
  const horn = (pts, r) => {
    const n = pts.length - 1;
    for (const s of [-1, 1]) v.curve(pts.map(([x, y, z]) => [s * x, y, z]), r, 0.3, (x, y, z, t) => (t > 0.6 ? colors.detail : (floor(t * n * 2) % 2 ? colors.detail : colors.detailShade)));
  };
  const x = W - 2, y = top - 1.5, z = z0 + 2.5;
  if (cfg.horns === 'straight') horn([0, 0.33, 0.66, 1].map((t) => [x + 2 * g * t, y + 8 * g * t, z - 5 * g * t]), 1.1 * g);
  if (cfg.horns === 'curved') horn([0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => [x + 3.5 * g * sin(t * PI * 0.6), y + 7 * g * sin(t * PI * 0.62), z - 9 * g * t + 3 * g * t * t * t]), 1.25 * g);
  if (cfg.horns === 'crown') {
    horn([[x, y, z], [x + 1 * g, y + 4 * g, z - 2 * g], [x + 2 * g, y + 7 * g, z - 3 * g]], 1 * g);
    horn([[x - 2.5 * g, y, z + 1], [x - 2.5 * g, y + 3 * g, z], [x - 2.5 * g, y + 5 * g, z - 1 * g]], 0.8 * g);
    horn([[W - 1, y - 3, z], [W + 2 * g, y - 1.5, z - 2 * g], [W + 3 * g, y + 1 * g, z - 4 * g]], 0.8 * g);
  }
}
function drawJaw(v, { m, colors }) {
  const H = m.jawH, back = m.skullD - 4, front = m.skullD - 3 + m.snoutL - 1;
  for (let z = 0; z < front; z++) {
    const w = z < back ? m.skullW - 2 : z === front - 1 ? m.snoutW - 2 : m.snoutW - 1;
    const h = z > front - 3 ? max(2, H - 1) : H;
    for (let x = -w; x < w; x++) for (let y = -h; y < 0; y++) {
      const rim = x === -w || x === w - 1 || z === front - 1;
      if (y === -h && (x === -w || x === w - 1)) continue;
      v.set(x, y, z, y === -1 && !rim ? (abs(x + 0.5) < w - 1.5 && z > 3 ? colors.tongue : colors.mouth) : y === -h ? plate(colors, z) : colors.belly);
    }
  }
}

/** Membro ao longo de -Y: seção [meia largura, meia profundidade] de cima a baixo, com a ponta de cima arredondada. */
function drawLimb(v, colors, { len, up, x0, x1, z0, z1, color = null }) {
  for (let y = -len - 1; y < up; y++) {
    const t = clamp(-(y + 0.5) / len, 0, 1), cap = y >= 0 ? Math.sqrt(max(0, 1 - ((y + 0.5) / (up + 0.4)) ** 2)) : y < -len ? 0.75 : 1;
    const a = lerp(x0, x1, t), b = lerp(z0, z1, t) * cap;
    for (let x = -x0; x < x0; x++) for (let z = -Math.ceil(z0); z < z0; z++) if (inside(x + 0.5, z + 0.5, a + 0.15, b + 0.15, 3)) v.set(x, y, z, color ? color(x, y, z) : scale(colors, 0.4, x, y, z));
  }
}
function drawThigh(v, { m, colors }, { end }) {
  const r = m.limb, d = end < 0 ? 1 : 0;
  drawLimb(v, colors, { len: m.upper, up: r + 1 + d, x0: r, x1: r - 0.3, z0: r + 1 + d, z1: r - 0.2 });
}
function drawShin(v, { m, colors }) {
  const r = m.limb - 1 + (m.limb < 3 ? 1 : 0);
  drawLimb(v, colors, { len: m.lower, up: r, x0: r, x1: r, z0: r, z1: r, color: (x, y, z) => (y < -m.lower * 0.55 ? colors.shade : scale(colors, 0.4, x, y, z)) });
}
function drawFoot(v, { m, colors }) {
  const r = m.limb, h = m.foot, f = r + (r > 2 ? 3 : 2);
  v.box(-r, -h, -r, r, 1, f, (x, y, z) => {
    const ex = x === -r || x === r - 1;
    if ((ex && (z === -r || y === 0)) || (y >= 0 && z > r - 1) || (y === -1 && z === f - 1 && h > 2)) return null;
    return z > r && y < 0 && r > 2 && (x === -1 || x === 0) && r % 2 ? colors.deep : colors.shade;
  });
  const claws = r > 3 ? [[-r, 2], [-1, 2], [r - 2, 2]] : r > 2 ? [[-r, 1], [-1, 2], [r - 1, 1]] : [[-r, 1], [r - 1, 1]];
  for (const [x, w] of claws) {
    v.box(x, -h, f, x + w, -h + (h > 2 ? 2 : 1), f + 1, colors.detail);
    if (r > 2) v.box(x, -h, f + 1, x + w, -h + 1, f + 2, colors.detail);
  }
}

// ---------- asa (desenhada para o lado esquerdo, +X, e espelhada) ----------
const flip = (v, side) => (side > 0 ? (x, y, z, c) => v.set(x, y, z, c) : (x, y, z, c) => v.set(-1 - x, y, z, c));
const boneR = (m) => (m.finger > 34 ? 2 : m.finger < 12 ? 0 : 1);
/** Osso da asa ao longo de +X. */
function wingBone(put, colors, len, r, from = -1) {
  for (let x = from; x < len + 1; x++) for (let y = -r; y < r + 1; y++) for (let z = -r; z < r + 1; z++) {
    if (r && (abs(y) === r) + (abs(z) === r) === 2 && r > 1) continue;
    put(x, y, z, y === r ? colors.shade : hash(x, y, z, 5) < 0.12 ? colors.deep : colors.scales);
  }
}
/** Membrana: quadros mais escuros junto da borda. */
const skin = (colors, edge, x, z) => (edge < 1.3 ? colors.membraneShade : hash(x, 0, z, 9) < 0.06 ? colors.membraneShade : colors.membrane);
function drawArm(v, { m, colors }, side) {
  const put = flip(v, side), r = boneR(m) + (m.wyvern ? 1 : 0), D = m.chord;
  for (let x = -2; x < m.arm + 1; x++) {
    const d = D * (m.wyvern ? 0.6 + 0.4 * smooth(x / m.arm) : 1 - 0.1 * sin(PI * clamp(x / m.arm, 0, 1)));   // na serpe, rasa junto do corpo: não passa por cima das costas
    for (let z = -Math.ceil(d); z < 0; z++) put(x, 0, z, skin(colors, z + 0.5 + d, x, z));
  }
  wingBone(put, colors, m.arm, r, -2);
}
function drawForearm(v, { m, colors }, side) {
  const put = flip(v, side), r = boneR(m) + (m.wyvern && m.limb > 2 ? 1 : 0), D = m.chord;
  for (let x = -1; x < m.forearm + 1; x++) {
    const d = D * (1 - 0.16 * sin(PI * clamp(x / m.forearm, 0, 1)));
    for (let z = -Math.ceil(d); z < 0; z++) put(x, 0, z, skin(colors, z + 0.5 + d, x, z));
  }
  wingBone(put, colors, m.forearm, r);
  // garra do punho
  const n = m.finger > 34 ? 4 : m.finger < 12 ? 2 : 3;
  if (!m.wyvern) for (let k = 0; k < n; k++) put(m.forearm + (k > 1 ? 1 : 0), 0, r + 1 + k, colors.detail);
}
/** Dedo k e o setor de membrana atrás dele, até passar por baixo do dedo seguinte. */
function drawFinger(v, { m, colors }, side, k) {
  const put = flip(v, side), L = m.finger * REACH[k], next = k < 2 ? m.finger * REACH[k + 1] : m.chord;
  const edge = -SECTOR * RAD, R = Math.ceil(m.finger) + 1;
  for (let x = -2; x < R; x++) for (let z = -R; z < 1; z++) {
    const px = x + 0.5, pz = z + 0.5, d = hypot(px, pz), a = atan2(pz, px);
    if (a > 0 || a < -PI / 2) continue;
    const over = -(px * -sin(edge) + pz * cos(edge));                    // distância além da borda do setor
    if (over > 1.6) continue;
    const u = clamp(a / edge, 0, 1), lim = lerp(L, next, u) * (1 - 0.2 * sin(PI * u)) - max(0, over);
    if (d > lim) continue;
    put(x, 0, z, skin(colors, lim - d, x, z));
  }
  const len = floor(L), r = m.finger > 34 ? 1 : 0;
  for (let x = -1; x < len; x++) for (let y = -1; y < 2; y++) for (let z = -r; z < r + 1; z++) {
    if (y !== 0 && x > len * 0.75) continue;                             // relevo dos dois lados: aparece por cima e por baixo
    put(x, y, z, x >= len - 1 ? colors.detail : y ? colors.shade : colors.scales);
  }
}

// ======================================================================================
// clipes
// ======================================================================================
const EASE = { linear: (u) => u, in: (u) => u * u * u, out: (u) => 1 - (1 - u) ** 3, inOut: smooth, back: (u) => { const s = 1.4; u -= 1; return u * u * ((s + 1) * u + s) + 1; } };
/** Curva por chaves [[t, valor (número ou lista), suavização do trecho que chega]]. */
function track(keys) {
  const mixv = (a, b, u) => (Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], u)) : lerp(a, b, u));
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) {
      const a = keys[i - 1], b = keys[i];
      return mixv(a[1], b[1], EASE[b[2] || 'inOut']((t - a[0]) / (b[0] - a[0])));
    }
    return keys[keys.length - 1][1];
  };
}

/**
 * Pose de um quadro, no mundo. Tudo é opcional (o padrão é o repouso):
 * body [x, y, z] (voxels) e turn [rx, ry, rz] (graus): deslocamento e giro do corpo;
 * neck [p0, p1]: inclinação do pescoço na base e na ponta; neckYaw / tailYaw (t, i) => graus; neckWave (t, i) => graus a mais;
 * head [inclinação, guinada, giro]; jaw: abertura; tail: opções de tailPitches; tailLift (t, i) => graus a mais; tailAir: inclinações fixas;
 * feet { DF: [dx, dy, dz, ponta do pé] }; legs: { frente: [coxa, canela, pé], tras: […] } em graus a partir do repouso (no ar), peso `air`;
 * wing { pose, open, twist, flex } (ou { D, E }).
 */
function solve(m, R, p) {
  const out = {}, body = p.body || [0, 0, 0], turn = p.turn || [0, 0, 0];
  const Q = heading(...turn), put = (name, q) => { out[name] = degrees(mul(inv(R[name]), q)); };
  if (turn.some((v) => v)) out.Corpo = degrees(Q);
  // pescoço e cabeça: direções no mundo
  let parent = Q;
  for (let i = 0; i < m.neck; i++) {
    const t = m.neck > 1 ? i / (m.neck - 1) : 0;
    const w = heading(neckPitch(m, i, p.neck || NECK.rest) + (p.neckWave ? p.neckWave(t, i) : 0), p.neckYaw ? p.neckYaw(t, i) : 0);
    put('Pescoco' + (i + 1), mul(inv(parent), w)); parent = w;
  }
  put('Cabeca', mul(inv(parent), heading(...(p.head || [NECK.head]))));
  out.Mandibula = [p.jaw || 0, 0, 0];
  // cauda: segue a altura da base
  const base = new THREE.Vector3(0, m.tailY, m.tailZ).applyQuaternion(Q).y + m.stand + body[1];
  const pitches = p.tailAir ? Array.from({ length: m.tail }, (_, i) => p.tailAir(m.tail > 1 ? i / (m.tail - 1) : 0, i)) : tailPitches(m, base, p.tail);
  parent = Q;
  pitches.forEach((a, i) => {
    const t = m.tail > 1 ? i / (m.tail - 1) : 0, w = heading(a + (p.tailLift ? p.tailLift(t, i) : 0), p.tailYaw ? p.tailYaw(t, i) : 0);
    put('Cauda' + (i + 1), mul(inv(parent), w)); parent = w;
  });
  // patas: o tornozelo vai ao alvo
  const air = p.air || 0;
  for (const leg of LEGS) {
    const [dx, dy, dz, toe = 0] = (p.feet && p.feet[leg.id]) || [0, 0, 0];
    const world = anchor(m, leg).add(new THREE.Vector3(dx, dy, dz)).sub(new THREE.Vector3(...body)), local = world.applyQuaternion(inv(Q));
    if (m.wyvern && leg.end > 0) {
      const id = leg.id[0], w = p.wing ? p.wing[id] || p.wing : null, grounded = standWing(m, leg.side, local);
      if (w && w.weight === 1) { for (const [n, q] of Object.entries(wingPose(m, id, leg.side, w))) put(n, q); continue; }
      const u = w ? w.weight || 0 : 0;                                    // entre apoiada e livre
      const pose = u ? { pose: grounded.pose.map((v, i) => lerp(v, w.pose[i], u)), open: lerp(0, w.open || 0, u), stand: 1 - u, twist: (w.twist || 0) * u, flex: (w.flex || 0) * u } : grounded;
      const q = wingPose(m, id, leg.side, pose), arm = q['BracoAsa' + id], fore = q['AntebracoAsa' + id];
      q['Mao' + id] = mul(inv(mul(Q, arm, fore)), about(X, toe));
      for (const [n, v] of Object.entries(q)) put(n, v);
      continue;
    }
    let [hip, knee] = legIK(m, local.sub(hipOf(m, leg)), -leg.end), foot = mul(inv(mul(Q, hip, knee)), about(X, toe));
    if (air) {
      const [a, b, c] = p.legs[leg.end > 0 ? 'front' : 'back'], n = leg.id;
      hip = hip.slerp(mul(about(X, a), R['Coxa' + n]), air); knee = knee.slerp(mul(R['Canela' + n], about(X, b)), air); foot = foot.slerp(mul(R['Pe' + n], about(X, c)), air);
    }
    put('Coxa' + leg.id, hip); put('Canela' + leg.id, knee); put('Pe' + leg.id, foot);
  }
  if (m.wings && !m.wyvern) for (const { id, side } of SIDES) {
    const w = p.wing ? p.wing[id] || p.wing : null;
    for (const [n, q] of Object.entries(wingPose(m, id, side, w || { pose: SHUT, open: 0 }))) put(n, q);
  }
  return { x: body[0] * VOXEL, y: body[1] * VOXEL, z: body[2] * VOXEL, p: out };
}

/** @param {import('guigo-voxel-rig').RigClipContext} ctx */
function baseClips({ clip, m, weapons }) {
  const R = restPose(m), W = m.weight, s = m.hl / 14;                      // s: escala dos deslocamentos (1 = médio)
  /** Grava `pose(t)` a 30 quadros/s. */
  const bake = (name, duration, pose, loop = true, data = {}) => {
    const n = max(2, round(duration * 30));
    const c = clip(name, duration, Array.from({ length: n + 1 }, (_, k) => ({ t: k / n * duration, ...solve(m, R, pose(loop && k === n ? 0 : k / n * duration, k / n)) })), loop);
    Object.assign(c.userData, data);
    return c;
  };
  const wingAt = (open, extra = {}) => ({ pose: SHUT.map((v, i) => lerp(v, OPEN[i], open)), open, ...extra });

  // ---------- parado: respira, pescoço e cauda em onda ----------
  const T0 = 3.2 * (0.7 + 0.3 * m.tempo);
  const Idle = bake('Idle', T0, (t) => {
    const a = TURN * t / T0, breath = sin(a);
    return {
      body: [0, 0.35 * s * breath, 0], turn: [-0.8 * breath, 0, 0],
      neckWave: (k, i) => 3.5 * sin(a - 0.6 - 1.6 * k), neckYaw: (k) => 5 * k * sin(a - 0.8 * k),
      head: [NECK.head + 2.5 * sin(a - 2), 6 * sin(a - 1), 1.5 * sin(a - 1.4)], jaw: 2 + 2 * breath,
      tailYaw: (k, i) => (6 + 20 * k) * sin(a - 2.4 * k), tailLift: (k) => 5 * k * k * sin(2 * a - 2 * k),
      wing: m.wyvern ? null : { pose: [SHUT[0] - 2 - 2.5 * breath, SHUT[1], SHUT[2]], open: 0.015 + 0.015 * breath },
    };
  });

  // ---------- andar: sequência lateral ----------
  const reach = min(0.42 * (m.upper + m.lower), (m.gap - 1) * 0.5);        // patas de um lado podem se aproximar ao mesmo tempo
  const T1 = 1.15 * m.tempo, duty = 0.64 + 0.06 * W, WALK = { DT: 0, DF: 0.77, ET: 0.5, EF: 0.27 };
  /** Lugar do pé na fase f: apoiado vai para trás a passo constante; no ar volta por cima. */
  const stride = (f, dutyFactor, r, lift) => {
    f = ((f % 1) + 1) % 1;
    if (f < dutyFactor) return [0, 0, r - 2 * r * f / dutyFactor, 0];
    const u = (f - dutyFactor) / (1 - dutyFactor), h = sin(PI * u);
    return [0, lift * h * (1.15 - 0.3 * u), -r + 2 * r * smooth(u), 28 * h * (1 - 1.5 * u)];
  };
  const Walk = bake('Walk', T1, (t) => {
    const u = t / T1, a = TURN * u, step = sin(2 * a + 0.6), feet = {};
    for (const [id, f] of Object.entries(WALK)) feet[id] = stride(u + f, duty, reach, 0.3 * m.lower + 1);
    return {
      body: [0.5 * s * sin(a + 0.4), (-0.6 + 0.45 * step) * s, 0], turn: [1.1 * sin(2 * a), 2 * sin(a), (1.4 + W) * sin(a + 0.4)], feet,
      neckWave: (k) => 2.5 * sin(2 * a - 1 - 1.2 * k), neckYaw: (k) => -3 * k * sin(a), head: [NECK.head + 2 * sin(2 * a - 2.4), -2 * sin(a), 0], jaw: 2,
      tailYaw: (k) => (6 + 17 * k) * sin(a - 2.6 * k), tailLift: (k) => 3 * k * sin(2 * a - 2 * k),
      wing: m.wyvern ? null : { pose: [SHUT[0] - 3 + 1.5 * step, SHUT[1], SHUT[2]], open: 0.02 + 0.015 * step },
    };
  });

  // ---------- correr: galope, com o corpo encolhendo e esticando ----------
  const T2 = 0.62 * (0.35 + 0.65 * m.tempo), RUN = { DT: 0, ET: 0.9, DF: 0.55, EF: 0.45 }, far = min(0.6 * (m.upper + m.lower), (m.gap - 1) * (m.wyvern ? 0.4 : 0.5));
  const Run = bake('Run', T2, (t) => {
    const u = t / T2, a = TURN * u, feet = {}, bound = cos(a - 0.9), rock = sin(a - 0.7);
    for (const [id, f] of Object.entries(RUN)) feet[id] = stride(u + f, 0.42 + 0.06 * W, far, 0.42 * m.lower + 1);
    return {
      body: [0, (-1.1 + (1.3 - 0.4 * W) * bound) * s, 0.6 * s * rock], turn: [(5.5 - W) * rock, 0, 0], feet,
      neck: [-52, -14], neckWave: (k) => -5 * sin(a - 0.7 - k), head: [NECK.head + 3 * sin(a - 1.6), 0, 0], jaw: 6,
      tail: { clear: 7 * s, curl: 8, steep: 30 }, tailLift: (k) => 8 * k * sin(a - 2 * k), tailYaw: (k) => 7 * k * sin(a - 2.5 * k),
      wing: m.wyvern ? null : { pose: [SHUT[0] - 6 + 4 * bound, SHUT[1] - 4, SHUT[2]], open: 0.05 + 0.03 * bound },
    };
  });

  /** Pescoço recuado (inclinações da base e da ponta): com poucos segmentos recua menos, para a cabeça não entrar no corpo. */
  const back = clamp((m.neck - 2) / 2, 0.1, 1), coil = (p0, p1) => [lerp(NECK.rest[0], p0, back), lerp(NECK.rest[1], p1, back)];

  // ---------- mordida ----------
  const K = m.tempo, hold = 0.1 + 0.06 * W;
  const bite = { wind: 0.34 * K, hit: 0.34 * K + hold + 0.13 * (0.7 + 0.3 * K), end: 1.05 * K + 0.1 };
  const Attack = bake('Attack', bite.end, (t) => {
    const { wind, hit, end } = bite, go = wind + hold, rest4 = (v, a, b, e = 'out') => track([[0, v], [wind, a], [go, a], [hit, b, 'in'], [hit + 0.12 * K, b], [end, v]])(t);
    return {
      body: rest4([0, 0, 0], [0, -1.2 * s, -3 * s], [0, -1.5 * s, 4.5 * s]), turn: rest4([0, 0, 0], [-5, 0, 0], [5, 0, 0]),
      neck: rest4(NECK.rest, coil(-108, 4), m.tempo < 1 ? [-46, -8] : [-34, 2]), head: rest4([NECK.head, 0, 0], [lerp(NECK.head, -8, back), 0, 0], [12, 0, 0]),
      jaw: track([[0, 0], [wind, 14], [go, 26], [hit - 0.05, 38], [hit + 0.02, 0, 'in'], [end, 0]])(t),
      tailLift: (k) => k * track([[0, 0], [wind + 0.05, 16], [hit + 0.08, -4], [end, 0]])(t - 0.08 * k),
      tailYaw: (k) => 10 * k * track([[0, 0], [wind, 1], [hit + 0.1, -1], [end, 0]])(t - 0.1 * k),
      wing: m.wyvern ? null : wingAt(track([[0, 0], [wind, 0.2], [hit, 0.05, 'in'], [end, 0]])(t)),
    };
  }, false, { impact: bite.hit });

  // ---------- corte com a arma na boca: a cabeça vai para o lado da lâmina e varre para a frente e para o outro lado ----------
  const cut = { wind: 0.4 * K, hit: 0.4 * K + hold + 0.13 * (0.7 + 0.3 * K), end: 1.3 * K + 0.1 };
  const Slash = () => bake('Attack', cut.end, (t) => {
    const { wind, hit, end } = cut, go = wind + hold, stop = hit + 0.05 + 0.03 * K, thru = stop + 0.14 * K;
    const seq = (v, a, b, c = b) => track([[0, v], [wind, a], [go, a], [hit, b, 'in'], [stop, b], [thru, c, 'out'], [end, v]])(t);
    const yaw = track([[0, 0], [wind, -1], [go, -1.06, 'linear'], [hit, 1, 'in'], [stop, 1.06, 'linear'], [thru, 1.5, 'out'], [end, 0]]);
    return {
      body: seq([0, 0, 0], [0, -1.2 * s, -2.6 * s], [0, -1.5 * s, 3.6 * s]), turn: [seq(0, -4, 4), 5 * yaw(t), 0],
      neck: seq(NECK.rest, coil(-92, -10), m.tempo < 1 ? [-50, -14] : [-40, -4]), neckYaw: (k) => (6 + 34 * k) * yaw(t - 0.03 * (1 - k)), head: seq([NECK.head, 0, 0], [0, -58, 10], [8, 58, -4], [6, 84, -8]),
      tailLift: (k) => 12 * k * seq(0, 1, 0), tailYaw: (k) => -14 * k * yaw(t - 0.1 * k),
      wing: m.wyvern ? null : wingAt(seq(0, 0.2, 0.06)),
    };
  }, false, { impact: cut.hit });

  // ---------- golpe de cauda: arma de um lado e varre para o outro ----------
  const lash = { wind: 0.45 * K, hit: 0.45 * K + hold + 0.17 * (0.6 + 0.4 * K), end: 1.35 * K + 0.1 };
  const TailAttack = bake('TailAttack', lash.end, (t) => {
    const { wind, hit, end } = lash, go = wind + hold, thru = hit + 0.14 * K;
    const swing = track([[0, 0], [wind, 1, 'inOut'], [go, 1.06, 'linear'], [thru, -1.1, 'inOut'], [thru + 0.14 * K, -1], [end, 0]]);
    const turn = track([[0, 0], [wind, 1], [go, 1], [hit, -1, 'inOut'], [thru + 0.14 * K, -0.9], [end, 0]])(t);
    const low = track([[0, 0], [wind, 1], [thru, 1], [end, 0]])(t);
    return {
      body: [1.6 * s * turn, (m.tempo < 1 ? -0.8 : -1.6) * s * low, 0], turn: [-2 * low, -11 * turn, 4 * turn],
      neckYaw: (k) => (18 + 22 * k) * -turn * (m.tempo < 1 ? 0.5 : 0.9), neck: [lerp(NECK.rest[0], -60, low * back), lerp(NECK.rest[1], -20, low * back)], head: [NECK.head, (m.tempo < 1 ? -22 : -48) * turn, 0], jaw: (m.tempo < 1 ? 5 : 12) * low,
      tail: { clear: lerp(2.5, 5 * s + 1, low), curl: lerp(26, 4, low), steep: lerp(38, m.tempo < 1 ? 12 : 30, low) },
      tailYaw: (k) => (16 + 68 * k) * clamp(m.tail / 8, 0.3, m.tempo < 1 ? 0.5 : 1) * swing(t - (0.1 * k) * K * 0.8),
      wing: m.wyvern ? null : wingAt(0.12 * low),
    };
  }, false, { impact: lash.hit });

  // ---------- sopro: puxa o ar, projeta o pescoço e sustenta ----------
  const blow = { wind: 0.85 * K, start: 0.85 * K + hold + 0.16, stop: 0, end: 0 };
  blow.stop = blow.start + 1.2; blow.end = blow.stop + 0.7 * K;
  const Breath = bake('Breath', blow.end, (t) => {
    const { wind, start, stop, end } = blow, go = wind + hold;
    const seq = (v, a, b) => track([[0, v], [wind, a], [go, a], [start, b, 'out'], [stop, b], [end, v]])(t);
    const on = track([[0, 0], [go, 0], [start, 1], [stop, 1], [stop + 0.15, 0], [end, 0]])(t), f = t - start;
    return {
      body: seq([0, 0, 0], [0, 0.6 * s, -2.6 * s], [0, -1.3 * s, 1.8 * s]), turn: seq([0, 0, 0], [-6, 0, 0], [3, 0, 0]),
      neck: seq(NECK.rest, coil(-112, -14), [-44, -2]), neckWave: (k) => on * 1.2 * sin(f * 34 - 2 * k), neckYaw: (k) => on * 9 * k * sin(f * TURN / 1.2),
      head: (([a, b, c]) => [a + on * 0.9 * sin(f * 41), b + on * 12 * sin(f * TURN / 1.2), c])(seq([NECK.head, 0, 0], [lerp(NECK.head, -16, back), 0, 0], [8, 0, 0])),
      jaw: track([[0, 0], [wind * 0.4, 14], [go, 6], [start, 36, 'out'], [stop, 33], [stop + 0.25, 3], [end, 0]])(t),
      tailLift: (k) => k * (track([[0, 0], [wind, 20], [start, -2], [end, 0]])(t - 0.1 * k) + 2 * on * sin(f * 20 - 3 * k)), tailYaw: (k) => 8 * k * sin(TURN * t / blow.end),
      wing: m.wyvern ? null : wingAt(track([[0, 0], [wind, 0.42], [go, 0.45], [start, 0.24], [stop, 0.24], [end, 0]])(t)),
    };
  }, false, { impact: blow.start, breathStart: blow.start, breathEnd: blow.stop });

  // ---------- apanhar ----------
  const T3 = 0.5 * (0.7 + 0.3 * K);
  const Hit = bake('Hit', T3, (t) => {
    const a = track([[0, 0], [T3 * 0.22, 1, 'out'], [T3 * 0.4, 0.85], [T3, 0]])(t), late = (k) => track([[0, 0], [T3 * 0.35, 1, 'out'], [T3, 0]])(t - 0.05 * k);
    const f = 1 - 0.45 * W;
    return {
      body: [-0.8 * s * a * f, -0.8 * s * a, -2.4 * s * a * f], turn: [-5 * a * f, 4 * a * f, 4 * a * f],
      neck: coil(lerp(NECK.rest[0], -96, a * f), lerp(NECK.rest[1], -46, a * f)), neckYaw: (k) => 16 * k * a, head: [NECK.head - 14 * a, 26 * a, 12 * a], jaw: 22 * a,
      tailYaw: (k) => -26 * k * late(k), tailLift: (k) => 14 * k * late(k), wing: m.wyvern ? null : wingAt(0.22 * a),
    };
  }, false);

  // ---------- morrer: cambaleia, as pernas cedem, o pescoço cai por último e a asa se solta ----------
  const D = { stagger: 0.45 * K, drop: 1.0 * K, neck: 1.5 * K, end: 2.0 * K };
  const flat = m.hh - m.stand + max(0.35, m.limb + 3.6 - m.hipY - m.hh);                                      // barriga no chão
  const out = 0.62 * (m.upper + m.lower);
  // o pescoço deita: cada segmento desce até encostar
  const lying = [], rests = headDrop(m) + m.jawH + 0.5;                    // altura do pivô da cabeça deitada
  for (let i = 0, y = m.neckY + m.hh + 0.35, last = -20; i < m.neck; i++) {
    const r = max(lerp(m.neck0, m.neck1, (i + 1) / m.neck) + 0.5, i >= m.neck - 2 ? rests : 0);
    last = clamp(asin(clamp((y - r) / m.neckLen, -0.95, 0.95)) / RAD, last - 40, min(42, last + 40));
    lying.push(last); y -= m.neckLen * sin(last * RAD);
  }
  const sag = -asin(clamp((m.shoulderY + m.hh - 1) / (m.arm + m.forearm + m.finger), 0, 0.9)) / RAD;   // a ponta da asa caída encosta no chão
  const Death = bake('Death', D.end, (t) => {
    const stag = track([[0, 0], [D.stagger * 0.6, 1, 'out'], [D.stagger, 0.7], [D.drop, 0], [D.end, 0]])(t);
    const fall = track([[0, 0], [D.stagger, 0.12], [D.drop, 1, 'in'], [D.drop + 0.1 * K, 0.95, 'out'], [D.drop + 0.2 * K, 1, 'in'], [D.end, 1]])(t);
    const droop = track([[0, 0], [D.stagger, 0], [D.neck, 1, 'in'], [D.neck + 0.08 * K, 0.97, 'out'], [D.neck + 0.16 * K, 1, 'in'], [D.end, 1]])(t);
    const limp = track([[0, 0], [D.stagger, 0.35], [D.drop, 0.3], [D.end - 0.1 * K, 1, 'out'], [D.end, 1]])(t), g = min(1, fall * 1.2);
    const feet = {};
    for (const { id, side, end } of LEGS) feet[id] = m.wyvern && end > 0 ? [side * 7 * s * g, 0, 3 * s * g, 0]
      : end > 0 ? [side * 0.95 * (m.upper + 0.64 * m.lower) * smooth(fall * 1.7), 1.4 * sin(PI * clamp(fall, 0, 1)) + (m.limb > 3 ? 0.4 * g : 0), 0.7 * m.lower * smooth(fall * 1.7), 0] : [side * 2.2 * s * g, 0, out * 0.75 * g, 0];   // as da frente abrem para os lados;
    return {
      body: [-1.2 * s * stag, flat * fall - 0.4 * s * stag, -1.6 * s * stag], turn: [-5 * stag, 3 * stag, 4 * stag * (1 - fall)], feet,
      neck: coil(NECK.rest[0] - 18 * stag, NECK.rest[1] - 8 * stag),
      neckWave: (k, i) => (lying[i] - neckPitch(m, i, NECK.rest)) * droop, neckYaw: (k) => 14 * stag * k + 16 * droop * k,
      head: [lerp(NECK.head - 16 * stag, 0, droop), 18 * stag + 20 * droop, 10 * stag], jaw: track([[0, 0], [D.stagger * 0.6, 24], [D.drop, 10], [D.neck, 3], [D.end, 0]])(t),
      tail: { clear: lerp(2.5, 0.3, fall), curl: 26 * (1 - fall) }, tailYaw: (k) => 26 * k * smooth(fall) - 18 * k * stag,
      wing: m.wyvern ? null : { pose: [lerp(SHUT[0], sag * 0.35, limp), lerp(SHUT[1], -12, limp), lerp(SHUT[2], -40, limp)], open: 0.6 * limp, flex: sag * 0.62 * limp },
    };
  }, false);

  const clips = { Idle, Walk, Run, Attack: weapons.boca ? Slash() : Attack, TailAttack, Breath, Hit, Death };
  // ---------- voar: bate as asas no lugar; a subida é meio dobrada ----------
  if (m.wings) {
    const T4 = 0.95 * (0.3 + 0.7 * K), down = 0.56;
    clips.Fly = bake('Fly', T4, (t) => {
      const u = t / T4;
      const beat = (v) => { v = ((v % 1) + 1) % 1; return v < down ? cos(PI * v / down) : -cos(PI * (v - down) / (1 - down)); };   // 1 em cima, -1 embaixo
      const up = u < down ? 0 : sin(PI * (u - down) / (1 - down)), b = beat(u), late = beat(u - 0.09), lift = -beat(u - 0.16), a = TURN * u;
      return {
        body: [0, 5 * s + 1.8 * s * lift, 0], turn: [-6 + 3 * lift, 0, 0],
        neck: [-46, -10], neckWave: (k) => -5 * lift * (1 - k), head: [NECK.head - 1.5 * lift, 0, 0], jaw: 3,
        tailAir: (k) => -14 + 12 * k, tailLift: (k) => 11 * k * sin(a - 1.2 - 2.4 * k), tailYaw: (k) => 5 * k * sin(a),
        air: 1, legs: m.tempo < 1 ? { front: [16, -40, 30], back: [40, -8, 8] } : { front: [48, -62, 42], back: [56, -14, 8] },
        wing: { pose: [6 + (m.tempo < 1 ? 24 : 38) * b, OPEN[1] + 10 * up, OPEN[2] - 34 * up], open: 1 - 0.32 * up, twist: -6 * up + 8 * (1 - abs(b)) * (u < down ? 1 : 0), flex: 13 * (late - b) - 9 * up, weight: 1 },
      };
    });
  }
  return clips;
}

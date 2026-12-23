// serpent.js — serpente: corpo em cadeia que afina até a ponta, cabeça com mandíbula e língua bifurcada em ossos
// próprios, capelo (naja), chocalho (cascavel), presas, crista, espinhos e barbatanas (serpente marinha).
//
// Ossos (da ponta da cauda à cabeça): Cauda1…N (Cauda1 é a ligada ao Corpo) < Corpo (raiz, no meio do corpo) >
// Frente1…N > Cabeca > Mandibula, Lingua > PontaLingua; CapeloD/CapeloE (no último segmento da frente);
// Chocalho1…2 (na ponta da cauda). D/E = direita/esquerda (o lado direito é -X).
//
// Cada segmento mede L voxels (3, ou 4 em corpos grossos) e avança um pedaço (EXT) para dentro do vizinho: ao dobrar,
// a parte de fora da curva não abre fresta. O fundo do corpo é reto e fica sempre em y = 0 (o pivô fica à altura do
// raio máximo), e a seção afina até a ponta. Os segmentos se desencontram em 1 mm (SEAM), alternando o sinal, para
// que as faces que se sobrepõem na junta não fiquem no mesmo plano.
//
// Animações: o corpo é descrito por duas listas de ângulos, uma por osso, da ponta à cabeça: `yaw` (para onde o osso
// aponta, no plano do chão) e `elev` (quanto o osso aponta para cima). As rotações de cada osso são a diferença para
// o osso pai; assim uma onda ou uma curva em S são escritas como uma função da posição no corpo.

import { Euler, Quaternion } from 'three';
import { mix, darken } from 'guigo-voxel-engine';
import { withWeapons } from '../weapons.js';

const VOXEL = 0.025;
/** Desencontro (voxels) entre ossos vizinhos: invisível, mas tira as faces da junta do mesmo plano. */
const SEAM = 0.04;
const TAU = 2 * Math.PI;
const rad = (g) => g * Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const sg = (i) => (i % 2 ? SEAM : -SEAM);
/** Desencontro vertical de cada segmento: sobe um SEAM por vez e volta a cada 7, para que nenhum vizinho próximo (curvas em S) fique à mesma altura. */
const sy = (i) => (i % 7 === 0 ? -6 * SEAM : SEAM);

// ======================================================================================
// campos, presets
// ======================================================================================
/** @type {import('guigo-voxel-rig').RigDefinition['fields']} */
const FIELDS = {
  length: { type: 'number', label: 'Segmentos do corpo', group: 'body', default: 24, min: 14, max: 40 },
  girth: { type: 'number', label: 'Grossura (voxels)', group: 'body', default: 6, min: 4, max: 12, step: 2 },
  taper: { type: 'option', label: 'Afinamento', group: 'body', default: 'gradual', options: [['even', 'Uniforme'], ['gradual', 'Gradual'], ['whip', 'Chicote']] },
  pattern: { type: 'option', label: 'Escamas', group: 'body', default: 'plain', options: [['plain', 'Liso'], ['stripes', 'Listras'], ['diamonds', 'Losangos'], ['rings', 'Anéis']] },
  crest: { type: 'option', label: 'Crista', group: 'body', default: 'none', options: [['none', 'Nenhuma'], ['spikes', 'Espinhos'], ['fin', 'Barbatana']] },
  scales: { type: 'color', label: 'Cor principal', group: 'body', default: '8A9A4A', palette: 'scales' },
  belly: { type: 'color', label: 'Barriga', group: 'body', default: 'E3D9A8', palette: 'belly' },
  mark: { type: 'color', label: 'Cor do padrão', group: 'body', default: '4A5A2A', palette: 'scales' },
  fin: { type: 'color', label: 'Crista e barbatanas', group: 'body', default: 'C8553D', palette: 'fin' },
  head: { type: 'option', label: 'Cabeça', group: 'head', default: 'round', options: [['round', 'Arredondada'], ['triangular', 'Triangular']] },
  fangs: { type: 'boolean', label: 'Presas', group: 'head', default: true },
  hood: { type: 'boolean', label: 'Capelo', group: 'head', default: false },
  eyes: { type: 'color', label: 'Olhos', group: 'head', default: 'F2C230', palette: 'eyes' },
  tongue: { type: 'color', label: 'Língua', group: 'head', default: 'D8384C', palette: 'tongue' },
  rattle: { type: 'boolean', label: 'Chocalho', group: 'tail', default: false },
  tailFin: { type: 'boolean', label: 'Barbatana da cauda', group: 'tail', default: false },
};

/**
 * Serpentes prontas: `createCreature('serpent', SERPENT_PRESETS.cobra)`. O `name` é o rótulo em português.
 * @type {Record<'viper' | 'cobra' | 'rattlesnake' | 'coral' | 'seaSerpent' | 'giant', Record<string, any>>}
 */
export const SERPENT_PRESETS = {
  viper: {
    name: 'Víbora', length: 20, girth: 6, taper: 'gradual', pattern: 'diamonds', crest: 'none', head: 'triangular', fangs: true, hood: false,
    scales: '9A8A5A', belly: 'E3D6A8', mark: '4E4228', eyes: 'F2C230', tongue: 'D8384C',
  },
  cobra: {
    name: 'Naja', length: 26, girth: 6, taper: 'gradual', pattern: 'plain', crest: 'none', head: 'round', fangs: true, hood: true,
    scales: 'B08A3E', belly: 'EBDCA8', mark: '3A2A18', eyes: 'F0E070', tongue: 'D8384C',
  },
  rattlesnake: {
    name: 'Cascavel', length: 22, girth: 8, taper: 'gradual', pattern: 'diamonds', crest: 'none', head: 'triangular', fangs: true, hood: false, rattle: true,
    scales: 'B49A68', belly: 'EADFC0', mark: '5E4630', eyes: 'E8B830', tongue: 'D8384C',
  },
  coral: {
    name: 'Coral', length: 24, girth: 4, taper: 'whip', pattern: 'rings', crest: 'none', head: 'round', fangs: false, hood: false,
    scales: 'D6342B', belly: 'F2D04A', mark: '1E1A1C', eyes: 'F4F1E6', tongue: 'D8384C',
  },
  seaSerpent: {
    name: 'Serpente marinha', length: 30, girth: 8, taper: 'gradual', pattern: 'stripes', crest: 'fin', head: 'round', fangs: true, hood: false, tailFin: true,
    scales: '2F8F9D', belly: 'BFE6E0', mark: '1F5F73', fin: 'E56B5B', eyes: 'F5E27A', tongue: 'F2829A',
  },
  giant: {
    name: 'Serpente gigante', length: 34, girth: 12, taper: 'even', pattern: 'diamonds', crest: 'spikes', head: 'triangular', fangs: true, hood: false,
    scales: '55803C', belly: 'D8D3A0', mark: '2E4A28', fin: '8C5A3A', eyes: 'E8A020', tongue: 'D8384C',
  },
};

// ======================================================================================
// medidas e seção do corpo
// ======================================================================================
function measure(cfg) {
  const R0 = cfg.girth / 2, L = cfg.girth >= 10 ? 4 : 3, N = cfg.length;
  const F = Math.max(4, Math.round(N * 0.45)), T = N - 1 - F;
  const rn = Math.max(1, R0 * 0.85);                 // raio do pescoço
  const tri = cfg.head === 'triangular';
  const hw = tri ? R0 + 1 : R0 + 2;                  // meia largura da cabeça (voxels)
  const hl = Math.round(2.4 * R0) + 3 + (tri ? 2 : 0), th = tri ? 2 * R0 : 2 * R0 + 1, jh = Math.max(2, Math.round(R0 * 0.6));
  const m = {
    R0, L, N, F, T, U: N * L, ext: clamp(Math.ceil(R0 / 1.5), 1, L), rn, taper: cfg.taper,
    tri, hw, hwS: tri ? Math.max(1, Math.round(hw * 0.45)) : hw, hl, th, jh, hinge: Math.max(2, Math.round(hl * 0.3)),
    fl: R0 >= 5 ? 3 : 2, hh: 1, hoodW: 4, hoodLen: Math.round(33 / L), tipR: 1,
  };
  m.tipR = radiusAt(m, 0);
  m.hh = Math.max(1, Math.round(0.7 * rn));        // eixo da dobra do capelo (voxels do centro)
  m.hoodW = hw + 4 - m.hh;                           // quanto o capelo sai do eixo quando aberto
  return m;
}

/** Raio (voxels) do corpo a `u` voxels da ponta da cauda. */
function radiusAt(m, u) {
  u = clamp(u, 0, m.U);
  const w = u / m.U;
  const rho = m.taper === 'even' ? (w < 0.1 ? 0.55 + 4.5 * w : 1)
    : m.taper === 'gradual' ? 0.3 + 0.7 * clamp(w / 0.7, 0, 1)
      : 0.22 + 0.78 * clamp(w / 0.92, 0, 1) ** 1.6;
  const nz = m.U - 4 * m.L;                           // o pescoço (4 segmentos) tem raio fixo
  const neck = lerp(1, 0.85, sstep(nz - 3 * m.L, nz, u));
  return Math.max(1, m.R0 * rho * neck);
}

/** A célula (x, j) está dentro da seção de raio r, de fundo reto em y = -R0? */
function inside(x, j, r, R0) {
  const dx = x + 0.5, dy = j + 0.5 + R0 - r;
  return dx * dx + dy * dy <= r * r + 1e-9;
}
/** Maior x (células, a partir do centro) que a seção de raio r ocupa. */
function halfWidth(r, R0) {
  let w = 1;
  for (let j = -R0; j < -R0 + 2 * Math.ceil(r) + 1; j++) for (let x = 0; x < Math.ceil(r) + 2; x++) if (inside(x, j, r, R0)) w = Math.max(w, x + 1);
  return w;
}

// ======================================================================================
// partes: segmentos do corpo
// ======================================================================================
function bodyColor(cfg, colors, x, j, u, r, R0) {
  const dy = j + 0.5 + R0 - r, side = Math.abs(x + 0.5);
  if (cfg.pattern === 'rings') {                      // anéis em volta de tudo: vermelho 3, claro 1, escuro 2, claro 1
    const ph = ((Math.floor(u) % 7) + 7) % 7;
    return ph < 3 ? colors.scales : ph === 3 || ph === 6 ? colors.belly : colors.mark;
  }
  if (dy < -0.42 * r) return colors.belly;
  if (cfg.pattern === 'stripes') {
    if (side < 1 && dy > 0.05 * r) return colors.mark;                       // faixa no meio das costas
    if (Math.abs(dy) < 0.22 * r && side > 0.55 * r) return colors.mark;      // faixa de cada lado
  } else if (cfg.pattern === 'diamonds') {
    const d = Math.abs((((u % 8) + 8) % 8) - 4);
    if (dy > -0.15 * r && side + d * 0.9 <= 2.6 + r * 0.12) return colors.mark;
  }
  return colors.scales;
}

/** Desenha um segmento: ks = fatias z (a fatia k ocupa [k, k+1)) e uAt(k) = distância da ponta da cauda. */
function drawSlices(v, { m, cfg, colors }, k0, k1, uAt) {
  const { R0 } = m;
  for (let k = k0; k <= k1; k++) {
    const u = uAt(k), r = radiusAt(m, u);
    let top = -R0;
    for (let j = -R0; j < -R0 + 2 * Math.ceil(r) + 1; j++) {
      for (let x = -Math.ceil(r) - 1; x <= Math.ceil(r); x++) {
        if (!inside(x, j, r, R0)) continue;
        v.set(x, j, k, bodyColor(cfg, colors, x, j, u, r, R0));
        top = Math.max(top, j);
      }
    }
    const s = Math.floor(u);                          // índice da fatia no corpo todo
    if (cfg.crest === 'spikes' && s % 3 === 1 && u > 0.12 * m.U && u < 0.93 * m.U) {
      const h = clamp(Math.round(r * 0.75), 1, 4);
      for (let j = top + 1; j <= top + h; j++) for (const x of [-1, 0]) v.set(x, j, k, colors.fin);
    } else if (cfg.crest === 'fin' && u > 0.2 * m.U && u < 0.92 * m.U) {
      const env = Math.sin(Math.PI * (u - 0.2 * m.U) / (0.72 * m.U)) ** 0.7;
      let h = Math.round(m.R0 * 0.95 * env + 0.4);
      if (s % 3 === 0) h -= 1;
      for (let j = top + 1; j <= top + h; j++) for (const x of [-1, 0]) v.set(x, j, k, colors.fin);
    }
    if (cfg.tailFin && u < m.tfLen) {                  // paleta vertical na ponta
      const hh = Math.round(1 + (2 * R0 + 1) * (1 - u / m.tfLen) ** 0.8);
      for (let j = -R0; j < -R0 + hh; j++) for (const x of [-1, 0]) v.set(x, j, k, j < -R0 + 1 && u > 1 ? colors.belly : colors.fin);
    }
  }
}

const drawTail = (v, c) => {
  const { m, i, n } = c, q = m.T - 1 - i, ext = i < n - 1 ? m.ext : 0;
  drawSlices(v, c, -m.L - ext, -1, (k) => (q + 1) * m.L + k + 0.5);
};
const drawRoot = (v, c) => {
  const { m } = c;
  drawSlices(v, c, -m.ext, m.L + m.ext - 1, (k) => m.T * m.L + k + 0.5);
};
const drawFront = (v, c) => {
  const { m, i } = c, q = m.T + 1 + i;
  drawSlices(v, c, 0, m.L + m.ext - 1, (k) => q * m.L + k + 0.5);
};

// ======================================================================================
// partes: cabeça, mandíbula, língua, capelo, chocalho
// ======================================================================================
/** Meia largura (células) da cabeça na fatia z (z de -1 a hl-1). */
function headW(m, z) {
  if (!m.tri) {
    const e = m.hl - 1 - z;
    return Math.max(1, e === 0 ? m.hw - 1 : m.hw);
  }
  if (z <= m.hinge) return m.hw;
  return Math.max(1, Math.round(lerp(m.hw, m.hwS, (z - m.hinge) / (m.hl - 1 - m.hinge))));
}
const headTop = (m, z) => -m.R0 + m.th - (z >= m.hl - 2 ? 1 : 0);

function drawHead(v, { m, cfg, colors }) {
  const { R0, hl, hinge, jh } = m, y0 = -R0, yj = y0 + jh;
  const stripe = cfg.pattern !== 'plain';
  for (let z = -1; z < hl; z++) {
    const w = headW(m, z), ytop = headTop(m, z), ybot = z < hinge ? y0 : yj;
    for (let y = ybot; y < ytop; y++) {
      for (let x = -w; x < w; x++) {
        const edge = x === -w || x === w - 1;
        if (edge && (y === ytop - 1 || (y === y0 && z < hinge) || z === hl - 1 || z === -1)) continue;   // arestas arredondadas
        let c = colors.scales;
        if (y === y0) c = colors.belly;
        else if (y === yj && z > hinge && z < hl - 1) c = colors.inside;                                              // linha da boca
        else if (stripe && y === ytop - 1 && x >= -1 && x <= 0 && z >= 1 && z <= 4) c = colors.mark;
        v.set(x, y, z, c);
      }
    }
  }
  // olhos em pixel art: na cabeça redonda ficam na frente (2×2 por olho: íris fora, pupila dentro); na triangular, nas laterais
  if (!m.tri) {
    const wf = headW(m, hl - 1), ye = headTop(m, hl - 1) - 4;
    for (let dy = 0; dy < 2; dy++) for (const [x, iris] of [[-wf + 1, true], [-wf + 2, false], [wf - 2, true], [wf - 3, false]]) v.set(x, ye + dy, hl - 1, iris ? colors.eyes : colors.dark);
  } else {
    const ze = hinge + 1, ye = headTop(m, ze) - 3;
    for (let dz = 0; dz < 2; dz++) {
      const w = headW(m, ze + dz);
      for (let dy = 0; dy < 2; dy++) for (const x of [-w, w - 1]) v.set(x, ye + dy, ze + dz, dz ? colors.dark : colors.eyes);
    }
  }
  // narinas
  const zn = hl - 3, wn = headW(m, zn), xn = wn >= 3 ? [-2, 1] : [-1, 0];
  for (const x of xn) v.set(x, headTop(m, zn) - 1, zn, colors.dark);
  if (cfg.fangs) for (let dz = 0; dz < (m.R0 >= 5 ? 2 : 1); dz++) for (const x of [-headW(m, hl - 3 - dz), headW(m, hl - 3 - dz) - 1]) for (let y = yj - m.fl; y < yj; y++) v.set(x, y, hl - 3 - dz, colors.white);
}

function drawJaw(v, { m, colors }) {
  const { jh, hinge, hl } = m;
  for (let z = 0; z <= hl - 2 - hinge; z++) {
    const w = Math.max(1, headW(m, z + hinge) - 1), front = z === hl - 2 - hinge;
    for (let y = -jh; y < 0; y++) for (let x = -w; x < w; x++) {
      if ((x === -w || x === w - 1) && (y === -jh || front)) continue;
      v.set(x, y, z, y === -1 ? colors.inside : colors.belly);
    }
  }
}

function drawTongue(v, { colors }) {
  for (let z = 0; z < 5; z++) for (const x of [-1, 0]) v.set(x, 0, z, colors.tongue);
}
function drawTongueTip(v, { colors }) {
  for (const x of [-1, 0]) v.set(x, 0, 0, colors.tongue);
  for (const x of [-2, 1]) { v.set(x, 0, 1, colors.tongue); }
  for (const x of [-2, 1]) v.set(x, 0, 2, colors.tongue);
}

/** Capelo: placa achatada, larga logo abaixo da cabeça e afinando para baixo. Cada metade gira em torno do eixo z, na
 * lateral do pescoço: aberta, fica no plano do pescoço; dobrada (168°), deita-se por dentro do pescoço. */
function drawHood(v, { m, colors }, side) {                    // side: -1 direita (-X), 1 esquerda
  const len = m.hoodLen;
  for (let z = 1; z <= len; z++) {
    const t = (z - 1) / (len - 1);
    const w = Math.max(1, Math.round(m.hoodW * (1 - 0.85 * t ** 1.6)) - (z === 1 ? 1 : 0));
    for (let x = 0; x < w; x++) {
      const xx = side > 0 ? x : -1 - x, rim = x === w - 1 && w > 2;
      const spot = x >= m.hh && x <= m.hh + 1 && z >= 3 && z <= 4;               // o "óculo" nas costas do capelo
      v.set(xx, -1, -z, spot ? colors.mark : rim ? colors.scales : colors.belly);
      v.set(xx, 0, -z, colors.scales);
    }
  }
}

function drawRattle(v, { m, colors, i, last }) {
  // cada osso do chocalho: um gomo de 3 voxels e um pescoço de 1 (o último não tem pescoço)
  const rw = Math.max(2, Math.round(m.R0 * 0.7)), y0 = -m.R0, h = 2 * rw;
  for (let z = -1; z >= (last ? -3 : -4); z--) {
    const bead = z >= -3, w = bead ? rw : rw - 1, top = y0 + (bead ? h : h - 1);
    for (let y = y0; y < top; y++) for (let x = -w; x < w; x++) {
      if ((x === -w || x === w - 1) && (y === y0 || y === top - 1) && (z === -1 || z === -3)) continue;   // gomo arredondado
      v.set(x, y, z, i ? colors.rattle2 : colors.rattle);
    }
  }
}

// ======================================================================================
// definição
// ======================================================================================
/** Segmentos de uma cadeia: índice (1…N, da base) e quantos ossos da cadeia há depois dele. */
const chainIndex = (mesh, segs, chain) => {
  const mm = /^([A-Za-z]+)(\d+)$/.exec(segs[segs.length - 2] || '');
  if (!mm || mm[1] !== chain) return null;
  let after = 0;
  for (let b = mesh.parent; b; ) { const next = b.children.find((o) => o.name.startsWith(chain) && /^\d+$/.test(o.name.slice(chain.length))); if (!next) break; b = next; after++; }
  return { i: +mm[2], after };
};
const chainBand = (chain, lo, hi) => (mesh, path, segs) => { const c = chainIndex(mesh, segs, chain); return !!c && c.i >= lo && c.i <= hi; };
// Faixas do corpo. As vizinhas se tocam sempre; o pescoço (os 8 ossos junto da cabeça) se dobra sobre si e sobre a
// cabeça em guarda, e ossos separados por poucos outros se encostam por dentro de uma curva fechada. Por isso o miolo
// (Corpo e 3 ossos de cada lado) é um grupo só, e só se medem faixas separadas por outra no meio.
const isCore = (c) => c.i <= 3;                          // o miolo: Corpo e os 3 primeiros de cada lado
const isNeck = (c) => c.after <= 7 && c.i >= 6;
const BODY_GROUPS = {
  cauda1: (mesh, path, segs) => { const c = chainIndex(mesh, segs, 'Cauda'); return !!c && c.i >= 4 && c.i <= 9; },
  cauda2: (mesh, path, segs) => { const c = chainIndex(mesh, segs, 'Cauda'); return !!c && c.i >= 10 && c.i <= 15; },
  cauda3: chainBand('Cauda', 16, 99),
  corpo: (mesh, path, segs) => { const t = chainIndex(mesh, segs, 'Cauda') || chainIndex(mesh, segs, 'Frente'); return segs[segs.length - 2] === 'Corpo' || (!!t && isCore(t)); },
  frente: (mesh, path, segs) => { const c = chainIndex(mesh, segs, 'Frente'); return !!c && !isNeck(c) && !isCore(c); },
  pescoco: (mesh, path, segs) => { const c = chainIndex(mesh, segs, 'Frente'); return !!c && isNeck(c); },
};
const order = ['cauda3', 'cauda2', 'cauda1', 'corpo', 'frente', 'pescoco', 'cabeca'];
// (o miolo contra o pescoço não se mede: o avanço dos segmentos de baixo roça na base do pescoço quando ele se ergue)
const bandPairs = order.flatMap((a, i) => order.slice(i + 2).map((b) => [a, b])).filter(([a, b]) => !(a === 'corpo' && b === 'pescoco'));

/** @type {import('guigo-voxel-rig').RigDefinition} */
export const SERPENT = {
  id: 'serpent', name: 'Serpente',
  fields: FIELDS,
  groups: { body: 'Corpo', head: 'Cabeça', tail: 'Cauda' },
  palettes: {
    scales: ['8A9A4A', '55803C', 'B08A3E', '9A8A5A', 'B49A68', '2F8F9D', 'D6342B', '5A4A8C', '3A3A44', 'C9C2A8'],
    belly: ['E3D9A8', 'EBDCA8', 'F2D04A', 'BFE6E0', 'D8D3A0', 'F4F1E6'],
    fin: ['C8553D', 'E56B5B', '8C5A3A', '35B6B0', 'E0B040'],
    eyes: ['F2C230', 'F0E070', 'D8384C', '4E8F4F', 'F4F1E6'],
    tongue: ['D8384C', 'F2829A', '7A3A8C'],
  },
  measure: (cfg) => { const m = measure(cfg); m.tfLen = cfg.tailFin ? m.L * 2 + 1 : 0; return m; },
  colors: ({ colors }) => ({
    dark: '1E1A1C', white: 'F4F1E6', inside: darken(colors.tongue, 0.55),
    rattle: mix(colors.belly, colors.scales, 0.3), rattle2: darken(mix(colors.belly, colors.scales, 0.3), 0.8),
  }),

  bones: [
    { name: 'Corpo', pivot: ({ m }) => [0, m.R0, 0], rotation: ({ m }) => restRot(m)[m.T], draw: drawRoot },
    {
      chain: 'Cauda', parent: 'Corpo', count: ({ m }) => m.T,
      pivot: ({ m }) => [SEAM, SEAM, -SEAM], step: ({ m, i }) => [sg(i), sy(i), -m.L + sg(i)], rotation: ({ m, i }) => restRot(m)[m.T - 1 - i], draw: drawTail,
    },
    {
      chain: 'Frente', parent: 'Corpo', count: ({ m }) => m.F,
      pivot: ({ m }) => [SEAM, SEAM, m.L + SEAM], step: ({ m, i }) => [sg(i), sy(i), m.L + sg(i)], rotation: ({ m, i }) => restRot(m)[m.T + 1 + i], draw: drawFront,
    },
    // a cabeça se desencontra 2×SEAM: o avanço do penúltimo segmento chega até ela, e 1×SEAM coincidiria com ele
    { name: 'Cabeca', parent: 'Frente:last', pivot: ({ m }) => [2 * SEAM, 2 * SEAM, m.L + 2 * SEAM], rotation: ({ m }) => restRot(m)[m.T + m.F + 1], draw: drawHead },
    { name: 'Mandibula', parent: 'Cabeca', pivot: ({ m }) => [0, m.jh - m.R0, m.hinge], draw: drawJaw },
    { name: 'Lingua', parent: 'Cabeca', pivot: ({ m }) => [SEAM, jawTop(m) - 1 + SEAM, m.hl - 3 + SEAM], draw: drawTongue },
    { name: 'PontaLingua', parent: 'Lingua', pivot: [0, 0, 5], draw: drawTongueTip },
    { name: 'CapeloD', parent: 'Frente:last', when: ({ cfg }) => cfg.hood, pivot: ({ m }) => [-m.hh - SEAM, -Math.max(1, Math.round(m.rn) - 1) + SEAM, m.L - 3 - SEAM], rotation: () => [0, 0, -HOOD_REST_ANGLE], draw: (v, c) => drawHood(v, c, -1) },
    { name: 'CapeloE', parent: 'Frente:last', when: ({ cfg }) => cfg.hood, pivot: ({ m }) => [m.hh + SEAM, -Math.max(1, Math.round(m.rn) - 1) + SEAM, m.L - 3 - SEAM], rotation: () => [0, 0, HOOD_REST_ANGLE], draw: (v, c) => drawHood(v, c, 1) },
    {
      chain: 'Chocalho', parent: 'Cauda:last', when: ({ cfg }) => cfg.rattle, count: 2,
      pivot: ({ m }) => [SEAM, SEAM, -m.L - SEAM], step: ({ i }) => [sg(i), sg(i), -4 + sg(i)], draw: drawRattle,
    },
  ],

  sockets: ({ m, cfg }) => [
    { name: 'boca', type: 'mouth', bone: 'Cabeca', position: [0, jawTop(m), m.hl - 2] },
    { name: 'cauda', type: 'tail', bone: cfg.rattle ? 'Chocalho:last' : 'Cauda:last', position: [0, cfg.rattle ? -m.R0 + 2 : -m.R0 + m.tipR, cfg.rattle ? -4 : -m.L] },
  ],
  collision: {
    groups: { ...BODY_GROUPS, cabeca: ['Cabeca'] },
    pairs: bandPairs,
    weapons: ['cabeca', 'corpo'],
  },
  clips: [{ name: 'base', create: withWeapons(serpentClips) }],
};
function jawTop(m) { return m.jh - m.R0; }

// ======================================================================================
// clipes
// ======================================================================================
/** Curva suave (Catmull-Rom) por valores igualmente espaçados em x ∈ [0, 1]. */
function curve(vals, x) {
  const n = vals.length - 1, f = clamp(x, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), t = f - i;
  const p0 = vals[Math.max(0, i - 1)], p1 = vals[i], p2 = vals[i + 1], p3 = vals[Math.min(n, i + 2)];
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}
const EASE = { linear: (u) => u, in: (u) => u * u, out: (u) => 1 - (1 - u) * (1 - u), inOut: (u) => u * u * (3 - 2 * u) };

// ----- formas -----
const GUARD = [0, 40, 78, 90, 88, 82, 22];                               // S do pescoço em guarda (graus de elevação)
const PULL = [0, 55, 100, 118, 108, 60, -22];                             // recolhido para o bote
const STRIKE = [0, 30, 44, 34, 10, -4, -12];                              // esticado para a frente
const HOOD_FOLD = 168;                                                    // capelo dobrado (graus); 0 = aberto e plano
const HOOD_REST = 0.97;                                                   // abertura (0 a 1) do capelo no repouso e no Idle
const HOOD_REST_ANGLE = HOOD_FOLD * (1 - HOOD_REST);

/**
 * Formas do corpo, só a partir das medidas: servem ao repouso do rig e aos clipes (que partem da mesma pose).
 * Uma pose é { yaw, elev, jaw, hood, … }: yaw e elev têm um ângulo por osso, da ponta da cauda à cabeça.
 */
const shapeCache = new WeakMap();
function shapeOf(m) {
  if (shapeCache.has(m)) return shapeCache.get(m);
  const L = m.L, T = m.T, F = m.F, n = T + F + 2, iR = T, iH = n - 1;
  const Rn = clamp(Math.round(n * 0.38), 6, F + 1);               // ossos erguidos (com a cabeça)
  const G = n - Rn;                                                // ossos deitados no chão (índices 0 a G-1)
  const raised = (q) => q >= G;
  const along = (q) => (q - G) / (Rn - 1);                         // 0 na base do erguido, 1 na cabeça
  const sHead = (q) => iH - q;                                     // segmentos até a cabeça
  const parentOf = (q) => (q < iR ? q + 1 : q > iR ? q - 1 : -1);
  const blank = () => ({
    yaw: new Array(n).fill(0), elev: new Array(n).fill(0),
    jaw: 0, hood: 0, tp: 0, ty: 0, tp2: 0, ty2: 0, rattle: 0, x: 0, y: 0, z: 0,
  });
  /** Perfil de elevação do trecho erguido por valores igualmente espaçados da base à cabeça. */
  const raise = (P, vals, scale = 1) => { for (let q = 0; q < n; q++) if (raised(q)) P.elev[q] += scale * curve(vals, along(q)); return P; };
  /** Ondulação lateral do trecho erguido (rad de fase por segmento). */
  const sway = (P, amp, phase, wavelength = 1.4) => { for (let q = 0; q < n; q++) if (raised(q)) P.yaw[q] += amp * (0.25 + 0.75 * along(q)) * Math.sin(phase - TAU * wavelength * along(q) * 0.5); return P; };

  // Limite de cada junta (graus, por eixo): o avanço de um segmento dentro do vizinho só fecha a curva até esse ângulo.
  const limAngle = Math.min(50, Math.asin(Math.min(1, m.ext / m.R0)) * 180 / Math.PI), lim = 0.62 * limAngle;
  const limit = (P) => {
    const out = { ...P, yaw: [...P.yaw], elev: [...P.elev] };
    for (const arr of [out.yaw, out.elev]) {
      for (let q = iR + 1; q < iH; q++) arr[q] = clamp(arr[q], arr[q - 1] - lim, arr[q - 1] + lim);
      for (let q = iR - 1; q >= 0; q--) arr[q] = clamp(arr[q], arr[q + 1] - lim, arr[q + 1] + lim);
      arr[iH] = clamp(arr[iH], arr[iH - 1] - 60, arr[iH - 1] + 60);
    }
    return out;
  };

  // O corpo no chão faz um S suave: o rumo de cada osso oscila ao longo do corpo e se apaga na base do trecho erguido.
  const lam = Math.max(8, G * 0.85), sAmp = Math.min(38, 0.7 * lim * lam / TAU);
  const ground = (P, k = 1, u = 0) => {
    for (let q = 0; q < G; q++) {
      const s = G - q;
      P.yaw[q] += k * sAmp * sstep(0.4, 4, s) * (1 + 0.05 * Math.sin(TAU * u)) * Math.sin(TAU * s / lam + 0.9 + 0.3 * Math.sin(TAU * u));
    }
    return P;
  };
  /** Guarda: frente erguida em S, balanço leve; é também o repouso (u = 0). */
  const guard = (u = 0, sw = 1) => {
    const P = raise(blank(), GUARD, 1 + 0.025 * Math.sin(TAU * u));
    sway(P, 20 * sw, TAU * u);
    ground(P, 1, u);
    P.hood = HOOD_REST + 0.04 * Math.sin(TAU * u);
    return P;
  };
  const rest = limit(guard(0));
  /** Rotação de repouso de cada osso do espinhaço (graus Euler XYZ): a diferença para o pai; a raiz é absoluta. */
  const restRot = rest.yaw.map((_, q) => { const a = parentOf(q); return a < 0 ? [-rest.elev[q], rest.yaw[q], 0] : [-(rest.elev[q] - rest.elev[a]), rest.yaw[q] - rest.yaw[a], 0]; });

  /** Altura (voxels) do ponto mais baixo da frente do corpo e da cabeça, só pela elevação dos ossos (vista de lado). */
  const lowest = (P) => {
    let py = m.R0 + P.y, low = Infinity;
    for (let q = iR; q < iH; q++) {
      const e = rad(P.elev[q]);
      for (const z of [0, L + m.ext]) low = Math.min(low, py + z * Math.sin(e) - m.R0 * Math.cos(e));
      py += L * Math.sin(e);
    }
    const e = rad(P.elev[iH]), ej = e - rad(P.jaw), jy = py + m.hinge * Math.sin(e) + (m.jh - m.R0) * Math.cos(e);
    for (const z of [-1, m.hl]) low = Math.min(low, py + z * Math.sin(e) - m.R0 * Math.cos(e));
    for (const z of [0, m.hl - 1 - m.hinge]) low = Math.min(low, jy + z * Math.sin(ej) - m.jh * Math.cos(ej));
    return low;
  };
  const out = { T, F, n, iR, iH, Rn, G, raised, along, sHead, parentOf, blank, raise, sway, limit, lowest, ground, guard, lim, restRot };
  shapeCache.set(m, out);
  return out;
}
const restRot = (m) => shapeOf(m).restRot;

/** @param {import('guigo-voxel-rig').RigClipContext} ctx */
function serpentClips({ clip, chains, has, m, cfg, weapons }) {
  const L = m.L, F = m.F;
  const { n, iR, iH, Rn, raised, along, sHead, parentOf, blank, raise, sway, limit, lowest, ground, guard, lim, restRot: rr } = shapeOf(m);
  const spine = [...chains.Cauda].reverse().concat('Corpo', chains.Frente, 'Cabeca');   // da ponta à cabeça
  const hood = has('CapeloD'), rattle = has('Chocalho1');

  const qKey = new Quaternion(), eul = new Euler();
  const restInv = rr.map((r) => new Quaternion().setFromEuler(new Euler(rad(r[0]), rad(r[1]), 0)).invert());
  const toKey = (t, P0) => {
    const P = limit(P0), p = {};
    const low = lowest(P); if (low < 0) P.y -= low;           // a cabeça nunca entra no chão: o corpo todo sobe o que faltar
    for (let q = 0; q < n; q++) {
      const a = parentOf(q);
      const v = a < 0 ? [-P.elev[q], P.yaw[q]] : [-(P.elev[q] - P.elev[a]), P.yaw[q] - P.yaw[a]];
      // o construtor de clipes compõe a chave com o repouso (repouso × chave): a chave é o que falta para chegar na pose
      qKey.setFromEuler(eul.set(rad(v[0]), rad(v[1]), 0)).premultiply(restInv[q]);
      eul.setFromQuaternion(qKey, 'XYZ');
      p[spine[q]] = [eul.x * 180 / Math.PI, eul.y * 180 / Math.PI, eul.z * 180 / Math.PI];
    }
    p.Mandibula = [P.jaw, 0, 0];
    p.Lingua = [P.tp, P.ty, 0]; p.PontaLingua = [P.tp2, P.ty2, 0];
    if (hood) { const d = HOOD_REST_ANGLE - HOOD_FOLD * (1 - P.hood); p.CapeloD = [0, 0, d]; p.CapeloE = [0, 0, -d]; }
    if (rattle) { p.Chocalho1 = [0, P.rattle, 0]; p.Chocalho2 = [0, -1.3 * P.rattle, 0]; }
    return { t, x: P.x * VOXEL, y: P.y * VOXEL, z: P.z * VOXEL, p };
  };
  const sample = (dur, rate, f, loop) => {
    const frames = Math.round(dur * rate);
    return Array.from({ length: frames + 1 }, (_, k) => toKey(k / frames * dur, f(loop ? (k % frames) / frames : k / frames, k / frames * dur)));
  };
  /** Pose entre chaves { t, P, ease } (a suavização vale para o trecho que chega à chave). */
  const between = (keys, t) => {
    if (t <= keys[0].t) return keys[0].P;
    for (let i = 1; i < keys.length; i++) {
      if (t > keys[i].t) continue;
      const a = keys[i - 1], b = keys[i], u = EASE[b.ease || 'inOut']((t - a.t) / (b.t - a.t)), P = blank();
      for (const k of Object.keys(P)) P[k] = Array.isArray(P[k]) ? P[k].map((_, j) => lerp(a.P[k][j], b.P[k][j], u)) : lerp(a.P[k], b.P[k], u);
      return P;
    }
    return keys[keys.length - 1].P;
  };
  /** Pulso 0→1→0 em [a, b]. */
  const bump = (x, a, b) => (x > a && x < b ? Math.sin(Math.PI * (x - a) / (b - a)) ** 2 : 0);
  /** Língua que dá duas lambidas por volta (fase u em [0, 1)). */
  const flick = (P, u, spots) => {
    let e = 0; for (const [a, b] of spots) e = Math.max(e, bump(u, a, b));
    P.ty = 22 * e * Math.sin(TAU * 7 * u); P.tp = 10 * e; P.ty2 = 0.8 * P.ty; P.tp2 = -6 * e * Math.sin(TAU * 7 * u + 1);
    P.jaw += 3 * e;
  };

  // ----- Idle: parte da frente erguida, balanço leve, língua -----
  const idleD = 3;
  const Idle = clip('Idle', idleD, sample(idleD, 20, (u) => {
    const P = guard(u);
    flick(P, u, [[0.18, 0.32], [0.62, 0.7]]);
    if (rattle) P.rattle = 16 * bump(u, 0.45, 0.85) * Math.sin(TAU * 11 * u);
    P.jaw += 1.5 * Math.sin(TAU * u - 0.6) + 1.5;
    return P;
  }, true));

  // ----- Walk / Run: onda lateral que percorre o corpo, da cabeça para a cauda -----
  const wave = (u, { amp, waves, head, lift }) => {
    const P = raise(blank(), [lift * 0.2, lift * 0.7, lift, lift * 0.8, lift * 0.1].map((x) => x));
    const lam = Math.min(waves, n * 0.9);
    for (let q = 0; q < n; q++) {
      const s = sHead(q), env = 0.4 + 0.6 * sstep(0, 6, s);
      P.yaw[q] = amp * env * Math.sin(TAU * u - TAU * s / lam);
      if (q === iH) P.yaw[q] = P.yaw[q - 1] * 0.5 + head * Math.sin(TAU * u - 0.8);
    }
    return P;
  };
  const walkD = 1.6, runD = 0.8;
  const Walk = clip('Walk', walkD, sample(walkD, 24, (u) => {
    const P = wave(u, { amp: 32, waves: 16, head: 6, lift: 18 });
    flick(P, u, [[0.55, 0.75]]);
    if (rattle) P.rattle = 5 * Math.sin(TAU * 8 * u);
    return P;
  }, true));
  Walk.userData.speed = 16 * L * VOXEL / walkD;
  const Run = clip('Run', runD, sample(runD, 30, (u) => {
    const P = wave(u, { amp: 40, waves: 13, head: 8, lift: 28 });
    P.jaw += 6;
    for (let q = 0; q < n; q++) if (q < iR) P.elev[q] = 0;
    if (rattle) P.rattle = 9 * Math.sin(TAU * 8 * u);
    return P;
  }, true));
  Run.userData.speed = 13 * L * VOXEL / runD;

  // ----- Attack: recolhe em S, balança, dá o bote, morde e volta -----
  const atkD = 1.7, impact = 0.8;
  const pullPose = () => {
    const P = raise(blank(), PULL);
    sway(P, 28, 0.6, 1.2); ground(P, 1.15, 0.1);
    P.hood = 0.97; P.jaw = 14; P.z = -L * 1.8;
    return P;
  };
  const strikePose = () => {
    const P = raise(blank(), STRIKE); ground(P, 0.45, 0);
    P.hood = 1; P.jaw = 52; P.z = L * 1.2; P.tp = 6;
    for (let q = 0; q < n; q++) if (raised(q)) P.yaw[q] = 0;
    return P;
  };
  const biteP = strikePose(); biteP.jaw = 3; biteP.z = L * 1.2;
  const g0 = guard(0);
  const atkKeys = [
    { t: 0, P: g0 },
    { t: 0.5, P: pullPose(), ease: 'inOut' },                                        // antecipação: recolhe em S
    { t: 0.66, P: (() => { const P = pullPose(); sway(P, 4, 1.4, 1.2); P.jaw = 20; return P; })(), ease: 'linear' },   // treme, abre
    { t: impact, P: strikePose(), ease: 'in' },                                      // o bote acelera até o contato
    { t: impact + 0.1, P: biteP, ease: 'out' },                                      // a mandíbula fecha
    { t: impact + 0.22, P: (() => { const P = strikePose(); P.jaw = 6; P.yaw = P.yaw.map((y, q) => (raised(q) ? 8 * along(q) : y)); return P; })(), ease: 'inOut' },
    { t: atkD, P: g0, ease: 'out' },
  ];
  const Attack = clip('Attack', atkD, sample(atkD, 30, (u, t) => {
    const P = between(atkKeys, t);
    if (t > 0.1 && t < 0.5) flick(P, (t - 0.1) / 0.4 * 0.5, [[0, 0.3]]);
    if (rattle) P.rattle = 18 * sstep(0.2, 0.5, t) * (1 - sstep(impact, impact + 0.1, t)) * Math.sin(TAU * 10 * t);
    return P;
  }, false), false);
  Attack.userData.impact = impact;

  // ----- Attack com arma na boca: recolhe virada para o lado da lâmina e o bote vira um corte em arco -----
  const Slash = () => {
    const turned = (P, yaw, headYaw) => { for (let q = 0; q < n; q++) if (raised(q)) P.yaw[q] = yaw * along(q) ** 1.3 + (q === iH ? headYaw : 0); P.jaw = 0; P.tp = 0; return P; };
    const wind = (k) => turned(pullPose(), -46 * k, -26 * k), hit = (yaw, headYaw) => turned(strikePose(), yaw, headYaw);
    const keys = [
      { t: 0, P: g0 }, { t: 0.45, P: wind(1), ease: 'inOut' }, { t: 0.6, P: wind(1.08), ease: 'linear' },
      { t: 0.75, P: hit(24, 30), ease: 'in' }, { t: 0.83, P: hit(27, 33), ease: 'linear' }, { t: 0.98, P: hit(46, 48), ease: 'out' },
      { t: atkD, P: g0, ease: 'inOut' },
    ];
    const c = clip('Attack', atkD, sample(atkD, 60, (u, t) => between(keys, t), false), false);
    c.userData.impact = 0.75;
    return c;
  };

  // ----- TailAttack (só com arma na cauda): a cauda recua para a direita, sai do chão e varre por trás até a frente -----
  const TailLash = () => {
    const dur = 1.5, hit = 0.78, T = iR;
    /** Cauda erguida `up` graus, com o rumo aberto em `turn` graus da raiz à ponta (positivo = para a direita da serpente). */
    const lash = (turn, up, body = 0) => {
      const P = guard(0), k = (q) => (iR - q) / T;
      for (let q = 0; q < iR; q++) { P.yaw[q] = turn * sstep(0.2, 0.85, k(q)) + body; P.elev[q] = -up * bump(k(q), 0, 0.36); }   // sobe junto do corpo, nivela e só então dobra
      P.yaw[iR] += body;
      return P;
    };
    const keys = [
      { t: 0, P: g0 }, { t: 0.45, P: lash(48, 26, -8), ease: 'inOut' }, { t: 0.56, P: lash(52, 28, -9), ease: 'linear' },
      { t: hit, P: lash(-145, 30, 14), ease: 'in' }, { t: hit + 0.08, P: lash(-150, 30, 14), ease: 'linear' }, { t: hit + 0.22, P: lash(-172, 30, 12), ease: 'out' }, { t: hit + 0.46, P: lash(-50, 28, 4), ease: 'inOut' },
      { t: dur, P: g0, ease: 'inOut' },
    ];
    const c = clip('TailAttack', dur, sample(dur, 60, (u, t) => between(keys, t), false), false);
    c.userData.impact = hit;
    return c;
  };

  // ----- Coil: enrola e fica em guarda (em laço) -----
  const Rc = clamp(Math.round(n * 0.31), 6, Math.min(Rn, F + 1));
  const coil = (() => {
    const qr = n - Rc, psi = new Array(n).fill(0), pitch = 2 * m.R0 + 1.4, b = pitch / TAU;
    const rho0 = Math.max(1.4 * m.R0 + 1.5, 4.5, L / rad(0.85 * lim));
    let theta = 0;
    for (let q = qr - 1; q >= 0; q--) { const d = L / (rho0 + b * theta); theta += d; psi[q] = theta * 180 / Math.PI; }
    for (let q = qr; q < n; q++) psi[q] = 0;
    // posição de cada pivô (x, z) com o Corpo na origem
    const P = new Array(n).fill(null).map(() => [0, 0]);
    const dir = (a) => [Math.sin(rad(a)), Math.cos(rad(a))];
    for (let q = iR + 1; q < n; q++) { const d = dir(psi[q - 1]); P[q] = [P[q - 1][0] + L * d[0], P[q - 1][1] + L * d[1]]; }
    for (let q = iR - 1; q >= 0; q--) {
      if (q === iR - 1) P[q] = [0, 0];
      else { const d = dir(psi[q + 1]); P[q] = [P[q + 1][0] - L * d[0], P[q + 1][1] - L * d[1]]; }
    }
    const pts = P.slice(0, qr + 1);
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    return { qr, psi, root: [P[iR][0] - cx, P[iR][1] - cz] };
  })();
  const coilD = 3;
  const Coil = clip('Coil', coilD, sample(coilD, 20, (u) => {
    const P = blank();
    for (let q = 0; q < n; q++) P.yaw[q] = coil.psi[q];
    raise(P, [0, 44, 82, 90, 80, 50, 8], 1 + 0.03 * Math.sin(TAU * u));
    for (let q = coil.qr; q < n; q++) P.yaw[q] = 10 * (0.2 + 0.8 * (q - coil.qr) / Math.max(1, n - 1 - coil.qr)) * Math.sin(TAU * u - 0.5 * (q - coil.qr));
    P.hood = 0.88 + 0.04 * Math.sin(TAU * u);
    flick(P, u, [[0.2, 0.34], [0.66, 0.74]]);
    P.x = coil.root[0]; P.z = coil.root[1];
    if (rattle) P.rattle = 14 * bump(u, 0.1, 0.9) * Math.sin(TAU * 12 * u);
    return P;
  }, true));

  // ----- Hit: recua, treme e volta -----
  const hitD = 0.7;
  const hitKeys = [
    { t: 0, P: g0 },
    { t: 0.1, P: (() => { const P = raise(blank(), PULL, 0.85); ground(P, 1, 0); P.jaw = 30; P.hood = 0.9; P.z = -L; return P; })(), ease: 'out' },
    { t: hitD, P: g0, ease: 'inOut' },
  ];
  const Hit = clip('Hit', hitD, sample(hitD, 30, (u, t) => {
    const P = between(hitKeys, t), env = (1 - sstep(0.08, hitD, t)) * sstep(0, 0.06, t);
    for (let q = 0; q < n; q++) P.yaw[q] += 18 * env * Math.sin(TAU * 2.2 * t - 0.5 * sHead(q)) * (0.3 + 0.7 * sstep(0, 8, sHead(q)));
    P.ty = 18 * env * Math.sin(TAU * 9 * t);
    return P;
  }, false), false);

  // ----- Death: reage, tomba e fica no chão com a boca aberta -----
  const deathD = 2.2;
  const flat = blank();
  for (let q = 0; q < n; q++) flat.yaw[q] = 22 * Math.sin(-0.55 * sHead(q) + 0.4) * (0.4 + 0.6 * sstep(0, 5, sHead(q)));
  flat.yaw[iH] = flat.yaw[iH - 1]; flat.elev[iH] = 18;   // sem virar a cabeça: de lado ela afundaria no chão
  flat.tp = 14;
  const pull = (() => { const P = raise(blank(), PULL, 1); ground(P, 1.1, 0); P.jaw = 24; P.hood = 0.95; P.z = -L * 0.5; return P; })();
  const deathKeys = [
    { t: 0, P: g0 },
    { t: 0.3, P: pull, ease: 'out' },                                                // um último arranco para trás
  ];
  const Death = clip('Death', deathD, sample(deathD, 30, (u, t) => {
    const P = between(deathKeys, t);
    if (t <= 0.3) return P;
    // cai: a base cede primeiro e o resto vai atrás; bate no chão, quica um pouco e fica
    const turn = EASE.inOut(clamp((t - 0.7) / 1.2, 0, 1)), settle = EASE.out(clamp((t - 0.75) / 0.8, 0, 1));
    for (let q = 0; q < n; q++) {
      const k = raised(q) ? along(q) : 0, fall = EASE.in(clamp((t - 0.3 - 0.12 * k) / 0.45, 0, 1));
      P.elev[q] = lerp(pull.elev[q], flat.elev[q], fall) + 14 * Math.sin(Math.PI * k) * bump(t, 0.8, 1.15);
      P.yaw[q] = lerp(pull.yaw[q], flat.yaw[q], turn);
    }
    P.jaw = lerp(pull.jaw, flat.jaw, settle); P.tp = flat.tp * settle; P.hood = lerp(pull.hood, 0, settle);
    P.z = lerp(pull.z, flat.z, EASE.in(clamp((t - 0.3) / 0.5, 0, 1)));
    if (rattle) P.rattle = 10 * bump(t, 0.9, 1.5) * Math.sin(TAU * 9 * t);
    return P;
  }, false), false);

  return { Idle, Walk, Run, Attack: weapons.boca ? Slash() : Attack, ...(weapons.cauda ? { TailAttack: TailLash() } : {}), Coil, Hit, Death };
}

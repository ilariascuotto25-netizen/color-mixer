/**
 * The starter palette: white, burnt umber and a warm + cool version of each primary
 * (a "split-primary" palette). Each paint gets a hand-shaped reflectance curve
 * that captures which way it leans, plus a tinting strength (how hard it
 * pushes a mix compared with the others).
 */
import { WAVELENGTHS, BANDS, toKS, fromKS, reflectanceToXYZ, xyzToRgb, xyzToLab, rgbToHex } from './spectral.js';

const rise = (l, at, width) => 1 / (1 + Math.exp(-(l - at) / width));
const bump = (l, at, width) => Math.exp(-0.5 * ((l - at) / width) ** 2);

// Order = palette layout: neutrals, then each primary as a warm | cool pair.
const DEFINITIONS = [
  {
    id: 'white', name: 'Titanium White', short: 'White', code: 'PW6', temp: 'neutral', strength: 1,
    note: 'Opaque and bright. Lightens every colour, and cools it a little.',
    curve: (l) => 0.93 - 0.1 * bump(l, 380, 18),
  },
  {
    id: 'umber', name: 'Burnt Umber', short: 'Earth brown', code: 'PBr7', temp: 'earth', strength: 1,
    note: 'A cool, dark brown. Dulls bright colors gently and, with Ultramarine, makes a lovely near-black.',
    curve: (l) => 0.028 + 0.075 * rise(l, 615, 40) + 0.015 * rise(l, 540, 30),
  },
  {
    id: 'cadyellow', name: 'Cadmium Yellow Medium', short: 'Warm yellow', code: 'PY35', temp: 'warm', strength: 0.8,
    note: 'Leans orange. Gives bright oranges with a warm red.',
    curve: (l) => 0.04 + 0.88 * rise(l, 534, 10),
  },
  {
    id: 'cadyellowlight', name: 'Cadmium Yellow Light', short: 'Cool yellow', code: 'PY35', temp: 'cool', strength: 0.8,
    note: 'Leans slightly green. Gives clean, fresh greens with a cool blue.',
    curve: (l) => 0.05 + 0.86 * rise(l, 505, 10),
  },
  {
    id: 'cadred', name: 'Cadmium Red Medium', short: 'Warm red', code: 'PR108', temp: 'warm', strength: 1,
    note: 'A true, warm red that leans a little orange. Great for oranges and warm skin tones.',
    curve: (l) => 0.04 + 0.8 * rise(l, 603, 10),
  },
  {
    id: 'magenta', name: 'Quinacridone Magenta', short: 'Cool red', code: 'PR122', temp: 'cool', strength: 1.1,
    note: 'Leans violet. Gives clean purples and bright pinks with blues and white.',
    curve: (l) => 0.03 + 0.6 * rise(l, 612, 16) + 0.36 * bump(l, 420, 36),
  },
  {
    id: 'ultramarine', name: 'Ultramarine Blue', short: 'Warm blue', code: 'PB29', temp: 'warm', strength: 0.6,
    note: 'Leans violet. Gives clean purples with a cool red.',
    curve: (l) => 0.035 + 0.5 * bump(l, 448, 32) + 0.1 * rise(l, 690, 14),
  },
  {
    id: 'phthalo', name: 'Phthalo Blue', short: 'Cool blue', code: 'PB15:3', temp: 'cool', strength: 1.25,
    note: 'Leans green and is VERY strong. Add it in tiny amounts.',
    curve: (l) => 0.015 + 0.26 * bump(l, 462, 30) + 0.2 * bump(l, 510, 26),
  },
];

export const PAINTS = DEFINITIONS.map((p) => {
  const R = new Float64Array(BANDS);
  const KS = new Float64Array(BANDS);
  WAVELENGTHS.forEach((l, i) => {
    R[i] = p.curve(l);
    KS[i] = toKS(R[i]);
  });
  const xyz = reflectanceToXYZ(R);
  const rgb = xyzToRgb(xyz);
  return { ...p, R, KS, xyz, lab: xyzToLab(xyz), rgb, hex: rgbToHex(rgb) };
});

export const PAINT_BY_ID = Object.fromEntries(PAINTS.map((p) => [p.id, p]));

/**
 * Colour Index pigment codes: P + color family + number, e.g. PBr7 = Pigment Brown 7.
 * The same code means the same pigment, whatever the brand.
 */
export const PIGMENT_FAMILIES = {
  W: 'White', Bk: 'Black', Br: 'Brown', Y: 'Yellow', O: 'Orange', R: 'Red', V: 'Violet', B: 'Blue', G: 'Green',
};
export function pigmentName(code) {
  const m = /^P(Bk|Br|W|Y|O|R|V|B|G)(.+)$/.exec(code);
  return m ? `Pigment ${PIGMENT_FAMILIES[m[1]]} ${m[2]}` : code;
}

/**
 * Mix paints. `parts` is a list of [paint, amount] pairs or an object
 * of { paintId: amount }. Returns hex, rgb, lab and the reflectance curve.
 */
export function mix(parts) {
  const entries = Array.isArray(parts)
    ? parts
    : Object.entries(parts).map(([id, n]) => [PAINT_BY_ID[id], n]);
  const used = entries.filter(([, n]) => n > 0);
  if (!used.length) return null;

  const R = new Float64Array(BANDS);
  let total = 0;
  for (const [p, n] of used) total += n * p.strength;
  for (let i = 0; i < BANDS; i++) {
    let k = 0;
    for (const [p, n] of used) k += (n * p.strength * p.KS[i]);
    R[i] = fromKS(k / total);
  }
  const xyz = reflectanceToXYZ(R);
  const rgb = xyzToRgb(xyz);
  return { R, xyz, rgb, lab: xyzToLab(xyz), hex: rgbToHex(rgb) };
}

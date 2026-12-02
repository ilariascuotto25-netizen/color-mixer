/**
 * The starter palette: black, white and a warm + cool version of each primary
 * (a "split-primary" palette). Each paint gets a hand-shaped reflectance curve
 * that captures which way it leans, plus a tinting strength (how hard it
 * pushes a mix compared with the others).
 */
import { WAVELENGTHS, BANDS, toKS, fromKS, reflectanceToXYZ, xyzToRgb, xyzToLab, rgbToHex } from './spectral.js';

const rise = (l, at, width) => 1 / (1 + Math.exp(-(l - at) / width));
const bump = (l, at, width) => Math.exp(-0.5 * ((l - at) / width) ** 2);

const DEFINITIONS = [
  {
    id: 'white', name: 'Titanium White', short: 'White', code: 'PW6', temp: 'neutral', strength: 1,
    note: 'Opaque and bright. Lightens every colour, and cools it a little.',
    curve: (l) => 0.93 - 0.1 * bump(l, 380, 18),
  },
  {
    id: 'black', name: 'Ivory Black', short: 'Black', code: 'PBk9', temp: 'neutral', strength: 0.9,
    note: 'Strong. Darkens fast and can turn yellows olive green.',
    curve: (l) => 0.014 + 0.004 * (l - 380) / 350,
  },
  {
    id: 'lemon', name: 'Lemon Yellow', short: 'Cool yellow', code: 'PY3', temp: 'cool', strength: 0.75,
    note: 'Leans green. Gives clean, fresh greens with a cool blue.',
    curve: (l) => 0.05 + 0.85 * rise(l, 497, 11),
  },
  {
    id: 'cadyellow', name: 'Cadmium Yellow Medium', short: 'Warm yellow', code: 'PY35', temp: 'warm', strength: 0.8,
    note: 'Leans orange. Gives bright oranges with a warm red.',
    curve: (l) => 0.04 + 0.88 * rise(l, 534, 10),
  },
  {
    id: 'cadred', name: 'Cadmium Red Light', short: 'Warm red', code: 'PR108', temp: 'warm', strength: 1,
    note: 'Leans orange. Gives vivid oranges and warm skin tones.',
    curve: (l) => 0.045 + 0.83 * rise(l, 594, 11),
  },
  {
    id: 'alizarin', name: 'Alizarin Crimson', short: 'Cool red', code: 'PR83', temp: 'cool', strength: 1.1,
    note: 'Leans violet. Gives rich purples and pinks with blues and white.',
    curve: (l) => 0.025 + 0.62 * rise(l, 618, 14) + 0.09 * bump(l, 420, 28),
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

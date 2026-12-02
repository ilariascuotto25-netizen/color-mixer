/**
 * Recipe finder: searches combinations of up to four paints in whole-number
 * "parts" (easy to measure on a palette), refines the most promising ones,
 * and ranks them by how close they look to the target, slightly preferring
 * simpler recipes.
 */
import {
  BANDS, fromKS, reflectanceToXYZ, xyzToLab, xyzToOklab, deltaE2000,
  hexToRgb, rgbToXyz, xyzToRgb, rgbToHex,
} from './spectral.js';
import { PAINTS } from './paints.js';

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const R = new Float64Array(BANDS);

function xyzOf(idx, amt) {
  let total = 0;
  for (let j = 0; j < idx.length; j++) total += amt[j] * PAINTS[idx[j]].strength;
  for (let i = 0; i < BANDS; i++) {
    let k = 0;
    for (let j = 0; j < idx.length; j++) {
      const p = PAINTS[idx[j]];
      k += amt[j] * p.strength * p.KS[i];
    }
    R[i] = fromKS(k / total);
  }
  return reflectanceToXYZ(R);
}

function combos(n, k, start = 0, acc = [], out = []) {
  if (acc.length === k) { out.push(acc.slice()); return out; }
  for (let i = start; i < n; i++) { acc.push(i); combos(n, k, i + 1, acc, out); acc.pop(); }
  return out;
}

// White and the earth brown are the usual 'helpers' in a 4-paint mix.
const NEUTRALS = PAINTS.map((p, i) => (p.temp === 'neutral' || p.temp === 'earth' ? i : -1)).filter((i) => i >= 0);

// Amount "ladders": coarse steps that still reach pale tints (32:1).
const SEARCH = [
  { sets: combos(PAINTS.length, 1), ladder: [1] },
  { sets: combos(PAINTS.length, 2), ladder: [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 25, 32] },
  { sets: combos(PAINTS.length, 3), ladder: [1, 2, 3, 4, 6, 8, 12, 16, 24] },
  { sets: combos(PAINTS.length, 4).filter((s) => s.some((i) => NEUTRALS.includes(i))), ladder: [1, 2, 4, 8, 16] },
];
const MAX_TOTAL = 64;
const REFINE_TOP = 24;

function scorer(targetOk) {
  return (set, amt) => {
    const [L, a, b] = xyzToOklab(xyzOf(set, amt));
    const d = Math.hypot(L - targetOk[0], a - targetOk[1], b - targetOk[2]) * 100;
    let parts = 0;
    for (const n of amt) parts += n;
    return d + 0.35 * (set.length - 1) + 0.01 * parts;
  };
}

function refine(set, amt, score) {
  let best = { amt: amt.slice(), score: score(set, amt) };
  for (let iter = 0; iter < 60; iter++) {
    let improved = false;
    for (let j = 0; j < set.length; j++) {
      for (const step of [1, -1, Math.ceil(best.amt[j] * 0.25), -Math.ceil(best.amt[j] * 0.2)]) {
        const trial = best.amt.slice();
        trial[j] += step;
        const total = trial.reduce((s, n) => s + n, 0);
        if (trial[j] < 1 || total > MAX_TOTAL) continue;
        const s = score(set, trial);
        if (s < best.score - 1e-6) { best = { amt: trial, score: s }; improved = true; }
      }
    }
    if (!improved) break;
  }
  const g = best.amt.reduce(gcd);
  best.amt = best.amt.map((n) => n / g);
  return best;
}

export function findRecipes(targetHex, count = 3) {
  const targetXyz = rgbToXyz(hexToRgb(targetHex));
  const targetLab = xyzToLab(targetXyz);
  const score = scorer(xyzToOklab(targetXyz));
  const coarse = [];

  for (const { sets, ladder } of SEARCH) {
    const k = sets[0].length;
    const pos = new Array(k);
    const amt = new Array(k);
    for (const set of sets) {
      let best = null;
      pos.fill(0);
      for (;;) {
        for (let j = 0; j < k; j++) amt[j] = ladder[pos[j]];
        let g = amt[0];
        for (let j = 1; j < k; j++) g = gcd(g, amt[j]);
        if (g === 1) {
          const s = score(set, amt);
          if (!best || s < best.score) best = { score: s, set, amt: amt.slice() };
        }
        let j = 0;
        while (j < k && ++pos[j] >= ladder.length) { pos[j] = 0; j++; }
        if (j === k) break;
      }
      coarse.push(best);
    }
  }

  coarse.sort((a, b) => a.score - b.score);
  // Refine the best candidates (searched in OKLab), then rank them with CIEDE2000.
  const refined = coarse.slice(0, REFINE_TOP)
    .map(({ set, amt }) => {
      const r = refine(set, amt, score);
      const dE = deltaE2000(targetLab, xyzToLab(xyzOf(set, r.amt)));
      return { set, amt: r.amt, score: dE + 0.5 * (set.length - 1) };
    })
    .sort((a, b) => a.score - b.score);

  const picked = [];
  for (const r of refined) {
    // Skip a recipe that only adds paints to one already shown without a real gain.
    const redundant = picked.some((p) => p.set.every((i) => r.set.includes(i)) && r.score > p.score - 1);
    if (!redundant) picked.push(r);
    if (picked.length === count) break;
  }

  return picked.map(({ set, amt }) => {
    const xyz = xyzOf(set, amt);
    const deltaE = deltaE2000(targetLab, xyzToLab(xyz));
    const parts = set.map((i, j) => ({ paint: PAINTS[i], amount: amt[j] }))
      .sort((a, b) => b.amount - a.amount);
    return { parts, hex: rgbToHex(xyzToRgb(xyz)), deltaE, quality: quality(deltaE) };
  });
}

export function quality(dE) {
  if (dE < 2.5) return { label: 'Spot on', level: 4 };
  if (dE < 5) return { label: 'Very close', level: 3 };
  if (dE < 10) return { label: 'Close: adjust by eye', level: 2 };
  return { label: 'Outside this palette: nearest mix', level: 1 };
}

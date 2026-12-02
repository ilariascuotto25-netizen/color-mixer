/**
 * Spectral paint mixing.
 *
 * Every paint is described by a reflectance curve: how much light it
 * bounces back at each wavelength from 380 to 730 nm. Mixing uses the
 * single-constant Kubelka–Munk model, which is how pigments actually
 * combine: their absorption adds up, so blue + yellow makes green
 * (not the grey you get by averaging RGB values).
 */

export const WAVELENGTHS = Array.from({ length: 36 }, (_, i) => 380 + i * 10);
export const BANDS = WAVELENGTHS.length;

/* ---------- CIE 1931 2° observer (Wyman, Sloan & Shirley 2013 fit) ---------- */
function lobe(l, mu, s1, s2) {
  const s = l < mu ? s1 : s2;
  const t = (l - mu) / s;
  return Math.exp(-0.5 * t * t);
}

const CMF_X = new Float64Array(BANDS);
const CMF_Y = new Float64Array(BANDS);
const CMF_Z = new Float64Array(BANDS);

WAVELENGTHS.forEach((l, i) => {
  CMF_X[i] = 1.056 * lobe(l, 599.8, 37.9, 31.0) + 0.362 * lobe(l, 442.0, 16.0, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2);
  CMF_Y[i] = 0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1);
  CMF_Z[i] = 1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8);
});

// D65 reference white. A perfect reflector is scaled to land exactly on it.
export const WHITE = [0.95047, 1.0, 1.08883];
const NORM = (() => {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < BANDS; i++) { x += CMF_X[i]; y += CMF_Y[i]; z += CMF_Z[i]; }
  return [WHITE[0] / x, WHITE[1] / y, WHITE[2] / z];
})();

/* ---------- Kubelka–Munk ---------- */
const MIN_R = 1e-4;

/** Reflectance → absorption/scattering ratio. */
export function toKS(r) {
  const R = Math.max(MIN_R, Math.min(1, r));
  return ((1 - R) * (1 - R)) / (2 * R);
}

/** Absorption/scattering ratio → reflectance. */
export function fromKS(k) {
  return 1 + k - Math.sqrt(k * k + 2 * k);
}

/* ---------- Colour space conversions ---------- */
export function reflectanceToXYZ(R) {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < BANDS; i++) {
    x += R[i] * CMF_X[i];
    y += R[i] * CMF_Y[i];
    z += R[i] * CMF_Z[i];
  }
  return [x * NORM[0], y * NORM[1], z * NORM[2]];
}

const gammaEncode = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const gammaDecode = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const clamp01 = (v) => Math.min(1, Math.max(0, v));

export function xyzToRgb([x, y, z]) {
  const r = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const g = -0.969266 * x + 1.8760108 * y + 0.041556 * z;
  const b = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;
  return [r, g, b].map((c) => Math.round(clamp01(gammaEncode(c)) * 255));
}

export function rgbToXyz([r, g, b]) {
  const [R, G, B] = [r, g, b].map((c) => gammaDecode(c / 255));
  return [
    0.4124564 * R + 0.3575761 * G + 0.1804375 * B,
    0.2126729 * R + 0.7151522 * G + 0.072175 * B,
    0.0193339 * R + 0.119192 * G + 0.9503041 * B,
  ];
}

const labF = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);

export function xyzToLab([x, y, z]) {
  const fx = labF(x / WHITE[0]);
  const fy = labF(y / WHITE[1]);
  const fz = labF(z / WHITE[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function hexToRgb(hex) {
  let h = hex.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const rgbToHex = (rgb) => '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase();
export const hexToLab = (hex) => xyzToLab(rgbToXyz(hexToRgb(hex)));
export const isHex = (s) => /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(s).trim());

/** OKLCH, used for describing colours in words. */
export function rgbToOklch(rgb) {
  const [r, g, b] = rgb.map((c) => gammaDecode(c / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, B);
  let H = (Math.atan2(B, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return [L, C, H];
}

/* ---------- CIEDE2000 colour difference ---------- */
const DEG = Math.PI / 180;
export function deltaE2000([L1, a1, b1], [L2, a2, b2]) {
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cb7 = Math.pow((C1 + C2) / 2, 7);
  const G = 0.5 * (1 - Math.sqrt(Cb7 / (Cb7 + 6103515625)));
  const a1p = a1 * (1 + G);
  const a2p = a2 * (1 + G);
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const h1p = (Math.atan2(b1, a1p) / DEG + 360) % 360;
  const h2p = (Math.atan2(b2, a2p) / DEG + 360) % 360;

  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * DEG);

  const Lbp = (L1 + L2) / 2;
  const Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hbp += h1p + h2p < 360 ? 360 : -360;
    hbp /= 2;
  }
  const T = 1 - 0.17 * Math.cos((hbp - 30) * DEG) + 0.24 * Math.cos(2 * hbp * DEG)
    + 0.32 * Math.cos((3 * hbp + 6) * DEG) - 0.2 * Math.cos((4 * hbp - 63) * DEG);
  const dTheta = 30 * Math.exp(-(((hbp - 275) / 25) ** 2));
  const Cbp7 = Math.pow(Cbp, 7);
  const Rc = 2 * Math.sqrt(Cbp7 / (Cbp7 + 6103515625));
  const Sl = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbp;
  const Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin(2 * dTheta * DEG) * Rc;

  return Math.sqrt(
    (dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh)
  );
}

/** XYZ (D65) → OKLab. Perceptually even, used for ranking recipes. */
export function xyzToOklab([x, y, z]) {
  const l = Math.cbrt(Math.max(0, 0.8189330101 * x + 0.3618667424 * y - 0.1288597137 * z));
  const m = Math.cbrt(Math.max(0, 0.0329845436 * x + 0.9293118715 * y + 0.0361456387 * z));
  const s = Math.cbrt(Math.max(0, 0.0482003018 * x + 0.2643662691 * y + 0.633851707 * z));
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

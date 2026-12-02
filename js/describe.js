/** Turn a colour into plain words, e.g. "muted dark green". Used for labels and screen readers. */
import { hexToRgb, rgbToOklch } from './spectral.js';

const HUES = [
  [33, 'red'], [50, 'red-orange'], [72, 'orange'], [95, 'golden yellow'], [118, 'yellow'],
  [135, 'yellow-green'], [170, 'green'], [215, 'teal'], [245, 'sky blue'], [275, 'blue'],
  [310, 'violet'], [345, 'magenta'], [360, 'red'],
];

export function describe(hex) {
  const [L, C, H] = rgbToOklch(hexToRgb(hex));
  let light = '';
  if (L > 0.9) light = 'very light';
  else if (L > 0.75) light = 'light';
  else if (L < 0.3) light = 'very dark';
  else if (L < 0.45) light = 'dark';

  if (C < 0.03) {
    if (L > 0.95) return 'white';
    if (L < 0.22) return 'black';
    const tint = C > 0.012 ? (H > 60 && H < 200 ? 'warm ' : H >= 200 && H < 300 ? 'cool ' : '') : '';
    return [light, `${tint}grey`].filter(Boolean).join(' ');
  }

  let hue = HUES.find(([max]) => H < max)[1];
  if (H >= 42 && H < 95 && L < 0.58) hue = 'brown';
  else if (H >= 33 && H < 42 && L < 0.6 && C < 0.16) hue = 'rust red';
  else if (H >= 50 && H < 100 && L >= 0.58 && C < 0.1) hue = 'tan';
  else if (H >= 95 && H < 135 && L < 0.6) hue = 'olive';
  else if ((hue === 'red' || hue === 'magenta') && L > 0.72) hue = 'pink';
  else if ((hue === 'red-orange' || hue === 'orange') && L > 0.8) hue = 'peach';

  const chroma = C < 0.07 ? 'muted' : C > 0.17 ? 'vivid' : '';
  return [chroma, light, hue].filter(Boolean).join(' ');
}

/** Pick readable text colour for a background. */
export function inkFor(hex) {
  const [L] = rgbToOklch(hexToRgb(hex));
  return L > 0.66 ? '#1E1B4B' : '#FFFFFF';
}

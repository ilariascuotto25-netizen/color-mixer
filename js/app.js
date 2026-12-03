import { PAINTS, PAINT_BY_ID, mix, pigmentName } from './paints.js';
import { findRecipes } from './solver.js';
import { describe, inkFor } from './describe.js';
import { isHex, rgbToHex, rgbToXyz, xyzToLab, hexToRgb, WAVELENGTHS } from './spectral.js';

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, props = {}, children = []) => {
  const node = Object.assign(document.createElement(tag), props);
  for (const c of [].concat(children)) if (c != null) node.append(c);
  return node;
};
/** Umami custom events. Does nothing until the Umami script has loaded, and never sends personal data. */
const track = (name, data) => {
  try { window.umami?.track(name, data); } catch { /* analytics must never break the app */ }
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const debounce = (fn, ms) => {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
};
const STRONG = new Set(['phthalo']);

/* ==========================================================================
   1. Mixing palette
   ========================================================================== */
const parts = Object.fromEntries(PAINTS.map((p) => [p.id, 0]));
const MAX_PARTS = 40;

/** A pigment code that links to its explanation in Learn and shows the full name on hover. */
function codeLink(code) {
  const a = el('a', { className: 'code-link', href: 'learn.html#pigment-codes', textContent: code, title: `${pigmentName(code)}: what does this mean?` });
  a.setAttribute('aria-label', `${pigmentName(code)}, pigment code ${code}. Learn what pigment codes mean`);
  return a;
}

function renderPaints() {
  const list = $('#paint-list');
  for (const p of PAINTS) {
    const nameId = `paint-${p.id}-name`;
    const out = el('output', { id: `count-${p.id}`, value: '0', textContent: '0' });
    out.setAttribute('aria-live', 'off');
    const minus = el('button', { type: 'button', textContent: '−', disabled: true });
    const plus = el('button', { type: 'button', textContent: '+' });
    minus.setAttribute('aria-label', `Remove one part of ${p.name}`);
    plus.setAttribute('aria-label', `Add one part of ${p.name}`);
    minus.addEventListener('click', () => setPart(p.id, parts[p.id] - 1));
    plus.addEventListener('click', () => setPart(p.id, parts[p.id] + 1));

    const li = el('li', { className: 'paint', id: `paint-${p.id}`, title: p.note }, [
      el('span', { className: 'paint-blob', ariaHidden: 'true' }),
      el('span', { className: 'paint-text' }, [
        el('span', { className: 'paint-name', id: nameId, textContent: p.name }),
        el('span', { className: 'paint-meta' }, [
          el('span', { className: `temp temp-${p.temp}`, textContent: p.temp === 'neutral' ? p.short : p.temp }),
          codeLink(p.code),
        ]),
      ]),
      el('span', { className: 'stepper', role: 'group' }, [minus, out, plus]),
    ]);
    li.querySelector('.stepper').setAttribute('aria-labelledby', nameId);
    li.style.setProperty('--paint', p.hex);
    li.querySelector('.paint-blob').setAttribute('aria-hidden', 'true');
    list.append(li);
  }
}

function setPart(id, n) {
  parts[id] = Math.max(0, Math.min(MAX_PARTS, n));
  updateMix();
}

function setAllParts(next) {
  for (const p of PAINTS) parts[p.id] = next[p.id] || 0;
  updateMix();
}

const recipeText = (entries) => entries
  .filter(([, n]) => n > 0)
  .sort((a, b) => b[1] - a[1])
  .map(([id, n]) => `${plural(n, 'part')} ${PAINT_BY_ID[id].name}`)
  .join(' + ');

const announce = debounce((text) => { $('#mix-live').textContent = text; }, 500);

function updateMix() {
  for (const p of PAINTS) {
    const n = parts[p.id];
    const out = $(`#count-${p.id}`);
    out.value = out.textContent = String(n);
    const li = $(`#paint-${p.id}`);
    li.classList.toggle('is-active', n > 0);
    li.querySelector('button').disabled = n === 0;
    li.querySelectorAll('button')[1].disabled = n >= MAX_PARTS;
  }

  const result = mix(parts);
  const swatch = $('#mix-swatch');
  $('#mix-save').disabled = !result;
  $('#mix-empty').hidden = !!result;

  if (!result) {
    swatch.style.background = '';
    // Empty mixer: the wording depends on whether swatches are already saved.
    swatch.setAttribute('aria-label', 'No paint added yet');
    $('#mix-name').textContent = saved.length ? 'Ready for your next mix' : 'Start a new mix';
    $('#mix-hex').textContent = '';
    $('#mix-hex-row').hidden = true;
    $('#mix-recipe').textContent = 'Use + on any paint to add one part.';
    return;
  }
  const name = describe(result.hex);
  const recipe = recipeText(Object.entries(parts));
  swatch.style.background = result.hex;
  swatch.setAttribute('aria-label', `Mixed color: ${name}, ${result.hex}`);
  $('#mix-name').textContent = cap(name);
  $('#mix-hex').textContent = result.hex;
  $('#mix-hex-row').hidden = false;
  $('#mix-recipe').textContent = recipe;
  announce(`Mix is now ${name}, ${result.hex}.`);
}

/* Saved swatches (kept in this browser only) */
const STORE_KEY = 'mixy.swatches.v1';
const loadSaved = () => {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; } catch { return []; }
};
let saved = loadSaved();

function persist() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)); } catch { /* storage full or blocked */ }
  renderSaved();
  updateMix();
}

function renderSaved() {
  const list = $('#saved-list');
  list.replaceChildren();
  $('#saved-wrap').hidden = saved.length === 0;
  saved.forEach((s, i) => {
    const name = describe(s.hex);
    const chip = el('button', { type: 'button', className: 'saved-chip', title: `${name} ${s.hex}` });
    chip.style.background = s.hex;
    chip.setAttribute('aria-label', `Load saved ${name}, ${s.hex}`);
    chip.addEventListener('click', () => setAllParts(s.parts));
    const remove = el('button', { type: 'button', className: 'saved-remove', textContent: '×' });
    remove.setAttribute('aria-label', `Delete saved ${name}`);
    remove.addEventListener('click', () => { saved.splice(i, 1); persist(); $('#mix-save').focus(); });
    list.append(el('li', {}, [chip, remove]));
  });
}

/* ---------- Palettes: named groups of swatches, one per painting ---------- */
const PALETTE_KEY = 'mixy.palettes.v1';
let palettes = (() => {
  try { return JSON.parse(localStorage.getItem(PALETTE_KEY)) || []; } catch { return []; }
})();

function persistPalettes() {
  try { localStorage.setItem(PALETTE_KEY, JSON.stringify(palettes)); } catch { /* storage full or blocked */ }
  renderPalettes();
}

const say = (text) => { $('#mix-live').textContent = text; };
const dateLabel = (t) => new Date(t).toLocaleDateString(document.documentElement.lang || 'en', { day: 'numeric', month: 'short' });

function paletteRecipes(p) {
  return [p.name, ...p.swatches.map((sw, i) => `${i + 1}. ${describe(sw.hex)} (${sw.hex}): ${recipeText(Object.entries(sw.parts))}`)].join('\n');
}

/** Accessible confirm built on <dialog>: resolves true only if the person confirms. */
function confirmDialog({ title, message, confirm }) {
  const dlg = $('#confirm-dialog');
  $('#confirm-title').textContent = title;
  $('#confirm-message').textContent = message;
  $('#confirm-ok').textContent = confirm;
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'confirm'), { once: true });
    dlg.returnValue = '';
    dlg.showModal();
    $('#confirm-cancel').focus();
  });
}

function renderPalettes() {
  const list = $('#palette-list');
  list.replaceChildren();
  $('#palettes-empty').hidden = palettes.length > 0;

  palettes.forEach((p) => {
    const chips = el('ul', { className: 'palette-chips' }, p.swatches.map((sw) => {
      const name = describe(sw.hex);
      const chip = el('button', { type: 'button', className: 'palette-chip', title: `${name} ${sw.hex}: ${recipeText(Object.entries(sw.parts))}` });
      chip.style.background = sw.hex;
      chip.setAttribute('aria-label', `Put ${name}, ${sw.hex}, on the mixing palette`);
      chip.addEventListener('click', () => {
        setAllParts(sw.parts);
        $('#mixer').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        say(`${name} from ${p.name} is on the palette.`);
      });
      return el('li', {}, chip);
    }));
    chips.setAttribute('aria-label', `Colors in ${p.name}`);

    const use = el('button', { type: 'button', className: 'btn btn-small btn-ghost', textContent: 'Edit swatches' });
    use.addEventListener('click', () => {
      saved = p.swatches.map((sw) => ({ hex: sw.hex, parts: { ...sw.parts } }));
      persist();
      $('#palette-name').value = p.name;
      say(`${p.name} is loaded into your swatches. Change them, then save with the same name to update it.`);
      $('#saved-wrap').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    const copy = el('button', { type: 'button', className: 'btn btn-small btn-ghost', textContent: 'Copy recipes' });
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(paletteRecipes(p));
        track('copy-recipes', { colors: p.swatches.length });
        copy.textContent = 'Copied';
        say(`Recipes for ${p.name} copied.`);
      } catch {
        copy.textContent = 'Copy failed';
      }
      setTimeout(() => { copy.textContent = 'Copy recipes'; }, 1800);
    });

    const del = el('button', { type: 'button', className: 'btn btn-small btn-ghost palette-delete', textContent: 'Delete' });
    del.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: `Delete "${p.name}"?`,
        message: `This removes the palette and its ${plural(p.swatches.length, 'color')} from this browser. You can't undo this.`,
        confirm: 'Delete palette',
      });
      if (!ok) return;
      track('delete-palette');
      palettes = palettes.filter((x) => x.id !== p.id);
      persistPalettes();
      say(`Deleted ${p.name}.`);
      $('#palette-name').focus();
    });

    list.append(el('li', { className: 'palette-card' }, [
      el('div', { className: 'palette-top' }, [
        el('h4', { textContent: p.name }),
        el('span', { className: 'palette-meta', textContent: `${plural(p.swatches.length, 'color')} · ${dateLabel(p.updated)}` }),
      ]),
      chips,
      el('div', { className: 'palette-actions' }, [use, copy, del]),
    ]));
  });
}

function initPalettes() {
  const form = $('#palette-form');
  const input = $('#palette-name');
  const help = $('#palette-help');
  const defaultHelp = help.textContent;
  const setHelp = (text, error = false) => {
    help.textContent = text;
    help.classList.toggle('is-error', error);
    input.setAttribute('aria-invalid', String(error));
  };
  input.addEventListener('input', () => setHelp(defaultHelp));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!saved.length) {
      setHelp('Save at least one swatch first: mix a color, then press Save swatch.', true);
      return;
    }
    const name = input.value.trim() || `Palette ${palettes.length + 1}`;
    const swatches = saved.map((sw) => ({ hex: sw.hex, parts: { ...sw.parts } })).reverse();
    const existing = palettes.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      Object.assign(existing, { swatches, updated: Date.now() });
      palettes = [existing, ...palettes.filter((p) => p !== existing)];
    } else {
      palettes.unshift({ id: `p${Date.now()}`, name, swatches, updated: Date.now() });
    }
    persistPalettes();
    saved = [];
    persist();
    input.value = '';
    setHelp(existing ? `Updated "${name}".` : `Saved "${name}". Your swatches are cleared for the next palette.`);
    say(`${existing ? 'Updated' : 'Saved'} palette ${name} with ${plural(swatches.length, 'color')}.`);
    track('save-palette', { colors: swatches.length, updated: Boolean(existing) });
  });

  renderPalettes();
}

function initMixer() {
  renderPaints();
  $('#mix-reset').addEventListener('click', () => setAllParts({}));
  $('#mix-save').addEventListener('click', () => {
    const result = mix(parts);
    if (!result) return;
    track('save-swatch', { paints: Object.values(parts).filter((n) => n > 0).length });
    saved.unshift({ hex: result.hex, parts: { ...parts } });
    saved = saved.slice(0, 24);
    persist();
    setAllParts({});
    $('#mix-live').textContent = `Saved ${describe(result.hex)} to your swatches. Palette cleaned for the next mix.`;
  });
  renderSaved();
  updateMix();
  initPalettes();
}

/* ==========================================================================
   2. Recipe finder
   ========================================================================== */
let currentTarget = null;

function stepsFor(recipe) {
  const [base, ...rest] = recipe.parts;
  const steps = [`Start with ${plural(base.amount, 'part')} of ${base.paint.name}.`];
  for (const { paint, amount } of rest) {
    const touch = base.amount / amount >= 10;
    let line = touch
      ? `Add just a touch (${plural(amount, 'part')}) of ${paint.name} and mix well.`
      : `Add ${plural(amount, 'part')} of ${paint.name} a little at a time, mixing between additions.`;
    if (STRONG.has(paint.id)) line += ' It\'s very strong, so go slowly.';
    steps.push(line);
  }
  steps.push(recipe.quality.level === 1
    ? `This is as close as these ${PAINTS.length} paints can get. A ready-made tube of this color may help.`
    : 'Compare a dab with your target and fine-tune by eye.');
  return steps;
}

let activeRecipe = 0;

function renderRecipes(target, recipes) {
  const wrap = $('#recipes');
  wrap.replaceChildren();
  activeRecipe = 0;
  const tablist = el('div', { className: 'recipe-tablist', role: 'tablist' });
  tablist.setAttribute('aria-label', 'Closest mixes');
  const tabs = [];
  const panels = [];

  recipes.forEach((r, i) => {
    const name = describe(r.hex);
    const tabId = `recipe-tab-${i}`;
    const panelId = `recipe-panel-${i}`;

    /* Tab */
    const chip = el('span', { className: 'tab-dot' });
    chip.style.background = r.hex;
    const tab = el('button', { type: 'button', id: tabId, className: 'recipe-tab', role: 'tab' }, [
      chip,
      el('span', { className: 'tab-text' }, [
        el('span', { className: 'tab-label', textContent: i === 0 ? 'Best match' : `Option ${i + 1}` }),
        el('span', { className: 'tab-sub', textContent: `${r.parts.length} paint${r.parts.length > 1 ? 's' : ''} · ${r.deltaE.toFixed(1)} ΔE` }),
      ]),
    ]);
    tab.setAttribute('aria-controls', panelId);
    tab.addEventListener('click', (e) => {
      selectRecipe(i);
      if (e.isTrusted) track('recipe-tab', { option: i + 1 });
    });
    tab.addEventListener('keydown', (e) => {
      const n = recipes.length;
      const next = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: n - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      selectRecipe((next + n) % n, true);
    });
    tabs.push(tab);
    tablist.append(tab);

    /* Panel */
    const dot = el('div', { className: 'compare-dot', role: 'img' }, [el('span'), el('span')]);
    dot.children[0].style.background = target;
    dot.children[1].style.background = r.hex;
    dot.setAttribute('aria-label', `Left half: your target ${target}. Right half: this mix, ${name} ${r.hex}.`);

    const meter = el('span', { className: 'meter' });
    meter.setAttribute('aria-hidden', 'true');
    for (let m = 1; m <= 4; m++) meter.append(el('i', { className: m <= r.quality.level ? 'on' : '' }));

    const partsList = el('ul', { className: 'parts' }, r.parts.map(({ paint, amount }) => {
      const d = el('span', { className: 'part-dot' });
      d.style.background = paint.hex;
      return el('li', { className: 'part' }, [d, el('strong', { textContent: amount }), ` ${paint.name}`]);
    }));
    partsList.setAttribute('aria-label', 'Ingredients in parts');

    const steps = el('ol', { className: 'steps' }, stepsFor(r).map((s) => el('li', { textContent: s })));
    const load = el('button', { type: 'button', className: 'btn btn-small btn-ghost', textContent: 'Try it on the palette' });
    load.addEventListener('click', () => {
      track('recipe-try-on-palette', { option: i + 1, quality: r.quality.label });
      setAllParts(Object.fromEntries(r.parts.map(({ paint, amount }) => [paint.id, amount])));
      $('#mixer').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      $('#mix-swatch').focus({ preventScroll: true });
    });

    const panel = el('div', { id: panelId, className: 'recipe', role: 'tabpanel', tabIndex: 0 }, [
      el('div', { className: 'recipe-top' }, [
        dot,
        el('div', { className: 'recipe-head' }, [
          el('p', { className: 'recipe-quality' }, [meter, r.quality.label]),
          el('p', { className: 'recipe-de', textContent: `${name} · ${r.hex} · difference ${r.deltaE.toFixed(1)} ΔE` }),
        ]),
      ]),
      partsList,
      el('h4', { className: 'steps-title', textContent: 'How to mix it' }),
      steps,
      load,
    ]);
    panel.setAttribute('aria-labelledby', tabId);
    panels.push(panel);
  });

  wrap.append(tablist, ...panels);
  wrap._tabs = { tabs, panels };
  selectRecipe(0);
  wrap.setAttribute('aria-busy', 'false');
}

function selectRecipe(i, focus = false) {
  const { tabs, panels } = $('#recipes')._tabs;
  activeRecipe = i;
  tabs.forEach((t, j) => {
    const on = j === i;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    panels[j].hidden = !on;
  });
  if (focus) tabs[i].focus();
}

const solve = debounce((hex) => {
  // Let the "busy" state paint before the ~30 ms search runs.
  setTimeout(() => {
    if (hex !== currentTarget) return;
    renderRecipes(hex, findRecipes(hex));
  }, 16);
}, 140);

function setTarget(hex, { from } = {}) {
  hex = rgbToHex(hexToRgbSafe(hex));
  if (hex === currentTarget) return;
  currentTarget = hex;
  $('#target-swatch').style.background = hex;
  $('#target-name').textContent = cap(describe(hex));
  if (from !== 'picker') $('#target-color').value = hex.toLowerCase();
  if (from !== 'text') {
    $('#target-hex').value = hex;
    setHexError(false);
  }
  $('#recipes').setAttribute('aria-busy', 'true');
  solve(hex);
}

function hexToRgbSafe(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function setHexError(on) {
  const input = $('#target-hex');
  const help = $('#hex-help');
  input.setAttribute('aria-invalid', String(on));
  help.classList.toggle('is-error', on);
  help.textContent = on ? 'That doesn\'t look like a hex code. Try #6B8E23.' : 'Hex code like #6B8E23';
}

function initMatch() {
  $('#target-color').addEventListener('input', (e) => setTarget(e.target.value, { from: 'picker' }));
  // 'change' fires once when the picker closes, so dragging doesn't send dozens of events.
  $('#target-color').addEventListener('change', () => track('target-color', { source: 'picker' }));
  $('#target-hex').addEventListener('input', (e) => {
    const v = e.target.value.trim();
    if (isHex(v) && (v.replace('#', '').length === 6 || v.replace('#', '').length === 3)) {
      setHexError(false);
      setTarget(v.startsWith('#') ? v : `#${v}`, { from: 'text' });
    }
  });
  $('#target-hex').addEventListener('change', (e) => {
    const v = e.target.value.trim();
    if (!isHex(v)) setHexError(true);
    else { setHexError(false); e.target.value = currentTarget; track('target-color', { source: 'hex' }); }
  });
  setTarget($('#target-color').value);
}

/* ==========================================================================
   Reference photo
   ========================================================================== */
const photo = { canvas: null, ctx: null, x: 0.5, y: 0.5 };

function initPhoto() {
  photo.canvas = $('#photo-canvas');
  photo.ctx = photo.canvas.getContext('2d', { willReadFrequently: true });
  const input = $('#photo-input');
  const drop = $('#dropzone');

  input.addEventListener('change', () => input.files[0] && loadPhoto(input.files[0]));
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('is-over'); }));
  drop.addEventListener('drop', (e) => {
    const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
    if (file) loadPhoto(file);
  });

  photo.canvas.addEventListener('click', (e) => {
    const rect = photo.canvas.getBoundingClientRect();
    moveCrosshair((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
    sampleAtCrosshair();
  });
  photo.canvas.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      e.preventDefault();
      moveCrosshair(photo.x + moves[e.key][0], photo.y + moves[e.key][1]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      sampleAtCrosshair();
    }
  });
}

function loadPhoto(file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    track('photo-upload');
    const scale = Math.min(1, 1200 / img.width, 1200 / img.height);
    photo.canvas.width = Math.round(img.width * scale);
    photo.canvas.height = Math.round(img.height * scale);
    photo.ctx.drawImage(img, 0, 0, photo.canvas.width, photo.canvas.height);
    URL.revokeObjectURL(url);
    $('#photo-stage').hidden = false;
    moveCrosshair(0.5, 0.5);
    renderPhotoPalette(extractPalette(6));
  };
  img.onerror = () => { URL.revokeObjectURL(url); alert('Sorry, that file could not be opened as an image.'); };
  img.src = url;
}

function moveCrosshair(x, y) {
  photo.x = Math.min(1, Math.max(0, x));
  photo.y = Math.min(1, Math.max(0, y));
  const ch = $('#crosshair');
  ch.style.left = `${photo.x * 100}%`;
  ch.style.top = `${photo.y * 100}%`;
}

function sampleAtCrosshair() {
  track('photo-spot-pick');
  const { canvas, ctx } = photo;
  const r = Math.max(2, Math.round(canvas.width / 300));
  const cx = Math.round(photo.x * (canvas.width - 1));
  const cy = Math.round(photo.y * (canvas.height - 1));
  const x0 = Math.max(0, cx - r), y0 = Math.max(0, cy - r);
  const w = Math.min(canvas.width - x0, r * 2 + 1), h = Math.min(canvas.height - y0, r * 2 + 1);
  const { data } = ctx.getImageData(x0, y0, w, h);
  let R = 0, G = 0, B = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) { R += data[i]; G += data[i + 1]; B += data[i + 2]; n++; }
  const hex = rgbToHex([R / n, G / n, B / n].map(Math.round));
  document.querySelectorAll('#photo-palette button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  setTarget(hex, { from: 'photo' });
}

/** Simple k-means in CIELAB on a downsampled copy of the photo. */
function extractPalette(k) {
  const { canvas } = photo;
  const s = Math.min(1, 90 / Math.max(canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * s)), h = Math.max(1, Math.round(canvas.height * s));
  const small = el('canvas', { width: w, height: h }).getContext('2d', { willReadFrequently: true });
  small.drawImage(canvas, 0, 0, w, h);
  const { data } = small.getImageData(0, 0, w, h);

  const px = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const rgb = [data[i], data[i + 1], data[i + 2]];
    px.push({ rgb, lab: xyzToLab(rgbToXyz(rgb)) });
  }
  if (!px.length) return [];
  const dist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

  // Farthest-point initialisation: deterministic and spreads the centres out.
  const centers = [px[Math.floor(px.length / 2)].lab.slice()];
  while (centers.length < Math.min(k, px.length)) {
    let far = px[0], farD = -1;
    for (const p of px) {
      const d = Math.min(...centers.map((c) => dist(p.lab, c)));
      if (d > farD) { farD = d; far = p; }
    }
    centers.push(far.lab.slice());
  }

  let groups = [];
  for (let iter = 0; iter < 12; iter++) {
    groups = centers.map(() => ({ lab: [0, 0, 0], rgb: [0, 0, 0], n: 0 }));
    for (const p of px) {
      let best = 0, bestD = Infinity;
      centers.forEach((c, ci) => { const d = dist(p.lab, c); if (d < bestD) { bestD = d; best = ci; } });
      const g = groups[best];
      for (let j = 0; j < 3; j++) { g.lab[j] += p.lab[j]; g.rgb[j] += p.rgb[j]; }
      g.n++;
    }
    groups.forEach((g, ci) => { if (g.n) centers[ci] = g.lab.map((v) => v / g.n); });
  }

  return groups
    .filter((g) => g.n > px.length * 0.02)
    .sort((a, b) => b.n - a.n)
    .map((g) => ({ hex: rgbToHex(g.rgb.map((v) => Math.round(v / g.n))), share: g.n / px.length }));
}

function renderPhotoPalette(colors) {
  const list = $('#photo-palette');
  list.replaceChildren();
  $('#photo-palette-wrap').hidden = colors.length === 0;
  colors.forEach((c, i) => {
    const name = describe(c.hex);
    const b = el('button', { type: 'button', title: `${name} ${c.hex} (${Math.round(c.share * 100)}% of the photo)` });
    b.style.background = c.hex;
    b.setAttribute('aria-label', `Use ${name}, ${c.hex}, about ${Math.round(c.share * 100)}% of the photo`);
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', (e) => {
      if (e.isTrusted) track('photo-palette-pick');
      list.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true');
      setTarget(c.hex, { from: 'photo' });
    });
    list.append(el('li', {}, b));
    if (i === 0) b.click();
  });
}

/* ==========================================================================
   3. Mixing chart
   ========================================================================== */
function initChart() {
  const table = $('#chart-table');
  // Same order as the palette, except the earth brown sits at the end of the chart.
  const order = [...PAINTS.filter((p) => p.temp !== 'earth'), ...PAINTS.filter((p) => p.temp === 'earth')];
  const headRow = el('tr', {}, el('td'));
  for (const p of order) {
    const dot = el('span', { className: 'chart-head-dot' });
    dot.style.background = p.hex;
    const th = el('th', { scope: 'col' }, el('span', {}, [dot, el('span', { className: 'chart-name', textContent: p.name })]));
    headRow.append(th);
  }
  table.append(el('thead', {}, headRow));

  const body = el('tbody');
  for (const a of order) {
    const rowDot = el('span', { className: 'chart-head-dot' });
    rowDot.style.background = a.hex;
    const row = el('tr', {}, el('th', { scope: 'row' }, [el('span', { className: 'chart-name', textContent: a.name }), rowDot]));
    for (const b of order) {
      const same = a.id === b.id;
      const recipe = same ? { [a.id]: 1 } : { [a.id]: 1, [b.id]: 1 };
      const hex = same ? a.hex : mix(recipe).hex;
      const name = describe(hex);
      const cell = el('button', { type: 'button', className: `chart-cell${same ? ' is-pure' : ''}` });
      cell.style.background = hex;
      cell.title = same ? `${a.name}: ${name}` : `${a.name} + ${b.name}: ${name}`;
      cell.setAttribute('aria-label', same
        ? `${a.name} on its own, ${name}. Load into palette`
        : `${a.name} plus ${b.name}, one to one: ${name}. Load into palette`);
      cell.addEventListener('click', () => {
        track('chart-mix', { mix: same ? a.id : `${a.id}+${b.id}` });
        setAllParts(recipe);
        $('#mixer').scrollIntoView({ behavior: 'smooth' });
      });
      row.append(el('td', {}, cell));
    }
    body.append(row);
  }
  table.append(body);
}

/* ==========================================================================
   4. Learn: swatches computed with the same paint model
   ========================================================================== */
const parseRecipe = (str) => Object.fromEntries(str.split(',').map((s) => {
  const [id, n] = s.split(':');
  return [id.trim(), n ? Number(n) : 1];
}));

function initLearn() {
  document.querySelectorAll('[data-swatches]').forEach((row) => {
    row.setAttribute('role', 'list');
    row.dataset.swatches.split(';').forEach((item) => {
      const recipe = parseRecipe(item);
      const hex = mix(recipe).hex;
      const label = Object.keys(recipe).length === 1
        ? PAINT_BY_ID[item].name
        : `${recipeText(Object.entries(recipe))}: ${describe(hex)}`;
      const sw = el('span', { title: label });
      sw.setAttribute('role', 'listitem');
      sw.setAttribute('aria-label', label);
      sw.style.background = hex;
      row.append(sw);
    });
  });

  document.querySelectorAll('[data-mix]').forEach((span) => {
    const recipe = parseRecipe(span.dataset.mix);
    const hex = mix(recipe).hex;
    span.style.background = hex;
    span.style.color = inkFor(hex);
    span.title = recipeText(Object.entries(recipe));
  });

  document.querySelectorAll('[data-part-demo]').forEach((demo) => {
    const recipe = parseRecipe(demo.dataset.partDemo);
    const entries = Object.entries(recipe);
    entries.forEach(([id, n], gi) => {
      const group = el('div', { className: 'dab-group' });
      group.style.setProperty('--cols', n);
      for (let i = 0; i < n; i++) {
        const dab = el('span', { className: 'dab' });
        dab.style.background = PAINT_BY_ID[id].hex;
        dab.style.animationDelay = `${(gi * 3 + i) * 0.12}s`;
        group.append(dab);
      }
      group.append(el('span', { className: 'dab-label', textContent: `${plural(n, 'part')} ${PAINT_BY_ID[id].name}` }));
      demo.append(group);
      demo.append(el('span', { className: 'dab-op', textContent: gi < entries.length - 1 ? '+' : '=' }));
    });
    const result = el('div', { className: 'dab-group' }, [el('span', { className: 'dab dab-result' }), el('span', { className: 'dab-label', textContent: describe(mix(recipe).hex) })]);
    result.style.setProperty('--cols', 1);
    result.firstChild.style.background = mix(recipe).hex;
    demo.append(result);
  });

  document.querySelectorAll('[data-pigment-table]').forEach((tbody) => {
    for (const p of PAINTS) {
      const dot = el('span', { className: 'part-dot' });
      dot.style.background = p.hex;
      tbody.append(el('tr', {}, [
        el('td', {}, el('code', { textContent: p.code })),
        el('td', { textContent: pigmentName(p.code) }),
        el('td', {}, el('span', { className: 'pigment-paint' }, [dot, p.name])),
      ]));
    }
  });

  // About page: reflectance curves of paints and a mix, drawn as an SVG chart.
  document.querySelectorAll('[data-curves]').forEach((box) => {
    const W = 400, H = 230, L = 34, R = 392, T = 14, B = 182;
    const x = (nm) => L + ((nm - 380) / 350) * (R - L);
    const y = (r) => B - r * (B - T);
    const series = box.dataset.curves.split(';').map((item) => {
      if (item.startsWith('mix:')) {
        const recipe = parseRecipe(item.slice(4));
        const m = mix(recipe);
        return { name: `Mix (${recipeText(Object.entries(recipe))})`, hex: m.hex, R: m.R, isMix: true };
      }
      const p = PAINT_BY_ID[item];
      return { name: p.name, hex: p.hex, R: p.R };
    });
    const path = (Rs) => Array.from(Rs, (r, i) => `${i ? 'L' : 'M'}${x(WAVELENGTHS[i]).toFixed(1)},${y(r).toFixed(1)}`).join('');
    const stops = [[380, '#7B2CBF'], [450, '#2546F0'], [490, '#00A6D6'], [520, '#25B34B'], [570, '#F2E21B'], [600, '#F7941D'], [650, '#E6261F'], [730, '#8B0000']]
      .map(([nm, c]) => `<stop offset="${((nm - 380) / 350).toFixed(3)}" stop-color="${c}"/>`).join('');
    const grid = [0.25, 0.5, 0.75, 1].map((v) => `<line x1="${L}" x2="${R}" y1="${y(v)}" y2="${y(v)}" class="cc-grid"/><text x="${L - 6}" y="${y(v) + 4}" class="cc-tick" text-anchor="end">${Math.round(v * 100)}%</text>`).join('');
    const lines = series.map((s) => `<path d="${path(s.R)}" class="cc-under"/><path d="${path(s.R)}" class="cc-line${s.isMix ? ' cc-mix' : ''}" stroke="${s.hex}"/>`).join('');
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">
      <defs><linearGradient id="cc-spectrum" x1="0" x2="1">${stops}</linearGradient></defs>
      ${grid}<line x1="${L}" x2="${R}" y1="${B}" y2="${B}" class="cc-axis"/>
      ${lines}
      <rect x="${L}" y="${B + 8}" width="${R - L}" height="10" rx="5" fill="url(#cc-spectrum)"/>
      <text x="${L}" y="${H - 8}" class="cc-tick">380 nm violet</text>
      <text x="${R}" y="${H - 8}" class="cc-tick" text-anchor="end">red 730 nm</text>
    </svg>`;
    const legend = document.createElement('ul');
    legend.className = 'cc-legend';
    legend.setAttribute('aria-hidden', 'true');
    for (const s of series) {
      const dot = el('span', { className: 'part-dot' });
      dot.style.background = s.hex;
      legend.append(el('li', {}, [dot, s.name]));
    }
    box.after(legend);
  });

  // About page: naive screen mixing (averaging RGB) next to Mixy's paint mixing.
  document.querySelectorAll('[data-rgb-vs-paint]').forEach((box) => {
    const recipe = parseRecipe(box.dataset.rgbVsPaint);
    const rgbs = Object.keys(recipe).map((id) => hexToRgb(PAINT_BY_ID[id].hex));
    const avg = rgbs[0].map((_, c) => Math.round(rgbs.reduce((t, rgb) => t + rgb[c], 0) / rgbs.length));
    box.querySelector('[data-kind="rgb"]').style.background = rgbToHex(avg);
    box.querySelector('[data-kind="paint"]').style.background = mix(recipe).hex;
  });

  // Custom ladders, e.g. a value scale: data-steps="white:1;white:3,umber:1;..."
  document.querySelectorAll('[data-steps]').forEach((lad) => {
    lad.setAttribute('role', 'img');
    lad.setAttribute('aria-label', lad.dataset.label || 'Color scale');
    for (const step of lad.dataset.steps.split(';')) {
      const recipe = parseRecipe(step);
      const sp = el('span', { title: recipeText(Object.entries(recipe)) });
      sp.style.background = mix(recipe).hex;
      lad.append(sp);
    }
  });

  // Swatches with a name and a short recipe underneath: data-labeled="Name|recipe;..."
  document.querySelectorAll('[data-labeled]').forEach((list) => {
    for (const item of list.dataset.labeled.split(';')) {
      const [label, str] = item.split('|');
      const recipe = parseRecipe(str);
      const hex = mix(recipe).hex;
      const dot = el('span', { className: 'labeled-dot', title: recipeText(Object.entries(recipe)) });
      dot.style.background = hex;
      dot.setAttribute('aria-hidden', 'true');
      const short = Object.entries(recipe).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${n} ${SHORT[id] || id}`).join(' · ');
      list.append(el('li', {}, [dot, el('strong', { textContent: label }), el('span', { className: 'labeled-recipe', textContent: short })]));
    }
  });

  document.querySelectorAll('[data-ladder]').forEach((lad) => {
    const id = lad.dataset.ladder;
    const dark = lad.dataset.dark;
    const steps = [
      { white: 8, [id]: 1 }, { white: 3, [id]: 1 }, { white: 1, [id]: 1 }, { [id]: 1 },
      { [id]: 6, [dark]: 1 }, { [id]: 3, [dark]: 1 }, { [id]: 3, [dark]: 2 },
    ];
    lad.setAttribute('role', 'img');
    lad.setAttribute('aria-label', `${PAINT_BY_ID[id].name} from tints with white to shades with ${PAINT_BY_ID[dark].name}`);
    for (const s of steps) {
      const sp = el('span', { title: recipeText(Object.entries(s)) });
      sp.style.background = mix(s).hex;
      lad.append(sp);
    }
  });
}

/* ==========================================================================
   Hero: a little live demo of paint mixing
   ========================================================================== */
function initHero() {
  const stage = $('#hero-blobs');
  const art = stage.closest('.hero-art');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SHORT = { white: 'White', cadyellowlight: 'Cad. yellow light', cadyellow: 'Cad. yellow', cadred: 'Cad. red', magenta: 'Magenta', ultramarine: 'Ultramarine', phthalo: 'Phthalo blue' };

  // The six primaries in color-wheel order plus white, evenly spaced around the mixing bowl.
  const ring = ['cadyellowlight', 'cadyellow', 'cadred', 'magenta', 'ultramarine', 'phthalo', 'white']
    .map((id, i, all) => [id, -90 + (360 / all.length) * i]);
  const blobs = {};
  ring.forEach(([id, deg], i) => {
    const a = (deg * Math.PI) / 180;
    const b = el('div', { className: 'hb' }, el('div', { className: 'hb-move' }, el('div', { className: 'hb-body' })));
    b.style.left = `${50 + 37 * Math.cos(a)}%`;
    b.style.top = `${50 + 37 * Math.sin(a)}%`;
    b.style.setProperty('--d', String(0.6 + (i % 3) * 0.35));
    const body = b.querySelector('.hb-body');
    body.style.background = PAINT_BY_ID[id].hex;
    body.style.animationDelay = `${i * -1.3}s, ${i * -0.7}s`;
    b.addEventListener('click', () => { userPour(id); });
    blobs[id] = b;
    stage.append(b);
  });

  const bowl = el('div', { className: 'hb hb-mix' }, el('div', { className: 'hb-move' }, el('div', { className: 'hb-body' })));
  bowl.style.setProperty('--d', '0.3');
  stage.append(bowl);
  const bowlBody = bowl.querySelector('.hb-body');

  // A marbled swirl of the incoming colors that settles into the real mix.
  function swirl(colors) {
    if (calm || colors.length < 2) return;
    const [c1, c2] = colors;
    const s = el('span', { className: 'hb-swirl' });
    const from = Math.round(Math.random() * 360);
    // Two soft spirals of each color, blurred so they read as paint folding together.
    s.style.background = `radial-gradient(circle at 35% 40%, ${c2} 0 14%, transparent 34%), radial-gradient(circle at 66% 62%, ${c1} 0 12%, transparent 32%), conic-gradient(from ${from}deg, ${c1}, ${c2} 22%, ${c1} 45%, ${c2} 70%, ${c1})`;
    bowlBody.append(s);
    s.addEventListener('animationend', () => s.remove());
  }

  let recipe = { cadyellowlight: 3, phthalo: 1 };
  let bowlHex = '#FFFFFF';
  const paintBowl = (incoming = []) => {
    const before = bowlHex;
    bowlHex = mix(recipe)?.hex || '#FFFFFF';
    swirl(incoming.length > 1 ? incoming : [before, ...incoming]);
    bowlBody.style.background = bowlHex;
  };
  paintBowl();

  function splash(color) {
    bowlBody.classList.remove('is-splash');
    void bowlBody.offsetWidth;
    bowlBody.classList.add('is-splash');
    for (let i = 0; i < 9; i++) {
      const drop = el('span', { className: 'hb-drop' });
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.5;
      const dist = 70 + Math.random() * 60;
      drop.style.background = i % 2 ? color : bowlHex;
      drop.style.setProperty('--tx', `${Math.cos(a) * dist}px`);
      drop.style.setProperty('--ty', `${Math.sin(a) * dist}px`);
      drop.style.setProperty('--s', String(0.5 + Math.random() * 0.9));
      stage.append(drop);
      drop.addEventListener('animationend', () => drop.remove());
    }
  }

  function pour(id, delay = 0) {
    return new Promise((done) => setTimeout(() => {
      const b = blobs[id];
      const sr = stage.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      const move = b.querySelector('.hb-move');
      move.style.setProperty('--dx', `${(sr.left + sr.width / 2 - (br.left + br.width / 2)) * 0.62}px`);
      move.style.setProperty('--dy', `${(sr.top + sr.height / 2 - (br.top + br.height / 2)) * 0.62}px`);
      b.classList.add('is-pouring');
      setTimeout(() => {
        splash(PAINT_BY_ID[id].hex);
        b.classList.remove('is-pouring');
        done();
      }, 380);
    }, delay));
  }

  // Auto demo: two neighbours dive in and the bowl shows their mix.
  const demos = [
    { cadyellowlight: 3, phthalo: 1 }, { white: 10, magenta: 1 }, { cadyellow: 2, cadred: 1 }, { white: 8, ultramarine: 1 },
    { magenta: 1, ultramarine: 2 }, { white: 8, cadred: 1 }, { cadyellow: 3, ultramarine: 1 }, { phthalo: 1, magenta: 2 },
  ];
  let step = 0;
  let pausedUntil = 0;
  async function demo() {
    if (document.hidden || Date.now() < pausedUntil) return;
    showHint();
    const next = demos[++step % demos.length];
    const [a, b] = Object.keys(next);
    await Promise.all([pour(a), pour(b, 160)]);
    recipe = { ...next };
    paintBowl([PAINT_BY_ID[a].hex, PAINT_BY_ID[b].hex]);
  }

  // A hint that the ring is playable. It shows while the demo plays, steps aside while
  //    someone is pouring, and comes back when the demo takes over again.
  const hint = el('div', { className: 'hero-hint' }, [el('span', { textContent: 'Pour a paint in!' })]);
  hint.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 90 70" aria-hidden="true"><path d="M8 8 C 40 4, 70 18, 72 52" /><path d="M62 44 L72 56 L80 42" /></svg>');
  art.append(hint);
  const hideHint = () => hint.classList.add('is-gone');
  const showHint = () => {
    if (!hint.classList.contains('is-gone')) return;
    hint.classList.remove('is-gone');
    hint.style.animation = 'none';
    void hint.offsetWidth;
    hint.style.animation = '';
  };

  // Click a paint to pour one part into the bowl yourself.
  async function userPour(id) {
    hideHint();
    pausedUntil = Date.now() + 9000;
    await pour(id);
    const total = Object.values(recipe).reduce((t, n) => t + n, 0) || 0;
    recipe = total >= 12 ? { [id]: 1 } : { ...recipe, [id]: (recipe[id] || 0) + 1 };
    paintBowl([PAINT_BY_ID[id].hex]);
    track('hero-pour', { paint: id });
  }
  bowl.addEventListener('click', () => {
    hideHint();
    pausedUntil = Date.now() + 9000;
    recipe = {};
    paintBowl();
    splash('#FFFFFF');
  });

  if (calm) return;
  setInterval(demo, 3600);

  // Gentle parallax: blobs drift toward the pointer by different depths.
  art.addEventListener('pointermove', (e) => {
    const r = art.getBoundingClientRect();
    stage.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    stage.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  });
  art.addEventListener('pointerleave', () => {
    stage.style.setProperty('--px', '0');
    stage.style.setProperty('--py', '0');
  });
}

/* ==========================================================================
   Mobile menu (native popover, with a class-toggle fallback)
   ========================================================================== */
function initNav() {
  const menu = $('#site-menu');
  const btn = $('.menu-btn');
  const supported = typeof menu.showPopover === 'function';
  const setOpen = (open) => {
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  setOpen(false);

  if (supported) {
    menu.addEventListener('toggle', (e) => {
      setOpen(e.newState === 'open');
      if (e.newState === 'open') track('mobile-menu-open');
    });
  } else {
    menu.removeAttribute('popover');
    menu.classList.add('no-popover');
    btn.addEventListener('click', () => setOpen(menu.classList.toggle('is-open')));
  }
  menu.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => {
    if (supported && menu.matches(':popover-open')) menu.hidePopover();
    else if (menu.classList.contains('is-open')) setOpen(menu.classList.toggle('is-open'));
  }));
}

/* ==========================================================================
   Light / dark theme toggle (the head script already applied a saved choice)
   ========================================================================== */
function initTheme() {
  const btn = $('.theme-toggle');
  if (!btn) return;
  const root = document.documentElement;
  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  const current = () => root.dataset.theme || (systemDark.matches ? 'dark' : 'light');
  const sync = () => btn.setAttribute('aria-pressed', String(current() === 'dark'));
  sync();
  systemDark.addEventListener('change', sync);
  btn.addEventListener('click', () => {
    const next = current() === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('mixy.theme', next); } catch { /* private mode */ }
    sync();
    track('theme-toggle', { theme: next });
  });
}

/* ---------- Boot: each page only starts the parts it contains ---------- */
initNav();
initTheme();
if ($('#hero-blobs')) initHero();
if ($('#paint-list')) initMixer();
if ($('#target-color')) initMatch();
if ($('#photo-canvas')) initPhoto();
if ($('#chart-table')) initChart();
initLearn();

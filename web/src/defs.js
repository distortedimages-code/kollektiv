// KOLLEKTIV — what the engine knows, as the page names it: the scales, the machines and their pages of knobs, the strip,
// the project's settings. Knob values are 0..1 everywhere (as the engine keeps them).
import { IMPAKT_PARAM as P, IMPAKT_DEFAULTS, IMPAKT_PRESETS } from './data/impakt_presets.js';
import { KITS } from './data/kits.js';
import { IMPAKT_LFO } from './lfo_tables.js';
import { FMT as AFMT, PHRASES, STYLES, HARMS, GROOVES } from './algo.js';
export { P, IMPAKT_PRESETS, KITS };

// ---------------------------------------------------------------------------------------------------------- scales
export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const SCALES = [
  { id: 'MINOR', short: 'MIN', name: 'MINOR', iv: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'MAJOR', short: 'MAJ', name: 'MAJOR', iv: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'DORIAN', short: 'DOR', name: 'DORIAN', iv: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'PHRYGIAN', short: 'PHR', name: 'PHRYGIAN', iv: [0, 1, 3, 5, 7, 8, 10] },
  { id: 'LYDIAN', short: 'LYD', name: 'LYDIAN', iv: [0, 2, 4, 6, 7, 9, 11] },
  { id: 'MIXO', short: 'MIXO', name: 'MIXOLYDIAN', iv: [0, 2, 4, 5, 7, 9, 10] },
  { id: 'LOCRIAN', short: 'LOC', name: 'LOCRIAN', iv: [0, 1, 3, 5, 6, 8, 10] },
  { id: 'HARMMIN', short: 'HMIN', name: 'HARM. MINOR', iv: [0, 2, 3, 5, 7, 8, 11] },
  { id: 'MELMIN', short: 'MMIN', name: 'MEL. MINOR', iv: [0, 2, 3, 5, 7, 9, 11] },
  { id: 'PHRDOM', short: 'PDOM', name: 'PHRYG. DOM', iv: [0, 1, 4, 5, 7, 8, 10] },
  { id: 'HUNGMIN', short: 'HUNG', name: 'HUNG. MINOR', iv: [0, 2, 3, 6, 7, 8, 11] },
  { id: 'PENTMIN', short: 'PMIN', name: 'PENTA MINOR', iv: [0, 3, 5, 7, 10] },
  { id: 'PENTMAJ', short: 'PMAJ', name: 'PENTA MAJOR', iv: [0, 2, 4, 7, 9] },
  { id: 'BLUES', short: 'BLUE', name: 'BLUES', iv: [0, 3, 5, 6, 7, 10] },
  { id: 'INSEN', short: 'INSN', name: 'IN SEN', iv: [0, 1, 5, 7, 10] },
  { id: 'HIRAJ', short: 'HIRA', name: 'HIRAJOSHI', iv: [0, 2, 3, 7, 8] },
  { id: 'WHOLE', short: 'WHOL', name: 'WHOLE TONE', iv: [0, 2, 4, 6, 8, 10] },
  { id: 'DIM', short: 'DIM', name: 'DIMINISHED', iv: [0, 2, 3, 5, 6, 8, 9, 11] },
  { id: 'CHROM', short: 'CHRO', name: 'CHROMATIC', iv: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
];
export const scaleOf = id => SCALES.find(s => s.id === id) || SCALES[0];
// a degree of the scale (0 = the root; any integer, octaves included) in semitones over the root
export function degToSemi(deg, iv) {
  const n = iv.length, o = Math.floor(deg / n), i = deg - o * n;
  return iv[i] + 12 * o;
}
// the scale's pitch classes (bit 0 = C), on its root
export function scaleMask(root, iv) { let m = 0; for (const s of iv) m |= 1 << ((root + s) % 12); return m; }

// ---------------------------------------------------------------------------------------------------------- formats
const pct = v => Math.round(v * 100) + '%';
const off = f => v => v < 0.005 ? 'OFF' : f(v);
const list = (L) => v => L[Math.min(L.length - 1, Math.floor(v * L.length))];
const sec = s => s < 1 ? Math.round(s * 1000) + 'ms' : s.toFixed(s < 10 ? 2 : 1) + 's';
const bip = (range, unit = '') => v => { const x = Math.round((v - 0.5) * 2 * range); return (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x) + unit; };
const hz = h => h >= 1000 ? (h / 1000).toFixed(h < 10000 ? 1 : 0) + 'k' : Math.round(h) + '';
export const F = { pct, off, list, sec, bip, hz };
// a knob: { id, label, src: 'ip' (IMPAKT's settings) | 'kp' (the machine's own) | 'st' (the strip) | 'tr' (the page's),
// key: its number there, fmt, steps (a list: the knob clicks through them), bip (drawn from its middle), def }
const k = (label, src, key, fmt = pct, more = {}) => ({ label, src, key, fmt, ...more });
const st = n => ({ steps: n });

const EP_FAM = ['BASIC', 'PULSE', 'HARM', 'VOX', 'RAND', 'LOGIC', 'FM', 'PERC'];
const EP_NAMES = [
  { b: ['SIN', 'TRI', 'SAW', 'SQR', 'P25', 'HSIN', 'ASIN', 'RAMP'], c: ['RAW', '+OCT', 'FOLD', 'CLIP', 'POW', 'MIRR', 'QNT', 'PD'] },
  { b: [0, 1, 2, 3, 4, 5, 6, 7].map(b => '≥' + Math.round((b * 8 + 1) / 65 * 100) + '%'), c: [0, 1, 2, 3, 4, 5, 6, 7].map(c => 'W' + (c + 1)) },
  { b: ['SAW', 'SQR', 'EQUAL', 'OCT', 'ORGAN', 'ODD', 'HIGH', 'PRIME'], c: ['1 P', '2 P', '3 P', '4 P', '6 P', '8 P', '16 P', '64 P'] },
  { b: ['A', 'E', 'I', 'O', 'U', 'AE', 'ER', 'M'], c: [0, 1, 2, 3, 4, 5, 6, 7].map(c => Math.round(55 * Math.pow(2, c * 3 / 7)) + 'Hz') },
  { b: [1, 2, 3, 4, 5, 6, 7, 8].map(s => 'SEED ' + s), c: ['RAW', 'H2', 'H4', 'H8', 'H16', 'H32', 'S16', 'S6'] },
  { b: ['XOR', 'MUL', 'AND', 'REV', 'GRAY', 'OR', 'POP', 'SQR'], c: [1, 2, 3, 4, 5, 6, 7, 8].map(k => 'K' + k) },
  { b: ['1:1', '1:2', '1:3', '2:1', '3:2', '1:4', '3:1', '5:2'], c: ['I .5', 'I 1', 'I 1.5', 'I 2', 'I 3', 'I 4', 'I 6', 'I 8'] },
  { b: ['KICK', 'SNARE', 'TICKS', 'STAIR', 'DECAY', 'BURST', 'SINC', 'METAL'], c: [1, 2, 3, 4, 5, 6, 7, 8].map(s => 'SHP ' + s) }];
const HALO_SHAPES = ['5TH', 'SUS2', 'SUS4', 'TRI', 'ADD9', '7TH', '9TH', '11TH', '6/9', 'QRTL', '5THS', 'CLST'];
const HALO_PROGS = ['OFF', 'AEON', 'DUSK', 'TIDE', 'VAMP', 'DAWN', 'FALL', 'RISE', '4THS', 'AMBR', 'SLIP', 'MEDI',
  'CANON', 'AXIS', '50S', 'CADN', 'TURN', 'II-V', 'ROYL', 'EPIC', 'FOLIA', 'ROMA', 'HYMN', 'PEDL', 'TIN↓', 'TIN↑', 'MIRR',
  'NAPL', 'VEIL', 'LIFT', 'ANDA', 'HAZE', 'DORN', 'NOIR', 'STAIR', 'WALK'];
const HALO_MODES = ['KEY', 'AEOL', 'DOR', 'PHRY', 'LYD', 'MIXO', 'ION', 'HARM', 'MPNT', 'WHOL', 'HIRA', 'OCTA'];
const HALO_WAVES = ['SINE', 'SOFT', 'SAW', 'PLS', 'GLAS', 'METL'];
const CHOIR_VOWELS = ['MM', 'OO', 'OH', 'AH', 'EH', 'EE'], CHOIR_PARTS = ['SOLO', '+3RD', '+5TH', 'TRIAD', '-3RD', '-OCT'];
const CHOIR_SHIMS = ['OFF', 'OCT↑', '5TH↑', 'OCT↓'];
const morph = L => v => { const w = Math.min(1, Math.max(0, v)) * (L.length - 1), i = Math.round(w); return Math.abs(w - i) < 0.1 ? L[i] : L[Math.floor(w)] + '›' + L[Math.min(L.length - 1, Math.floor(w) + 1)]; };
const tune = bip(24);
const dec10 = v => v >= 0.99 ? 'HOLD' : sec(0.01 * Math.pow(400, v));
// (0.2.0) the HEX kit's texts (IMPAKT's: the noise filter's cutoff, BEND: right of 12 o'clock the hit drops, BAL)
const hexF = v => hz(150 * Math.pow(93, v));
const bend = v => { const o = (v - 0.5) * 4; return Math.abs(o) < 0.04 ? 'FLAT' : (o > 0 ? '↓ ' : '↑ ') + Math.abs(o).toFixed(1) + 'oct'; };
const bal = v => v < 0.02 ? 'TONE' : v > 0.98 ? 'NOISE' : 'N ' + Math.round(v * 100) + '%';
// SY·RAW's and the HEX kit's voice filter (IMPAKT's track filter: MS-20, its envelope). TYPE keeps IMPAKT's values
const VF_KNOBS = () => [k('TYPE', 'ip', P.FTYP, list(['LP', 'BP', 'HP']), { vals: [0.125, 0.375, 0.625] }), k('CUTOFF', 'ip', P.FREQ, v => v >= 0.995 ? 'OPEN' : hz(20 * Math.pow(2, v * 9.9658))),
  k('RESO', 'ip', P.RES), k('ENV', 'ip', P.FENV, v => { const x = Math.round((v - 0.5) * 200); return x === 0 ? '0' : (x > 0 ? '+' : '−') + Math.abs(x) + '%'; }, { bip: true }),
  k('ENV DEC', 'ip', P.FDEC, v => sec(0.005 * Math.pow(400, v)))];

// ---- REPLIK8 (0.3.0): its modes and their pages. SAMPLER plays one sample on the keys (SYNC fits it to the tempo),
// SLICER cuts one onto the pads (at its transients or on a grid), GRANULAR freezes and stretches one (the spectral
// voice), KIT plays sixteen
export const RK = { TUNE: 1, START: 2, ATK: 5, DEC: 6, KIT: 15, SPEED: 16, GRAN: 17, GPOS: 18, GSPD: 19, GWIN: 20, GSMR: 21, GJIT: 22, GBLUR: 23, GSHIM: 24, GWIDE: 25, GREL: 26 };
export const RK_MODES = ['SAMPLER', 'SLICER', 'GRANULAR', 'KIT'];
export const SYNC_BEATS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64];
export const SLICE_DIVS = [2, 4, 8, 12, 16];
const RK_FILTERS = ['OFF', 'MOOG', 'MS-20', 'SEM', 'OSCAR', 'WASP', 'POLIVOKS'];
const RK_SAMPLE = { id: 'SAMPLE', knobs: [k('TUNE', 'kp', 1, tune, { bip: true }), k('START', 'kp', 2), k('LOOP', 'kp', 3, list(['OFF', 'LOOP']), st(2)), k('ALIASING', 'kp', 4, off(pct)),
  k('ATTACK', 'kp', 5, v => sec(0.0005 + 0.8 * v * v)), k('DECAY', 'kp', 6, v => v >= 0.98 ? 'HOLD' : sec(0.02 * Math.pow(300, v))), k('DIRECTION', 'kp', 7, list(['FWD', 'REV']), st(2)),
  k('FILTER', 'kp', 8, list(RK_FILTERS), st(7))] };
const RK_FILTER = { id: 'FILTER', knobs: [k('FILTER', 'kp', 8, list(RK_FILTERS), st(7)), k('CUTOFF', 'kp', 9, v => hz(20 * Math.pow(2, v * 10))),
  k('RESO', 'kp', 10), k('ENV', 'kp', 11, bip(7, 'oct'), { bip: true }), k('ENV DEC', 'kp', 12, v => sec(0.01 * Math.pow(300, v))), k('DRIVE', 'kp', 13, off(pct)),
  k('TYPE', 'kp', 14, list(['LP', 'BP', 'HP', 'NOTCH']), st(4))] };
// SYNC: the sample's length in beats brought onto the project's tempo, by PITCH (faster is higher) or by STRETCH
// (KOLLEKTIV's own, its attacks kept)
const RK_SYNC = { id: 'SYNC', knobs: [k('SYNC', 'sy', 'mode', list(['OFF', 'PITCH', 'STRETCH']), st(3)), k('BEATS', 'sy', 'beats', v => String(SYNC_BEATS[Math.min(11, Math.floor(v * 12))]), st(12)),
  k('TRANSIENTS', 'sy', 'sens', pct), k('TUNE', 'kp', 1, tune, { bip: true }), k('START', 'kp', 2), k('LOOP', 'kp', 3, list(['OFF', 'LOOP']), st(2)),
  k('DECAY', 'kp', 6, v => v >= 0.98 ? 'HOLD' : sec(0.02 * Math.pow(300, v))), k('ALIASING', 'kp', 4, off(pct))] };
const grSpeed = v => v < 0.01 ? 'FREEZE' : '×' + (0.004 * Math.pow(250, v)).toFixed(v < 0.4 ? 3 : 2);
const RK_GRAIN = { id: 'GRAIN', knobs: [k('POSITION', 'kp', 18, pct), k('SPEED', 'kp', 19, grSpeed), k('WINDOW', 'kp', 20, list(['46ms', '93ms', '186ms', '372ms']), st(4)),
  k('SMEAR', 'kp', 21, pct), k('SCATTER', 'kp', 22, off(pct)), k('BLUR', 'kp', 23, off(pct)), k('SHIMMER', 'kp', 24, off(pct)), k('WIDTH', 'kp', 25, off(pct))] };
const RK_GENV = { id: 'ENV', knobs: [k('ATTACK', 'kp', 5, v => sec(0.002 + 4 * v * v)), k('DECAY', 'kp', 6, v => v >= 0.98 ? 'HOLD' : sec(0.05 * Math.pow(200, v))),
  k('RELEASE', 'kp', 26, v => sec(0.05 * Math.pow(160, v))), k('TUNE', 'kp', 1, tune, { bip: true })] };
const RK_SLICES = { id: 'SLICES', custom: 'slices', knobs: [k('TUNE', 'kp', 1, tune, { bip: true }), k('ATTACK', 'kp', 5, v => sec(0.0005 + 0.8 * v * v)),
  k('DECAY', 'kp', 6, v => v >= 0.98 ? 'HOLD' : sec(0.02 * Math.pow(300, v))), k('DIRECTION', 'kp', 7, list(['FWD', 'REV']), st(2))] };
export function replikPages(mode) {
  if (mode === 'SLICER') return [RK_SLICES, RK_SAMPLE, RK_FILTER];
  if (mode === 'GRANULAR') return [RK_GRAIN, RK_GENV];
  if (mode === 'KIT') return [RK_SAMPLE, RK_FILTER];
  return [RK_SYNC, RK_SAMPLE, RK_FILTER];
}
// GRANULAR's first settings: a frozen, wide, slowly blurred pad
export const GRAN_DEFAULT = { 18: 0.3, 19: 0, 20: 0.625, 21: 1, 22: 0.08, 23: 0.35, 24: 0, 25: 0.6, 26: 0.45, 5: 0.25, 6: 1 };

export const MACHINES = [
  { id: 'EPROM', name: 'EPROM', long: '8-BIT ROM · ANALOG VCO', mono: true, base: 48, color: '#ffb000',
    pages: [
      { id: 'ROM', knobs: [k('FAMILY', 'ip', P.A, list(EP_FAM), st(8)), k('WAVE B', 'ip', P.B, null, { ...st(8), fmtx: 'epb' }), k('WAVE C', 'ip', P.C, null, { ...st(8), fmtx: 'epc' }),
        k('SYNC', 'ip', P.D, v => v < 0.02 ? 'OFF' : '×' + (1 + 7 * (v - 0.02) / 0.98).toFixed(2)), k('FM', 'ip', P.E, off(pct)),
        k('DECAY', 'ip', P.DEC, dec10), k('TUNE', 'ip', P.TUNE, tune, { bip: true }), k('STEP', 'ip', P.S8, list(['256', '128', '64', '32', '16', '8']), st(6))] },
      { id: 'VCO', knobs: [k('BITS', 'ip', P.S9, list(['8', '7', '6', '5', '4', '3', '2', '1']), st(8)),
        k('TAP', 'ip', P.S10, list(['OFF', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0']), st(9)), k('SUB', 'ip', P.S12, off(pct)), k('DAC', 'ip', P.S13, off(pct)),
        k('TONE', 'ip', P.S14, v => v >= 0.995 ? 'OPEN' : hz(400 * Math.pow(2, v * 5.6))), k('FM RATIO', 'ip', P.S1, list(['¼', '½', '1', '1½', '2', '2½', '3', '4', '5', '6', '7', '8']), st(12)),
        k('PITCH ENV', 'ip', P.S5, bip(48), { bip: true }), k('DRIFT', 'ip', P.S7, off(pct))] },
      { id: 'SCAN', knobs: [k('PATH', 'ip', P.S15, list(['C', 'B', 'A', 'BC', 'ABC']), st(5)), k('SPAN', 'ip', P.S16, bip(7), { bip: true }),
        k('MODE', 'ip', P.S17, list(['POS', 'ENV', 'RAMP', 'TRI', 'SAW', 'RND']), st(6)), k('TIME', 'ip', P.S18, v => sec(0.005 * Math.pow(2000, v))),
        k('LOCK', 'ip', P.S19, list(['FREE', 'TEMPO']), st(2)), k('TRIG', 'ip', P.S20, list(['HIT', 'RUN']), st(2)),
        k('MORPH', 'ip', P.S21, v => v < 0.005 ? 'JUMP' : pct(v)), k('SWEEP', 'ip', P.S3, off(v => '+' + (12 * v * v).toFixed(1)))] },
    ] },
  { id: 'HALO', name: 'HALO', long: 'CHORD PADS · PROGRESSIONS', mono: true, chord: true, tie: true, base: 48, color: '#ffd84a',
    pages: [
      { id: 'CHORD', knobs: [k('CHORD', 'ip', P.A, list(HALO_SHAPES), st(12)), k('PROGRESS', 'ip', P.B, list(HALO_PROGS), st(36)), k('SPREAD', 'ip', P.C),
        k('WAVE', 'ip', P.D, morph(HALO_WAVES)), k('BLOOM', 'ip', P.E, off(pct)), k('RELEASE', 'ip', P.DEC, v => sec(0.05 * Math.pow(400, v))),
        k('HARMONY', 'ip', P.HARM, list(['FREE', 'PURE', 'LEAD']), st(3)), k('TUNE', 'ip', P.TUNE, tune, { bip: true })] },
      { id: 'VOICE', knobs: [k('SWELL', 'ip', P.HSWL, v => sec(0.005 * Math.pow(1600, v))), k('GLIDE', 'ip', P.HGLD, off(v => sec(0.02 * Math.pow(100, v)))),
        k('MODE', 'ip', P.HMOD, list(HALO_MODES), st(12)), k('INVERT', 'ip', P.HINV), k('DRIFT', 'ip', P.HDRF, off(pct)), k('AIR', 'ip', P.HAIR, off(pct)),
        k('WIDE', 'ip', P.HWID, off(pct)), k('FAN', 'ip', P.S3, off(v => sec(0.02 * Math.pow(150, v))))] },
      { id: 'TONE', knobs: [k('UNISON', 'ip', P.HUNI, off(pct)), k('SUB', 'ip', P.HSUB, off(pct)), k('CUT', 'ip', P.HCUT, v => v >= 0.995 ? 'OPEN' : pct(v)),
        k('OPEN', 'ip', P.HOPN, off(pct)), k('VIBRATO', 'ip', P.HVIB, off(pct)), k('WARM', 'ip', P.HWRM, off(pct)), k('DETUNE', 'ip', P.GDTN, off(pct)), k('DROPOUT', 'ip', P.GDRP, off(pct))] },
    ] },
  { id: 'CHOIR', name: 'CHOIR', long: 'SUNG VOICE · ITS OWN SPACE', mono: true, tie: true, base: 60, color: '#fff2b0',
    pages: [
      { id: 'SING', knobs: [k('VOWEL', 'ip', P.A, morph(CHOIR_VOWELS)), k('GLIDE', 'ip', P.B, off(v => sec(0.03 * Math.pow(50, v)))), k('BREATH', 'ip', P.C, off(pct)),
        k('VIBRATO', 'ip', P.D, off(v => Math.round(80 * v * v) + 'ct')), k('SINGERS', 'ip', P.E, v => (1 + 3 * v).toFixed(1)), k('RELEASE', 'ip', P.DEC, v => sec(0.05 * Math.pow(2, v * 7))),
        k('PARTS', 'ip', P.CPRT, list(CHOIR_PARTS), st(6)), k('TUNE', 'ip', P.TUNE, tune, { bip: true })] },
      { id: 'VOICE', knobs: [k('SWELL', 'ip', P.CSWL, v => sec(0.02 * Math.pow(2, v * 7))), k('FORMANT', 'ip', P.CFRM, v => Math.abs(v - 0.5) < 0.02 ? 'ALTO' : '×' + Math.pow(2, (v - 0.5) * 0.6).toFixed(2), { bip: true }), k('EFFORT', 'ip', P.CEFF),
        k('VIB RATE', 'ip', P.CVRT, v => (4.2 + 3 * v).toFixed(1) + 'Hz'), k('SCOOP', 'ip', P.CSCP, off(pct)), k('DRIFT', 'ip', P.CDRF, off(pct)),
        k('SPACE', 'ip', P.CSPC, off(pct)), k('SHIMMER', 'ip', P.CSHM, list(CHOIR_SHIMS), st(4))] },
      { id: 'SPACE', knobs: [k('MIX', 'ip', P.CSPC, off(pct)), k('SIZE', 'ip', P.CSIZ), k('DECAY', 'ip', P.CDCY), k('DAMP', 'ip', P.CDMP),
        k('MOVE', 'ip', P.CMOD), k('SHIMMER', 'ip', P.CSHM, list(CHOIR_SHIMS), st(4)), k('PRE', 'ip', P.CPRE, v => Math.round(Math.pow(0.65 * v, 2) * 500) + 'ms'), k('TUNE', 'ip', P.TUNE, tune, { bip: true })] },
    ] },
  { id: 'TAURUS', name: 'TAURUS', long: 'BASS PEDALS · LADDER', mono: true, base: 36, color: '#ff8a00',
    pages: [
      { id: 'BASS', knobs: [k('VOICE', 'kp', 0, list(['TAURUS', 'BASS', 'TUBA', 'TRI', 'SHARK', 'SAW', 'SQUARE', 'WIDE', 'NARROW']), st(9)),
        k('BEAT', 'kp', 1, v => v < 0.005 ? 'LOCKED' : Math.round(50 * v * v) + 'ct'), k('MIX', 'kp', 2, v => v < 0.5 ? 'B ' + Math.round(v * 200) + '%' : v < 0.505 ? 'A=B' : 'HOT ' + Math.round((v - 0.5) * 200) + '%'),
        k('CUTOFF', 'kp', 3, v => hz(30 * Math.pow(2, v * 8.5))), k('EMPHASIS', 'kp', 4), k('CONTOUR', 'kp', 5, v => v < 0.49 ? 'SWELL' : v > 0.51 ? Math.round((v - 0.5) * 14) + 'oct' : 'OFF', { bip: true }),
        k('DECAY', 'kp', 6, v => sec(0.05 * Math.pow(2, v * 5.807))), k('GLIDE', 'kp', 7, off(v => sec(0.5 * v * v)))] },
    ] },
  { id: 'MUTANT', name: 'MUTANT', long: 'CHAOTIC FM · FOLDER', base: 60, color: '#ff3b2f',
    pages: [
      { id: 'FM', knobs: [k('RATIO', 'kp', 0, list(['1:1', '1:2', '2:1', '2:3', '3:1', '1:3', '½:1', '1½:3', '2:5', '3½:7', '√2:2', 'e:√2', '.71:π', '4.2:½', '5.2:7.4', '11:.27']), st(16)),
        k('INDEX', 'kp', 1), k('CHAOS', 'kp', 2, off(pct)), k('FOLD', 'kp', 3, off(pct)), k('MOTION', 'kp', 4, off(pct)), k('BITE', 'kp', 5, off(pct)),
        k('DECAY', 'kp', 6, v => v >= 0.98 ? 'HOLD' : sec(0.03 * Math.pow(200, v))), k('MUTATE', 'kp', 7, off(pct))] },
      { id: 'MORE', knobs: [k('ATTACK', 'kp', 8, v => sec(0.0008 + 0.4 * v * v)), k('SPREAD', 'kp', 9, off(pct))] },
    ] },
  // (0.3.0: nr, the sample's own pitch on the scale's first degree: a loop plays as recorded)
  { id: 'REPLIK8', name: 'REPLIK8', long: 'SAMPLER · SLICER · GRANULAR', base: 60, nr: true, color: '#e4e4e0', sampler: true,
    pages: [RK_SAMPLE, RK_FILTER] },
  // (0.2.0) IMPAKT's raw VA, through IMPAKT's voice filter
  { id: 'SY·RAW', name: 'SY·RAW', long: 'RAW VA · SYNC · SWARM', mono: true, base: 36, color: '#ffc640',
    pages: [
      { id: 'VA', knobs: [k('WAVE', 'ip', P.A, v => v < 0.02 ? 'SAW' : v > 0.98 ? 'PULSE' : 'S›P ' + pct(v)), k('DETUNE', 'ip', P.B, off(v => Math.round(v * v * 50) + 'ct')),
        k('SYNC', 'ip', P.C, v => v <= 0.01 ? 'OFF' : '×' + (1 + 7 * v).toFixed(2)), k('SWARM', 'ip', P.D, off(pct)), k('SUB', 'ip', P.E, off(pct)),
        k('WIDTH', 'ip', P.F, v => Math.round((0.5 - 0.45 * v) * 100) + '%'), k('DECAY', 'ip', P.DEC, dec10), k('TUNE', 'ip', P.TUNE, tune, { bip: true })] },
      { id: 'FILTER', knobs: VF_KNOBS() },
    ] },
  // the HEX kit: IMPAKT's hexagonal-pad analog drums (triangle VCO + transistor noise through a 4-pole, BAL between
  // them, CLICK, BEND timed by DECAY; harder hits brighter); they play the scale's degrees from their own pitch
  { hidden: true, id: 'HEX·BD', name: 'HEX·BD', long: 'HEX ANALOG KICK · NOISE · BEND', mono: true, base: 60, nr: true, drum: true, color: '#ff9d2e',
    pages: [
      { id: 'KICK', knobs: [k('FILTER', 'ip', P.A, hexF), k('BEND', 'ip', P.B, bend, { bip: true }), k('BALANCE', 'ip', P.C, bal), k('CLICK', 'ip', P.D),
        k('SWEEP', 'ip', P.E, off(pct)), k('ATTACK', 'ip', P.F, off(v => (2 * v).toFixed(1) + 'oct')), k('DECAY', 'ip', P.DEC, v => sec(0.05 * Math.pow(40, v))), k('TUNE', 'ip', P.TUNE, tune, { bip: true })] },
      { id: 'FILTER', knobs: VF_KNOBS() },
    ] },
  { hidden: true, id: 'HEX·SD', name: 'HEX·SD', long: 'HEX ANALOG SNARE · NOISE · RIM', mono: true, base: 60, nr: true, drum: true, color: '#ff7b2e',
    pages: [
      { id: 'SNARE', knobs: [k('FILTER', 'ip', P.A, hexF), k('BEND', 'ip', P.B, bend, { bip: true }), k('BALANCE', 'ip', P.C, bal), k('CLICK', 'ip', P.D),
        k('RESO', 'ip', P.E), k('RIM', 'ip', P.F, off(pct)), k('DECAY', 'ip', P.DEC, v => sec(0.04 * Math.pow(40, v))), k('TUNE', 'ip', P.TUNE, tune, { bip: true })] },
      { id: 'FILTER', knobs: VF_KNOBS() },
    ] },
  { hidden: true, id: 'HEX·TM', name: 'HEX·TM', long: 'HEX ANALOG TOMS · NOISE · BEND', mono: true, base: 60, nr: true, drum: true, color: '#ffae5e',
    pages: [
      { id: 'TOMS', knobs: [k('FILTER', 'ip', P.A, hexF), k('BEND', 'ip', P.B, bend, { bip: true }), k('BALANCE', 'ip', P.C, bal), k('CLICK', 'ip', P.D),
        k('SWEEP', 'ip', P.E, off(pct)), k('SIZE', 'ip', P.F, list(['HI', 'MID', 'LOW']), st(3)), k('DECAY', 'ip', P.DEC, v => sec(0.06 * Math.pow(50, v))), k('TUNE', 'ip', P.TUNE, tune, { bip: true })] },
      { id: 'FILTER', knobs: VF_KNOBS() },
    ] },
  // JUNO: KOLLEKTIV's own homage to the six-voice polysynth of 1984 (core/kv_engine.cpp)
  { id: 'JUNO', name: 'JUNO', long: 'SIX VOICES · DCO · CHORUS', base: 48, color: '#ff5a3c',
    pages: [
      { id: 'DCO', knobs: [k('RANGE', 'kp', 0, list(["16'", "8'", "4'"]), st(3)), k('SAW', 'kp', 1, list(['OFF', 'ON']), st(2)), k('PULSE', 'kp', 2, list(['OFF', 'ON']), st(2)),
        k('PWM', 'kp', 3, v => Math.round((0.5 - 0.45 * v) * 100) + '%'), k('PWM SRC', 'kp', 4, list(['MAN', 'LFO']), st(2)), k('SUB', 'kp', 5, off(pct)), k('NOISE', 'kp', 6, off(pct)),
        k('LFO › DCO', 'kp', 7, off(pct))] },
      { id: 'VCF', knobs: [k('CUTOFF', 'kp', 8, v => hz(8 * Math.pow(2, v * 11.25))), k('RESO', 'kp', 9), k('ENV', 'kp', 10, v => { const x = Math.round((v - 0.5) * 200); return x === 0 ? '0' : (x > 0 ? '+' : '−') + Math.abs(x) + '%'; }, { bip: true }),
        k('LFO › VCF', 'kp', 11, off(pct)), k('KYBD', 'kp', 12, off(pct)), k('HPF', 'kp', 13, list(['BOOST', 'FLAT', 'CUT 1', 'CUT 2']), st(4)),
        k('VCA', 'kp', 14, list(['ENV', 'GATE']), st(2)), k('CHORUS', 'kp', 15, list(['OFF', 'I', 'II', 'I+II']), st(4))] },
      { id: 'ENV', knobs: [k('ATTACK', 'kp', 16, v => sec(0.0015 * Math.pow(2000, v))), k('DECAY', 'kp', 17, v => sec(0.003 * Math.pow(4000, v))), k('SUSTAIN', 'kp', 18),
        k('RELEASE', 'kp', 19, v => sec(0.003 * Math.pow(4000, v))), k('LFO RATE', 'kp', 20, v => (0.1 * Math.pow(300, v)).toFixed(v < 0.4 ? 2 : 1) + 'Hz'),
        k('LFO DELAY', 'kp', 21, off(v => sec(3 * v * v))), k('DRIFT', 'kp', 22, off(pct)), k('CHORUS', 'kp', 15, list(['OFF', 'I', 'II', 'I+II']), st(4))] },
    ] },
];
// (0.10.0) 909·OVR: sixteen pads (core kv_909.cpp), six pages
export const V909_PADS = ['KICK', 'SNARE', 'CLAP', 'RIM', 'CL HAT', 'OP HAT', 'RIDE', 'CRASH', 'LOW TOM', 'MID TOM', 'HI TOM', 'KICK LONG', 'SNARE TIGHT', 'PEDAL HAT', 'BELL', 'ZAP'];
const v9 = (label, key, fmt = pct, more = {}) => k(label, 'kp', key, fmt, more);
const v9tune = (lo, oct) => v => hz(lo * Math.pow(2, v * oct)) + 'Hz';
MACHINES.push({ id: '909', name: '909·OVR', long: 'OVERVOLTED 909 · FM · AM FEEDBACK', base: 36, kit: true, drum: true, color: '#ff4a1c', pads: V909_PADS,
  pages: [
    { id: 'KICK', knobs: [v9('TUNE', 0, v9tune(30, 1.7)), v9('DECAY', 1, v => sec(0.035 * Math.pow(30, v))), v9('ATTACK', 2), v9('SWEEP', 3),
      v9('FM', 4, off(pct)), v9('AM', 5, off(pct)), v9('DRIVE', 6, off(pct)), v9('LEVEL', 7)] },
    { id: 'SNARE', knobs: [v9('TUNE', 8, v9tune(150, 1.3)), v9('TONE', 9), v9('SNAPPY', 10), v9('DECAY', 11), v9('FM', 12, off(pct)), v9('AM', 13, off(pct)),
      v9('DRIVE', 14, off(pct)), v9('LEVEL', 15)] },
    { id: 'TOMS', knobs: [v9('LOW', 16, v9tune(65, 1)), v9('MID', 17, v9tune(100, 1)), v9('HIGH', 18, v9tune(145, 1)), v9('DECAY', 19), v9('SWEEP', 20),
      v9('FM', 21, off(pct)), v9('DRIVE', 22, off(pct)), v9('LEVEL', 23)] },
    { id: 'METAL', knobs: [v9('CL HAT', 24), v9('OP HAT', 25), v9('METAL', 26, bip(100), { bip: true }), v9('TONE', 27), v9('BITS', 28, v => v < 0.01 ? 'CLEAN' : (8 - 5 * v).toFixed(1) + ' BIT'),
      v9('CRASH', 29), v9('RIDE', 30), v9('LEVEL', 31)] },
    { id: 'PERC', knobs: [v9('CLAP', 32), v9('SPREAD', 33), v9('CLAP TONE', 34), v9('RIM TUNE', 35, bip(100), { bip: true }), v9('RIM DRIVE', 36),
      v9('ZAP PITCH', 37), v9('ZAP DECAY', 38), v9('LEVEL', 39)] },
    { id: 'VOLT', knobs: [v9('VOLTAGE', 40, v => (9 + v * 9).toFixed(1) + 'V'), v9('FB FM', 41, off(pct)), v9('FB AM', 42, off(pct)), v9('DYNAMICS', 43),
      v9('ACCENT', 44, off(pct)), v9('PUNCH', 45, off(pct)), v9('SATURATE', 46, off(pct)), v9('VOLUME', 47)] },
  ] });
// (0.11.0) WEST: IMPAKT's west coast voice (EaseLFO's panel, its pulser, its five stages, BYOD's spring) on eight
// macros (core kv_engine.cpp westMacros), and a page of its choices
const WS_RATN = ['1', '2', '½', '3', '4', '1.5', '¾', '5/4', '3.5', '7', '√2', '1+√2', '2.76', '5.40', '8.93', '¼'];
MACHINES.push({ id: 'WEST', name: 'WEST', long: 'WEST COAST · FOLDS · LOW-PASS GATE · SPRING', mono: true, base: 48, color: '#5fd0c0',
  pages: [
    { id: 'MACRO', knobs: [k('FOLD', 'kp', 0), k('RING', 'kp', 1), k('RATIO', 'kp', 2, v => WS_RATN[Math.min(15, Math.floor(v * 16))] + (v > 0.55 ? ' METAL' : '')),
      k('BODY', 'kp', 3, v => v < 0.3 ? 'PLUCK ' + pct(v) : v > 0.7 ? 'BLOOM ' + pct(v) : pct(v)), k('BOUNCE', 'kp', 4, off(pct)), k('STAGES', 'kp', 5, off(pct)),
      k('CHAOS', 'kp', 6, off(pct)), k('SPACE', 'kp', 7, off(pct))] },
    { id: 'VOICE', knobs: [k('TUNE', 'kp', 8, tune, { bip: true }), k('SYMMETRY', 'kp', 9, bip(100), { bip: true }), k('WAVE', 'kp', 10, list(['TRI', 'SQR', 'SPIKE']), st(3)),
      k('FOLDER', 'kp', 11, list(['SINE', 'CELL']), st(2)), k('MOD WAVE', 'kp', 12, list(['SAW', 'SQR', 'TRI']), st(3)), k('GLIDE', 'kp', 13, off(pct)),
      k('LAYER', 'kp', 14, off(pct)), k('DRONE', 'kp', 15, off(pct))] },
  ] });
// (0.12.0) 808·OVR: the 909·OVR's way with the 1980 machine (core kv_808.cpp)
export const V808_PADS = ['KICK', 'SNARE', 'CLAP', 'RIM', 'CL HAT', 'OP HAT', 'CYMBAL', 'COWBELL', 'LO TOM', 'MID TOM', 'HI TOM', 'LO CONGA', 'MID CONGA', 'HI CONGA', 'CLAVES', 'MARACAS'];
const v8 = (label, key, fmt = pct, more = {}) => k(label, 'kp', key, fmt, more);
const v8tune = (lo, oct) => v => hz(lo * Math.pow(2, v * oct)) + 'Hz';
const VOLT_PAGE = { id: 'VOLT', knobs: [v8('VOLTAGE', 40, v => (9 + v * 9).toFixed(1) + 'V'), v8('FB FM', 41, off(pct)), v8('FB AM', 42, off(pct)), v8('DYNAMICS', 43),
  v8('ACCENT', 44, off(pct)), v8('PUNCH', 45, off(pct)), v8('SATURATE', 46, off(pct)), v8('VOLUME', 47)] };
MACHINES.push({ id: '808', name: '808·OVR', long: 'OVERVOLTED 808 · BOOM · FM · AM FEEDBACK', base: 36, kit: true, drum: true, color: '#ff7a1c', pads: V808_PADS,
  pages: [
    { id: 'KICK', knobs: [v8('TUNE', 0, v8tune(38, 1)), v8('DECAY', 1, v => sec(0.06 * Math.pow(40, v))), v8('TONE', 2), v8('SWEEP', 3),
      v8('FM', 4, off(pct)), v8('AM', 5, off(pct)), v8('DRIVE', 6, off(pct)), v8('LEVEL', 7)] },
    { id: 'SNARE', knobs: [v8('TUNE', 8, v8tune(160, 0.8)), v8('TONE', 9), v8('SNAPPY', 10), v8('DECAY', 11), v8('FM', 12, off(pct)), v8('AM', 13, off(pct)),
      v8('DRIVE', 14, off(pct)), v8('LEVEL', 15)] },
    { id: 'TOMS', knobs: [v8('LOW', 16, v8tune(75, 1)), v8('MID', 17, v8tune(110, 1)), v8('HIGH', 18, v8tune(160, 1)), v8('DECAY', 19), v8('NOISE', 20, off(pct)),
      v8('FM', 21, off(pct)), v8('DRIVE', 22, off(pct)), v8('LEVEL', 23)] },
    { id: 'METAL', knobs: [v8('CL HAT', 24), v8('OP HAT', 25), v8('CYMBAL', 26), v8('CYM TONE', 27), v8('METAL', 28, bip(100), { bip: true }),
      v8('COWBELL', 29, v => hz(540 * Math.pow(2, v - 0.5)) + 'Hz'), v8('CB DECAY', 30), v8('LEVEL', 31)] },
    { id: 'PERC', knobs: [v8('CLAP', 32), v8('SPREAD', 33), v8('RIM TUNE', 34, bip(100), { bip: true }), v8('CLAVES', 35, bip(100), { bip: true }),
      v8('MARACAS', 36), v8('CONGAS', 37, bip(100), { bip: true }), v8('DRIVE', 38, off(pct)), v8('LEVEL', 39)] },
    VOLT_PAGE,
  ] });
export const V808_DEFAULT = [0.4, 0.5, 0.4, 0.3, 0.1, 0.05, 0.3, 0.8,  0.5, 0.5, 0.55, 0.45, 0.15, 0.1, 0.25, 0.7,
  0.5, 0.5, 0.5, 0.5, 0.35, 0.05, 0.25, 0.7,  0.4, 0.5, 0.55, 0.5, 0.5, 0.5, 0.4, 0.6,  0.5, 0.5, 0.5, 0.5, 0.4, 0.5, 0.3, 0.7,
  0.4, 0.12, 0.08, 0.6, 0.5, 0.35, 0.35, 0.75];
// (0.12.0) SDS·8: Simmons' five channels (MIFM1's SDS voice), sixteen pads, the BRAIN (core kv_sds.cpp)
export const SDS_RATIOS = ['0.5', '0.75', '1', '1.41', '1.5', '1.59', '2', '2.76', '3', '3.5', '5.4', '7.1'];
// (0.13.0) FM and VOLT at rest: the SDS·8 of 0.12.0 (what an older jam's SDS·8 is given)
export const SDS_EXT = [0, 0, 0, 2.5 / 12, 0.5, 0, 0, 0,  0, 0, 0, 0, 0, 0, 0, 0];
export const SDS_PADS = ['KICK', 'SNARE', 'HI TOM', 'MID TOM', 'LOW TOM', 'KICK HARD', 'RIM', 'PERC', 'TOM 1', 'TOM 2', 'TOM 3', 'TOM 4', 'TOM 5', 'TOM 6', 'TOM 7', 'TOM 8'];
const sdsCh = (id, b) => ({ id, knobs: [k('PITCH', 'kp', b, bip(24, 'st'), { bip: true }),
  k('BEND', 'kp', b + 1, v => { const x = 2 * v - 1, st = Math.round(48 * x * (0.3 + 0.7 * Math.abs(x))); return st === 0 ? 'OFF' : (st > 0 ? 'DOWN ' : 'UP ') + Math.abs(st); }, { bip: true }),
  k('DECAY', 'kp', b + 2, v => sec(0.02 * Math.pow(2, v * 7.6))), k('FILTER', 'kp', b + 3, v => hz(60 * Math.pow(2, v * 7.9)) + 'Hz'),
  k('N.DECAY', 'kp', b + 4, v => '×' + Math.pow(2, (v - 0.5) * 4).toFixed(2)), k('BALANCE', 'kp', b + 5, v => v < 0.01 ? 'TONE' : v > 0.99 ? 'NOISE' : 'N ' + pct(v)),
  k('CLICK', 'kp', b + 6), k('LEVEL', 'kp', b + 7)] });
MACHINES.push({ id: 'SDS·8', name: 'SDS·8', long: 'SIMMONS SDS-8 · FM · OVERVOLT · GATED ROOM', base: 36, kit: true, drum: true, color: '#e23ae0', pads: SDS_PADS,
  pages: [sdsCh('KICK', 0), sdsCh('SNARE', 8), sdsCh('TOMS', 16),
    { id: 'BRAIN', knobs: [k('DYNAMICS', 'kp', 24), k('DRIVE', 'kp', 25), k('2ND SKIN', 'kp', 26, off(pct)), k('ROOM', 'kp', 27, off(pct)), k('SIZE', 'kp', 28),
      k('GATE', 'kp', 29, v => Math.round((0.05 + 0.6 * v * v) * 1000) + 'ms'), k('SPREAD', 'kp', 30, v => '±' + Math.round(2 + 10 * v) + 'st'), k('VOLUME', 'kp', 31)] },
    // (0.13.0) pushed as the 909·OVR and the 808·OVR: the core's FM, the VOLT page
    { id: 'FM', knobs: [k('KICK FM', 'kp', 32, off(pct)), k('SNARE FM', 'kp', 33, off(pct)), k('TOMS FM', 'kp', 34, off(pct)),
      k('RATIO', 'kp', 35, list(SDS_RATIOS.map(r => '×' + r)), st(12)), k('FM DECAY', 'kp', 36, v => '×' + (0.05 * Math.pow(2, v * 7.3)).toFixed(2)),
      k('SELF FM', 'kp', 37, off(pct)), k('NOISE FM', 'kp', 38, off(pct)), k('FILTER FM', 'kp', 39, off(pct))] },
    { id: 'VOLT', knobs: [k('VOLTAGE', 'kp', 40, v => (9 + v * 9).toFixed(1) + 'V'), k('FB FM', 'kp', 41, off(pct)), k('FB AM', 'kp', 42, off(pct)),
      k('NOISE INJ', 'kp', 43, off(pct)), k('BENT', 'kp', 44, off(pct)), k('ACCENT', 'kp', 45, off(pct)), k('PUNCH', 'kp', 46, off(pct)), k('SATURATE', 'kp', 47, off(pct))] },
  ] });
export const SDS_DEFAULT = [0.5, 0.715, 0.52, 0.55, 0.45, 0.1, 0.6, 0.8,  0.5, 0.56, 0.57, 0.78, 0.55, 0.6, 0.22, 0.75,
  0.5, 0.765, 0.64, 0.55, 0.55, 0.16, 0.42, 0.75,  0.6, 0.45, 0.2, 0.25, 0.5, 0.4, 0.4, 0.75, ...SDS_EXT];
export const WEST_DEFAULT = [0.35, 0.3, 0.1, 0.3, 0, 0, 0.1, 0.25, 0.5, 0.5, 0.5 / 3, 0.25, 2.5 / 3, 0, 0, 0];
export const V909_DEFAULT = [0.45, 0.5, 0.5, 0.5, 0.15, 0.1, 0.35, 0.8,  0.5, 0.5, 0.6, 0.45, 0.2, 0.15, 0.3, 0.7,
  0.5, 0.5, 0.5, 0.5, 0.4, 0.1, 0.3, 0.7,  0.3, 0.5, 0.5, 0.5, 0.35, 0.6, 0.6, 0.6,  0.5, 0.5, 0.5, 0.5, 0.5, 0.6, 0.35, 0.7,
  0.45, 0.15, 0.1, 0.6, 0.5, 0.4, 0.4, 0.75];
export const machineOf = id => MACHINES.find(m => m.id === id) || MACHINES[0];
// (0.15.0) GLASS: an homage to Philip Glass (core kv_glass.cpp): physically modelled strings (bowed, plucked), a felt
// piano, a combo organ; its PROCESS plays the note's chord as his figures do
export const GLASS_FIGS = ['HOLD', 'BROKEN', '3:2', 'ADDITIVE', 'OSCILLATE', 'CYCLE', 'ALBERTI'];
export const GLASS_INSTR = ['QUARTET', 'PIZZ', 'PIANO', 'ORGAN'];
const gk = (label, key, fmt = pct, more = {}) => k(label, 'kp', key, fmt, more);
MACHINES.push({ id: 'GLASS', name: 'GLASS', long: 'STRINGS · FELT PIANO · ORGAN · PROCESSES', base: 48, color: '#bcd8ff', len: 16,
  pages: [
    { id: 'PLAY', knobs: [gk('INSTR', 0, list(GLASS_INSTR), st(4)), gk('PRESSURE', 1), gk('POSITION', 2, v => v < 0.18 ? 'TASTO' : v > 0.82 ? 'PONT' : pct(v)),
      gk('NOISE', 3), gk('ATTACK', 4), gk('VIBRATO', 5), gk('PLAYERS', 6, list(['SOLO', '2', '3', '4']), st(4)), gk('LEVEL', 7)] },
    { id: 'BODY', knobs: [gk('BODY', 8, list(['AUTO', 'VIOLIN', 'VIOLA', 'CELLO', 'DRY']), st(5)), gk('SIZE', 9), gk('WOOD', 10),
      gk('STRING', 11, v => v < 0.4 ? 'GUT' : v > 0.6 ? 'STEEL' : 'MIXED'), gk('DAMP', 12), gk('ROOM', 13, off(pct)),
      gk('MIC', 14, v => v < 0.33 ? 'CLOSE' : v < 0.66 ? 'MID' : 'FAR'), gk('WIDTH', 15)] },
    { id: 'PROCESS', knobs: [gk('FIGURE', 16, list(GLASS_FIGS), st(7)), gk('RATE', 17, list(['1/8', '1/8T', '1/16', '1/16T']), st(4)),
      gk('CHORD', 18, list(['WRITTEN', 'TRIAD', '7TH', 'SUS', 'OPEN', 'ADD9']), st(6)), gk('OCTAVES', 19, list(['1', '2', '3']), st(3)),
      gk('PROG', 20, list(['OFF', 'i VI iv V', 'i VI III VII', 'i iv VI V', 'i VII VI V']), st(5)), gk('BARS', 21, list(['1', '2', '4']), st(3)),
      gk('ACCENT', 22), gk('GATE', 23)] },
  ] });
const gs = (i, n) => (i + 0.5) / n;
// PLAY 0-7 (INSTR PRESSURE POSITION NOISE ATTACK VIBRATO PLAYERS LEVEL), BODY 8-15 (BODY SIZE WOOD STRING DAMP ROOM MIC
// WIDTH), PROCESS 16-23 (FIGURE RATE CHORD OCTAVES PROG BARS ACCENT GATE)
export const GLASS_DEFAULT = [gs(0, 4), 0.5, 0.45, 0.45, 0.35, 0.45, gs(0, 4), 0.75,  gs(0, 5), 0.5, 0.5, 0.35, 0.45, 0.32, 0.25, 0.6,
  gs(1, 7), gs(0, 4), gs(1, 6), gs(1, 3), gs(0, 5), gs(1, 3), 0.4, 0.85];
export const MACHINE_INDEX = Object.fromEntries(MACHINES.map((m, i) => [m.id, i]));
export const EP_LABELS = { EP_FAM, EP_NAMES };

// the strip, on every machine: its two pages
export const STRIP = { CUT: 0, RES: 1, FTYP: 2, DRV: 3, VOL: 4, PAN: 5, DLY: 6, REV: 7, DUCK: 8, MUTE: 9, QUANT: 10, SPREAD: 11 };
export const STRIP_PAGES = [
  { id: 'TRACK', knobs: [k('CUTOFF', 'st', STRIP.CUT, v => hz(20 * Math.pow(2, v * 9.9658))), k('RESO', 'st', STRIP.RES), k('TYPE', 'st', STRIP.FTYP, list(['LP', 'BP', 'HP']), st(3)),
    k('DRIVE', 'st', STRIP.DRV, off(pct)), k('OCTAVE', 'tr', 'oct', v => { const o = Math.round(v * 6) - 3; return (o > 0 ? '+' : '') + o; }, st(7)),
    k('DUCK', 'st', STRIP.DUCK, off(pct)), k('DELAY', 'st', STRIP.DLY, off(pct)), k('REVERB', 'st', STRIP.REV, off(pct))] },
  { id: 'MIX', knobs: [k('LEVEL', 'st', STRIP.VOL), k('PAN', 'st', STRIP.PAN, v => { const x = Math.round((v - 0.5) * 200); return x === 0 ? 'C' : (x < 0 ? 'L' : 'R') + Math.abs(x); }, { bip: true }),
    k('SPREAD', 'st', STRIP.SPREAD, off(pct)),
    k('DELAY', 'st', STRIP.DLY, off(pct)), k('REVERB', 'st', STRIP.REV, off(pct)), k('DUCK', 'st', STRIP.DUCK, off(pct)),
    k('IN SCALE', 'st', STRIP.QUANT, list(['FREE', 'SCALE']), st(2))] },
];
export const STRIP_DEFAULT = [1, 0.1, 0, 0, 0.8, 0.5, 0, 0, 0, 0, 1, 0];

// (0.7.0) FX: each track's chain (core kv_fx.h), four pages of eight: WARP, BITS, GLITCH, DIRT
export const FX = { W_SRC: 0, W_ALGO: 1, W_TIMB: 2, W_DRVA: 3, W_DRVB: 4, W_PITCH: 5, W_MIX: 6, W_HEAR: 7,
  B_CLOCK: 8, B_BITS: 9, B_MASK: 10, B_SHAPE: 11, B_BATT: 12, B_BAND: 13, B_MIX: 14,
  G_CHANCE: 16, G_SIZE: 17, G_BEND: 18, G_DROP: 19, G_MIX: 20,
  D_MODEL: 24, D_DRIVE: 25, D_BIAS: 26, D_SAG: 27, D_TONE: 28, D_LOWS: 29, D_MIX: 30, D_LEVEL: 31 };
export const FX_DEFAULT = (() => { const d = new Array(32).fill(0);
  d[FX.W_TIMB] = 0.5; d[FX.W_DRVA] = 0.5; d[FX.W_DRVB] = 0.5; d[FX.W_PITCH] = 0.5; d[FX.W_MIX] = 1;
  d[FX.B_BAND] = 0.5; d[FX.B_MIX] = 1; d[FX.G_SIZE] = 2.5 / 6; d[FX.G_BEND] = 0.5; d[FX.G_MIX] = 1;
  d[FX.D_DRIVE] = 0.4; d[FX.D_BIAS] = 0.5; d[FX.D_TONE] = 0.5; d[FX.D_LOWS] = 0.4; d[FX.D_MIX] = 1; d[FX.D_LEVEL] = 0.5; return d; })();
export const WARP_SRC = ['OFF', 'SINE', 'TRI', 'SAW', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'];
export const WARP_ALGOS = ['FADE', 'FOLD', 'RING', 'DIGI', 'XOR', 'COMP'];
export const DIRT_MODELS = ['OFF', 'TRANS', 'GERM', 'DIODE', 'TRIODE', 'FOLDER', 'RECT', 'XOVER', 'BLOWN'];
export const BIT_MASKS = ['CLEAN', 'LO CUT', 'LO INV', 'ODD CUT', 'EVEN INV', 'HOLES', 'MID INV', 'HI INV', 'SIGN INV', 'SIGN CUT', '3 BITS', 'COMB'];
export const BIT_SHAPES = ['OFF', 'RECT', 'DOWN', 'DOWN 3', 'FOLD', 'SWAP'];
const fx = (label, key, fmt = pct, more = {}) => ({ label, src: 'fx', key, fmt, ...more });
const semi49 = v => { const s = Math.min(48, Math.floor(v * 49)) - 24; return (s > 0 ? '+' : s < 0 ? '−' : '') + Math.abs(s) + 'st'; };
const bandF = v => { const b = (v - 0.5) * 2; return Math.abs(b) <= 0.04 ? 'ALL' : b < 0 ? 'LO ' + hz(18000 * Math.pow(125 / 18000, -b)) : 'HI ' + hz(20 * Math.pow(400, b)); };
export const FX_PAGES = [
  { id: 'WARP', knobs: [fx('SOURCE', FX.W_SRC, list(WARP_SRC), st(12)), fx('ALGO', FX.W_ALGO, morph(WARP_ALGOS)), fx('TIMBRE', FX.W_TIMB),
    fx('DRIVE A', FX.W_DRVA), fx('DRIVE B', FX.W_DRVB), fx('PITCH', FX.W_PITCH, semi49, { steps: 49, bip: true }), fx('MIX', FX.W_MIX),
    fx('TRACK B', FX.W_HEAR, list(['EATEN', 'KEPT']), st(2))] },
  { id: 'BITS', knobs: [fx('CLOCK', FX.B_CLOCK, list(['OFF', '×48', '×32', '×24', '×16', '×12', '×8', '×6', '×4', '×3', '×2']), st(11)),
    fx('BITS', FX.B_BITS, off(v => (12 - 11 * v).toFixed(1))), fx('MASK', FX.B_MASK, list(BIT_MASKS), st(12)), fx('SHAPE', FX.B_SHAPE, list(BIT_SHAPES), st(6)),
    fx('BATTERY', FX.B_BATT, off(v => 'DYING ' + Math.round(v * 100))), fx('BAND', FX.B_BAND, bandF, { bip: true }), fx('MIX', FX.B_MIX)] },
  { id: 'GLITCH', knobs: [fx('CHANCE', FX.G_CHANCE, off(pct)), fx('SIZE', FX.G_SIZE, list(['1/128', '1/64', '1/32', '1/16', '1/8', '1/4']), st(6)),
    fx('BEND', FX.G_BEND, v => { const b = (v - 0.5) * 2; return Math.abs(b) < 0.04 ? 'FLAT' : (b > 0 ? '↓ ' : '↑ ') + Math.abs(b * 6).toFixed(1) + 'st'; }, { bip: true }),
    fx('DROP', FX.G_DROP, off(pct)), fx('MIX', FX.G_MIX)] },
  { id: 'DIRT', knobs: [fx('CIRCUIT', FX.D_MODEL, list(DIRT_MODELS), st(9)), fx('DRIVE', FX.D_DRIVE, v => '+' + Math.round(v * 48) + 'dB'),
    fx('BIAS', FX.D_BIAS, v => { const b = Math.round((v - 0.5) * 200); return b === 0 ? 'CENTRE' : (b > 0 ? '+' : '−') + Math.abs(b); }, { bip: true }),
    fx('SAG', FX.D_SAG, off(pct)), fx('TONE', FX.D_TONE, v => v < 0.48 ? 'DARK' : v > 0.52 ? 'BRIGHT' : 'FLAT', { bip: true }),
    fx('LOWS', FX.D_LOWS, off(v => '<' + hz(30 * Math.pow(12, v)) + 'Hz')), fx('MIX', FX.D_MIX), fx('LEVEL', FX.D_LEVEL, bip(12, 'dB'), { bip: true })] },
];

// the project's settings (core kv_engine.cpp Global, in order)
export const G = { BPM: 0, SWING: 1, DTIME: 2, DFB: 3, DTONE: 4, DWIDTH: 5, RALGO: 6, RTIME: 7, RSIZE: 8, RDAMP: 9, RMOD: 10,
  DKSRC: 11, DKMODE: 12, DKATK: 13, DKREL: 14, CON: 15, CIN: 16, CATK: 17, CREL: 18, CRATIO: 19, CMIX: 20, COUT: 21,
  DRON: 22, DRMODEL: 23, DRAMT: 24, DRMIX: 25, CLIP: 26, LON: 27, LCEIL: 28, LREL: 29, LDRV: 30, VOL: 31, QSRC: 32,
  RPRE: 33, RTONE: 34, RSHIM: 35 };
export const G_DEFAULT = [120, 0, 0.55, 0.4, 0.4, 0.7, 0.5, 0.45, 0.6, 0.45, 0.3, 0, 1, 0.1, 0.35, 1, 0.15, 0.45, 0.35, 0.25, 1, 0.5,
  0, 0.1875, 0.2, 0.5, 0.1, 1, 0.975, 0.4, 0, 0.82, 0, 0.15, 0.5, 0];
const trk = ['OFF', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'];
const g = (label, key, fmt = pct, more = {}) => ({ label, src: 'g', key, fmt, ...more });
export const MASTER_PAGES = [
  { id: 'DUCK', knobs: [g('SOURCE', G.DKSRC, list(trk), st(9)), g('MODE', G.DKMODE, list(['AUDIO', 'TRIG']), st(2)), g('ATTACK', G.DKATK, v => Math.round(1 + 30 * v) + 'ms'),
    g('RELEASE', G.DKREL, v => Math.round(30 + 600 * v) + 'ms'), g('FOLLOW', G.QSRC, list(trk), st(9))] },
  { id: 'COMP', knobs: [g('COMP', G.CON, list(['OFF', 'ON']), st(2)), g('INPUT', G.CIN, v => '+' + (v * 30).toFixed(1) + 'dB'), g('ATTACK', G.CATK, v => { const t = 0.05 * Math.pow(600, v); return t < 1 ? Math.round(t * 1000) + 'µs' : t.toFixed(1) + 'ms'; }),
    g('RELEASE', G.CREL, v => sec(0.05 * Math.pow(70, v))), g('RATIO', G.CRATIO, list(['OFF', '1:1', '2:1', '3:1', '4:1', '6:1', 'OPTO', '20:1', 'NUKE', 'BRIT']), st(10)),
    g('MIX', G.CMIX), g('OUTPUT', G.COUT, bip(12, 'dB'), { bip: true }), g('CLIP', G.CLIP, off(pct))] },
  { id: 'LIMIT', knobs: [g('LIMITER', G.LON, list(['OFF', 'ON']), st(2)), g('CEILING', G.LCEIL, v => (-12 + 12 * v).toFixed(1) + 'dB'), g('RELEASE', G.LREL, v => Math.round(10 * Math.pow(100, v)) + 'ms'),
    g('PUSH', G.LDRV, v => '+' + (12 * v).toFixed(1) + 'dB'), g('DRIVE', G.DRON, list(['OFF', 'ON']), st(2)),
    g('CIRCUIT', G.DRMODEL, list(['OFF', 'TAPE', 'PREAMP', 'TRIODE', 'PENTODE', 'TRANSISTOR', 'DIODE', 'BENT']), st(8)), g('AMOUNT', G.DRAMT), g('VOLUME', G.VOL)] },
  { id: 'DELAY', knobs: [g('TIME', G.DTIME, list(['1/32', '1/16T', '1/16', '1/8T', '3/32', '1/8', '3/16', '1/4', '3/8', '1/2']), st(10)), g('FEEDBACK', G.DFB),
    g('TONE', G.DTONE, v => v < 0.48 ? 'DARK' : v > 0.52 ? 'THIN' : 'FLAT', { bip: true }), g('PING-PONG', G.DWIDTH)] },
  // REVERB: IMPAKT's VERB (the FX machine's eight lines)
  { id: 'REVERB', knobs: [g('SIZE', G.RSIZE), g('DECAY', G.RTIME), g('DAMP', G.RDAMP), g('TONE', G.RTONE, v => v < 0.48 ? 'DARK' : v > 0.52 ? 'BRIGHT' : 'FLAT', { bip: true }),
    g('MOVE', G.RMOD), g('PRE', G.RPRE, v => Math.round(Math.pow(0.65 * v, 2) * 500) + 'ms'), g('SHIMMER', G.RSHIM, list(['OFF', 'OCT↑', '5TH↑', 'OCT↓', 'DETUNE']), st(5))] },
];

// (0.2.0) ALGO, the track's rules (algo.js): three pages of eight
const a = (label, key, more = {}) => ({ label, src: 'al', key, ...more });
export const ALGO_PAGES = [
  { id: 'RHYTHM', knobs: [a('STEPS', 'steps', st(32)), a('PULSES', 'pulses', st(33)), a('ROTATE', 'rot', st(32)), a('DIVISION', 'div', st(9)),
    a('REPEATS', 'rep', st(9)), a('TIME', 'time', st(9)), a('PACE', 'pace', { bip: true }), a('OFFSET', 'off', { ...st(15), bip: true })] },
  { id: 'MELODY', knobs: [a('PITCH', 'pitch', { ...st(29), bip: true }), a('RANGE', 'range', st(4)), a('PHRASE', 'phrase', st(PHRASES.length)), a('VOICING', 'voicing', st(4)),
    a('STYLE', 'style', st(STYLES.length)), a('HARMONY', 'harm', st(HARMS.length)), a('SUSTAIN', 'sus'), a('VELOCITY', 'vel')] },
  { id: 'FEEL', knobs: [a('PROB', 'prob'), a('ACCENT', 'acc'), a('GROOVE', 'groove', st(GROOVES.length)), a('DELAY', 'delay', { bip: true }),
    a('HUMAN', 'human'), a('RANDOM', 'rnd'), a('CYCLES', 'cyc', st(8)), a('SEED', 'seed', st(64))] },
];
export const algoFmt = (key, v, al) => (AFMT[key] ? AFMT[key](v, al) : Math.round(v * 100) + '%');

// a fresh track of a machine: its settings as the machine's first sound has them
export function machineDefaults(id) {
  const m = machineOf(id);
  if (IMPAKT_DEFAULTS[id]) return { ip: { ...IMPAKT_DEFAULTS[id] }, kp: [] };
  if (id === 'TAURUS') return { ip: {}, kp: [0.5 / 9, 0.35, 0.5, 0.3, 0.25, 0.78, 0.55, 0] };
  if (id === 'MUTANT') return { ip: {}, kp: [0.28, 0.45, 0.2, 0.15, 0.25, 0.35, 0.45, 0.25, 0.0, 0.3] };
  if (id === 'REPLIK8') return { ip: {}, kp: [0, 0.5, 0, 0, 0, 0, 0.98, 0, 0, 1, 0.1, 0.5, 0.3, 0, 0, 0, 0, 0, 0.3, 0, 0.625, 1, 0.08, 0.35, 0, 0.6, 0.45] };
  if (id === 'JUNO') return { ip: {}, kp: OWN_PRESETS.JUNO[0].kp.slice() };
  if (id === '909') return { ip: {}, kp: V909_DEFAULT.slice() };
  if (id === 'WEST') return { ip: {}, kp: WEST_DEFAULT.slice() };
  if (id === '808') return { ip: {}, kp: V808_DEFAULT.slice() };
  if (id === 'SDS·8') return { ip: {}, kp: SDS_DEFAULT.slice() };
  if (id === 'GLASS') return { ip: {}, kp: GLASS_DEFAULT.slice() };
  return { ip: {}, kp: [] };
}

// the sounds of KOLLEKTIV's own machines (IMPAKT's come from its factory presets)
const v9p = o => { const a = V909_DEFAULT.slice(); for (const [k, v] of Object.entries(o)) a[+k] = v; return a; };
const v8p = o => { const a = V808_DEFAULT.slice(); for (const [k, v] of Object.entries(o)) a[+k] = v; return a; };
const sdp = o => { const a = SDS_DEFAULT.slice(); for (const [k, v] of Object.entries(o)) a[+k] = v; return a; };
const sdr = i => (i + 0.5) / 12;      // (an SDS·8 RATIO: its place in SDS_RATIOS)
const glp = o => { const a = GLASS_DEFAULT.slice(); for (const [k, v] of Object.entries(o)) a[+k] = v; return a; };
export const OWN_PRESETS = {
  // (0.15.0) GLASS: kp 0 INSTR, 1 PRESSURE, 2 POSITION, 3 NOISE, 4 ATTACK, 5 VIBRATO, 6 PLAYERS, 7 LEVEL · 8 BODY, 9 SIZE,
  // 10 WOOD, 11 STRING, 12 DAMP, 13 ROOM, 14 MIC, 15 WIDTH · 16 FIGURE, 17 RATE, 18 CHORD, 19 OCTAVES, 20 PROG, 21 BARS,
  // 22 ACCENT, 23 GATE
  GLASS: [
    { name: 'QUARTET', kp: GLASS_DEFAULT.slice() },
    { name: 'CELLO MOTOR', kp: glp({ 16: gs(4, 7), 19: gs(0, 3), 8: gs(3, 5), 1: 0.6, 4: 0.25, 5: 0.3, 22: 0.6 }) },
    { name: 'SLOW BOWS', kp: glp({ 16: gs(0, 7), 4: 0.85, 5: 0.6, 6: gs(1, 4), 13: 0.45, 18: gs(4, 6), 19: gs(1, 3), 1: 0.45 }) },
    { name: '3 AGAINST 2', kp: glp({ 16: gs(2, 7), 17: gs(0, 4), 19: gs(1, 3), 4: 0.3, 22: 0.5 }) },
    { name: 'ENSEMBLE', kp: glp({ 6: gs(2, 4), 16: gs(1, 7), 17: gs(2, 4), 13: 0.42, 14: 0.45, 5: 0.5 }) },
    { name: 'PIZZICATI', kp: glp({ 0: gs(1, 4), 16: gs(6, 7), 17: gs(0, 4), 13: 0.4, 1: 0.45 }) },
    { name: 'FELT PIANO', kp: glp({ 0: gs(2, 4), 16: gs(1, 7), 17: gs(1, 4), 1: 0.35, 3: 0.5, 5: 0.35, 12: 0.3, 13: 0.35, 14: 0.15, 23: 0.95 }) },
    { name: 'PIANO 3:2', kp: glp({ 0: gs(2, 4), 16: gs(2, 7), 17: gs(0, 4), 19: gs(2, 3), 1: 0.4, 3: 0.45, 13: 0.38, 23: 0.95 }) },
    { name: 'PIANO ROLLS', kp: glp({ 0: gs(2, 4), 16: gs(3, 7), 17: gs(2, 4), 20: gs(1, 5), 21: gs(1, 3), 1: 0.45, 13: 0.35, 23: 0.9 }) },
    { name: 'COMBO ORGAN', kp: glp({ 0: gs(3, 4), 16: gs(3, 7), 17: gs(0, 4), 2: 0.55, 1: 0.45, 5: 0.25, 13: 0.25, 3: 0.35, 7: 0.6 }) },
    { name: 'ORGAN CYCLES', kp: glp({ 0: gs(3, 4), 16: gs(5, 7), 17: gs(2, 4), 20: gs(4, 5), 2: 0.75, 1: 0.55, 5: 0.3, 7: 0.55 }) },
  ],
  // (0.10.0) 909·OVR: kp 40 VOLTAGE, 41 FB FM, 42 FB AM, 43 DYNAMICS, 44 ACCENT, 45 PUNCH, 46 SATURATE
  '909': [
    { name: 'OVERVOLT', kp: V909_DEFAULT.slice() },
    { name: 'CLEAN 83', kp: v9p({ 6: 0.12, 14: 0.1, 22: 0.1, 4: 0, 5: 0, 12: 0, 13: 0, 21: 0, 40: 0.05, 41: 0, 42: 0, 45: 0.15, 46: 0.05, 28: 0.3 }) },
    { name: 'HARD TECHNO', kp: v9p({ 0: 0.3, 1: 0.62, 3: 0.65, 6: 0.7, 2: 0.7, 28: 0.55, 24: 0.2, 40: 0.6, 45: 0.7, 46: 0.6, 43: 0.75, 44: 0.8 }) },
    { name: 'GABBER', kp: v9p({ 0: 0.52, 1: 0.55, 3: 0.85, 4: 0.35, 5: 0.3, 6: 1, 40: 0.85, 41: 0.25, 45: 0.55, 46: 0.9, 47: 0.6 }) },
    { name: 'MELTDOWN', kp: v9p({ 4: 0.55, 5: 0.45, 12: 0.6, 13: 0.5, 21: 0.5, 40: 0.95, 41: 0.75, 42: 0.6, 46: 0.8, 28: 0.8, 47: 0.6 }) },
    { name: 'GHOST DYNAMICS', kp: v9p({ 43: 1, 44: 1, 45: 0.8, 40: 0.35, 41: 0.08, 42: 0.05, 11: 0.35, 10: 0.75 }) },
  ],
  // (0.11.0) WEST: 0 FOLD 1 RING 2 RATIO 3 BODY 4 BOUNCE 5 STAGES 6 CHAOS 7 SPACE · 8 TUNE 9 SYMMETRY 10 WAVE 11 FOLDER
  // 12 MOD WAVE 13 GLIDE 14 LAYER 15 DRONE
  WEST: [
    { name: 'WOOD PLUCK', kp: [0.35, 0.3, 0.1, 0.3, 0, 0, 0.1, 0.25, 0.5, 0.5, 0.5 / 3, 0.25, 2.5 / 3, 0, 0, 0] },
    { name: 'BONGO TALK', kp: [0.2, 0.55, 0.25, 0.12, 0, 0.35, 0.15, 0.2, 0.5, 0.55, 0.5 / 3, 0.25, 2.5 / 3, 0, 0, 0] },
    { name: 'BOUNCING BALL', kp: [0.5, 0.35, 0.1, 0.22, 0.75, 0, 0.1, 0.4, 0.5, 0.5, 0.5 / 3, 0.25, 2.5 / 3, 0, 0, 0] },
    { name: 'BAR BELLS', kp: [0.45, 0.7, 0.85, 0.5, 0, 0, 0.1, 0.6, 0.5, 0.5, 0.5 / 3, 0.75, 2.5 / 3, 0, 0.2, 0] },
    { name: 'FIVE STEPS', kp: [0.4, 0.4, 0.3, 0.3, 0.3, 0.8, 0.3, 0.35, 0.5, 0.45, 0.5 / 3, 0.25, 2.5 / 3, 0.1, 0, 0] },
    { name: 'CHAOS TOY', kp: [0.6, 0.6, 0.65, 0.25, 0.5, 0.4, 0.95, 0.7, 0.5, 0.6, 1.5 / 3, 0.75, 0.5 / 3, 0, 0.3, 0] },
    { name: 'SPRING BLOOM', kp: [0.6, 0.25, 0.15, 0.95, 0, 0, 0.15, 0.85, 0.5, 0.5, 0.5 / 3, 0.25, 2.5 / 3, 0.3, 0.35, 0] },
    { name: 'DRONE GATE', kp: [0.45, 0.45, 0.35, 0.8, 0.2, 0.3, 0.4, 0.7, 0.5, 0.5, 2.5 / 3, 0.25, 0.5 / 3, 0.2, 0.3, 0.4] },
  ],
  // (0.12.0) 808·OVR: kp 0 KICK TUNE 1 DECAY 2 TONE 3 SWEEP 4 FM 5 AM 6 DRIVE · 40 VOLTAGE 41 FB FM 42 FB AM 43 DYNAMICS
  // 44 ACCENT 45 PUNCH 46 SATURATE
  '808': [
    { name: 'OVERVOLT', kp: V808_DEFAULT.slice() },
    { name: 'CLEAN 80', kp: v8p({ 4: 0, 5: 0, 6: 0.1, 12: 0, 13: 0, 14: 0.08, 21: 0, 22: 0.08, 38: 0.1, 40: 0.05, 41: 0, 42: 0, 45: 0.1, 46: 0.05 }) },
    { name: 'TRAP BOOM', kp: v8p({ 0: 0.25, 1: 0.85, 3: 0.45, 6: 0.75, 2: 0.25, 40: 0.55, 46: 0.6, 45: 0.3, 24: 0.25 }) },
    { name: 'MIAMI', kp: v8p({ 0: 0.45, 1: 0.7, 2: 0.6, 10: 0.7, 11: 0.55, 29: 0.55, 40: 0.3, 43: 0.75 }) },
    { name: 'DISTORTED', kp: v8p({ 4: 0.4, 5: 0.35, 6: 0.95, 14: 0.8, 22: 0.7, 38: 0.8, 40: 0.85, 41: 0.3, 42: 0.25, 46: 0.85, 47: 0.6 }) },
    { name: 'FEEDBACK', kp: v8p({ 4: 0.55, 5: 0.5, 12: 0.6, 13: 0.5, 21: 0.5, 40: 0.7, 41: 0.8, 42: 0.65, 46: 0.6, 47: 0.6 }) },
  ],
  // (0.12.0) SDS·8: a channel's PITCH BEND DECAY FILTER N.DECAY BALANCE CLICK LEVEL (KICK 0, SNARE 8, TOMS 16) · 24 DYNAMICS
  // 25 DRIVE 26 2ND SKIN 27 ROOM 28 SIZE 29 GATE 30 SPREAD 31 VOLUME
  'SDS·8': [
    { name: 'SDS-8', kp: SDS_DEFAULT.slice() },
    { name: 'GATED 84', kp: sdp({ 27: 0.7, 28: 0.65, 29: 0.45, 26: 0.3, 25: 0.55, 9: 0.6, 13: 0.65 }) },
    { name: 'PEW TOMS', kp: sdp({ 17: 0.92, 18: 0.7, 23: 0.8, 21: 0.08, 30: 0.55, 27: 0.3 }) },
    { name: 'ELECTRIC SNARE', kp: sdp({ 11: 0.88, 13: 0.75, 14: 0.45, 10: 0.5, 9: 0.6, 27: 0.4, 29: 0.3 }) },
    { name: 'TABLA UP', kp: sdp({ 1: 0.3, 17: 0.25, 9: 0.4, 19: 0.75, 21: 0.05, 26: 0.4, 27: 0.15 }) },
    { name: 'HARD BRAIN', kp: sdp({ 25: 0.95, 24: 0.9, 6: 0.85, 14: 0.5, 22: 0.6, 27: 0.25 }) },
    // (0.13.0) 32 KICK FM 33 SNARE FM 34 TOMS FM 35 RATIO 36 FM DECAY 37 SELF FM 38 NOISE FM 39 FILTER FM · 40 VOLTAGE
    // 41 FB FM 42 FB AM 43 NOISE INJ 44 BENT 45 ACCENT 46 PUNCH 47 SATURATE
    { name: 'OVERVOLT', kp: sdp({ 40: 0.6, 25: 0.65, 41: 0.15, 42: 0.15, 45: 0.6, 46: 0.4, 47: 0.4, 32: 0.2, 33: 0.25, 35: sdr(2), 36: 0.35, 31: 0.55 }) },
    { name: 'FM ZAP', kp: sdp({ 32: 0.55, 33: 0.5, 34: 0.5, 35: sdr(5), 36: 0.3, 39: 0.35, 1: 0.8, 17: 0.85, 40: 0.3, 27: 0.2 }) },
    { name: 'NOISE RAIL', kp: sdp({ 43: 0.7, 38: 0.4, 40: 0.4, 47: 0.3, 5: 0.25, 13: 0.7, 46: 0.3, 31: 0.62 }) },
    { name: 'CIRCUIT BENT', kp: sdp({ 44: 0.7, 37: 0.4, 43: 0.3, 34: 0.3, 35: sdr(6), 36: 0.6, 27: 0.3, 40: 0.35 }) },
    { name: 'METAL TOMS', kp: sdp({ 34: 0.6, 35: sdr(7), 36: 0.75, 39: 0.3, 26: 0.5, 27: 0.4, 28: 0.7, 33: 0.35, 17: 0.8 }) },
    { name: 'MELTDOWN', kp: sdp({ 40: 0.9, 41: 0.55, 42: 0.45, 37: 0.5, 43: 0.45, 44: 0.35, 47: 0.7, 46: 0.5, 25: 0.85, 32: 0.35, 33: 0.4, 34: 0.4, 35: sdr(2), 31: 0.52 }) },
  ],
  TAURUS: [
    { name: 'TAURUS ROAR', kp: [0.5 / 9, 0.35, 0.5, 0.3, 0.25, 0.78, 0.55, 0] },
    { name: 'PLUCKED BASS', kp: [1.5 / 9, 0.1, 0.5, 0.22, 0.35, 0.85, 0.3, 0] },
    { name: 'TUBA SUB', kp: [2.5 / 9, 0.2, 0.45, 0.18, 0.1, 0.62, 0.6, 0.15] },
    { name: 'ACID SAW', kp: [5.5 / 9, 0.05, 0.75, 0.12, 0.72, 0.92, 0.35, 0.22] },
    { name: 'SQUARE GROWL', kp: [6.5 / 9, 0.3, 0.8, 0.28, 0.5, 0.8, 0.45, 0.05] },
    { name: 'SHARK GLIDE', kp: [4.5 / 9, 0.4, 0.55, 0.35, 0.3, 0.7, 0.6, 0.45] },
    { name: 'NARROW BUZZ', kp: [8.5 / 9, 0.25, 0.65, 0.42, 0.4, 0.6, 0.5, 0.1] },
    { name: 'SWELL PEDAL', kp: [0.5 / 9, 0.5, 0.5, 0.35, 0.3, 0.2, 0.7, 0.2] },
  ],
  MUTANT: [
    { name: 'GROWL', kp: [0.28, 0.45, 0.2, 0.15, 0.25, 0.35, 0.45, 0.25, 0, 0.3] },
    { name: 'GLASS BELL', kp: [0.72, 0.4, 0, 0, 0.15, 0.2, 0.6, 0.1, 0, 0.4] },
    { name: 'CHAOS LEAD', kp: [0.1, 0.55, 0.6, 0.3, 0.4, 0.25, 0.98, 0.2, 0.05, 0.5] },
    { name: 'METAL HIT', kp: [0.9, 0.7, 0.35, 0.2, 0, 0.8, 0.25, 0.4, 0, 0.2] },
    { name: 'FOLD BASS', kp: [0.03, 0.3, 0.1, 0.6, 0.1, 0.5, 0.4, 0.1, 0, 0.1] },
    { name: 'SCREAMER', kp: [0.4, 0.8, 0.85, 0.5, 0.6, 0.4, 0.98, 0.6, 0.1, 0.8] },
    { name: 'MUTATING PLUCK', kp: [0.55, 0.5, 0.25, 0.2, 0.3, 0.6, 0.35, 0.85, 0, 0.3] },
    { name: 'DX PAD', kp: [0.16, 0.25, 0.05, 0, 0.5, 0, 0.98, 0.15, 0.45, 0.7] },
  ],
  // JUNO: RANGE SAW PULSE PWM SRC SUB NOISE VIB · CUT RES ENV LFO KYBD HPF VCA CHORUS · A D S R RATE DELAY DRIFT
  JUNO: [
    { name: 'STRING MACHINE', kp: [0.5, 1, 0, 0, 0, 0, 0, 0.12, 0.64, 0.08, 0.56, 0, 0.5, 0.375, 0, 0.625, 0.55, 0.6, 0.8, 0.62, 0.32, 0.45, 0.5] },
    { name: 'PWM PAD', kp: [0.5, 0, 1, 0.65, 1, 0.25, 0, 0, 0.58, 0.15, 0.56, 0, 0.45, 0.375, 0, 0.375, 0.5, 0.62, 0.85, 0.66, 0.36, 0, 0.5] },
    { name: 'BRASS SECTION', kp: [0.5, 1, 0, 0, 0, 0.2, 0, 0, 0.47, 0.22, 0.74, 0, 0.6, 0.375, 0, 0.375, 0.33, 0.5, 0.62, 0.4, 0.3, 0.5, 0.45] },
    { name: 'SQUARE BASS', kp: [0.15, 0, 1, 0, 0, 0.7, 0, 0, 0.4, 0.3, 0.7, 0, 0.5, 0.125, 0, 0.125, 0, 0.4, 0.25, 0.28, 0.3, 0, 0.3] },
    { name: 'SUB BASS', kp: [0.15, 1, 0, 0, 0, 1, 0, 0, 0.44, 0.1, 0.62, 0, 0.5, 0.125, 0, 0.125, 0, 0.46, 0.5, 0.3, 0.3, 0, 0.2] },
    { name: 'ARP PLUCK', kp: [0.5, 1, 0, 0, 0, 0, 0, 0, 0.5, 0.38, 0.76, 0, 0.55, 0.375, 0, 0.625, 0, 0.42, 0, 0.36, 0.3, 0, 0.4] },
    { name: 'CHORUS KEYS', kp: [0.5, 1, 1, 0.3, 0, 0, 0, 0, 0.56, 0.06, 0.66, 0, 0.5, 0.375, 0, 0.625, 0, 0.62, 0.25, 0.5, 0.3, 0, 0.5] },
    { name: 'ORGAN I+II', kp: [0.5, 0, 1, 0, 0, 0.5, 0, 0, 0.78, 0, 0.5, 0, 0.3, 0.375, 1, 0.875, 0, 0.5, 1, 0.2, 0.3, 0, 0.3] },
    { name: 'WHISTLE', kp: [0.5, 0, 0, 0, 0, 0, 0, 0.2, 0.56, 0.97, 0.5, 0, 1, 0.375, 0, 0.375, 0.4, 0.5, 1, 0.5, 0.42, 0.6, 0.3] },
    { name: 'DELAYED LEAD', kp: [0.85, 1, 1, 0.4, 0, 0, 0, 0.3, 0.66, 0.25, 0.6, 0, 0.6, 0.375, 0, 0.375, 0.12, 0.5, 0.7, 0.42, 0.38, 0.55, 0.4] },
    { name: 'SPACE NOISE', kp: [0.5, 0, 0, 0, 0, 0, 1, 0, 0.6, 0.6, 0.5, 0.6, 0.5, 0.375, 0, 0.625, 0.6, 0.6, 1, 0.7, 0.25, 0, 0.5] },
    { name: 'HOOVER-ISH', kp: [0.5, 1, 1, 0.8, 1, 0.6, 0, 0.35, 0.62, 0.12, 0.6, 0.15, 0.5, 0.625, 0, 0.875, 0.25, 0.55, 0.75, 0.55, 0.55, 0, 0.6] },
  ],
};

// a project's colours for its people (a nickname's)
export const PEOPLE_COLORS = ['#ffb000', '#ff3b2f', '#4fd1ff', '#b48cff', '#7dff6a', '#ff7ac8', '#ffe14d', '#ffffff'];

// ------------------------------------------------------------------------------------------------ (0.9.0) MOD
// four modulators a track (core kv_mod.cpp), after IMPAKT's: WAVE, RANDOM, ENV, FOLLOW. A modulator's keys: its eight
// settings (0..7, their meaning its type's), TYPE (8), AMT (9); on the page as src 'md', key m * 16 + slot. Routes:
// { d: the setting's code (space * 1024 + key: 1 ip, 2 kp, 3 st, 4 fx, 5 g, 6 md), a: depth -1..1, u: UNI }
export const MOD_N = 4, MOD_ROUTES = 4;
export const MOD_TYPES = ['WAVE', 'RANDOM', 'ENV', 'FOLLOW'];
export const MOD_COL = ['#ff3b2f', '#ff8a1e', '#ffe14d', '#4fd17a'], MOD_GLYPH = ['▲', '■', '◆', '●'];
export const MOD_SPACE = { ip: 1, kp: 2, st: 3, fx: 4, g: 5, md: 6 };
export const LFO_WAVES = IMPAKT_LFO;
const SYNC_LENS = ['1/16', '1/8', '3/16', '1/4', '3/8', '1/2', '3/4', '1 BAR', '2 BARS', '3 BARS', '4 BARS', '8 BARS', '16 BARS'];
const TRK9 = ['SELF', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'];
const envT = (a, b) => v => sec(a * Math.pow(b, v));
const md = (m, slot, label, fmt = pct, more = {}) => ({ label, src: 'md', key: m * 16 + slot, fmt, ...more });
// a modulator's knobs by its type (its clock's: the rate on the tempo, or in Hz)
export function modKnobs(m, ty, free) {
  const rate = md(m, 0, 'RATE', free ? v => { const h = 0.02 * Math.pow(2000, v); return h < 1 ? h.toFixed(2) + 'Hz' : h.toFixed(h < 10 ? 1 : 0) + 'Hz'; } : list(SYNC_LENS), free ? {} : st(13));
  const amt = md(m, 9, 'AMOUNT');
  if (ty === 0) return [rate, md(m, 1, 'SHAPE', v => LFO_WAVES.names[Math.min(63, Math.floor(v * 64))], st(64)), md(m, 2, 'PHASE', v => Math.round(v * 360) + '°'),
    md(m, 3, 'CLOCK', list(['TEMPO', 'FREE']), st(2)), md(m, 4, 'SLEW', off(pct)), md(m, 5, 'MODE', list(['FREE', 'RETRIG', 'ONE']), st(3)), null, amt];
  if (ty === 1) return [rate, md(m, 1, 'LENGTH', list(['FREE', '2', '3', '4', '6', '8', '12', '16', '32']), st(9)), md(m, 2, 'VARI', off(pct)), md(m, 3, 'SMOOTH', off(pct)),
    md(m, 4, 'SEED', v => String(Math.floor(v * 999) + 1)), md(m, 5, 'DRAW ON', list(['CLOCK', 'NOTE']), st(2)), md(m, 6, 'CLOCK', list(['TEMPO', 'FREE']), st(2)), amt];
  if (ty === 2) return [md(m, 0, 'ATTACK', envT(0.0005, 4000)), md(m, 1, 'DECAY', envT(0.005, 1600)), md(m, 2, 'SUSTAIN'), md(m, 3, 'RELEASE', envT(0.005, 1600)),
    md(m, 4, 'CURVE', v => Math.abs(v - 0.5) < 0.03 ? 'LIN' : v > 0.5 ? 'EXP' : 'LOG', { bip: true }), md(m, 5, 'TRIGGER', list(TRK9), st(9)), md(m, 6, 'VELOCITY'), amt];
  return [md(m, 0, 'SOURCE', list([...TRK9, 'MASTER']), st(10)), md(m, 1, 'GAIN', v => { const d = Math.round(-12 + 48 * v); return (d > 0 ? '+' : '') + d + 'dB'; }),
    md(m, 2, 'TILT', v => v < 0.47 ? 'LOWS' : v > 0.53 ? 'HIGHS' : 'FLAT', { bip: true }), md(m, 3, 'THRESH', off(v => Math.round(-60 + 60 * v) + 'dB')),
    md(m, 4, 'ATTACK', envT(0.0001, 3000)), md(m, 5, 'RELEASE', envT(0.005, 600)), md(m, 6, 'MODE', list(['FOLLOW', 'TRIG']), st(2)), amt];
}
// a fresh track's modulators: two waves (a sine on the bar, one on four bars), two followers of the track itself
export function modDefault() {
  return [0, 1, 2, 3].map(m => {
    const s = new Array(16).fill(0);
    if (m < 2) { s[0] = (m === 0 ? 7.5 : 10.5) / 13; s[1] = 0.5 / 64; s[5] = 0.5 / 3; }
    else { s[0] = 0.05; s[1] = 0.35; s[2] = 0.5; s[4] = 0.3; s[5] = 0.45; }
    s[8] = ((m < 2 ? 0 : 3) + 0.5) / 4; s[9] = 1;
    return { s, r: [] };
  });
}
// a knob a route can land on: a setting that slides (not a stepped one), not MUTE / IN SCALE, nor the tempo, the swing
export const mappable = k => !!k && MOD_SPACE[k.src] && !k.steps && !k.vals && !(k.src === 'st' && (k.key === 9 || k.key === 10)) && !(k.src === 'g' && k.key <= 1) && !(k.src === 'md' && (k.key & 15) >= 8 && (k.key & 15) !== 9);
export const codeOf = k => MOD_SPACE[k.src] * 1024 + k.key;

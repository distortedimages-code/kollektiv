// KOLLEKTIV — the page: the front door (a nickname), the jam (eight tracks, the grid in its five modes, the screen),
// the timeline of versions (Endlesss's riffs: each SEND is a version anyone with the link can come back to in one tap).
import * as audio from './audio.js';
import * as store from './store.js';
import { MACHINES, machineOf, MACHINE_INDEX, STRIP_PAGES, STRIP_DEFAULT, FX_PAGES, FX_DEFAULT, MASTER_PAGES,
  MOD_N, MOD_TYPES, MOD_COL, MOD_GLYPH, modKnobs, modDefault, mappable, codeOf, LFO_WAVES, SCALES, scaleOf, degToSemi, NOTE_NAMES, KITS, G, G_DEFAULT, PEOPLE_COLORS, EP_LABELS,
  ALGO_PAGES, algoFmt, RK, RK_MODES, replikPages, SYNC_BEATS, SLICE_DIVS, GRAN_DEFAULT, machineDefaults, SDS_EXT } from './defs.js';
import * as ST from './sampletools.js';
import { newProject, newTrack, presetsOf, applyPreset, summary, seqTrack, songMsg, trackBulk, globalBulk, toggleNote, setNote, setLength, clone, randomId, LENS, NT,
  NPAT, syncPats, switchPat, patEmpty, copyPat, pastePat, clearPat, chainMsg,
  LOCKABLE, getLock, setLock, clearLock, clearLocks, hasLocks, algoOn, varyFeel, varyHint } from './project.js';
import { plan as algoPlan, stepEvents, DIVS, PHRASES, varyPlan } from './algo.js';
import { PixelScreen, drawMachine, drawTile, drawRing, drawAlgo, drawFx, AMBER, DIM, RED } from './screens.js';
const TRI = 16;             // (the worklet's report: sixteen numbers a track)

const $ = (sel, el = document) => el.querySelector(sel);
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const k in attrs) {
    const v = attrs[k];
    if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ago = iso => { const s = (Date.now() - new Date(iso).getTime()) / 1000; return s < 60 ? 'NOW' : s < 3600 ? Math.floor(s / 60) + 'm' : s < 86400 ? Math.floor(s / 3600) + 'h' : Math.floor(s / 86400) + 'd'; };
const ICON = {
  MACH: '<svg viewBox="0 0 18 18"><path fill="currentColor" d="M2 2h6v6H2zM10 2h6v6h-6zM2 10h6v6H2zM10 10h6v6h-6z" opacity=".9"/></svg>',
  SEQ: '<svg viewBox="0 0 18 18"><path fill="currentColor" d="M1 3h3v3H1zM5 3h3v3H5zM13 3h3v3h-3zM1 8h3v3H1zM9 8h3v3H9zM5 13h3v3H5zM13 13h3v3h-3z"/></svg>',
  KEYS: '<svg viewBox="0 0 18 18"><path fill="currentColor" d="M1 2h3v14H1zM5 2h3v14H5zM10 2h3v14h-3zM14 2h3v14h-3z"/></svg>',
  SOUND: '<svg viewBox="0 0 18 18"><path fill="currentColor" d="M3 2h2v6H3zM2 9h4v2H2zM3 12h2v4H3zM8 2h2v2H8zM7 5h4v2H7zM8 8h2v8H8zM13 2h2v9h-2zM12 12h4v2h-4zM13 15h2v1h-2z"/></svg>',
  MIX: '<svg viewBox="0 0 18 18"><path fill="currentColor" d="M2 6h3v10H2zM7 2h3v14H7zM12 9h3v7h-3z"/></svg>',
  MOD: '<svg viewBox="0 0 18 18"><path fill="currentColor" d="M1 9h2v2H1zM3 6h2v3H3zM5 4h2v2H5zM7 6h2v3H7zM9 9h2v3H9zM11 12h2v2h-2zM13 9h2v3h-2zM15 6h2v3h-2z"/></svg>',
  FX: '<svg viewBox="0 0 18 18"><path fill="currentColor" d="M1 8h3v2H1zM4 5h2v8H4zM6 3h2v12H6zM8 7h2v4H8zM10 1h2v16h-2zM12 6h2v6h-2zM14 8h3v2h-3z"/></svg>',
};

// ------------------------------------------------------------------------------------------------------ the state
const S = {
  me: store.me(), pid: null, p: null, baseId: null, versions: [], dirty: false, draftSaved: null,
  sel: 0, mode: 'SEQ', seqPage: 0, rowOff: {}, keysOff: {}, soundPage: {}, fxPage: {}, masterPage: 0, follow: true,
  playing: false, rec: false, peers: [], room: null, step: -1, frac: 0, tick: null, lastHits: new Array(8).fill(0),
  flash: new Array(8).fill(0), popUntil: 0, padSel: {}, newIds: new Set(), lastNoteCell: null,
  algoPage: {}, algoFx: { last: -1, at: 0, i: -1 },
  patView: false, ci: 0, pstep: -1, chainB: null, chainSeq: 1, clip: null,
  modSel: {}, map: null, modVals: null, modLive: new Map(), modHist: [[], [], [], []],
  quant: store.quant(),
  solo: 0,                     // (0.14.0) the tracks soloed on this phone (a bit each): heard here alone, never sent
};
const isAlgo = (t = tr()) => !!(t.algo && t.algo.on);
if (/[?&]local\b/.test(location.search)) window.__kv = { S, get slotOf() { return slotOf; } };   // (local tests)
const SHORT = { EPROM: 'EPR', HALO: 'HAL', CHOIR: 'CHR', TAURUS: 'TAU', MUTANT: 'MUT', REPLIK8: 'RPK', 'SY·RAW': 'SYR', 'HEX·BD': 'HBD', 'HEX·SD': 'HSD', 'HEX·TM': 'HTM', JUNO: 'JNO', '909': '909', WEST: 'WST', '808': '808', 'SDS·8': 'SDS', GLASS: 'GLS' };
const tr = () => S.p.tracks[S.sel];
const mach = () => machineOf(tr().m);
const isKit = (t = tr()) => (t.m === 'REPLIK8' && t.kp[15] >= 0.5) || !!machineOf(t.m).kit;   // (0.10.0: the 909's pads)
// (0.3.0) REPLIK8's mode, and the pages a track's SOUND has
const rmOf = (t = tr()) => t.m !== 'REPLIK8' ? null : (t.rm || (t.kp[15] >= 0.5 ? 'KIT' : 'SAMPLER'));
const pagesFor = (t = tr()) => t.m === 'REPLIK8' ? replikPages(rmOf(t)) : machineOf(t.m).pages;
const midv = (i, n) => (i + 0.5) / n;
const SYNC_DEF = { mode: 0, beats: midv(5, 12), sens: 0.5 };
const syncOf = t => { const y = { ...SYNC_DEF, ...(t.sync || {}) }; return { mode: Math.min(2, Math.floor(y.mode * 3)), beats: SYNC_BEATS[Math.min(11, Math.floor(y.beats * 12))], sens: y.sens }; };
const SLICE_DEF = { mode: 0, sens: 0.5, div: midv(2, 5), beats: midv(5, 12) };

// ------------------------------------------------------------------------------------------------ the engine side
// The samples as the engine has them: a slot each (128). A key names a sample and what was done to it: 'kit:<file>',
// 'smp:<hash>', and (0.3.0) 'smp:<hash>#sl=<a>-<b>' (a slice, in frames) or 'smp:<hash>#st=<ratio>,<sens>' (stretched
// to the tempo). A slot no track uses any more is the first to be given again.
const slotOf = new Map();           // sample key -> engine slot
const peaksOf = new Map();          // sample key -> 128 peaks (the screen)
const durOf = new Map();            // a sample's base key -> its length (s)
const slotKey = new Array(128).fill(null), slotUsed = new Array(128).fill(0);
let slotClock = 0;
const loading = new Map();          // key -> its load (a promise)
const derived = new Map();          // key -> { data, rate } (slices, stretches: made once)
function sampleUrl(key) {
  key = key.split('#')[0];
  if (key.startsWith('kit:')) return key.slice(4);
  if (key.startsWith('smp:')) { const s = S.p.samples[key.slice(4)]; return s && s.url; }
  return null;
}
const sampleMeta = key => { const b = key.split('#')[0]; return b.startsWith('smp:') ? (S.p.samples[b.slice(4)] || {}) : {}; };
function durOfKey(key) { if (!key) return 0; const b = key.split('#')[0]; return sampleMeta(b).dur || durOf.get(b) || 0; }
// the key a track's pad plays now (SAMPLER with SYNC on STRETCH: the stretch for the project's tempo)
function effKey(t, pad) {
  const key = t.smp[pad]; if (!key) return null;
  if (rmOf(t) === 'SAMPLER' && pad === 0) {
    const sy = syncOf(t), dur = durOfKey(key);
    if (sy.mode === 2 && dur) { const r = (sy.beats * 60 / S.p.bpm) / dur; if (Math.abs(r - 1) > 0.002) return key.split('#')[0] + '#st=' + r.toFixed(4) + ',' + sy.sens.toFixed(2); }
  }
  return key;
}
function liveKeys() {
  const L = new Set();
  for (const t of S.p.tracks) if (t.m === 'REPLIK8') for (let p = 0; p < (isKit(t) ? 16 : 1); p++) { const k = effKey(t, p); if (k) L.add(k); }
  return L;
}
function allocSlot(key) {
  if (slotOf.has(key)) { slotUsed[slotOf.get(key)] = ++slotClock; return slotOf.get(key); }
  const live = liveKeys();
  let best = -1, bu = Infinity;
  for (let i = 0; i < 128; i++) {
    if (slotKey[i] === null) { best = i; break; }
    if (!live.has(slotKey[i]) && slotUsed[i] < bu) { bu = slotUsed[i]; best = i; }
  }
  if (best < 0) best = 0;
  if (slotKey[best] !== null) { slotOf.delete(slotKey[best]); loading.delete(slotKey[best]); }
  slotKey[best] = key; slotOf.set(key, best); slotUsed[best] = ++slotClock;
  return best;
}
async function sampleData(key) {
  const [base, op] = key.split('#');
  const url = sampleUrl(base); if (!url) throw new Error('no sample');
  const s = await audio.decode(url);
  durOf.set(base, s.data.length / s.rate);
  if (!op) return s;
  if (derived.has(key)) return derived.get(key);
  let data = s.data;
  if (op.startsWith('sl=')) { const [a, b] = op.slice(3).split('-').map(Number); data = ST.cut(s.data, a, b, s.rate); }
  else if (op.startsWith('st=')) { const [r, sens] = op.slice(3).split(',').map(Number); data = ST.stretch(s.data, s.rate, r, sens); }
  const out = { data, rate: s.rate };
  derived.set(key, out);
  if (derived.size > 80) derived.delete(derived.keys().next().value);
  return out;
}
async function ensureSample(key) {
  if (!key) return -1;
  if (slotOf.has(key) && loading.has(key)) { try { await loading.get(key); } catch (e) { return -1; } slotUsed[slotOf.get(key)] = ++slotClock; return slotOf.has(key) ? slotOf.get(key) : -1; }
  const slot = allocSlot(key);
  const p = (async () => {
    const s = await sampleData(key);
    if (slotKey[slot] !== key) return;
    audio.loadSlot(slot, s, sampleMeta(key).root || 60, 0, 0);
    peaksOf.set(key, ST.peaks(s.data, 128));
  })();
  loading.set(key, p);
  try { await p; } catch (e) { console.warn('sample', key, e); if (slotKey[slot] === key) { slotKey[slot] = null; slotOf.delete(key); } loading.delete(key); return -1; }
  return slot;
}
// a whole sample's peaks (the slicer's waveform)
const srcPeaks = new Map();
async function sourcePeaks(key, P = 600) {
  const base = key.split('#')[0];
  if (srcPeaks.has(base)) return srcPeaks.get(base);
  const s = await audio.decode(sampleUrl(base));
  const r = { pk: ST.peaks(s.data, P), len: s.data.length, rate: s.rate };
  srcPeaks.set(base, r);
  return r;
}
async function pushSamples(i) {
  const t = S.p.tracks[i];
  if (t.m !== 'REPLIK8') return;
  for (let pad = 0; pad < 16; pad++) {
    const key = effKey(t, isKit(t) ? pad : 0);
    const slot = key ? await ensureSample(key) : -1;
    if (S.p.tracks[i] !== t) return;
    audio.send({ type: 'slot', t: i, pad, slot });
  }
}
// SYNC (SAMPLER): PITCH sets the speed that brings the sample's beats onto the tempo; STRETCH loads the stretch made
// for it (effKey). Again when the tempo moves
function syncSpeed(t) {
  const sy = syncOf(t), dur = durOfKey(t.smp[0]);
  if (rmOf(t) !== 'SAMPLER' || sy.mode !== 1 || !dur) return 0;
  return clamp(0.5 + Math.log2(dur / (sy.beats * 60 / S.p.bpm)) / 8, 0.002, 1);
}
async function applySync(i) {
  const t = S.p.tracks[i]; if (!t || t.m !== 'REPLIK8') return;
  if (t.smp[0] && !durOfKey(t.smp[0])) { try { await sampleData(t.smp[0].split('#')[0]); } catch (e) { return; } }
  const v = syncSpeed(t);
  if (Math.abs((t.kp[RK.SPEED] || 0) - v) > 1e-6) { t.kp[RK.SPEED] = v; audio.send({ type: 'p', src: 'kp', t: i, key: RK.SPEED, v }); }
  if (rmOf(t) === 'SAMPLER' && syncOf(t).mode === 2) toast('STRETCHING TO ' + Math.round(S.p.bpm) + ' BPM');
  pushSamples(i);
}
function tempoMoved() {
  S.p.tracks.forEach((t, i) => { if (rmOf(t) === 'SAMPLER' && syncOf(t).mode === 1) { const v = syncSpeed(t); t.kp[RK.SPEED] = v; audio.send({ type: 'p', src: 'kp', t: i, key: RK.SPEED, v }); } });
  clearTimeout(S.tempoT);
  S.tempoT = setTimeout(() => S.p.tracks.forEach((t, i) => { if (rmOf(t) === 'SAMPLER' && syncOf(t).mode === 2) applySync(i); }), 450);
}
// a loop on step 1, as long as its beats (the track as long as it needs, 64 steps at most)
function layLoop(t, i) {
  const L = Math.min(64, syncOf(t).beats * 4);
  if (t.len < L) setLength(t, LENS.find(x => x >= L) || 64);
  t.steps = { 0: [[0, 0.9, L]] }; t.locks = {};
  pushSeq(i);
}
// REPLIK8's mode: what the engine is told (pads or keys, the spectral voice), the envelope the mode starts from
function setMode(t, mode) {
  const d = machineDefaults('REPLIK8').kp;
  for (let q = 0; q < d.length; q++) if (t.kp[q] === undefined) t.kp[q] = d[q];
  const was = rmOf(t);
  t.rm = mode;
  t.kp[RK.KIT] = mode === 'SLICER' || mode === 'KIT' ? 1 : 0;
  t.kp[RK.GRAN] = mode === 'GRANULAR' ? 1 : 0;
  if (mode !== 'SAMPLER') t.kp[RK.SPEED] = 0;
  if (mode === 'GRANULAR' && was !== 'GRANULAR') { t.kp[RK.ATK] = GRAN_DEFAULT[5]; t.kp[RK.DEC] = GRAN_DEFAULT[6]; }
  if (mode !== 'GRANULAR' && was === 'GRANULAR') { t.kp[RK.ATK] = 0; t.kp[RK.DEC] = 0.98; }
}
// SLICER: the slices of its sample (at its transients, the strongest sixteen, or on a grid), onto the pads
async function makeSlices(t, i, layout) {
  const sl = t.slices = { ...SLICE_DEF, ...(t.slices || {}) };
  if (!sl.src) return;
  const s = await audio.decode(sampleUrl(sl.src));
  if (sl.mode >= 0.5) sl.pts = ST.grid(s.data.length, SLICE_DIVS[Math.min(4, Math.floor(sl.div * 5))]);
  else sl.pts = ST.strongest(s.data, s.rate, ST.onsets(s.data, s.rate, sl.sens), 16);
  slicesToPads(t, s.data.length);
  if (layout) slicesToSteps(t);
  pushTrack(i); touched(i);
}
function slicesToPads(t, len) {
  const sl = t.slices, P = sl.pts;
  sl.len = len;
  t.smp = P.map((a, j) => sl.src + '#sl=' + a + '-' + (j + 1 < P.length ? P[j + 1] : len));
  t.kit = null;
}
// the slices on the steps, each where it falls in the loop (BEATS long): the loop plays again, now at any tempo
function slicesToSteps(t) {
  const sl = t.slices; if (!sl || !sl.pts) return;
  const beats = SYNC_BEATS[Math.min(11, Math.floor(sl.beats * 12))], L = Math.min(64, beats * 4);
  setLength(t, LENS.find(x => x >= L) || 64);
  t.steps = {}; t.locks = {};
  sl.pts.forEach((a, j) => { const st = Math.round(a / sl.len * beats * 4); if (st < t.len && !t.steps[st]) t.steps[st] = [[j, 0.85, 1]]; });
}
function pushTrack(i) {
  audio.send({ type: 'bulk', list: trackBulk(S.p, i) });
  audio.send({ type: 'track', t: i, track: seqTrack(S.p, i) });
  pushSamples(i);
}
function pushAll() {
  audio.send({ type: 'bulk', list: globalBulk(S.p) });
  for (let i = 0; i < NT; i++) audio.send({ type: 'bulk', list: trackBulk(S.p, i) });
  audio.send(songMsg(S.p));
  audio.send(chainMsg(S.p, ++S.chainSeq, !S.playing));
  audio.send({ type: 'solo', mask: S.solo });
  for (let i = 0; i < NT; i++) pushSamples(i);
}
const pushSeq = i => audio.send({ type: 'track', t: i, track: seqTrack(S.p, i) });
const pushSong = () => audio.send(songMsg(S.p, false));

// a change by me: the track is mine now, the draft is saved, SEND lights up
function touched(i) {
  if (i != null) { const t = S.p.tracks[i]; t.by = S.me.nick; t.c = S.me.color; }
  S.dirty = true;
  $('.send') && $('.send').classList.add('dirty');
  clearTimeout(S.draftT);
  S.draftT = setTimeout(() => { syncPats(S.p); store.saveDraft(S.pid, { base: S.baseId, state: S.p, at: Date.now() }); }, 500);
  renderTracks();
}

// a knob's value, read and written
function getV(k, i = S.sel) {
  const t = S.p.tracks[i];
  if (k.src === 'ip') return t.ip[k.key] ?? 0.5;
  if (k.src === 'kp') return t.kp[k.key] ?? 0;
  if (k.src === 'st') return t.st[k.key] ?? 0;
  if (k.src === 'fx') return (t.fx || FX_DEFAULT)[k.key] ?? 0;
  if (k.src === 'md') return ((t.mods || modDefault())[k.key >> 4].s[k.key & 15]) ?? 0;
  if (k.src === 'g') return S.p.g[k.key] ?? 0;
  if (k.src === 'tr' && k.key === 'oct') return (t.oct + 3) / 6;
  if (k.src === 'al') return (t.algo && t.algo[k.key]) ?? 0;
  if (k.src === 'sy') return (t.sync && t.sync[k.key]) ?? SYNC_DEF[k.key];
  if (k.src === 'sl') return (t.slices && t.slices[k.key]) ?? SLICE_DEF[k.key];
  return 0;
}
function setV(k, v, i = S.sel) {
  v = clamp(v, 0, 1);
  const t = S.p.tracks[i];
  if (k.src === 'ip') t.ip[k.key] = v; else if (k.src === 'kp') t.kp[k.key] = v; else if (k.src === 'st') t.st[k.key] = v;
  else if (k.src === 'fx') { if (!t.fx) t.fx = FX_DEFAULT.slice(); t.fx[k.key] = v; }
  else if (k.src === 'md') {
    if (!t.mods) t.mods = modDefault();
    const M = t.mods[k.key >> 4], slot = k.key & 15;
    // (a new TYPE: its settings as that type starts them, sent with it)
    if (slot === 8 && Math.floor(v * 4) !== Math.floor(M.s[8] * 4)) {
      const fresh = modDefault()[Math.floor(v * 4) < 2 ? 0 : 2].s, ty = Math.min(3, Math.floor(v * 4));
      const d = ty === 1 ? [7.5 / 13, 4.5 / 9, 0, 0, Math.random(), 0, 0, 0] : ty === 2 ? [0.15, 0.45, 0, 0.35, 0.5, 0, 0.5, 0] : fresh.slice(0, 8);
      M.s[8] = v; audio.send({ type: 'p', src: 'md', t: i, key: k.key, v });
      d.forEach((x, j) => { M.s[j] = x; audio.send({ type: 'p', src: 'md', t: i, key: (k.key & ~15) + j, v: x }); });
      touched(i); return;
    }
    M.s[slot] = v;
  }
  else if (k.src === 'g') S.p.g[k.key] = v;
  else if (k.src === 'tr' && k.key === 'oct') { t.oct = Math.round(v * 6) - 3; pushSeq(i); touched(i); return; }
  else if (k.src === 'al') { if (t.algo) { t.algo[k.key] = v; pushSeq(i); touched(i); } return; }
  else if (k.src === 'sy') {
    const was = syncOf(t).mode;
    t.sync = { ...SYNC_DEF, ...(t.sync || {}), [k.key]: v };
    // (SYNC switched on, nothing on the steps yet: the loop laid on step 1, as long as its beats)
    if (was === 0 && syncOf(t).mode > 0 && !Object.keys(t.steps).length) layLoop(t, i);
    clearTimeout(S.syncT); S.syncT = setTimeout(() => applySync(i), k.key === 'mode' ? 0 : 200);
    touched(i); return;
  }
  else if (k.src === 'sl') { t.slices = { ...SLICE_DEF, ...(t.slices || {}), [k.key]: v }; touched(i); return; }
  audio.send({ type: 'p', src: k.src, t: i, key: k.key, v });
  if (k.src === 'st' && k.key === 9) pushSeq(i);
  touched(k.src === 'g' ? null : i);
}
function fmtV(k, v, i = S.sel) {
  if (k.fmtx === 'epb' || k.fmtx === 'epc') {
    const t = S.p.tracks[i], a = Math.min(7, Math.floor((t.ip[3] ?? 0) * 8)), L = EP_LABELS.EP_NAMES[a];
    const idx = Math.min(7, Math.floor(v * 8));
    return L ? (k.fmtx === 'epb' ? L.b[idx] : L.c[idx]) : String(idx);
  }
  if (k.src === 'al') return algoFmt(k.key, v, S.p.tracks[i].algo || {});
  if (k.src === 'sl') return k.key === 'sens' ? Math.round(v * 100) + '%' : k.key === 'div' ? SLICE_DIVS[Math.min(4, Math.floor(v * 5))] + ' SLICES' : SYNC_BEATS[Math.min(11, Math.floor(v * 12))] + ' BEATS';
  return k.fmt ? k.fmt(v) : Math.round(v * 100) + '%';
}

// ------------------------------------------------------------------------------------------------ the front door
function door(msg) {
  const app = $('#app'); app.innerHTML = '';
  const hash = location.hash.replace(/^#/, '');
  const joining = /^[a-z0-9]{6,24}$/.test(hash);
  let color = (S.me && S.me.color) || PEOPLE_COLORS[Math.floor(Math.random() * PEOPLE_COLORS.length)];
  const cv = h('canvas');
  const input = h('input', { type: 'text', maxlength: 14, placeholder: 'NICKNAME', value: (S.me && S.me.nick) || '', autocomplete: 'off', autocapitalize: 'characters' });
  const colors = h('div', { class: 'colors' }, PEOPLE_COLORS.map(c => h('button', { style: 'background:' + c, class: c === color ? 'on' : '', onclick: e => { color = c; [...colors.children].forEach(b => b.classList.toggle('on', b === e.currentTarget)); } })));
  const err = h('div', { class: 'err' }, msg || '');
  // (the nickname first, the sound woken by this very tap, then the jam: a new one, or the one asked for)
  const go = async (jamId) => {
    const nick = input.value.trim().toUpperCase().replace(/[^A-Z0-9 _\-.!?]/g, '').slice(0, 14);
    if (!nick) { err.textContent = 'TYPE A NICKNAME FIRST'; input.focus(); return; }
    S.me = { id: (S.me && S.me.id) || randomId(), nick, color };
    store.setMe(S.me);
    err.textContent = '';
    try { await audio.start(); } catch (e) { err.textContent = 'AUDIO FAILED: ' + e.message; return; }
    if (jamId) { history.replaceState(null, '', '#' + jamId); openJam(jamId); } else createJam();
  };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') go(joining ? hash : null); });
  // JOIN: a jam's link or its code, pasted
  const code = h('input', { type: 'text', class: 'code', placeholder: 'PASTE A LINK OR CODE', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
  const joinRow = h('div', { class: 'joinrow', style: 'display:none' }, code, h('button', { class: 'key on', onclick: () => {
    const m = /#?([a-z0-9]{6,24})\s*$/i.exec(code.value.trim());
    if (!m) { err.textContent = 'THAT IS NOT A JAM LINK'; return; }
    go(m[1].toLowerCase());
  } }, 'GO'));
  code.addEventListener('keydown', e => { if (e.key === 'Enter') joinRow.querySelector('button').click(); });
  const recent = store.recent().filter(r => r.id !== hash).slice(0, 6);
  app.append(h('div', { class: 'door' },
    cv,
    h('h1', {}, 'KOLLEKTIV'),
    h('p', {}, joining ? 'You were invited to a jam. Pick a name and jump in.' : 'Make music together, one riff at a time. Start a jam, send the link, take turns.'),
    h('label', {}, 'YOUR NAME'), input, colors,
    joining
      ? h('div', { class: 'doorbtns' }, h('button', { class: 'big', onclick: () => go(hash) }, 'ENTER THE JAM'),
          h('button', { class: 'big ghost', onclick: () => { history.replaceState(null, '', location.pathname + location.search); go(null); } }, 'NEW JAM'))
      : h('div', { class: 'doorbtns' }, h('button', { class: 'big', onclick: () => go(null) }, 'START A JAM'),
          h('button', { class: 'big ghost', onclick: () => { joinRow.style.display = joinRow.style.display === 'none' ? 'flex' : 'none'; if (joinRow.style.display === 'flex') code.focus(); } }, 'JOIN A JAM')),
    joinRow,
    err,
    recent.length ? h('div', { class: 'recent' }, h('label', {}, 'YOUR JAMS'), recent.map(r => h('button', { onclick: () => go(r.id) }, r.name || r.id, h('span', {}, ago(new Date(r.at).toISOString()))))) : null,
  ));
  doorAnim(cv);
}
function doorAnim(cv) {
  const S2 = new PixelScreen(cv, 3);
  const names = MACHINES.filter(m => !m.hidden).map(m => m.id);
  const loop = t => {
    if (!cv.isConnected) return;
    S2.clear();
    const W = S2.W, H = S2.H;
    // eight tracks lighting up in turn, a riff going round
    const step = Math.floor(t / 125) % 16;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 16; c++) {
      const on = ((c * 5 + r * 3) % 7 === 0) || (r === 7 && c % 4 === 0);
      const x = 4 + c * Math.floor((W - 8) / 16), y = 2 + r * Math.floor((H - 4) / 8), w = Math.floor((W - 8) / 16) - 1, hh = Math.floor((H - 4) / 8) - 1;
      S2.rect(x, y, w, hh, c === step ? (on ? '#fff' : RED) : on ? AMBER : '#140e00');
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

// ------------------------------------------------------------------------------------------------ opening a jam
async function createJam() {
  const id = randomId();
  const name = (S.me.nick + "'S JAM").slice(0, 30);
  try { await store.createProject(id, name, S.me.nick); }
  catch (e) { return door('COULD NOT CREATE THE JAM: ' + e.message); }
  history.replaceState(null, '', '#' + id);
  S.pid = id; S.versions = []; S.baseId = null;
  S.p = newProject(name);
  S.dirty = true;
  store.remember(id, name);
  enterJam();
  // the first version straight away, so the link plays something for whoever opens it
  await sendVersion('started the jam');
}

async function openJam(id) {
  S.pid = id; S.solo = 0;
  let proj = null;
  try { proj = await store.getProject(id); } catch (e) { return door('COULD NOT REACH THE JAM: ' + e.message); }
  if (!proj) return door('THIS JAM DOES NOT EXIST (OR NOT ANY MORE).');
  try { S.versions = await store.listVersions(id); } catch (e) { S.versions = []; }
  const last = S.versions[S.versions.length - 1];
  const d = store.draft(id);
  if (d && d.state && (!last || d.base === last.id)) { S.p = d.state; S.baseId = d.base; S.dirty = true; }
  else if (last) { S.p = await store.getVersion(last.id, id); S.baseId = last.id; S.dirty = false; }
  else { S.p = newProject(proj.name); S.baseId = null; S.dirty = true; }
  migrate(S.p);
  store.remember(id, S.p.name);
  enterJam();
  if (d && d.state && last && d.base !== last.id) toast('NEW RIFFS SINCE YOUR LAST VISIT');
  if (!store.welcomeOff(id)) welcome();
}

// (0.4.0) the welcome card of a jam joined: hear where it is, then a move to make (a beat, a melody, a sample, or a
// change to what is there). Short, out of the way; ✕ and it is not asked again in this jam
function welcome() {
  const last = S.versions[S.versions.length - 1];
  const playB = h('button', { class: 'wplay' + (S.playing ? ' on' : ''), onclick: () => { togglePlay(); playB.classList.toggle('on', S.playing); playB.querySelector('b').textContent = S.playing ? 'STOP' : 'PLAY IT'; } },
    h('i'), h('b', {}, S.playing ? 'STOP' : 'PLAY IT'), h('span', {}, last ? 'V' + S.versions.length + ' · BY ' + (last.author || last.nick || '?') : 'THE LATEST RIFF'));
  const move = (id, title, line, icon) => {
    const b = h('button', { class: 'move', onclick: () => { closeSheet(); doMove(id); } }, h('em'), h('b', {}, title), h('span', {}, line));
    b.querySelector('em').innerHTML = icon;
    return b;
  };
  openSheet(h('div', {},
    h('h3', {}, h('span', {}, "WHAT'S YOUR MOVE?"), h('button', { class: 'key nope', title: "Don't ask again in this jam", onclick: () => { store.setWelcomeOff(S.pid); closeSheet(); toast('OK, NOT ASKING AGAIN HERE'); } }, '✕')),
    playB,
    h('div', { class: 'moves' },
      move('BEAT', 'ADD A BEAT', 'Drums ready. Go.', ICON.SEQ),
      move('MELODY', 'ADD A MELODY', 'A synth, picked blind.', ICON.KEYS),
      move('SAMPLE', 'DROP A SAMPLE', 'From your phone, straight in.', ICON.MACH),
      move('TWEAK', 'TWEAK IT', "Change anything. Nothing's lost.", ICON.SOUND)),
  ), 'welcome');
}
// the track a new part goes on: an empty one (a drum's for a beat if there is one), else the one with the fewest notes
function freeTrack(prefer) {
  const notes = t => isAlgo(t) ? 99 : Object.values(t.steps).reduce((a, x) => a + x.length, 0);
  const T = S.p.tracks.map((t, i) => ({ t, i, n: notes(t) }));
  const empty = T.filter(x => x.n === 0);
  const pick = (prefer && empty.find(x => prefer(x.t))) || empty[0] || T.slice().sort((a, b) => a.n - b.n)[0];
  return pick.i;
}
const SYNTHS = ['JUNO', 'SY·RAW', 'EPROM', 'MUTANT', 'TAURUS', 'HALO', 'CHOIR', 'WEST', 'GLASS'];
function doMove(id) {
  if (id === 'TWEAK') { S.mode = 'SEQ'; render(); toast("GO WILD · EVERY RIFF STAYS ON THE TIMELINE"); return; }
  const drum = t => isKit(t) || /^HEX/.test(t.m);
  const i = freeTrack(id === 'BEAT' ? drum : null);
  const had = Object.keys(S.p.tracks[i].steps).length || isAlgo(S.p.tracks[i]);
  selectTrack(i);
  if (id === 'BEAT') {
    // (0.12.0) a kit, a drum machine: REPLIK8's kits, the 909, the 808, the SDS·8
    const r = Math.floor(Math.random() * 5);
    if (r < 2) { chooseMachine('REPLIK8'); chooseKit(r === 0 ? 'CLASSIC' : 'WARPED'); }
    else chooseMachine(['909', '808', 'SDS·8'][r - 2]);
    tr().steps = {}; if (tr().algo) tr().algo.on = 0; pushSeq(i);
    S.mode = 'SEQ'; render();
    toast('TRACK ' + (i + 1) + ' · TAP THE GRID, KICK ON 1');
  } else if (id === 'MELODY') {
    const m = SYNTHS[Math.floor(Math.random() * SYNTHS.length)];
    chooseMachine(m);
    const L = presetsOf(m); if (L.length) choosePreset(L[Math.floor(Math.random() * L.length)]);
    tr().steps = {}; if (tr().algo) tr().algo.on = 0; pushSeq(i);
    S.mode = 'KEYS'; render();
    toast('TRACK ' + (i + 1) + ' · ' + m + ' · ● TO KEEP IT');
  } else if (id === 'SAMPLE') {
    S.mode = 'MACH'; render();
    importSample();
  }
  if (had && id !== 'SAMPLE') setTimeout(() => toast('ITS OLD NOTES STAY IN THE TIMELINE'), 1600);
}
function migrate(p) {
  if (!p.samples) p.samples = {};
  if (p.pat === undefined) p.pat = 0;                                   // (0.8.0) the patterns
  if (!p.chain || !p.chain.length) p.chain = [p.pat];
  if (p.g.length < G_DEFAULT.length) p.g = [...p.g, ...G_DEFAULT.slice(p.g.length)];
  for (const t of p.tracks) {
    if (!t.smp) t.smp = []; if (!t.locks) t.locks = {};
    t.st = STRIP_DEFAULT.map((d, k) => t.st && t.st[k] !== undefined ? t.st[k] : d);
    t.fx = FX_DEFAULT.map((d, k) => t.fx && t.fx[k] !== undefined ? t.fx[k] : d);      // (0.7.0)
    if (!t.mods || t.mods.length !== MOD_N) t.mods = modDefault();                     // (0.9.0)
    if (!t.pp || t.pp.length !== NPAT) t.pp = Array.from({ length: NPAT }, (_, j) => (t.pp && t.pp[j]) || null);
    if (t.m === 'SDS·8' && t.kp.length < 48) t.kp = [...t.kp, ...SDS_EXT.slice(t.kp.length - 32)];   // (0.13.0) FM, VOLT at rest
  }
}

function enterJam() {
  buildShell();
  pushAll();
  S.room && S.room.leave();
  S.room = store.joinRoom(S.pid, S.me, {
    onVersion: v => onRemoteVersion(v),
    onPeers: peers => { S.peers = peers; renderPeers(); },
  });
  render();
}

async function onRemoteVersion(v) {
  try { S.versions = await store.listVersions(S.pid); } catch (e) {}
  S.newIds.add(v.id);
  toast((v.author || 'SOMEONE') + ' SENT A RIFF');
  if (!S.dirty && S.follow) await loadVersion(v.id, true);
  renderTimeline();
}

async function sendVersion(note) {
  if (!S.dirty && S.baseId) { toast('NOTHING NEW TO SEND'); return; }
  const btn = $('.send');
  btn && (btn.disabled = true);
  try {
    syncPats(S.p);
    const state = clone(S.p);
    const id = await store.addVersion(S.pid, S.baseId, S.me.nick, S.me.color, note || null, summary(state), state);
    S.baseId = id; S.dirty = false; store.clearDraft(S.pid);
    S.versions.push({ id, parent_id: null, author: S.me.nick, color: S.me.color, note, summary: summary(state), created_at: new Date().toISOString() });
    S.room && S.room.announce({ id, author: S.me.nick, color: S.me.color });
    $('.send') && $('.send').classList.remove('dirty');
    toast('RIFF SENT · V' + S.versions.length);
    renderTimeline();
  } catch (e) { toast('SEND FAILED: ' + e.message); }
  btn && (btn.disabled = false);
}

async function loadVersion(id, quiet) {
  if (S.dirty) S.draftSaved = { base: S.baseId, state: clone(S.p) };
  const st = await store.getVersion(id, S.pid);
  if (!st) return toast('COULD NOT LOAD THIS VERSION');
  S.p = clone(st); migrate(S.p);
  S.baseId = id; S.dirty = false;
  $('.send') && $('.send').classList.remove('dirty');
  pushAll(); render();
  if (!quiet) toast('VERSION ' + (S.versions.findIndex(v => v.id === id) + 1) + ' LOADED');
}
function restoreDraft() {
  if (!S.draftSaved) return;
  S.p = S.draftSaved.state; S.baseId = S.draftSaved.base; S.draftSaved = null; S.dirty = true;
  $('.send') && $('.send').classList.add('dirty');
  pushAll(); render(); toast('YOUR DRAFT IS BACK');
}

// ------------------------------------------------------------------------------------------------ the shell
let screen = null;
function buildShell() {
  const app = $('#app'); app.innerHTML = '';
  app.append(
    h('header', { class: 'top' },
      h('div', { class: 'logo', title: 'KOLLEKTIV' }, h('i', { class: store.online() ? '' : 'off' })),
      h('button', { class: 'jam', onclick: jamSheet }),
      h('div', { class: 'peers' }),
      h('button', { class: 'field tlb', onclick: () => toggleTimeline() }, h('small', {}, 'RIFFS'), h('b', {}, '0')),
      h('button', { class: 'field bpm' }, h('small', {}, 'BPM'), h('b', {}, '120')),
      h('button', { class: 'field keyf', onclick: scaleSheet }, h('small', {}, 'SCALE'), h('b', {}, 'A MIN')),
      h('button', { class: 'recb', title: 'Record what you play', onclick: () => toggleRec() }, h('i')),
      h('button', { class: 'play', onclick: togglePlay }, h('i')),
    ),
    h('nav', { class: 'tracks' }),
    h('section', { class: 'screen' }, h('canvas'), h('div', { class: 'hd' }, h('b'), h('span')), h('div', { class: 'pop' }, h('small'), h('b')),
      h('button', { class: 'scrimp', title: 'Import a sample', onclick: e => { e.stopPropagation(); importSample(); } }, h('b', {}, '+'), h('span', {}, 'SAMPLE'))),
    h('main', { class: 'main' }),
    h('footer', { class: 'modes' },
      ...['MACH', 'SEQ', 'KEYS', 'SOUND', 'FX', 'MOD', 'MIX'].map(m => { const b = h('button', { class: 'mode', 'data-m': m, onclick: () => { S.mode = m; render(); } }); b.innerHTML = ICON[m] + '<span>' + m + '</span>'; return b; }),
      h('button', { class: 'send', onclick: () => sendVersion() }, 'SEND', h('small', {}, 'NEW RIFF')),
    ),
    h('div', { class: 'shade', onclick: () => { toggleTimeline(false); closeSheet(); } }),
    h('div', { class: 'tl' }),
  );
  screen = new PixelScreen($('.screen canvas'), 3);
  bpmDrag($('.bpm'));
  window.addEventListener('resize', () => { screen && screen.resize(); });
}

function render() {
  if (!S.p) return;
  $('.recb') && $('.recb').classList.toggle('on', !!S.rec);
  $('.jam').textContent = S.p.name;
  $('.bpm b').textContent = String(Math.round(S.p.bpm));
  const sc = scaleOf(S.p.scale);
  $('.keyf b').textContent = NOTE_NAMES[S.p.root] + ' ' + sc.short;
  $('.send').classList.toggle('dirty', S.dirty);
  document.querySelectorAll('.mode').forEach(b => b.classList.toggle('on', b.dataset.m === S.mode));
  renderTracks(); renderPeers(); renderMain(); renderTimeline();
  screen && screen.resize();
}

function renderTracks() {
  const nav = $('.tracks'); if (!nav) return;
  if (nav.children.length !== NT) {
    nav.innerHTML = '';
    for (let i = 0; i < NT; i++) {
      const b = h('button', { class: 'trk' }, h('b'), h('span'), h('i', { class: 'lv' }), h('i', { class: 'who' }), h('em', { class: 'hint' }));
      // (0.14.0) a tap selects it; dragged down it mutes (the jam's), up it goes SOLO (this phone's); it follows the
      // finger, says what letting go will do, and drops or pops back in place
      let d = null;
      const hint = b.querySelector('.hint');
      b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {} d = { y: e.clientY, dy: 0 }; b.classList.remove('drop', 'pop'); });
      b.addEventListener('pointermove', e => {
        if (!d) return;
        d.dy = clamp(e.clientY - d.y, -22, 22);
        if (Math.abs(d.dy) < 4) { b.style.transform = ''; return; }
        b.style.transform = 'translateY(' + Math.round(d.dy / 3) * 3 + 'px)';
        const t = S.p.tracks[i], muted = t.st[9] >= 0.5, solo = (S.solo >> i) & 1;
        const w = d.dy > 12 ? (muted ? 'UNMUTE' : 'MUTE') : d.dy < -12 ? (solo ? 'UNSOLO' : 'SOLO') : '';
        hint.textContent = w; b.classList.toggle('hinting', !!w); b.classList.toggle('hdown', d.dy > 12);
      });
      const end = () => {
        if (!d) return;
        const dy = d.dy; d = null;
        b.style.transform = ''; b.classList.remove('hinting', 'hdown'); hint.textContent = '';
        if (dy > 12) { toggleMute(i); anim(b, 'drop'); }
        else if (dy < -12) { toggleSolo(i); anim(b, 'pop'); }
        else if (Math.abs(dy) < 4) selectTrack(i);
      };
      b.addEventListener('pointerup', end);
      b.addEventListener('pointercancel', () => { d = null; b.style.transform = ''; b.classList.remove('hinting', 'hdown'); hint.textContent = ''; });
      b.addEventListener('contextmenu', e => e.preventDefault());
      nav.append(b);
    }
  }
  [...nav.children].forEach((b, i) => {
    const t = S.p.tracks[i];
    b.querySelector('b').textContent = String(i + 1);
    b.querySelector('span').textContent = SHORT[t.m] || t.m;
    b.querySelector('.who').style.background = t.c || 'transparent';
    b.classList.toggle('sel', i === S.sel);
    b.classList.toggle('muted', t.st[9] >= 0.5);
    b.classList.toggle('solo', !!((S.solo >> i) & 1));
    b.classList.toggle('soloout', !!S.solo && !((S.solo >> i) & 1) && t.st[9] < 0.5);
    b.classList.toggle('algo', isAlgo(t));
  });
}
function selectTrack(i) {
  S.sel = i; audio.send({ type: 'sel', t: i });
  if (S.rec) audio.send({ type: 'rec', on: true, t: i, q: S.quant });
  render();
}
function toggleMute(i) {
  const t = S.p.tracks[i];
  setV({ src: 'st', key: 9 }, t.st[9] >= 0.5 ? 0 : 1, i);
  popValue('TRACK ' + (i + 1), t.st[9] >= 0.5 ? 'MUTED' : 'UNMUTED');
  renderTracks(); if (S.mode === 'MIX') renderMain();
}
// (0.14.0) SOLO: on this phone alone (never saved, never sent to the others); several at once
function toggleSolo(i) {
  S.solo ^= 1 << i;
  audio.send({ type: 'solo', mask: S.solo });
  popValue('TRACK ' + (i + 1), (S.solo >> i) & 1 ? 'SOLO · HERE ONLY' : S.solo ? 'UNSOLO' : 'ALL BACK');
  renderTracks(); if (S.mode === 'MIX') renderMain();
}
// a CSS animation played again (its class taken off, put back on)
function anim(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), 400); }
function renderPeers() {
  const el = $('.peers'); if (!el) return;
  el.innerHTML = '';
  const seen = new Set(), others = S.peers.filter(p => p.id !== S.me.id && !seen.has(p.id) && seen.add(p.id)).slice(0, 4);
  for (const p of others) el.append(h('div', { class: 'peer', style: 'background:' + (p.color || AMBER), title: p.nick }, (p.nick || '?')[0]));
}

// REC: what is played on KEYS goes into the selected track's steps (quantised to 1/16 by default: Q in KEYS). Armed
// from anywhere: it opens KEYS and starts the transport; an ALGO track goes back to its steps to take them
function toggleRec(on = !S.rec) {
  S.rec = on;
  if (on) {
    const t = tr();
    if (isAlgo(t)) { t.algo.on = 0; pushSeq(S.sel); touched(S.sel); popValue('REC', 'STEPS, NOT ALGO'); }
    if (S.mode !== 'KEYS') S.mode = 'KEYS';
    if (!S.playing) togglePlay();
  }
  audio.send({ type: 'rec', on: S.rec, t: S.sel, q: S.quant });
  $('.recb') && $('.recb').classList.toggle('on', S.rec);
  render();
}
function togglePlay() {
  S.playing = !S.playing;
  audio.send({ type: 'play', on: S.playing });
  $('.play').classList.toggle('on', S.playing);
}

// ------------------------------------------------------------------------------------------------ the main area
function renderMain() {
  const m = $('.main'); m.innerHTML = '';
  if (S.map) m.append(mapBar());
  if (S.mode === 'MACH') return renderMach(m);
  if (S.mode === 'SEQ') return renderSeq(m);
  if (S.mode === 'KEYS') return renderKeys(m);
  if (S.mode === 'SOUND') return renderSound(m);
  if (S.mode === 'FX') return renderFx(m);
  if (S.mode === 'MOD') return renderMod(m);
  if (S.mode === 'MIX') return renderMix(m);
}

// ---- MACH: the machines, their sounds
const tiles = [];
function renderMach(m) {
  const t = tr();
  tiles.length = 0;
  const wrap = h('div', { class: 'mach' });
  const grid = h('div', { class: 'tiles' });
  for (const M of MACHINES) {
    if (M.hidden && M.id !== t.m) continue;          // (0.12.0: the HEX kit, gone from the list; an old jam's still plays)
    const cv = h('canvas');
    const tile = h('button', { class: 'tile' + (M.id === t.m ? ' on' : ''), onclick: () => chooseMachine(M.id) }, cv, h('small', {}, M.long.split(' · ')[0]), h('b', {}, M.name));
    grid.append(tile);
    tiles.push({ id: M.id, S: null, cv });
  }
  wrap.append(grid);
  // the sounds of this machine
  const list = presetsOf(t.m);
  const box = h('div', { class: 'sounds' });
  if (t.m === 'REPLIK8') {
    const mode = rmOf(t);
    box.append(h('h3', {}, h('span', {}, 'MODE'), h('span', {}, mode)));
    box.append(h('div', { class: 'chips' }, RK_MODES.map(md => h('button', { class: 'chip' + (md === mode ? ' on' : ''), onclick: () => chooseMode(md) }, md))));
    if (mode === 'KIT') {
      box.append(h('h3', {}, h('span', {}, 'KITS'), h('span', {}, '16 PADS')));
      box.append(h('div', { class: 'chips' }, Object.keys(KITS).map(k => h('button', { class: 'chip' + (t.kit === k ? ' on' : ''), onclick: () => chooseKit(k) }, k, h('i', {}, '16 PADS')))));
    }
    const mine = Object.entries(S.p.samples || {});
    box.append(h('h3', {}, h('span', {}, 'SAMPLES'), h('span', {}, mine.length + ' IN THIS JAM')));
    const chips = h('div', { class: 'chips' });
    const cur = mode === 'SLICER' ? (t.slices && t.slices.src) : (t.smp[0] || '').split('#')[0];
    for (const [hash, s] of mine) {
      const key = 'smp:' + hash;
      const on = mode === 'KIT' ? t.smp[S.padSel[S.sel] || 0] === key : cur === key;
      chips.append(h('button', { class: 'chip' + (on ? ' on' : ''), onclick: () => chooseSample(key) }, s.name || hash.slice(0, 6), h('i', {}, mode === 'KIT' ? '→ PAD ' + ((S.padSel[S.sel] || 0) + 1) : mode)));
    }
    chips.append(h('button', { class: 'chip', onclick: importSample }, '+ IMPORT', h('i', {}, 'WAV AIF MP3 M4A')));
    box.append(chips);
    if (mode === 'KIT') box.append(h('p', { class: 'dim', style: 'font:18px var(--vt);margin:6px 0' }, 'In KEYS, tap a pad to pick it, then choose a sample to put on it.'));
  }
  if (list.length) {
    box.append(h('h3', {}, h('span', {}, 'SOUNDS'), h('span', {}, list.length + (machineOf(t.m).id.match(/EPROM|HALO|CHOIR|SY·RAW|HEX/) ? ' · FROM IMPAKT' : ''))));
    box.append(h('div', { class: 'chips' }, list.map(p => h('button', { class: 'chip' + (t.preset === p.name ? ' on' : ''), onclick: () => choosePreset(p) }, p.name, p.tag ? h('i', {}, p.tag) : null))));
  }
  wrap.append(box);
  m.append(wrap);
  requestAnimationFrame(() => { for (const x of tiles) x.S = new PixelScreen(x.cv, 3); });
}
function chooseMachine(id) {
  const t = tr();
  if (t.m === id) return;
  const nt = newTrack(id);
  const first = presetsOf(id)[0];
  if (first && id !== 'REPLIK8') applyPreset(nt, first);
  nt.steps = t.steps; nt.len = t.len; nt.algo = t.algo ? { ...t.algo } : null;
  if (t.fx) nt.fx = t.fx.slice();         // (0.7.0: the track's FX stay with it, whatever machine plays)
  if (t.mods) nt.mods = t.mods.map(M => ({ s: M.s.slice(), r: M.r.filter(R => (R.d >> 10) > 2) }));   // (0.9.0: not to the old machine's knobs)
  // (a kit's pads are not notes of a scale: going to or from one, the pattern starts empty)
  if (isKit(t) !== (id === 'REPLIK8' || !!machineOf(id).kit)) nt.steps = {};
  S.p.tracks[S.sel] = nt;
  pushTrack(S.sel); touched(S.sel);
  popValue(id, machineOf(id).long.split(' · ')[0]);
  renderMain(); audition();
}
function choosePreset(p) {
  const t = tr();
  applyPreset(t, p);
  pushTrack(S.sel); touched(S.sel);
  popValue('SOUND', p.name);
  renderMain(); audition();
}
function chooseKit(k) {
  const t = tr();
  const wasKit = isKit(t);
  setMode(t, 'KIT');
  t.kit = k; t.smp = KITS[k].map(p => 'kit:' + p.file);
  if (!wasKit) t.steps = {};
  pushTrack(S.sel); touched(S.sel); renderMain();
}
// a sample of the jam, as the mode takes it: SAMPLER and GRANULAR play it, SLICER cuts it, KIT puts it on the pad
function chooseSample(key) {
  const t = tr(), mode = rmOf(t);
  if (mode === 'KIT') { const pad = S.padSel[S.sel] || 0; t.smp[pad] = key; t.kit = null; }
  else if (mode === 'SLICER') { t.slices = { ...SLICE_DEF, ...(t.slices || {}), src: key }; makeSlices(t, S.sel, true).then(() => renderMain()); return; }
  else { t.smp = [key]; }
  pushTrack(S.sel); touched(S.sel); applySync(S.sel); renderMain(); audition();
}
// REPLIK8's mode changed on the MACH page: the sample it had goes along (a kit's first pad, a slicer's source)
function chooseMode(mode) {
  const t = tr(), was = rmOf(t);
  if (mode === was) return;
  const src = was === 'SLICER' ? (t.slices && t.slices.src) : (t.smp[0] && !t.smp[0].startsWith('kit:') ? t.smp[0].split('#')[0] : null);
  const mine = src || Object.keys(S.p.samples || {}).map(h2 => 'smp:' + h2)[0] || null;
  if (mode === 'KIT') { chooseKit(t.kit || 'CLASSIC'); return; }
  if (!mine) { toast('IMPORT A SAMPLE FIRST'); return; }
  setMode(t, mode);
  if (was === 'KIT' || was === 'SLICER' || mode === 'SLICER') t.steps = {};
  if (mode === 'SLICER') { t.slices = { ...SLICE_DEF, ...(t.slices || {}), src: mine }; makeSlices(t, S.sel, true).then(() => { renderTracks(); renderMain(); }); }
  else { t.smp = [mine]; pushTrack(S.sel); applySync(S.sel); }
  t.preset = (sampleMeta(mine).name) || t.preset;
  touched(S.sel); renderMain();
  popValue('REPLIK8', mode);
}
async function importSample() {
  // (iOS's picker greys out audio files whose type it does not tie to audio/* (WAV and AIFF from Files, iCloud): there
  // it takes any file, and the decoder says whether it is sound. The input stays in the page until it answers: a
  // detached one can lose its change on iOS)
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const inp = h('input', { type: 'file', style: 'position:fixed;left:-9999px;width:1px;height:1px;opacity:0' });
  if (!ios) inp.accept = 'audio/*,.wav,.wave,.aif,.aiff,.aifc,.mp3,.m4a,.aac,.caf,.flac,.ogg,.opus';
  document.body.append(inp);
  const done = () => setTimeout(() => inp.remove(), 1000);
  inp.addEventListener('cancel', done);
  inp.onchange = async () => {
    done();
    const f = inp.files && inp.files[0]; if (!f) return;
    toast('IMPORTING ' + f.name.toUpperCase());
    try {
      const buf = await f.arrayBuffer();
      const s = await audio.decodeBuffer(buf);
      // at most 20 s, at most 44.1 kHz, 16-bit mono: what is stored and shared
      let data = s.data, rate = s.rate;
      if (rate > 44100) { const r = rate / 44100, n = Math.floor(data.length / r), d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = data[Math.floor(i * r)]; data = d; rate = 44100; }
      if (data.length > rate * 20) data = data.slice(0, rate * 20);
      const wav = encodeWav(data, rate);
      const hash = await sha1(wav);
      let url = null;
      try { url = await store.uploadSample(S.pid, hash, new Blob([wav], { type: 'audio/wav' })); } catch (e) { toast('UPLOAD FAILED: ' + e.message); }
      if (!url) url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
      const full = f.name.replace(/\.[^.]+$/, '');
      const name = full.toUpperCase().slice(0, 16);
      S.p.samples[hash] = { name, url, root: 60, dur: data.length / rate, bpm: ST.bpmFromName(full) || 0 };
      audio.prime(url, { data, rate });
      toast('SAMPLE READY: ' + name);
      loadAsSheet(hash);
    } catch (e) { toast('COULD NOT READ THIS FILE'); console.warn(e); }
  };
  inp.click();
}
// (0.3.0) a new sample: what to make of it. SAMPLER (on the keys, SYNC to the tempo), SLICER (onto the pads, laid on
// the steps), GRANULAR (the spectral voice). On the selected track, made a REPLIK8 if it is not one
function loadAsSheet(hash) {
  const info = S.p.samples[hash]; if (!info) return;
  const beats = ST.guessBeats(info.dur || 1, info.bpm, S.p.bpm);
  const cv = h('canvas');
  const opt = (mode, desc) => h('button', { class: 'loadas', onclick: () => { closeSheet(); loadAs(hash, mode); } }, h('b', {}, mode), h('span', {}, desc));
  openSheet(h('div', {},
    h('h3', {}, h('span', {}, 'LOAD AS · TRACK ' + (S.sel + 1)), h('button', { class: 'key', onclick: closeSheet }, '✕')),
    h('p', { class: 'plh' }, info.name + ' · ' + (info.dur || 0).toFixed(2) + 's · ' + (info.bpm ? info.bpm + ' BPM · ' : '') + beats + ' BEATS'),
    h('div', { class: 'wavebox' }, cv),
    opt('SAMPLER', 'Played on the keys. SYNC brings it to the tempo, by pitch or by a stretch that keeps its hits.'),
    opt('SLICER', 'Cut at its hits onto the pads, and laid on the steps: the loop, now at any tempo.'),
    opt('GRANULAR', 'Frozen or stretched to forever: its spectrum, a pad on the keys.'),
  ), 'loadsheet');
  sourcePeaks('smp:' + hash).then(r => requestAnimationFrame(() => {
    const P = new PixelScreen(cv, 2); P.clear();
    for (let x = 0; x < P.W; x++) { const v = r.pk[Math.floor(x / P.W * r.pk.length)] || 0, hh = Math.max(1, Math.round(v * (P.H - 2))); P.rect(x, Math.floor((P.H - hh) / 2), 1, hh, AMBER); }
  }));
}
async function loadAs(hash, mode) {
  const key = 'smp:' + hash, info = S.p.samples[hash];
  if (tr().m !== 'REPLIK8') { chooseMachine('REPLIK8'); }
  const t = tr(), i = S.sel;
  const beats = ST.guessBeats(info.dur || 1, info.bpm, S.p.bpm);
  const bi = SYNC_BEATS.reduce((b, x, j) => Math.abs(x - beats) < Math.abs(SYNC_BEATS[b] - beats) ? j : b, 0);
  const wasKit = isKit(t);
  setMode(t, mode);
  t.preset = info.name;
  if (mode === 'SLICER') {
    t.slices = { ...SLICE_DEF, src: key, beats: midv(bi, 12) };
    await makeSlices(t, i, true);
  } else {
    t.smp = [key];
    if (wasKit) t.steps = {};
    if (mode === 'SAMPLER') {
      // (a name that gives its tempo: a loop. SYNC on, by STRETCH, and laid on step 1)
      t.sync = { ...SYNC_DEF, mode: info.bpm ? midv(2, 3) : 0, beats: midv(bi, 12) };
      if (info.bpm && !Object.keys(t.steps).length) layLoop(t, i);
    }
    pushTrack(i); applySync(i);
  }
  touched(i);
  S.mode = 'SOUND'; S.soundPage[i] = 0;
  render();
  popValue(mode, info.name);
  if (!S.playing) setTimeout(() => audition(mode === 'SLICER' ? 0 : 0), 300);
}
function encodeWav(data, rate) {
  const n = data.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  let pk = 1e-6; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(data[i]));
  const g = pk > 1 ? 1 / pk : 1;
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(clamp(data[i] * g, -1, 1) * 32767), true);
  return b;
}
async function sha1(buf) {
  const d = await crypto.subtle.digest('SHA-1', buf);
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 20);
}
function audition(deg = 0) {
  if (S.playing) return;
  const t = tr();
  audio.send({ type: 'audition', t: S.sel, midi: midiOf(t, isKit(t) ? (S.padSel[S.sel] || 0) : deg), vel: 0.85, hold: 0.35 });
}
function midiOf(t, deg) {
  if (isKit(t)) return 36 + (((deg % 16) + 16) % 16);
  const sc = scaleOf(S.p.scale), m = machineOf(t.m);
  return m.base + 12 * t.oct + (m.nr ? 0 : S.p.root) + degToSemi(deg, sc.iv);
}
function degName(t, deg) {
  const pads = machineOf(t.m).pads;
  if (pads) return pads[((deg % 16) + 16) % 16];
  if (isKit(t)) {
    const k = t.kit && KITS[t.kit]; if (k) return k[deg] ? k[deg].label : '';
    const key = t.smp[deg]; if (!key) return '—';
    if (key.includes('#sl=')) return 'SLICE ' + (deg + 1);
    return key.startsWith('smp:') ? ((S.p.samples[key.slice(4)] || {}).name || 'SMP') : key.split('/').pop().replace(/^\d+-|\.wav$/g, '').toUpperCase();
  }
  // (the HEX drums, REPLIK8's sample: the scale's degrees from their own pitch)
  if (machineOf(t.m).nr) return deg === 0 ? '0' : (deg > 0 ? '+' : '−') + Math.abs(deg);
  const m = midiOf(t, deg);
  return NOTE_NAMES[m % 12] + (Math.floor(m / 12) - 1);
}

// ---- SEQ: eight steps a page, eight notes of the scale (or eight pads); or (0.2.0) ALGO, the track's rules
let gridCells = [];
// ALGO (lit) or the steps: how the track makes its notes
function seqModeKeys() {
  const t = tr(), al = isAlgo(t);
  const go = on => {
    if (on === isAlgo(t)) return;
    if (on) algoOn(t, isKit(t) || !!mach().drum); else t.algo.on = 0;
    pushSeq(S.sel); touched(S.sel); renderTracks(); renderMain();
    popValue('SEQ', on ? 'ALGO · RULES' : 'STEPS · BY HAND');
  };
  // (0.8.0: one key, lit while the rules play: room for the pattern key)
  return [patKey(), h('button', { class: 'key' + (al ? ' on' : ''), title: 'Steps by hand, or ALGO: rules', onclick: () => go(!al) }, 'ALGO')];
}
// (0.8.0) the pattern key: the one open, its number; a tap opens the sixteen
function patKey() {
  return h('button', { class: 'key patk' + (S.patView ? ' on' : ''), title: 'Patterns', onclick: () => { S.patView = !S.patView; renderMain(); } }, 'P' + ((S.p.pat || 0) + 1));
}
// ---- (0.8.0) PATTERNS, Pocket Operator's way. A tap: that pattern plays when this one ends (at once, stopped). Taps
// in a burst chain: 2, 2, 5 plays 2 twice then 5, round again (a song). Held: copied; held on an empty one: pasted.
// CLEAR PATTERN empties the open one (every track)
const CHAIN_WINDOW = 1600;          // (ms between two taps of the same chain)
function renderPats(m) {
  const p = S.p, cur = p.pat || 0;
  const chainEl = h('span', { class: 'chainv' });
  const sub = h('div', { class: 'sub tight' }, patKey(), h('b', { class: 'plab' }, 'PATTERNS'), h('span', { class: 'sp' }), chainEl);
  const grid = h('div', { class: 'pgrid' });
  const pads = [];
  for (let j = 0; j < NPAT; j++) {
    const ord = h('i', { class: 'ord' }), dots = h('i', { class: 'dots' });
    const b = h('button', { class: 'ppad' }, h('b', {}, String(j + 1)), ord, dots);
    let lp = null;
    b.addEventListener('pointerdown', e => { e.preventDefault(); lp = setTimeout(() => { lp = 'done'; holdPat(j); }, 550); });
    const end = () => { if (lp && lp !== 'done') { clearTimeout(lp); tapPat(j); } lp = null; };
    b.addEventListener('pointerup', end);
    b.addEventListener('pointercancel', () => { if (lp && lp !== 'done') clearTimeout(lp); lp = null; });
    b.addEventListener('contextmenu', e => e.preventDefault());
    grid.append(b); pads.push({ b, ord, dots });
  }
  const clr = h('button', { class: 'key clearpat', onclick: e => {
    const btn = e.currentTarget;
    if (!btn.dataset.armed) {
      btn.dataset.armed = '1'; btn.textContent = 'SURE? TAP AGAIN'; btn.classList.add('armed');
      setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.classList.remove('armed'); paint(); } }, 1800);
      return;
    }
    clearPat(S.p, S.p.pat || 0);
    for (let i = 0; i < NT; i++) pushSeq(i);
    touched(null); popValue('PATTERN ' + ((S.p.pat || 0) + 1), 'CLEARED'); renderMain();
  } });
  const hint = h('p', { class: 'plh' }, 'TAP: PLAYS NEXT · TAP TAP TAP: A CHAIN · HOLD: COPY · HOLD AN EMPTY ONE: PASTE');
  const paint = () => {
    const c = p.chain && p.chain.length ? p.chain : [cur];
    pads.forEach(({ b, ord, dots }, j) => {
      const empty = patEmpty(p, j);
      b.classList.toggle('cur', j === (p.pat || 0));
      b.classList.toggle('full', !empty);
      const where = c.map((x, k) => x === j ? k + 1 : 0).filter(Boolean);
      b.classList.toggle('inq', where.length > 0);
      ord.textContent = c.length > 1 && where.length ? where.join('·') : '';
      // which tracks have notes in it
      dots.innerHTML = '';
      if (!empty) p.tracks.forEach((t, i) => { const has = j === (p.pat || 0) ? Object.keys(t.steps).length : (t.pp && t.pp[j] && Object.keys(t.pp[j].s).length); dots.append(h('u', { class: has ? 'y' : '' })); });
    });
    chainEl.innerHTML = '';
    chainEl.append(h('small', {}, 'CHAIN'));
    c.forEach((x, k) => chainEl.append(h('em', { class: S.playing && k === S.ci ? 'now' : '' }, String(x + 1))));
    if (!clr.dataset.armed) clr.textContent = 'CLEAR PATTERN ' + ((p.pat || 0) + 1);
  };
  S.patPaint = paint;
  paint();
  m.append(sub, h('div', { class: 'pats' }, grid, clr, hint));
}
function tapPat(j) {
  const now = performance.now();
  if (S.chainB && now - S.chainB.at < CHAIN_WINDOW) { S.chainB.list.push(j); S.chainB.at = now; }
  else S.chainB = { id: ++S.chainSeq, list: [j], at: now };
  S.p.chain = S.chainB.list.slice();
  if (!S.playing) {
    if ((S.p.pat || 0) !== S.p.chain[0]) switchPat(S.p, S.p.chain[0]);
    audio.send(chainMsg(S.p, S.chainB.id, true));
    for (let i = 0; i < NT; i++) pushSeq(i);
  } else audio.send(chainMsg(S.p, S.chainB.id, false));
  touched(null);
  popValue(S.p.chain.length > 1 ? 'CHAIN' : 'PATTERN', S.p.chain.map(x => x + 1).join(' · '));
  if (S.patPaint) S.patPaint();
  renderSubPatKey();
}
function holdPat(j) {
  if (!patEmpty(S.p, j)) { S.clip = copyPat(S.p, j); popValue('PATTERN ' + (j + 1), 'COPIED'); if (navigator.vibrate) navigator.vibrate(20); return; }
  if (!S.clip) { popValue('PATTERN ' + (j + 1), 'HOLD A FULL ONE TO COPY'); return; }
  pastePat(S.p, j, S.clip);
  for (let i = 0; i < NT; i++) pushSeq(i);
  touched(null); popValue('PATTERN ' + (j + 1), 'PASTED'); if (navigator.vibrate) navigator.vibrate([15, 40, 15]);
  if (S.patPaint) S.patPaint();
}
const renderSubPatKey = () => document.querySelectorAll('.patk').forEach(b => { b.textContent = 'P' + ((S.p.pat || 0) + 1); });
// the sequencer moved on (the pattern's end): the page opens the one it plays
audio.onPat(d => {
  if (!S.p) return;
  S.ci = d.ci;
  if (d.pat !== (S.p.pat || 0)) {
    switchPat(S.p, d.pat);
    if (S.mode === 'SEQ' && !S.patView) renderMain();
    renderTracks();
  }
  renderSubPatKey();
  if (S.patView && S.patPaint) S.patPaint();
});
function renderSeq(m) {
  if (S.patView) return renderPats(m);
  if (isAlgo()) return renderAlgo(m);
  const t = tr(), M = mach(), kit = isKit(t), sc = scaleOf(S.p.scale), n = sc.iv.length;
  const pages = t.len / 8;
  if (S.seqPage >= pages) S.seqPage = 0;
  const off = S.rowOff[S.sel] ?? (kit ? 0 : 0);
  const sub = h('div', { class: 'sub tight' },
    ...seqModeKeys(),
    h('span', { class: 'gap' }),
    ...Array.from({ length: pages }, (_, p) => h('button', { class: 'key' + (p === S.seqPage ? ' on' : ''), onclick: () => { S.seqPage = p; renderMain(); } }, String(p + 1))),
    h('button', { class: 'key', onclick: () => { const i = LENS.indexOf(t.len); setLength(t, LENS[(i + 1) % LENS.length]); pushSeq(S.sel); touched(S.sel); renderMain(); } }, 'LEN ' + t.len),
    h('span', { class: 'sp' }),
    h('button', { class: 'key', onclick: () => { S.rowOff[S.sel] = kit ? Math.max(0, off - 8) : off - (n >= 7 ? 3 : 2); renderMain(); } }, kit ? 'A' : '▼'),
    h('button', { class: 'key', onclick: () => { S.rowOff[S.sel] = kit ? Math.min(8, off + 8) : off + (n >= 7 ? 3 : 2); renderMain(); } }, kit ? 'B' : '▲'),
    h('button', { class: 'key', onclick: e => clearTrack(e.currentTarget) }, 'CLEAR'),
  );
  const grid = h('div', { class: 'grid' });
  gridCells = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const deg = off + (7 - r), step = S.seqPage * 8 + c;
    const cell = h('div', { class: 'cell' + (c % 4 === 0 ? ' beat' : '') + (!kit && ((deg % n) + n) % n === 0 ? ' root' : '') });
    if (c === 0) cell.append(h('small', {}, degName(t, deg)));
    cell.dataset.deg = deg; cell.dataset.step = step;
    grid.append(cell); gridCells.push(cell);
  }
  seqPointer(grid);
  grid.style.setProperty('--sd', (15 / Math.max(20, S.p.bpm)).toFixed(4) + 's');   // (a step, for the ratchets' flashes)
  m.append(sub, varyStrip(), grid);
  paintSeq();
}
// (0.5.0) VARY: a fader that doses how much groove the track's own notes get (0: as written), the dice for another
// take of it, KEEP to write the take into the steps. Drag along it; a double tap goes back to 0
function varyStrip() {
  const t = tr(), i = S.sel;
  const amt = () => (t.vary && t.vary.amt) || 0;
  const fill = h('i'), val = h('b');
  const bar = h('div', { class: 'vbar' }, fill, h('span', {}, 'VARY'), val);
  const show = () => { const a = amt(); fill.style.width = Math.round(a * 100) + '%'; val.textContent = a < 0.005 ? 'AS WRITTEN' : Math.round(a * 100) + '%'; };
  const set = v => {
    t.vary = { seed: 1, ...(t.vary || {}), amt: Math.round(clamp(v, 0, 1) * 100) / 100 };
    show(); paintSeq(); clearTimeout(S.varyT); S.varyT = setTimeout(() => { pushSeq(i); touched(i); }, 60);
  };
  let drag = null, tapAt = 0;
  bar.addEventListener('pointerdown', e => {
    e.preventDefault(); try { bar.setPointerCapture(e.pointerId); } catch (x) {}
    const now = performance.now();
    if (now - tapAt < 300) { set(0); popValue('VARY', 'AS WRITTEN'); tapAt = 0; return; }
    tapAt = now;
    const r = bar.getBoundingClientRect(); drag = { r };
    set((e.clientX - r.left) / r.width);
  });
  bar.addEventListener('pointermove', e => { if (drag) set((e.clientX - drag.r.left) / drag.r.width); });
  const up = () => { if (drag) { drag = null; popValue('VARY', amt() < 0.005 ? 'AS WRITTEN' : Math.round(amt() * 100) + '%'); } };
  bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  const dice = h('button', { class: 'key dice', title: 'Another take', onclick: () => {
    t.vary = { ...(t.vary || {}), seed: Math.floor(Math.random() * 1e6), amt: amt() < 0.05 ? 0.4 : amt() };
    show(); paintSeq(); pushSeq(i); touched(i); popValue('VARY', 'ANOTHER TAKE');
  } });
  dice.innerHTML = '<svg viewBox="0 0 14 14"><rect x="1" y="1" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"/><rect x="3.5" y="3.5" width="2" height="2" fill="currentColor"/><rect x="8.5" y="8.5" width="2" height="2" fill="currentColor"/><rect x="6" y="6" width="2" height="2" fill="currentColor"/><rect x="8.5" y="3.5" width="2" height="2" fill="currentColor"/><rect x="3.5" y="8.5" width="2" height="2" fill="currentColor"/></svg>';
  const keep = h('button', { class: 'key', title: 'Write this take into the steps', onclick: e => keepVary(e.currentTarget) }, 'KEEP');
  // the FEEL: GRID (straight 16ths, the default), SWING (the MPC's 58%), SHUFFLE (on the triplet)
  const FEEL_KEY = ['GRID', 'SWING', 'SHUFFLE'], FEEL_POP = ['STRAIGHT 16THS', 'SWING · MPC 58%', 'SHUFFLE · TRIPLET'];
  const feel = h('button', { class: 'key' + (varyFeel(t) ? ' on' : ''), title: 'The feel: straight, swing, shuffle', onclick: () => {
    const f = (varyFeel(t) + 1) % 3;
    t.vary = { seed: 1, amt: 0, ...(t.vary || {}), feel: f }; delete t.vary.loose;
    feel.classList.toggle('on', f > 0); feel.textContent = FEEL_KEY[f];
    paintSeq(); pushSeq(i); touched(i); popValue('FEEL', FEEL_POP[f]);
  } }, FEEL_KEY[varyFeel(t)]);
  requestAnimationFrame(show);
  show();
  return h('div', { class: 'vary' }, bar, feel, dice, keep);
}
// KEEP: the take of the first pass written into the steps (its grooves as offsets, its lengths, its ghosts); VARY
// back to 0, the sequence as written is now this one (the one before stays in the timeline)
function keepVary(btn) {
  const t = tr(), i = S.sel;
  if (!t.vary || t.vary.amt < 0.005) { toast('TURN VARY UP FIRST'); return; }
  if (!btn.dataset.armed) {
    btn.dataset.armed = '1'; btn.textContent = 'KEEP?'; btn.classList.add('live');
    setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = 'KEEP'; btn.classList.remove('live'); } }, 1800);
    return;
  }
  const vp = varyPlan(t.steps, t.len, t.vary.amt, t.vary.seed, scaleOf(S.p.scale).iv.length, isKit(t), !!mach().tie, varyFeel(t), varyHint(t));
  const steps = {};
  vp.variants[0].forEach((L, st) => {
    for (const e of L) {
      if (e.drop) continue;
      const tt = st + e.dt, s2 = ((Math.round(tt) % t.len) + t.len) % t.len, off = clamp(tt - Math.round(tt), -0.49, 0.49);
      const A = steps[s2] || (steps[s2] = []);
      if (A.some(x => x[0] === e.deg)) continue;
      const note = [e.deg, Math.round(e.vel * 100) / 100, e.len > 0 ? Math.max(1, Math.round(e.len)) : 0];
      if (Math.abs(off) >= 0.02) note.push(Math.round(off * 1000) / 1000);
      if (e.r > 1) setRatchet(note, e.r);                 // (0.14.0) its ratchet kept
      A.push(note);
    }
  });
  t.steps = steps; t.vary = { ...t.vary, amt: 0 };
  pushSeq(i); touched(i); renderMain();
  popValue('VARY', 'KEPT IN THE STEPS');
}
// ALGO: the ring of the rhythm (its pulses, accents, repeats, where it is), the pool of notes, the rules on three
// pages of eight
let algoScreen = null, algoCache = { key: '', pl: null };
function algoPlanOf(t) {
  const n = scaleOf(S.p.scale).iv.length, key = JSON.stringify(t.algo) + n + isKit(t);
  if (algoCache.key !== key) algoCache = { key, pl: algoPlan(t.algo, n, isKit(t)) };
  return algoCache.pl;
}
function renderAlgo(m) {
  const t = tr(), pi = Math.min(S.algoPage[S.sel] || 0, ALGO_PAGES.length - 1);
  const sub = h('div', { class: 'sub tight' },
    ...seqModeKeys(),
    h('span', { class: 'gap' }),
    ...ALGO_PAGES.map((p, i) => h('button', { class: 'key' + (i === pi ? ' on' : ''), onclick: () => { S.algoPage[S.sel] = i; renderMain(); } }, p.id)),
  );
  const cv = h('canvas');
  const ring = h('div', { class: 'ring' }, cv);
  // the pool: eight degrees over PITCH (a kit's: eight pads) that the phrase walks
  const pool = h('div', { class: 'pool' }, h('span', { class: 'lab' }, isKit(t) ? 'PADS' : 'POOL'));
  const d = algoPlanOf(t).d;
  for (let sl = 0; sl < 8; sl++) {
    const on = (t.algo.pool >> sl) & 1;
    const b = h('button', { class: 'key' + (on ? ' on' : '') }, degName(t, d.pitch + sl));
    b.addEventListener('click', () => {
      let p = t.algo.pool ^ (1 << sl); if (!p) p = 1 << sl;
      t.algo.pool = p; pushSeq(S.sel); touched(S.sel);
      [...pool.querySelectorAll('.key')].forEach((x, j) => x.classList.toggle('on', !!((p >> j) & 1)));
      if (!S.playing) audition(d.pitch + sl);
    });
    pool.append(b);
  }
  const box = h('div', { class: 'knobs mini' });
  knobEls = [];
  for (const k of ALGO_PAGES[pi].knobs) {
    const el = makeKnob(k, () => S.sel, { done: () => { if (k.key === 'pitch') renderMain(); } });
    box.append(el.el); knobEls.push(el);
  }
  m.append(sub, h('div', { class: 'algo' }, ring, pool, box));
  gridCells = [];
  requestAnimationFrame(() => { algoScreen = new PixelScreen(cv, 2); knobEls.forEach(k => k.draw()); });
}
function paintSeq() {
  const t = tr();
  // which cells a note covers (its tail, over its length)
  const cover = new Map();
  for (const [s, L] of Object.entries(t.steps)) for (const [deg, vel, len] of L) {
    for (let k = 1; k < Math.max(1, len); k++) cover.set(((+s + k) % t.len) + ':' + deg, 1);
  }
  // VARY's take (its first pass): the ghosts it adds, the notes it drops, the ones it moves or stretches
  const va = new Map();
  if (t.vary && t.vary.amt >= 0.005 && !isAlgo(t)) {
    const vp = varyPlan(t.steps, t.len, t.vary.amt, t.vary.seed, scaleOf(S.p.scale).iv.length, isKit(t), !!mach().tie, varyFeel(t), varyHint(t));
    vp.variants[0].forEach((L, st) => { for (const e of L) {
      const k = st + ':' + e.deg;
      if (e.drop) va.set(k, 'vd'); else if (e.add && !va.has(k)) va.set(k, 'vg'); else if (e.moved && !va.has(k)) va.set(k, 'vg');
      else if (!e.add && (Math.abs(e.dt) > 0.08 || e.len > 1.01 * ((t.steps[st] || []).find(x => x[0] === e.deg) || [0, 0, e.len])[2])) va.set(k, 'vm');
    } });
  }
  for (const cell of gridCells) {
    const step = +cell.dataset.step, deg = +cell.dataset.deg;
    const L = t.steps[step] || [];
    const note = L.find(x => x[0] === deg);
    const v = va.get(step + ':' + deg);
    cell.classList.toggle('on', !!note);
    cell.classList.toggle('soft', !!note && note[1] < 0.5);
    cell.classList.toggle('tail', !note && cover.has(step + ':' + deg));
    cell.classList.toggle('lk', !!note && hasLocks(t, step));
    cell.classList.toggle('vg', !note && v === 'vg');
    cell.classList.toggle('vd', !!note && v === 'vd');
    cell.classList.toggle('vm', !!note && v === 'vm');
    // (0.14.0) a ratchet: as many bars as hits, its count in the corner
    const r = note && note[4] > 1 ? note[4] : 0;
    if ((+cell.dataset.r || 0) !== r) {
      const old = cell.querySelector('.rt'); if (old) old.remove();
      if (r) { cell.append(h('i', { class: 'rt', style: '--r:' + r }, ...Array.from({ length: r }, (_, j) => h('s', { style: '--j:' + j })), h('em', {}, '×' + r))); cell.dataset.r = r; }
      else delete cell.dataset.r;
    }
    cell.classList.toggle('rat', !!r);
  }
}
// (0.14.0) RATCHET: a note played 2, 3, 4, 6 or 8 times in its step (1: once, as written); [deg, vel, len, off, r]
const RATS = [1, 2, 3, 4, 6, 8];
function setRatchet(n, r) {
  if (r > 1) { if (n[3] === undefined) n[3] = 0; n[4] = r; }
  else { n.length = Math.min(n.length, 4); if (n.length === 4 && !n[3]) n.length = 3; }
}
// (0.14.0) the grid under a finger: a tap lights a step or puts it out; dragged sideways it paints along its row (to
// the right: lit, to the left: put out); dragged up or down from a lit step, its ratchet (×2 to ×8; down, back to
// once); held, the step's sheet (velocity, length, ratchet, its locks)
function seqPointer(grid) {
  let press = null;
  grid.addEventListener('pointerdown', e => {
    const cell = e.target.closest('.cell'); if (!cell) return;
    e.preventDefault();
    try { grid.setPointerCapture(e.pointerId); } catch (x) {}
    const step = +cell.dataset.step, deg = +cell.dataset.deg;
    const note = (tr().steps[step] || []).find(x => x[0] === deg);
    // the row's cells, where each is (the columns a finger crosses)
    const row = gridCells.filter(c => +c.dataset.deg === deg).map(c => ({ c, step: +c.dataset.step, r: c.getBoundingClientRect() }));
    press = { cell, step, deg, row, x: e.clientX, y: e.clientY, mode: null, long: false, note, r0: note ? (note[4] > 1 ? note[4] : 1) : 1, col: row.findIndex(o => o.c === cell), did: false };
    press.timer = setTimeout(() => {
      if (!press || press.mode) return;
      const n = (tr().steps[step] || []).find(x => x[0] === deg);
      if (n) { press.long = true; noteSheet(step, deg); }
    }, 420);
  });
  const colAt = x => press.row.findIndex(o => x >= o.r.left - 2 && x <= o.r.right + 2);
  const light = (step, on) => {
    const t = tr(), M = mach(), deg = press.deg;
    const has = (t.steps[step] || []).some(x => x[0] === deg);
    if (on === has) return;
    toggleNote(t, step, deg, M.mono || false, 0.85, M.len || (M.tie ? 4 : 1));
    const o = press.row.find(o => o.step === step);
    if (on && o) { anim(o.c, 'hit'); audition(deg); }
    press.did = true;
  };
  grid.addEventListener('pointermove', e => {
    if (!press || press.long) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (!press.mode && Math.abs(dx) + Math.abs(dy) > 12) {
      clearTimeout(press.timer);
      press.mode = Math.abs(dx) > Math.abs(dy) ? 'paint' : press.note ? 'rat' : 'none';
      // (the step it started on: lit when the finger goes right, put out when it goes left)
      if (press.mode === 'paint') { light(press.step, dx > 0); paintSeq(); pushSeq(S.sel); }
    }
    if (press.mode === 'paint') {
      const col = colAt(e.clientX);
      if (col < 0 || col === press.col) return;
      // every column between (a quick swipe skips some moves), lit going right, put out going left
      const dir = col > press.col ? 1 : -1;
      for (let c = press.col + dir; dir > 0 ? c <= col : c >= col; c += dir) light(press.row[c].step, dir > 0);
      press.col = col;
      paintSeq(); pushSeq(S.sel);
    } else if (press.mode === 'rat') {
      const t = tr(), n = (t.steps[press.step] || []).find(x => x[0] === press.deg); if (!n) return;
      const i0 = Math.max(0, RATS.indexOf(press.r0)), r = RATS[clamp(i0 + Math.round(-dy / 24), 0, RATS.length - 1)];
      if ((n[4] > 1 ? n[4] : 1) !== r) {
        setRatchet(n, r); press.did = true;
        paintSeq(); pushSeq(S.sel); anim(press.cell, 'rset');
        popValue('RATCHET', r > 1 ? '×' + r + ' IN THE STEP' : 'OFF · ONCE');
      }
    }
  });
  const up = () => {
    if (!press) return;
    clearTimeout(press.timer);
    if (!press.long && !press.mode) {
      const t = tr(), M = mach();
      const added = toggleNote(t, press.step, press.deg, M.mono || false, 0.85, M.len || (M.tie ? 4 : 1));   // (HALO, CHOIR: a beat; TIE in the step's sheet)
      if (added) { anim(press.cell, 'hit'); audition(press.deg); }
      pushSeq(S.sel); touched(S.sel); paintSeq();
    } else if (press.did) touched(S.sel);
    press = null;
  };
  grid.addEventListener('pointerup', up); grid.addEventListener('pointercancel', up);
}
function clearTrack(btn) {
  if (btn.dataset.armed) { tr().steps = {}; pushSeq(S.sel); touched(S.sel); renderMain(); return; }
  btn.dataset.armed = '1'; btn.textContent = 'SURE?'; btn.classList.add('live');
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = 'CLEAR'; btn.classList.remove('live'); } }, 1800);
}
// a step's sheet (a note held in SEQ): its velocity and length, and its p-locks: the machine's and the track's knobs as
// this step alone has them (red: locked; a double tap lets a knob go back to the track's value)
let lockPage = 0;
function noteSheet(step, deg) {
  const i = S.sel, t = tr(), M = mach();
  const note = (t.steps[step] || []).find(x => x[0] === deg); if (!note) return;
  const vels = [0.3, 0.55, 0.8, 1], lens = M.tie ? [0, 1, 2, 4, 8, 16] : [1, 2, 3, 4, 6, 8, 16];
  const pages = [...pagesFor(t), ...STRIP_PAGES, ...FX_PAGES];
  if (lockPage >= pages.length) lockPage = 0;
  const tabs = h('div', { class: 'row tabs' }), box = h('div', { class: 'knobs lockknobs' }), count = h('span', { class: 'red' });
  let kn = [];
  const hear = () => {
    // the step on its own, with its locks (when the transport is stopped)
    if (S.playing) return;
    const locks = Object.entries(t.locks[step] || {}).map(([k, v]) => { const [src, key] = k.split(':'); return [src, +key, v]; });
    const notes = (t.steps[step] || []).map(([d, v]) => [midiOf(t, d), v]);
    audio.send({ type: 'audition', t: i, notes, hold: 0.45, locks });
  };
  const changed = () => { pushSeq(i); touched(i); paintSeq(); const n = Object.keys(t.locks[step] || {}).length; count.textContent = n ? n + ' LOCKED' : ''; };
  const paintPage = () => {
    tabs.innerHTML = ''; box.innerHTML = ''; kn = [];
    pages.forEach((p, j) => tabs.append(h('button', { class: 'key' + (j === lockPage ? ' on' : ''), onclick: () => { lockPage = j; paintPage(); } }, p.id)));
    const knobs = pages[lockPage].knobs;
    for (let q = 0; q < 8; q++) {
      const k = knobs[q];
      if (!k || !LOCKABLE(k)) { box.append(h('div', { class: 'knob empty' })); continue; }
      let lastTap = 0;
      const el = makeKnob(k, () => i, {
        get: () => { const v = getLock(t, step, k); return v !== undefined ? v : getV(k, i); },
        set: v => { setLock(t, step, k, v); changed(); },
        locked: () => getLock(t, step, k) !== undefined,
        done: hear,
      });
      el.el.addEventListener('pointerup', () => {
        const now = performance.now();
        if (now - lastTap < 320 && getLock(t, step, k) !== undefined) { clearLock(t, step, k); changed(); el.draw(); popValue(k.label, 'UNLOCKED'); }
        lastTap = now;
      });
      box.append(el.el); kn.push(el);
    }
    requestAnimationFrame(() => kn.forEach(x => x.draw()));
  };
  openSheet(h('div', {},
    h('h3', {}, h('span', {}, 'STEP ' + (step + 1) + ' · ' + degName(t, deg)), count, h('button', { class: 'key', onclick: closeSheet }, 'OK')),
    h('div', { class: 'row' }, h('span', { class: 'lab' }, 'VEL'), vels.map(v => h('button', { class: 'key' + (Math.abs(note[1] - v) < 0.1 ? ' on' : ''), onclick: e => { note[1] = v; pick(e); } }, Math.round(v * 100) + '%'))),
    h('div', { class: 'row' }, h('span', { class: 'lab' }, 'LEN'), lens.map(l => h('button', { class: 'key' + (note[2] === l ? ' on' : ''), onclick: e => { note[2] = l; pick(e); } }, l === 0 ? 'TIE' : String(l)))),
    h('div', { class: 'row rats' }, h('span', { class: 'lab' }, 'RATCH'), RATS.map(r => h('button', { class: 'key' + ((note[4] > 1 ? note[4] : 1) === r ? ' on' : ''), onclick: e => { setRatchet(note, r); pick(e); } }, r > 1 ? '×' + r : 'OFF'))),
    h('p', { class: 'plh' }, 'P-LOCKS · this step only. Turn a knob to lock it, double-tap to let it go.'),
    tabs, box,
    h('div', { class: 'row' }, h('button', { class: 'key', onclick: () => { clearLocks(t, step); changed(); paintPage(); } }, 'CLEAR LOCKS'), h('button', { class: 'key', onclick: hear }, '▶ HEAR STEP')),
  ), 'stepsheet');
  const n0 = Object.keys(t.locks[step] || {}).length; count.textContent = n0 ? n0 + ' LOCKED' : '';
  paintPage();
  function pick(e) { [...e.currentTarget.parentNode.children].forEach(b => b.classList && b.classList.toggle('on', b === e.currentTarget)); changed(); }
}

// ---- KEYS: play it (an isomorphic grid of the scale, or the kit's sixteen pads); REC writes what is played
const keyDown = new Map();
function renderKeys(m) {
  const t = tr(), kit = isKit(t), sc = scaleOf(S.p.scale), n = sc.iv.length;
  const rowStep = Math.max(2, Math.round(n * 5 / 12));
  const off = S.keysOff[S.sel] ?? 0;
  const sub = h('div', { class: 'sub' },
    h('button', { class: 'key' + (S.rec ? ' live' : ''), onclick: () => toggleRec() }, S.rec ? '● REC' : 'REC'),
    h('button', { class: 'key', title: 'Quantise what REC writes', onclick: () => { S.quant = S.quant === 1 ? 2 : S.quant === 2 ? 0 : 1; store.setQuant(S.quant); audio.send({ type: 'rec', on: S.rec, t: S.sel, q: S.quant }); renderMain(); } },
      S.quant === 1 ? 'Q 1/16' : S.quant === 2 ? 'Q 1/8' : 'Q OFF'),
    h('span', { class: 'lab' }, kit ? 'PADS' : NOTE_NAMES[S.p.root] + ' ' + sc.short),
    h('span', { class: 'sp' }),
    kit ? null : h('button', { class: 'key', onclick: () => { S.keysOff[S.sel] = off - n; renderMain(); } }, 'OCT −'),
    kit ? null : h('button', { class: 'key', onclick: () => { S.keysOff[S.sel] = off + n; renderMain(); } }, 'OCT +'),
  );
  const grid = h('div', { class: 'grid' + (kit ? ' pads' : '') });
  gridCells = [];
  if (kit) {
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const pad = (3 - r) * 4 + c;
      const p = h('div', { class: 'pad' + ((S.padSel[S.sel] || 0) === pad ? ' flash' : '') }, degName(t, pad));
      p.dataset.deg = pad; grid.append(p); gridCells.push(p);
    }
  } else {
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const deg = off + c + (7 - r) * rowStep;
      const isRoot = ((deg % n) + n) % n === 0;
      const cell = h('div', { class: 'cell key' + (isRoot ? ' root' : '') }, h('small', {}, degName(t, deg)));
      cell.dataset.deg = deg; grid.append(cell); gridCells.push(cell);
    }
  }
  keysPointer(grid, kit);
  m.append(sub, grid);
}
function keysPointer(grid, kit) {
  const at = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest && el.closest(kit ? '.pad' : '.cell'); };
  const on = (id, cell, e) => {
    const deg = +cell.dataset.deg, t = tr();
    const r = cell.getBoundingClientRect();
    const vel = clamp(0.45 + 0.55 * (1 - (e.clientY - r.top) / r.height), 0.3, 1);
    const midi = midiOf(t, deg);
    audio.send({ type: 'key', on: true, id, t: S.sel, midi, deg, vel });
    keyDown.set(id, { cell, deg });
    cell.classList.add('down');
    if (kit) { S.padSel[S.sel] = deg; gridCells.forEach(p => p.classList.toggle('flash', p === cell)); }
  };
  const off = id => {
    const k = keyDown.get(id); if (!k) return;
    audio.send({ type: 'key', on: false, id });
    k.cell.classList.remove('down');
    keyDown.delete(id);
  };
  grid.addEventListener('pointerdown', e => { e.preventDefault(); const c = at(e.clientX, e.clientY); if (c) { try { grid.setPointerCapture(e.pointerId); } catch (x) {} on(e.pointerId, c, e); } });
  grid.addEventListener('pointermove', e => {
    const k = keyDown.get(e.pointerId); if (!k) return;
    const c = at(e.clientX, e.clientY);
    if (c && c !== k.cell) { off(e.pointerId); on(e.pointerId, c, e); }
  });
  const end = e => off(e.pointerId);
  grid.addEventListener('pointerup', end); grid.addEventListener('pointercancel', end);
}
// what REC heard: a note on a step (and, let go, its length)
audio.onRec(d => {
  if (!S.p) return;
  const t = S.p.tracks[d.t], M = machineOf(t.m);
  if (d.type === 'rec') { setNote(t, d.step, d.deg, d.vel, 1, M.mono, d.off || 0); }
  else { const n = (t.steps[d.step] || []).find(x => x[0] === d.deg); if (n) n[2] = Math.min(t.len, d.len); }
  pushSeq(d.t); touched(d.t);
  if (S.mode === 'SEQ' && d.t === S.sel) paintSeq();
});

// ---- SOUND: the machine's pages and the strip's, eight encoders each
let knobEls = [];
function renderSound(m) {
  const pages = [...pagesFor(), ...STRIP_PAGES];
  const pi = Math.min(S.soundPage[S.sel] || 0, pages.length - 1);
  const sub = h('div', { class: 'sub' + (pages.length > 5 ? ' tight' : '') }, pages.map((p, i) => h('button', { class: 'key' + (i === pi ? ' on' : ''), onclick: () => { S.soundPage[S.sel] = i; renderMain(); } }, p.id)));
  if (pages[pi].custom === 'slices') return renderSlices(m, sub, pages[pi]);
  const knobs = pages[pi].knobs;
  const box = h('div', { class: 'knobs' });
  knobEls = [];
  for (let i = 0; i < 8; i++) {
    const k = knobs[i];
    if (!k) { box.append(h('div', { class: 'knob empty' })); continue; }
    const el = makeKnob(k, () => S.sel);
    box.append(el.el); knobEls.push(el);
  }
  m.append(sub, box);
  requestAnimationFrame(() => knobEls.forEach(k => k.draw()));
}
// (0.7.0) FX: the track's chain, WARP → BITS → GLITCH → DIRT, a page each; a unit that is on lights its page's key
const fxLive = f => [f[0] >= 1 / 12, f[8] >= 1 / 11 || f[9] >= 0.005 || f[10] >= 1 / 12 || f[11] >= 1 / 6 || f[12] >= 0.005, f[16] >= 0.005, f[24] >= 1 / 9];
function renderFx(m) {
  const pi = Math.min(S.fxPage[S.sel] || 0, FX_PAGES.length - 1);
  const live = fxLive(tr().fx || FX_DEFAULT);
  const sub = h('div', { class: 'sub' }, FX_PAGES.map((p, i) => h('button', { class: 'key' + (i === pi ? ' on' : '') + (live[i] ? ' uon' : ''), onclick: () => { S.fxPage[S.sel] = i; renderMain(); } }, p.id)));
  const box = h('div', { class: 'knobs' });
  knobEls = [];
  for (let i = 0; i < 8; i++) {
    const k = FX_PAGES[pi].knobs[i];
    if (!k) { box.append(h('div', { class: 'knob empty' })); continue; }
    const el = makeKnob(k, () => S.sel);
    el.el.addEventListener('pointerup', () => setTimeout(() => { const on = fxLive(tr().fx || FX_DEFAULT); [...sub.children].forEach((b, j) => b.classList.toggle('uon', on[j])); }, 0));
    box.append(el.el); knobEls.push(el);
  }
  m.append(sub, box);
  requestAnimationFrame(() => knobEls.forEach(k => k.draw()));
}

// ---- (0.9.0) MOD: the track's four modulators (IMPAKT's way). A modulator's key shows it; TYPE: WAVE (IMPAKT's 64
// waves: shapes, steps, gates, grooves...), RANDOM, ENV, FOLLOW; its knobs; its routes, each a depth (from -100 to
// +100 % of the setting's range) and BI / UNI. MAP: then any knob turned (SOUND, FX, MIX, MOD) takes a route from it,
// as deep as it is turned; its ring shows it in the modulator's colour, the dot where it is now
const modOf = (t, m) => (t.mods || (t.mods = modDefault()))[m];
const modType = (t, m) => Math.min(3, Math.floor(modOf(t, m).s[8] * 4));
function sendRoutes(i, m) {
  const M = modOf(S.p.tracks[i], m);
  for (let r = 0; r < 4; r++) { const R = M.r[r]; audio.send({ type: 'route', t: i, m, r, d: R ? R.d : 0, a: R ? R.a : 0, u: R && R.u ? 1 : 0 }); }
}
// the routes landing on a setting (code) of track t: [{ m, a, u }]
function routesTo(t, code) {
  const out = [];
  (t.mods || []).forEach((M, m) => M.r.forEach(R => { if (R.d === code) out.push({ m, a: R.a, u: R.u }); }));
  return out;
}
function setRoute(i, m, code, depth) {
  const t = S.p.tracks[i], M = modOf(t, m);
  let R = M.r.find(x => x.d === code);
  if (!R) { if (M.r.length >= 4) { popValue('M' + (m + 1), '4 ROUTES ALREADY'); return false; } R = { d: code, a: 0, u: 0 }; M.r.push(R); }
  R.a = Math.round(clamp(depth, -1, 1) * 100) / 100;
  sendRoutes(i, m); touched(i);
  return true;
}
function dropRoute(i, m, code) {
  const M = modOf(S.p.tracks[i], m);
  M.r = M.r.filter(x => x.d !== code);
  sendRoutes(i, m); touched(i);
}
// a setting's name on track t, and its page: 'CUTOFF', 'TRACK'
function destName(t, code) {
  const sp = code >> 10;
  if (sp === 6) { const m = (code & 1023) >> 4, k = modKnobs(m, modType(t, m), modOf(t, m).s[3] >= 0.5 || modOf(t, m).s[6] >= 0.5).find(x => x && codeOf(x) === code); return { l: k ? k.label : '?', p: 'M' + (m + 1) }; }
  const groups = [[pagesFor(t), null], [STRIP_PAGES, null], [FX_PAGES, 'FX'], [MASTER_PAGES, 'MASTER']];
  for (const [pages, pre] of groups) for (const pg of pages) for (const k of pg.knobs || []) if (k && mappable(k) && codeOf(k) === code) return { l: k.label, p: pre ? pre + ' ' + pg.id : pg.id };
  return { l: '?', p: '' };
}
function mapBar() {
  const m = S.map.m;
  return h('div', { class: 'mapbar', style: '--mc:' + MOD_COL[m] }, h('b', {}, MOD_GLYPH[m] + ' MAP M' + (m + 1)), h('span', {}, 'TURN ANY KNOB: UP +, DOWN −'),
    h('button', { class: 'key', onclick: () => { S.map = null; renderMain(); } }, 'DONE'));
}
let modScreen = null;
function renderMod(m) {
  const i = S.sel, t = tr(), mi = S.modSel[i] || 0, ty = modType(t, mi), M = modOf(t, mi);
  const free = ty === 0 ? M.s[3] >= 0.5 : ty === 1 ? M.s[6] >= 0.5 : false;
  const sub = h('div', { class: 'sub tight' },
    ...[0, 1, 2, 3].map(j => h('button', { class: 'key modk' + (j === mi ? ' on' : '') + (modOf(t, j).r.length ? ' uon' : ''), style: '--mc:' + MOD_COL[j], onclick: () => { S.modSel[i] = j; if (S.map) S.map = { m: j }; renderMain(); } },
      h('i', {}, MOD_GLYPH[j]), 'M' + (j + 1))),
    h('span', { class: 'sp' }),
    h('button', { class: 'key', title: 'Its type', onclick: () => { setV({ src: 'md', key: mi * 16 + 8 }, ((ty + 1) % 4 + 0.5) / 4); renderMain(); } }, MOD_TYPES[ty]),
    h('button', { class: 'key mapk' + (S.map ? ' on' : ''), style: '--mc:' + MOD_COL[mi], onclick: () => { S.map = S.map ? null : { m: mi }; if (S.map) popValue('MAP M' + (mi + 1), 'TURN ANY KNOB'); renderMain(); } }, 'MAP'));
  const cv = h('canvas');
  const scope = h('div', { class: 'mscope' }, cv);
  const box = h('div', { class: 'knobs mini' });
  knobEls = [];
  for (const k of modKnobs(mi, ty, free)) {
    if (!k) { box.append(h('div', { class: 'knob empty' })); continue; }
    const el = makeKnob(k, () => i, { done: () => { if ((k.key & 15) === 3 || (k.key & 15) === 6) renderMain(); } });
    box.append(el.el); knobEls.push(el);
  }
  // its routes
  const list = h('div', { class: 'routes' });
  if (!M.r.length) list.append(h('p', { class: 'plh' }, 'NO ROUTE YET · TAP MAP, THEN TURN A KNOB ANYWHERE'));
  for (const R of M.r) {
    const nm = destName(t, R.d), fill = h('i'), val = h('b');
    const bar = h('div', { class: 'rbar', style: '--mc:' + MOD_COL[mi] }, fill, val);
    const paint = () => { const a = R.a; fill.style.left = (a < 0 ? 50 + a * 50 : 50) + '%'; fill.style.width = Math.abs(a) * 50 + '%'; val.textContent = (a > 0 ? '+' : a < 0 ? '−' : '') + Math.round(Math.abs(a) * 100) + '%'; };
    paint();
    let drag = null;
    bar.addEventListener('pointerdown', e => { e.preventDefault(); try { bar.setPointerCapture(e.pointerId); } catch (x) {} drag = { r: bar.getBoundingClientRect() }; move(e); });
    const move = e => { if (!drag) return; let a = ((e.clientX - drag.r.left) / drag.r.width - 0.5) * 2; if (Math.abs(a) < 0.04) a = 0; R.a = Math.round(clamp(a, -1, 1) * 100) / 100; paint(); };
    bar.addEventListener('pointermove', move);
    const up = () => { if (drag) { drag = null; sendRoutes(i, mi); touched(i); } };
    bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
    const uni = h('button', { class: 'key' + (R.u ? ' on' : ''), title: 'BI: both ways · UNI: one way', onclick: () => { R.u = R.u ? 0 : 1; uni.textContent = R.u ? 'UNI' : 'BI'; uni.classList.toggle('on', !!R.u); sendRoutes(i, mi); touched(i); } }, R.u ? 'UNI' : 'BI');
    const del = h('button', { class: 'key', onclick: () => { dropRoute(i, mi, R.d); renderMain(); } }, '✕');
    list.append(h('div', { class: 'route' }, h('span', { class: 'rn' }, h('small', {}, nm.p), nm.l), bar, uni, del));
  }
  m.append(sub, scope, box, list);
  requestAnimationFrame(() => { modScreen = new PixelScreen(cv, 2); knobEls.forEach(k => k.draw()); });
}
// the scope: what the modulator played lately (its wave behind, a WAVE's), in its colour
let lfoData = null;
function lfoWave(w) {
  if (!lfoData) { const b = atob(LFO_WAVES.data); lfoData = new Int8Array(b.length); for (let i = 0; i < b.length; i++) lfoData[i] = (b.charCodeAt(i) << 24) >> 24; }
  return lfoData.subarray(w * 256, w * 256 + 256);
}
function drawModScope() {
  if (!modScreen || !modScreen.c.isConnected) return;
  const P = modScreen, W = P.W, H = P.H, t = tr(), mi = S.modSel[S.sel] || 0, ty = modType(t, mi), col = MOD_COL[mi];
  P.clear();
  const hist = S.modHist[mi], uni = S.modVals ? S.modVals[4 + mi] > 0.5 : false;
  const yOf = v => uni || ty >= 2 ? H - 2 - v * (H - 4) : H / 2 - v * (H / 2 - 2);
  P.line(0, Math.round(uni || ty >= 2 ? H - 2 : H / 2), W - 1, Math.round(uni || ty >= 2 ? H - 2 : H / 2), '#241900');
  if (ty === 0) {
    const w = lfoWave(Math.min(63, Math.floor(modOf(t, mi).s[1] * 64))), flag = LFO_WAVES.flags[Math.min(63, Math.floor(modOf(t, mi).s[1] * 64))];
    for (let x = 0; x < W; x++) P.dot(x, (flag & 1) ? H - 2 - w[Math.floor(x / W * 256)] / 127 * (H - 4) : H / 2 - w[Math.floor(x / W * 256)] / 127 * (H / 2 - 2), '#4a3300');
  }
  let py = null;
  for (let k = 0; k < hist.length; k++) { const x = W - hist.length + k, y = yOf(hist[k]); if (py !== null) P.line(x - 1, py, x, y, col); py = y; }
  P.text('M' + (mi + 1) + ' ' + MOD_TYPES[ty] + (ty === 0 ? ' · ' + LFO_WAVES.names[Math.min(63, Math.floor(modOf(t, mi).s[1] * 64))] : ''), 2, 2, col);
}
// (0.3.0) SLICER's page: the sample and its cuts, to hear and to correct. A tap hears the slice under the finger, a
// line dragged moves its cut, a double tap cuts there, a line held long goes away. TRANSIENTS or GRID, how many, the
// loop's length in beats (where → STEPS lays the slices)
let sliceEd = null, sliceSel = 0;
function renderSlices(m, sub, page) {
  const t = tr(), i = S.sel, sl = t.slices;
  m.append(sub);
  sliceEd = null;
  if (!sl || !sl.src || !sl.pts) { m.append(h('p', { class: 'plh', style: 'padding:12px' }, 'No sample to slice yet: tap + SAMPLE on the screen.')); return; }
  const grid = (sl.mode ?? 0) >= 0.5;
  const redo = layout => makeSlices(t, i, layout).then(() => { if (S.mode === 'SOUND') renderMain(); });
  const row = h('div', { class: 'sub tight' },
    h('button', { class: 'key seg' + (grid ? '' : ' on'), onclick: () => { if (grid) { sl.mode = 0; redo(true); } } }, 'TRANSIENTS'),
    h('button', { class: 'key seg' + (grid ? ' on' : ''), onclick: () => { if (!grid) { sl.mode = 1; redo(true); } } }, 'GRID'),
    h('span', { class: 'sp' }),
    h('span', { class: 'lab' }, sl.pts.length + ' SLICES'),
    h('button', { class: 'key', onclick: () => { slicesToSteps(t); pushSeq(i); touched(i); popValue('SLICES', 'ON THE STEPS'); } }, '→ STEPS'));
  const cv = h('canvas');
  const ed = h('div', { class: 'sled' }, cv, h('small', {}, 'TAP: HEAR · DRAG A LINE: MOVE · DOUBLE-TAP: CUT · HOLD A LINE: REMOVE'));
  const box = h('div', { class: 'knobs mini one' });
  knobEls = [];
  const ks = [grid ? { label: 'DIVISIONS', src: 'sl', key: 'div', steps: 5 } : { label: 'SENSITIVITY', src: 'sl', key: 'sens' }, { label: 'BEATS', src: 'sl', key: 'beats', steps: 12 }, ...page.knobs.slice(0, 2)];
  for (const k of ks) {
    const el = makeKnob(k, () => i, k.src === 'sl' ? { done: () => redo(true) } : null);
    box.append(el.el); knobEls.push(el);
  }
  m.append(row, ed, box);
  let P = null, src = null;
  const minGap = () => Math.round(0.02 * (src ? src.rate : 44100));
  const draw = () => {
    if (!P || !src || !cv.isConnected) return;
    P.clear();
    const W = P.W, H = P.H, pts = sl.pts, len = sl.len || src.len;
    const xOf = a => Math.round(a / len * (W - 1));
    // the playing slice (the engine's newest voice reads its slot)
    const info = S.tick && S.tick.tr ? S.tick.tr.subarray(i * TRI, i * TRI + TRI) : null;
    let playing = -1;
    if (info && info[4] > 0) for (let q = 0; q < pts.length; q++) if (slotOf.get(effKey(t, q)) === (info[6] | 0)) playing = q;
    for (let q = 0; q < pts.length; q++) {
      const xa = xOf(pts[q]), xb = q + 1 < pts.length ? xOf(pts[q + 1]) : W;
      if (q === sliceSel) P.rect(xa, 0, Math.max(1, xb - xa), H, '#2a1d00');
      if (q === playing) P.dither(xa, 0, Math.max(1, xb - xa), H, '#3a2800', Math.floor(performance.now() / 60) & 1);
      for (let x = xa; x < xb; x++) {
        const v = src.pk[Math.floor(x / W * src.pk.length)] || 0, hh = Math.max(1, Math.round(v * (H - 12)));
        P.rect(x, 8 + Math.floor((H - 8 - hh) / 2), 1, hh, q === sliceSel || q === playing ? AMBER : '#8a5f00');
      }
    }
    for (let q = 0; q < pts.length; q++) {
      const x = xOf(pts[q]);
      P.rect(x, 0, 1, H, q === dragI ? RED : q === sliceSel ? '#fff' : '#ffd36b');
      P.text(String(q + 1), x + 2, 1, q === sliceSel ? '#fff' : AMBER, 1);
    }
  };
  let dragI = -1, moved = false, lp = null, tapAt = 0, tapX = -99;
  const posAt = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, w: r.width }; };
  const nearLine = (x, w) => { let best = -1, bd = 14; sl.pts.forEach((a, q) => { const d = Math.abs(a / sl.len * w - x); if (q > 0 && d < bd) { bd = d; best = q; } }); return best; };
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    const { x, w } = posAt(e), now = performance.now();
    moved = false;
    const j = nearLine(x, w);
    if (j > 0) {
      dragI = j;
      lp = setTimeout(() => { if (!moved && dragI === j) { sl.pts.splice(j, 1); dragI = -1; slicesToPads(t, sl.len); pushTrack(i); touched(i); popValue('SLICE', 'REMOVED'); renderMain(); } }, 550);
      draw(); return;
    }
    const a = Math.round(x / w * sl.len);
    if (now - tapAt < 320 && Math.abs(x - tapX) < 24) {
      // a double tap: a cut here
      if (sl.pts.length >= 16) { toast('16 SLICES AT MOST'); return; }
      sl.pts.push(a); sl.pts.sort((p1, p2) => p1 - p2);
      slicesToPads(t, sl.len); pushTrack(i); touched(i); tapAt = 0; renderMain(); return;
    }
    tapAt = now; tapX = x;
    let q = 0; while (q + 1 < sl.pts.length && sl.pts[q + 1] <= a) q++;
    sliceSel = q; S.padSel[i] = q;
    audio.send({ type: 'audition', t: i, midi: 36 + q, vel: 0.85, hold: 0.3 });
    draw();
  });
  cv.addEventListener('pointermove', e => {
    if (dragI < 1) return;
    const { x, w } = posAt(e);
    const a = Math.round(clamp(x, 0, w) / w * sl.len), g = minGap();
    const lo = sl.pts[dragI - 1] + g, hi = (dragI + 1 < sl.pts.length ? sl.pts[dragI + 1] : sl.len) - g;
    const v = clamp(a, lo, hi);
    if (Math.abs(v - sl.pts[dragI]) > 2) { moved = true; sl.pts[dragI] = v; draw(); }
  });
  const up = () => {
    clearTimeout(lp);
    if (dragI > 0 && moved) { slicesToPads(t, sl.len); pushTrack(i); touched(i); audio.send({ type: 'audition', t: i, midi: 36 + dragI, vel: 0.85, hold: 0.3 }); sliceSel = dragI; }
    dragI = -1; draw();
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  sourcePeaks(sl.src).then(r => { src = r; requestAnimationFrame(() => { P = new PixelScreen(cv, 2); draw(); }); });
  requestAnimationFrame(() => knobEls.forEach(k => k.draw()));
  sliceEd = { draw };
}
// an encoder: a round pixel dial, its name and value beside it. Drag up or down (or sideways); a tap on a stepped one
// goes to its next value. io: where its value comes from and goes (a p-lock's, in the step's sheet)
function makeKnob(k, trackOf, io) {
  const get = io && io.get ? io.get : () => getV(k, trackOf());
  const set = io && io.set ? io.set : v => setV(k, v, trackOf());
  const locked = io && io.locked ? io.locked : () => false;
  const cv = h('canvas'), val = h('span'), lab = h('b', k.label.length > 7 ? { class: 'lng' } : {}, k.label);   // (0.13.0) the long names tighter
  let S2 = null, drag = null, sz = '';
  // a stepped knob: its count, the step a value is on, a step's value (vals: the values the engine expects, IMPAKT's)
  const nSteps = k.vals ? k.vals.length : k.steps;
  const stepOf = v => k.vals ? k.vals.reduce((b, x, j) => Math.abs(x - v) < Math.abs(k.vals[b] - v) ? j : b, 0) : Math.min(nSteps - 1, Math.floor(v * nSteps));
  const valOf = i => k.vals ? k.vals[i] : (i + 0.5) / nSteps;
  const code = mappable(k) ? codeOf(k) : 0;
  // (0.14.0) two choices: a switch (both named, the one on lit); three to eight: a key that names its choice and
  // goes to the next at each tap, its LEDs under it; more: a knob. A tap moves them on, a drag up or down as a knob
  const kind = nSteps === 2 ? 'sw' : nSteps >= 3 && nSteps <= 8 ? 'cy' : 'knob';
  const opts = kind === 'sw' ? [0, 1].map(j => h('i', {}, '')) : [];
  const leds = kind === 'cy' ? Array.from({ length: nSteps }, () => h('i')) : [];
  const el = kind === 'sw' ? h('div', { class: 'knob sw' }, lab, h('div', { class: 'swv' }, ...opts))
    : kind === 'cy' ? h('div', { class: 'knob cy' }, lab, val, h('div', { class: 'leds' }, ...leds))
    : h('div', { class: 'knob' }, h('div', { class: 'dial' }, cv), h('div', { class: 'kt' }, lab, val));
  let lastStep = -1;
  const drawChoice = () => {
    const v = get(), i = stepOf(v), lk = locked();
    if (kind === 'sw') opts.forEach((o, j) => { o.textContent = fmtV(k, valOf(j), trackOf()); o.classList.toggle('on', j === i); });
    else { const txt = fmtV(k, v, trackOf()); val.textContent = txt; val.classList.toggle('long', txt.length > 6); leds.forEach((o, j) => o.classList.toggle('on', j === i)); }
    if (lastStep >= 0 && i !== lastStep) anim(kind === 'sw' ? el.querySelector('.swv') : val, 'flip');
    lastStep = i;
    el.classList.toggle('locked', lk);
    if (code && !(io && io.get)) {
      const rts = routesTo(S.p.tracks[trackOf()], code);
      el.classList.toggle('modded', rts.length > 0);
      if (rts.length) el.style.setProperty('--mc', MOD_COL[rts[0].m]);
    }
  };
  const draw = () => {
    if (kind !== 'knob') return drawChoice();
    const r = cv.getBoundingClientRect(), key = Math.round(r.width) + 'x' + Math.round(r.height);
    // (0.14.0) big pixels: the dial drawn on about 22 of them, whatever its size
    if (!S2 || key !== sz) { S2 = new PixelScreen(cv, Math.max(2, Math.min(r.width, r.height) / 22)); sz = key; }
    const v = get(), lk = locked();
    const on = lk ? RED : AMBER, off = lk ? '#3a0d0a' : '#2a1d00';
    S2.clear();
    const W = S2.W, H = S2.H, cx = (W - 1) / 2, cy = (H - 1) / 2, R = Math.max(4, Math.min(W, H) / 2 - 1.5);
    // the ring: 270 degrees of pixels, lit up to the value (bipolar: from its middle)
    const N = Math.max(24, Math.round(R * 6));
    for (let i = 0; i <= N; i++) {
      const u = i / N, a = Math.PI * 0.75 + u * Math.PI * 1.5;
      const lit = k.bip ? (v >= 0.5 ? u >= 0.5 && u <= v : u <= 0.5 && u >= v) : u <= v;
      S2.dot(cx + Math.cos(a) * R, cy + Math.sin(a) * R, lit ? on : off);
    }
    // the pointer, or a stepped knob's notches
    if (nSteps && nSteps <= 16) {
      const n = nSteps, i = stepOf(v);
      for (let j = 0; j < n; j++) { const a = Math.PI * 0.75 + (n > 1 ? j / (n - 1) : 0.5) * Math.PI * 1.5; S2.dot(cx + Math.cos(a) * (R - 3), cy + Math.sin(a) * (R - 3), j === i ? on : off); }
      const a = Math.PI * 0.75 + (n > 1 ? i / (n - 1) : 0.5) * Math.PI * 1.5;
      S2.line(cx, cy, cx + Math.cos(a) * (R - 5), cy + Math.sin(a) * (R - 5), on);
    } else {
      const a = Math.PI * 0.75 + v * Math.PI * 1.5;
      S2.line(cx, cy, cx + Math.cos(a) * (R - 3), cy + Math.sin(a) * (R - 3), on);
    }
    S2.rect(cx - 1, cy - 1, 2, 2, on);
    // (0.9.0) the routes landing on it: an arc inside, in each modulator's colour (BI: both ways, UNI: one), the dot
    // where the modulation has it now
    if (code && !(io && io.get)) {
      const rts = routesTo(S.p.tracks[trackOf()], code);
      rts.forEach((rt, q) => {
        const Rr = R - 2 - q, a0 = rt.u ? v : v - Math.abs(rt.a), a1 = rt.u ? v + rt.a : v + Math.abs(rt.a);
        const lo = clamp(Math.min(a0, a1), 0, 1), hi = clamp(Math.max(a0, a1), 0, 1), M2 = Math.max(6, Math.round(Rr * 4 * (hi - lo)));
        for (let j = 0; j <= M2; j++) { const u = lo + (hi - lo) * j / M2, a = Math.PI * 0.75 + u * Math.PI * 1.5; S2.dot(cx + Math.cos(a) * Rr, cy + Math.sin(a) * Rr, MOD_COL[rt.m]); }
      });
      if (rts.length && trackOf() === S.sel && S.modLive.has(code)) {
        const lv = S.modLive.get(code), a = Math.PI * 0.75 + lv * Math.PI * 1.5;
        S2.rect(cx + Math.cos(a) * R - 0.5, cy + Math.sin(a) * R - 0.5, 2, 2, '#fff');
      }
      el.classList.toggle('modded', rts.length > 0);
    }
    const txt = fmtV(k, v, trackOf());
    val.textContent = txt; val.classList.toggle('long', txt.length > 6);
    el.classList.toggle('locked', lk);
  };
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { el.setPointerCapture(e.pointerId); } catch (x) {}
    drag = { y: e.clientY, x: e.clientX, v: get(), moved: false };
    // (0.9.0) MAP: this knob takes a route from the modulator, as deep as it is turned (not a modulator's own knobs)
    if (S.map && code && !(io && io.get) && !(k.src === 'md' && (k.key >> 4) === S.map.m)) {
      const ex = routesTo(S.p.tracks[trackOf()], code).find(x => x.m === S.map.m);
      drag.map = { a: ex ? ex.a : 0 };
    }
    el.classList.add('act');
  });
  el.addEventListener('pointermove', e => {
    if (!drag) return;
    const dy = drag.y - e.clientY + (e.clientX - drag.x) * 0.6;
    if (Math.abs(dy) > 5) drag.moved = true;
    if (!drag.moved) return;
    if (drag.map) {
      const a = clamp(drag.map.a + dy / 160, -1, 1), mm = S.map.m;
      if (setRoute(trackOf(), mm, code, a)) { draw(); popValue('M' + (mm + 1) + ' → ' + k.label, (a > 0 ? '+' : a < 0 ? '−' : '') + Math.round(Math.abs(a) * 100) + '%'); }
      return;
    }
    let v = clamp(drag.v + dy / (nSteps > 16 ? 320 : 200), 0, 1);
    if (nSteps) v = valOf(Math.min(nSteps - 1, Math.floor(v * nSteps)));
    if (Math.abs(v - get()) > 1e-4) {
      set(v); draw(); popValue(k.label, fmtV(k, v, trackOf()));
      if ((k.src === 'ip' && k.key === 3) || (k.src === 'al' && k.key === 'steps')) knobEls.forEach(x => x.draw());   // (EPROM's family names its waves; STEPS, PULSES')
    }
  });
  const up = () => {
    if (drag && drag.map) {
      // (a route turned back to nothing goes away)
      const rt = routesTo(S.p.tracks[trackOf()], code).find(x => x.m === S.map.m);
      if (rt && Math.abs(rt.a) < 0.02) { dropRoute(trackOf(), S.map.m, code); draw(); popValue('M' + (S.map.m + 1) + ' → ' + k.label, 'ROUTE GONE'); }
      drag = null; el.classList.remove('act'); return;
    }
    if (drag && !drag.moved && nSteps) {
      const i = (stepOf(get()) + 1) % nSteps;
      const v = valOf(i); set(v); draw(); popValue(k.label, fmtV(k, v, trackOf()));
      knobEls.forEach(x => x.draw());
    }
    if (drag && io && io.done) io.done();
    drag = null; el.classList.remove('act');
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  return { el, draw, code };
}

// ---- MIX: the faders, the mutes, the master (DUCK, COMP, LIMIT, DELAY, REVERB)
let faderEls = [], meterEl = null;
function renderMix(m) {
  const wrap = h('div', { class: 'mix' });
  const faders = h('div', { class: 'faders' });
  faderEls = [];
  for (let i = 0; i < NT; i++) {
    const t = S.p.tracks[i];
    const fill = h('i', { class: 'fill' }), cap = h('i', { class: 'cap' }), lvl = h('i', { class: 'lvl' });
    const mute = h('button', { class: 'mut' + (t.st[9] >= 0.5 ? ' on' : ''), onclick: e => { e.stopPropagation(); toggleMute(i); } }, 'MUTE');
    const f = h('div', { class: 'fader' }, fill, cap, lvl, h('b', {}, String(i + 1)), mute);
    const paint = () => { const v = S.p.tracks[i].st[4]; fill.style.height = (v * 100) + '%'; cap.style.bottom = 'calc(' + (v * 100) + '% - 4px)'; mute.classList.toggle('on', S.p.tracks[i].st[9] >= 0.5); };
    paint();
    let drag = null;
    f.addEventListener('pointerdown', e => { if (e.target === mute) return; e.preventDefault(); try { f.setPointerCapture(e.pointerId); } catch (x) {} drag = { y: e.clientY, v: S.p.tracks[i].st[4] }; });
    f.addEventListener('pointermove', e => { if (!drag) return; const r = f.getBoundingClientRect(); const v = clamp(drag.v + (drag.y - e.clientY) / r.height, 0, 1); setV({ src: 'st', key: 4 }, v, i); paint(); popValue('LEVEL ' + (i + 1), Math.round(v * 100) + '%'); });
    const up = () => { drag = null; };
    f.addEventListener('pointerup', up); f.addEventListener('pointercancel', up);
    faders.append(f); faderEls.push({ lvl, paint });
  }
  const pi = S.masterPage;
  meterEl = h('div', { class: 'meters' }, 'OUT', h('i', { class: 'o', style: 'width:0' }), 'COMP', h('i', { class: 'gr c', style: 'width:0' }), 'LIMIT', h('i', { class: 'gr l', style: 'width:0' }));
  const sub = h('div', { class: 'sub' }, MASTER_PAGES.map((p, i) => h('button', { class: 'key' + (i === pi ? ' on' : ''), onclick: () => { S.masterPage = i; renderMain(); } }, p.id)), h('span', { class: 'sp' }), meterEl);
  const box = h('div', { class: 'mknobs' });
  knobEls = [];
  const knobs = MASTER_PAGES[pi].knobs;
  for (let i = 0; i < 8; i++) {
    const k = knobs[i];
    if (!k) { box.append(h('div', { class: 'knob empty' })); continue; }
    const el = makeKnob(k, () => S.sel); box.append(el.el); knobEls.push(el);
  }
  wrap.append(faders, sub, box);
  m.append(wrap);
  requestAnimationFrame(() => knobEls.forEach(k => k.draw()));
}

// ------------------------------------------------------------------------------------------------ the timeline
function toggleTimeline(open) {
  const tl = $('.tl'); if (!tl) return;
  const o = open ?? !tl.classList.contains('open');
  tl.classList.toggle('open', o); $('.shade').classList.toggle('on', o);
  if (o) { renderTimeline(); requestAnimationFrame(() => { const row = $('.tl .row'); if (row) row.scrollLeft = row.scrollWidth; }); }
}
function renderTimeline() {
  const b = $('.tlb b'); if (b) b.textContent = String(S.versions.length);
  const tl = $('.tl'); if (!tl || !S.p) return;
  tl.innerHTML = '';
  const link = location.origin + location.pathname + '#' + S.pid;
  tl.append(h('h2', {}, 'TIMELINE', h('span', { class: 'dim' }, S.versions.length + ' RIFFS'), h('span', { class: 'sp' }),
    h('button', { class: 'key' + (S.follow ? ' on' : ''), onclick: () => { S.follow = !S.follow; renderTimeline(); } }, 'FOLLOW'),
    h('button', { class: 'key', onclick: () => share(link) }, 'INVITE'),
    h('button', { class: 'key', onclick: () => toggleTimeline(false) }, '✕')));
  const row = h('div', { class: 'row' });
  S.versions.forEach((v, i) => {
    const cv = h('canvas');
    const card = h('button', { class: 'ver' + (v.id === S.baseId ? ' cur' : '') + (S.newIds.has(v.id) ? ' new' : ''), onclick: () => { S.newIds.delete(v.id); loadVersion(v.id); toggleTimeline(false); } },
      cv, h('b', { style: 'color:' + (v.color || AMBER) }, v.author || '?'), h('span', {}, 'V' + (i + 1) + ' · ' + ago(v.created_at)));
    if (v.note) card.title = v.note;
    row.append(card);
    requestAnimationFrame(() => drawRing(cv, v.summary, v.id === S.baseId));
  });
  if (S.draftSaved) {
    const cv = h('canvas');
    row.append(h('button', { class: 'ver draft', onclick: () => { restoreDraft(); toggleTimeline(false); } }, cv, h('b', {}, 'YOUR DRAFT'), h('span', {}, 'NOT SENT')));
    requestAnimationFrame(() => drawRing(cv, summary(S.draftSaved.state), false));
  } else if (S.dirty) {
    const cv = h('canvas');
    row.append(h('div', { class: 'ver draft' }, cv, h('b', {}, 'NOW'), h('span', {}, 'NOT SENT YET')));
    requestAnimationFrame(() => drawRing(cv, summary(S.p), true));
  }
  tl.append(row);
  const people = h('div', { class: 'people' });
  const seen = new Set(), here = (S.peers.length ? S.peers : [S.me]).filter(p => !seen.has(p.id) && seen.add(p.id));
  for (const p of here) people.append(h('span', {}, h('i', { style: 'background:' + (p.color || AMBER) }), (p.nick || '?') + (p.id === S.me.id ? ' (YOU)' : '')));
  tl.append(h('p', { class: 'dim', style: 'font:18px var(--vt);margin:4px 0 0' }, 'HERE NOW'), people);
}
async function share(link) {
  try { if (navigator.share) { await navigator.share({ title: 'KOLLEKTIV · ' + S.p.name, text: 'Join my jam on KOLLEKTIV', url: link }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(link); toast('LINK COPIED'); } catch (e) { prompt('Copy this link:', link); }
}

// ------------------------------------------------------------------------------------------------ the sheets
function openSheet(content, cls) {
  closeSheet();
  const s = h('div', { class: 'sheet' + (cls ? ' ' + cls : '') }, content);
  $('#app').append(s); $('.shade').classList.add('on');
}
function closeSheet() { document.querySelectorAll('.sheet').forEach(s => s.remove()); if (!$('.tl.open')) $('.shade') && $('.shade').classList.remove('on'); }
function scaleSheet() {
  const keys = h('div', { class: 'row' }), scales = h('div', { class: 'row' });
  const paint = () => {
    keys.innerHTML = ''; scales.innerHTML = '';
    NOTE_NAMES.forEach((n, i) => keys.append(h('button', { class: 'key' + (S.p.root === i ? ' on' : ''), onclick: () => { S.p.root = i; changed(); } }, n)));
    SCALES.forEach(s => scales.append(h('button', { class: 'key' + (S.p.scale === s.id ? ' on' : ''), onclick: () => { S.p.scale = s.id; changed(); } }, s.name)));
  };
  const changed = () => { pushSong(); touched(null); render(); paint(); };
  paint();
  openSheet(h('div', {}, h('h3', {}, h('span', {}, 'KEY & SCALE'), h('button', { class: 'key', onclick: closeSheet }, 'OK')),
    h('p', {}, 'Every note of every track follows it: change it and the whole jam moves with you.'), keys, scales));
}
function jamSheet() {
  const input = h('input', { type: 'text', value: S.p.name, maxlength: 30 });
  const link = location.origin + location.pathname + '#' + S.pid;
  openSheet(h('div', {},
    h('h3', {}, h('span', {}, 'THIS JAM'), h('button', { class: 'key', onclick: () => { const n = input.value.trim().toUpperCase().slice(0, 30); if (n && n !== S.p.name) { S.p.name = n; touched(null); store.remember(S.pid, n); render(); } closeSheet(); } }, 'OK')),
    h('p', {}, 'NAME'), input,
    h('p', {}, 'Send this link to whoever you want to jam with: they pick a name and add their part. Every SEND stays on the timeline.'),
    h('div', { class: 'row' }, h('button', { class: 'key on', onclick: () => share(link) }, 'INVITE'), h('button', { class: 'key', onclick: () => { location.hash = ''; S.room && S.room.leave(); if (S.playing) togglePlay(); S.p = null; door(); } }, 'LEAVE')),
    h('p', { class: 'dim' }, (store.online() ? 'ONLINE · ' : 'OFFLINE · THIS BROWSER ONLY · ') + 'PLAYING AS ' + S.me.nick),
  ));
}
function bpmDrag(el) {
  let d = null;
  el.addEventListener('pointerdown', e => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (x) {} d = { y: e.clientY, v: S.p.bpm, moved: false }; });
  el.addEventListener('pointermove', e => {
    if (!d) return;
    const dy = d.y - e.clientY; if (Math.abs(dy) > 4) d.moved = true;
    if (!d.moved) return;
    const v = clamp(Math.round(d.v + dy / 4), 40, 240);
    if (v !== S.p.bpm) { S.p.bpm = v; S.p.g[0] = v; audio.send({ type: 'p', src: 'g', key: 0, v, t: 0 }); pushSong(); el.querySelector('b').textContent = v; popValue('BPM', String(v)); touched(null); tempoMoved(); }
  });
  el.addEventListener('pointerup', () => { if (d && !d.moved) tempoSheet(); d = null; });
  el.addEventListener('pointercancel', () => { d = null; });
}
function tempoSheet() {
  const taps = [];
  const bpm = h('b', { style: 'font:48px var(--vt);color:var(--amber)' }, String(S.p.bpm));
  const sw = h('div', { class: 'row' });
  const paintSw = () => { sw.innerHTML = ''; [0, 0.2, 0.35, 0.5, 0.66].forEach(v => sw.append(h('button', { class: 'key' + (Math.abs(S.p.swing - v) < 0.01 ? ' on' : ''), onclick: () => { S.p.swing = v; pushSong(); touched(null); paintSw(); } }, Math.round(50 + v * 25) + '%'))); };
  paintSw();
  const set = v => { S.p.bpm = clamp(Math.round(v), 40, 240); S.p.g[0] = S.p.bpm; audio.send({ type: 'p', src: 'g', key: 0, v: S.p.bpm, t: 0 }); pushSong(); bpm.textContent = S.p.bpm; touched(null); tempoMoved(); render(); };
  openSheet(h('div', {}, h('h3', {}, h('span', {}, 'TEMPO'), h('button', { class: 'key', onclick: closeSheet }, 'OK')), bpm,
    h('div', { class: 'row' }, [-10, -1, 1, 10].map(d => h('button', { class: 'key', onclick: () => set(S.p.bpm + d) }, (d > 0 ? '+' : '') + d)),
      h('button', { class: 'key on', onclick: () => { const t = performance.now(); taps.push(t); while (taps.length > 6) taps.shift(); if (taps.length > 1) { const dt = (taps[taps.length - 1] - taps[0]) / (taps.length - 1); if (dt > 200 && dt < 2000) set(60000 / dt); } } }, 'TAP')),
    h('p', {}, 'SWING'), sw));
}

// ------------------------------------------------------------------------------------------------ feedback
function toast(msg) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = h('div', { class: 'toast' }, msg);
  $('#app').append(t); setTimeout(() => t.remove(), 3100);
}
function popValue(label, value) {
  const p = $('.pop'); if (!p) return;
  p.querySelector('small').textContent = label; p.querySelector('b').textContent = value;
  p.classList.remove('on'); void p.offsetWidth; p.classList.add('on');
  S.popUntil = performance.now() + 1100;
}

// ------------------------------------------------------------------------------------------------ the frame loop
audio.onTick(d => {
  S.tick = d;
  S.step = d.step; S.pstep = d.pstep ?? d.step; S.playing = d.playing;
  if (d.mo) {
    S.modVals = d.mo;
    for (let m = 0; m < 4; m++) { const H = S.modHist[m]; H.push(d.mo[m]); if (H.length > 160) H.shift(); }
  }
  if (d.ml) { S.modLive.clear(); for (let q = 0; q < d.ml[0]; q++) S.modLive.set(d.ml[1 + 2 * q] | 0, d.ml[2 + 2 * q]); } S.tickAt = performance.now() - (d.frac || 0) * 15000 / (S.p ? S.p.bpm : 120);
  for (let i = 0; i < 8; i++) {
    const hits = d.tr[i * TRI + 1];
    if (hits !== S.lastHits[i]) { S.lastHits[i] = hits; S.flash[i] = performance.now(); }
  }
});
function frame(now) {
  requestAnimationFrame(frame);
  if (!S.p || !$('.tracks')) return;
  const d = S.tick;
  // the tracks: a flash on each note, their level
  const nav = $('.tracks').children;
  for (let i = 0; i < nav.length; i++) {
    const on = now - S.flash[i] < 90;
    nav[i].classList.toggle('flash', on);
    if (d) nav[i].querySelector('.lv').style.height = Math.min(100, d.tr[i * TRI] * 160) + '%';
  }
  // the playhead
  if (S.mode === 'SEQ' && gridCells.length) {
    const t = tr(), s = S.pstep >= 0 && S.playing ? S.pstep % t.len : -1;
    for (const c of gridCells) {
      const ph = +c.dataset.step === s;
      if (ph !== c.classList.contains('ph')) {
        c.classList.toggle('ph', ph);
        if (ph && c.classList.contains('on')) { c.classList.remove('hit', 'rf'); void c.offsetWidth; c.classList.add(c.dataset.r ? 'rf' : 'hit'); }
      }
    }
  }
  // (0.9.0) the knobs a modulator moves, the MOD scope
  if (S.modLive.size && (S.mode === 'SOUND' || S.mode === 'FX' || S.mode === 'MIX' || S.mode === 'MOD')) for (const k of knobEls) if (k.code && S.modLive.has(k.code)) k.draw();
  if (S.mode === 'MOD') drawModScope();
  // SLICER's editor (the slice that plays)
  if (S.mode === 'SOUND' && sliceEd) sliceEd.draw();
  // ALGO's ring
  if (S.mode === 'SEQ' && algoScreen && isAlgo() && algoScreen.c.isConnected) {
    const t = tr(), pl = algoPlanOf(t);
    const pos16 = S.playing && S.step >= 0 ? S.step + clamp((now - S.tickAt) / 1000 * (S.p.bpm / 15), 0, 1.5) : -1;
    drawAlgo(algoScreen, pl, pos16, now / 1000, S.algoFx, (k, at) => stepEvents(pl, k, at), PHRASES[pl.d.phrase], DIVS.find(x => x[1] === pl.d.div)[0]);
  }
  // the kit's pads flash with their hits
  // the screen
  if (screen && d) {
    screen.clear();
    const t = tr(), M = mach();
    const info = d.tr.subarray ? d.tr.subarray(S.sel * TRI, S.sel * TRI + TRI) : d.tr.slice(S.sel * TRI, S.sel * TRI + TRI);
    const key = t.m === 'REPLIK8' ? effKey(t, isKit(t) ? (S.padSel[S.sel] || 0) : 0) : null;
    const rm = rmOf(t), sl = t.slices, base = rm === 'SLICER' ? (sl && sl.src) : key && key.split('#')[0];
    const sp = base ? srcPeaks.get(base) : null;
    if (base && !sp && rm !== 'KIT') sourcePeaks(base).catch(() => {});
    let playPad = -1;
    if (rm === 'SLICER' && info[4] > 0) for (let q = 0; q < 16; q++) if (slotOf.get(effKey(t, q)) === (info[6] | 0)) playPad = q;
    const sy = rm === 'SAMPLER' ? syncOf(t) : null;
    if (S.mode === 'FX') drawFx(screen, { fx: d.fx, track: t, page: Math.min(S.fxPage[S.sel] || 0, 3), lvl: info[0] }, now / 1000);
    else drawMachine(screen, t.m, { info, ip: d.ip, track: t, peaks: key ? peaksOf.get(key) : null, sampleName: key ? degName(t, isKit(t) ? (S.padSel[S.sel] || 0) : 0) : '',
      mode: rm, src: sp ? sp.pk : null, dur: key ? durOfKey(key) : 0, slices: rm === 'SLICER' && sl && sl.pts ? sl.pts.map(a => a / (sl.len || 1)) : null, playPad,
      syncText: sy && sy.mode ? 'SYNC ' + sy.beats + ' BEATS · ' + (sy.mode === 1 ? 'PITCH' : 'STRETCH') : '' }, now / 1000);
    const hd = $('.screen .hd');
    hd.querySelector('b').textContent = (S.sel + 1) + ' · ' + (S.mode === 'FX' ? M.name + ' · FX' : M.name);
    hd.querySelector('span').textContent = S.mode === 'FX' ? '' : t.preset || (t.kit ? t.kit + ' KIT' : '');
    if (now > S.popUntil) $('.pop').classList.remove('on');
  }
  // the machine tiles
  if (S.mode === 'MACH') for (const x of tiles) if (x.S) drawTile(x.S, x.id, now / 1000, x.id === tr().m, d ? d.tr[S.sel * TRI] : 0);
  // the mixer's levels and the master's meters
  if (S.mode === 'MIX' && d) {
    faderEls.forEach((f, i) => { f.lvl.style.height = Math.min(100, d.tr[i * TRI] * 140) + '%'; });
    if (meterEl) {
      meterEl.querySelector('.o').style.width = Math.round(Math.min(1, d.mi[0]) * 40) + 'px';
      meterEl.querySelector('.c').style.width = Math.round(Math.min(20, d.mi[1]) * 2) + 'px';
      meterEl.querySelector('.l').style.width = Math.round(Math.min(20, -d.mi[2] || d.mi[2]) * 2) + 'px';
    }
  }
}
requestAnimationFrame(frame);

// ------------------------------------------------------------------------------------------------ start
window.addEventListener('hashchange', () => { if (!S.p) door(); });
document.fonts && document.fonts.ready.then(() => {});
door();

// (0.14.0) no zoom: a double tap (the second tap's own click kept: a key tapped twice quickly works twice), a pinch
{
  let lastEnd = 0;
  document.addEventListener('touchend', e => {
    const now = e.timeStamp;
    if (now - lastEnd < 350 && e.changedTouches.length === 1 && !e.target.closest('input, textarea, select')) {
      e.preventDefault();
      const b = e.target.closest('button, [onclick], a'); if (b) b.click();
    }
    lastEnd = now;
  }, { passive: false });
  for (const g of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(g, e => e.preventDefault(), { passive: false });
  document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
}

// KOLLEKTIV — a jam's state (what a version stores): its tempo and scale, the master, eight tracks (a machine, its
// settings, its strip, its steps, who touched it last), the samples it uses. Plain JSON.
import { MACHINES, machineOf, machineDefaults, STRIP_DEFAULT, G_DEFAULT, G, KITS, scaleOf, scaleMask, MACHINE_INDEX, FX_DEFAULT,
  IMPAKT_PRESETS, OWN_PRESETS, modDefault } from './defs.js';
import { ALGO_DEFAULT, decode as algoDecode, roleOf } from './algo.js';

export const NT = 8;
export const LENS = [16, 32, 64];
export const NPAT = 16;

// (0.8.0) PATTERNS, Pocket Operator's way: sixteen, each holding every track's steps, their locks and their length.
// The one open (p.pat) lives in the tracks' own steps / locks / len (what the rest of the page edits); the others in
// each track's pp[j] ({ s: steps, l: locks, n: len }, or null). p.chain: the patterns played in turn (a song)
export function syncPats(p) {
  for (const t of p.tracks) {
    if (!t.pp) t.pp = new Array(NPAT).fill(null);
    const empty = !Object.keys(t.steps || {}).length && !Object.keys(t.locks || {}).length;
    t.pp[p.pat || 0] = empty ? null : { s: t.steps, l: t.locks || {}, n: t.len };
  }
}
export function switchPat(p, n) {
  syncPats(p);
  for (const t of p.tracks) {
    const e = t.pp[n];
    t.steps = e ? e.s : {}; t.locks = e ? (e.l || {}) : {};
    if (e && e.n) t.len = e.n;
  }
  p.pat = n;
}
export function patEmpty(p, j) {
  return p.tracks.every(t => j === (p.pat || 0) ? !Object.keys(t.steps).length : !(t.pp && t.pp[j] && Object.keys(t.pp[j].s).length));
}
export function copyPat(p, j) { syncPats(p); return p.tracks.map(t => (t.pp[j] ? clone(t.pp[j]) : null)); }
export function pastePat(p, j, clip) {
  syncPats(p);
  p.tracks.forEach((t, i) => { t.pp[j] = clip[i] ? clone(clip[i]) : null; });
  if (j === (p.pat || 0)) switchPat(p, j);
}
export function clearPat(p, j) {
  syncPats(p);
  for (const t of p.tracks) t.pp[j] = null;
  if (j === (p.pat || 0)) switchPat(p, j);
}
// a track's patterns as the sequencer takes them: [{ steps, locks (a step's list of [src, key, value]), len }, or null]
function seqPats(s, t) {
  const cur = s.pat || 0, lk = L => { const o = {}; for (const [st, M] of Object.entries(L || {})) o[st] = Object.entries(M).map(([k, v]) => { const [src, key] = k.split(':'); return [src, +key, v]; }); return o; };
  return Array.from({ length: NPAT }, (_, j) => {
    const e = j === cur ? { s: t.steps, l: t.locks, n: t.len } : (t.pp && t.pp[j]);
    return e && (Object.keys(e.s || {}).length || j === cur) ? { steps: e.s || {}, locks: lk(e.l), len: e.n || t.len } : null;
  });
}

export function newTrack(mid, preset) {
  const d = machineDefaults(mid);
  const t = { m: mid, preset: null, ip: d.ip, kp: d.kp, st: STRIP_DEFAULT.slice(), fx: FX_DEFAULT.slice(), mods: modDefault(), oct: 0, len: 16, steps: {}, locks: {}, smp: [], by: null, c: null, algo: null };
  if (mid === 'REPLIK8') { t.smp = KITS.CLASSIC.map(p => 'kit:' + p.file); t.kit = 'CLASSIC'; t.kp[15] = 1; t.rm = 'KIT'; }
  if (preset) applyPreset(t, preset);
  return t;
}

// a machine's sounds: IMPAKT's presets for its machines, KOLLEKTIV's own for the others
export function presetsOf(mid) {
  if (IMPAKT_PRESETS[mid]) return IMPAKT_PRESETS[mid];
  return OWN_PRESETS[mid] || [];
}
export function applyPreset(t, p) {
  if (!p) return;
  if (p.ip) { t.ip = { ...t.ip, ...p.ip }; }
  if (p.kp) { for (let i = 0; i < p.kp.length; i++) t.kp[i] = p.kp[i]; }
  if (p.st) {
    const s = t.st;
    if ('cut' in p.st) s[0] = p.st.cut; if ('res' in p.st) s[1] = p.st.res; if ('ftyp' in p.st) s[2] = (p.st.ftyp + 0.5) / 3;
    if ('drv' in p.st) s[3] = p.st.drv; if ('rev' in p.st) s[7] = p.st.rev; if ('dly' in p.st) s[6] = p.st.dly;
  }
  t.preset = p.name;
}

// a new jam: a beat to start from, and the other machines waiting
export function newProject(name) {
  const tracks = [
    newTrack('REPLIK8'), newTrack('TAURUS', OWN_PRESETS.TAURUS[0]), newTrack('EPROM', IMPAKT_PRESETS.EPROM[0]),
    newTrack('HALO', IMPAKT_PRESETS.HALO[0]), newTrack('CHOIR', IMPAKT_PRESETS.CHOIR[0]), newTrack('MUTANT', OWN_PRESETS.MUTANT[0]),
    newTrack('REPLIK8'), newTrack('EPROM', IMPAKT_PRESETS.EPROM.find(p => p.name === 'PERC SCAN') || IMPAKT_PRESETS.EPROM[1]),
  ];
  // the starting beat: a kick on the quarters, a hat on the off-beats
  const d = tracks[0];
  for (const s of [0, 4, 8, 12]) d.steps[s] = [[0, 0.95, 1]];
  for (const s of [2, 6, 10, 14]) d.steps[s] = [[4, 0.6, 1]];
  // the second kit: WARPED
  const w = tracks[6]; w.smp = KITS.WARPED.map(p => 'kit:' + p.file); w.kit = 'WARPED';
  // the kick's track (1) ducks the bass, the chords, the voice
  tracks[1].st[8] = 0.35; tracks[3].st[8] = 0.5; tracks[4].st[8] = 0.3;
  const g = G_DEFAULT.slice();
  g[G.DKSRC] = (1 + 0.5) / 9;           // (the kick's track ducks the others, if they ask)
  return { v: 1, name: name || 'UNTITLED JAM', bpm: 120, swing: 0, root: 9, scale: 'MINOR', g, tracks, samples: {}, pat: 0, chain: [0] };
}

export const clone = s => JSON.parse(JSON.stringify(s));

// what the timeline shows of a version
export function summary(s) {
  return { bpm: s.bpm, root: s.root, scale: s.scale, name: s.name,
    tracks: s.tracks.map(t => ({ m: t.m, n: t.algo && t.algo.on ? algoDecode(t.algo).P : Object.values(t.steps).reduce((a, x) => a + x.length, 0), c: t.c || null, by: t.by || null, mute: t.st[9] >= 0.5, al: !!(t.algo && t.algo.on) })) };
}

// what the sequencer plays of a track
export function seqTrack(s, i) {
  const t = s.tracks[i], m = machineOf(t.m);
  return { m: MACHINE_INDEX[t.m], base: m.base, oct: t.oct, len: t.len, kit: (t.m === 'REPLIK8' && t.kp[15] >= 0.5) || !!m.kit, mono: !!m.mono, tie: !!m.tie,
    nr: !!m.nr, mute: t.st[9] >= 0.5, pats: seqPats(s, t), algo: t.algo && t.algo.on ? t.algo : null,
    vary: t.vary && t.vary.amt > 0.004 ? { amt: t.vary.amt, seed: t.vary.seed | 0, feel: varyFeel(t), hint: varyHint(t) } : null };
}
// (0.6.0) VARY: its feel (STRAIGHT, SWING, SHUFFLE; 0.5.1's LOOSE was a swing), and who plays what on a track: a kit's
// pads by their names, a drum machine as its drum; the rest is found from how the notes are placed (algo.js)
export const varyFeel = t => t.vary ? (t.vary.feel ?? (t.vary.loose ? 1 : 0)) : 0;
export function varyHint(t) {
  if (t.m === 'HEX·BD') return 'kick';
  if (t.m === 'HEX·SD') return 'back';
  if (t.m === 'HEX·TM') return 'perc';
  if (machineOf(t.m).pads) { const o = {}; machineOf(t.m).pads.forEach((l, i) => { const r = roleOf(l); if (r) o[i] = r; }); return o; }
  if (t.m === 'REPLIK8' && t.kp[15] >= 0.5 && t.kit && KITS[t.kit]) {
    const o = {}; KITS[t.kit].forEach((p, i) => { const r = roleOf(p.label); if (r) o[i] = r; });
    return o;
  }
  return null;
}
// (0.2.0) a track's ALGO switched on: its rules as they were, or fresh ones (a drum's or a kit's: one sound to start)
export function algoOn(t, kitOrDrum) {
  if (!t.algo) t.algo = { ...ALGO_DEFAULT, pool: kitOrDrum ? 0x01 : ALGO_DEFAULT.pool };
  t.algo.on = 1;
}
export function songMsg(s, withTracks = true) {
  const sc = scaleOf(s.scale);
  return { type: 'song', bpm: s.bpm, swing: s.swing, root: s.root, iv: sc.iv, mask: scaleMask(s.root, sc.iv),
    tracks: withTracks ? s.tracks.map((_, i) => seqTrack(s, i)) : undefined };
}
// (0.8.0) the chain the sequencer plays (now: from its first pattern at once, the song stopped)
export function chainMsg(s, id = 0, now = true) {
  return { type: 'chain', chain: (s.chain && s.chain.length ? s.chain : [s.pat || 0]).slice(), pat: s.pat || 0, id, now };
}
// everything the engine must be told of a track (its machine first)
export function trackBulk(s, i) {
  const t = s.tracks[i], L = [['m', i, 0, MACHINE_INDEX[t.m]]];
  for (const k in t.ip) L.push(['ip', i, +k, t.ip[k]]);
  t.kp.forEach((v, k) => L.push(['kp', i, k, v]));
  t.st.forEach((v, k) => L.push(['st', i, k, v]));
  (t.fx || FX_DEFAULT).forEach((v, k) => L.push(['fx', i, k, v]));
  // (0.9.0) the modulators: their keys (TYPE first: a new type starts its state), then their routes
  (t.mods || modDefault()).forEach((M, m) => {
    L.push(['md', i, m * 16 + 8, M.s[8]]);
    M.s.forEach((v, k) => { if (k !== 8 && k < 10) L.push(['md', i, m * 16 + k, v]); });
    for (let r = 0; r < 4; r++) { const R = M.r[r]; L.push(['mr', i, m * 4 + r, R ? [R.d, R.a, R.u ? 1 : 0] : [0, 0, 0]]); }
  });
  return L;
}
export function globalBulk(s) { return s.g.map((v, k) => ['g', 0, k, k === 0 ? s.bpm : v]); }

// the steps' notes: [deg, vel, len]
export function notesAt(t, step) { return t.steps[step] || []; }
export function toggleNote(t, step, deg, mono, vel = 0.85, len = 1) {
  const L = (t.steps[step] || []).slice();
  const i = L.findIndex(n => n[0] === deg);
  if (i >= 0) L.splice(i, 1);
  else { if (mono) L.length = 0; L.push([deg, vel, len]); }
  if (L.length) t.steps[step] = L; else { delete t.steps[step]; if (t.locks) delete t.locks[step]; }
  return i < 0;
}
// (off: REC unquantised, where in the step the note was played, -0.5 .. 0.5 of a step)
export function setNote(t, step, deg, vel, len, mono, off = 0) {
  const L = (t.steps[step] || []).filter(n => n[0] !== deg && !mono);
  L.push(off ? [deg, vel, len, Math.round(off * 1000) / 1000] : [deg, vel, len]);
  t.steps[step] = L;
}
// a new length: shorter cuts, longer repeats what there is
export function setLength(t, len) {
  const old = t.len;
  t.locks = t.locks || {};
  if (len > old) for (let s = old; s < len; s++) {
    const src = t.steps[s % old]; if (src) t.steps[s] = src.map(n => n.slice());
    const lk = t.locks[s % old]; if (lk) t.locks[s] = { ...lk };
  }
  else { for (const k of Object.keys(t.steps)) if (+k >= len) delete t.steps[k]; for (const k of Object.keys(t.locks)) if (+k >= len) delete t.locks[k]; }
  t.len = len;
}

// p-locks: a step's own value for a knob, as long as its note sounds (until the track's next note), Elektron's way
export const LOCKABLE = k => (k.src === 'ip' || k.src === 'kp' || k.src === 'fx' || (k.src === 'st' && k.key !== 9 && k.key !== 10));
export const lockKey = k => k.src + ':' + k.key;
export function getLock(t, step, k) { const L = t.locks && t.locks[step]; return L ? L[lockKey(k)] : undefined; }
export function setLock(t, step, k, v) { t.locks = t.locks || {}; (t.locks[step] = t.locks[step] || {})[lockKey(k)] = v; }
export function clearLock(t, step, k) { const L = t.locks && t.locks[step]; if (!L) return; delete L[lockKey(k)]; if (!Object.keys(L).length) delete t.locks[step]; }
export function clearLocks(t, step) { if (t.locks) delete t.locks[step]; }
export const hasLocks = (t, step) => !!(t.locks && t.locks[step] && Object.keys(t.locks[step]).length);

export const randomId = () => { const a = 'abcdefghijkmnpqrstuvwxyz23456789'; let s = ''; for (let i = 0; i < 10; i++) s += a[Math.floor(Math.random() * a.length)]; return s; };
export { MACHINES };

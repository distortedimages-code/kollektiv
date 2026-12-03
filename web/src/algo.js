// KOLLEKTIV — ALGO: a track's notes made by rules instead of placed by hand, after the Torso T-1's way of thinking.
// A Euclidean rhythm (STEPS, PULSES, ROTATE) at a DIVISION of the beat; each pulse REPEATS (ratchets) at a TIME,
// accelerating or slowing (PACE, the bouncing ball) and climbing or falling (OFFSET); a PHRASE walks a pool of the
// scale's degrees (the POOL, over a RANGE of octaves, from PITCH), each note VOICED as a chord (VOICING notes in a
// STYLE) with a HARMONY above or below; the feel: SUSTAIN, VELOCITY, PROBABILITY, ACCENT, a GROOVE, a DELAY, HUMAN
// timing, RANDOM mutations that come back every CYCLES cycles (or never), all from a SEED. Nothing is random at play
// time: the same settings make the same music on every phone (the worklet and the page run this same file).
//
// The settings are stored as the knobs have them (0..1); decode() turns them into the numbers below.

export const DIVS = [['1/32', 0.5], ['1/16T', 2 / 3], ['1/16', 1], ['1/8T', 4 / 3], ['1/8', 2], ['1/4T', 8 / 3], ['1/4', 4], ['1/2', 8], ['BAR', 16]];
export const TIMES = [['1/8', 1 / 8], ['1/6', 1 / 6], ['1/4', 1 / 4], ['1/3', 1 / 3], ['1/2', 1 / 2], ['2/3', 2 / 3], ['1', 1], ['3/2', 3 / 2], ['2', 2]];
export const PHRASES = ['UP', 'DOWN', 'UP-DOWN', 'CONVERGE', 'DIVERGE', 'RANDOM', 'WALK', 'PEDAL', 'ARC', 'THIRDS', 'STAIRS', 'ROOT'];
export const STYLES = ['CLOSE', 'OPEN', 'QUARTAL', 'POWER', 'CLUSTER', 'STRUM ↑', 'STRUM ↓', 'SPREAD'];
export const HARMS = ['OFF', '+OCT', '−OCT', '+3RD', '+4TH', '+5TH', '+6TH', '±OCT'];
export const GROOVES = ['STRAIGHT', 'SWING', 'SHUFFLE', 'PUSH', 'LAID', 'DRUNK', 'BOUNCE', 'MPC'];
export const CYCLES = [1, 2, 3, 4, 6, 8, 16, 0];          // 0: never the same twice

const idx = (v, n) => Math.max(0, Math.min(n - 1, Math.floor((v || 0) * n)));
export const mid = (i, n) => (i + 0.5) / n;

// a fresh track's ALGO: a five-in-sixteen, up a minor-scale pool, one octave
export const ALGO_DEFAULT = {
  steps: mid(15, 32), pulses: mid(5, 33), rot: mid(0, 32), div: mid(2, 9), rep: mid(0, 9), time: mid(4, 9), pace: 0.5, off: mid(7, 15),
  pitch: mid(14, 29), range: mid(0, 4), phrase: mid(0, PHRASES.length), voicing: mid(0, 4), style: mid(0, 8), harm: mid(0, 8), sus: 0.45, vel: 0.8,
  prob: 1, acc: 0.35, groove: mid(0, 8), delay: 0.5, human: 0, rnd: 0, cyc: mid(0, 8), seed: mid(0, 64),
  pool: 0x7F,
};

export function decode(a) {
  a = a || ALGO_DEFAULT;
  const N = 1 + idx(a.steps, 32);
  const P = Math.min(N, idx(a.pulses, 33));
  return {
    N, P, R: idx(a.rot, 32) % N,
    div: DIVS[idx(a.div, 9)][1], rep: idx(a.rep, 9), time: TIMES[idx(a.time, 9)][1],
    pace: Math.pow(2, ((a.pace ?? 0.5) - 0.5) * 2), off: idx(a.off, 15) - 7,
    pitch: idx(a.pitch, 29) - 14, range: 1 + idx(a.range, 4), phrase: idx(a.phrase, PHRASES.length),
    voicing: 1 + idx(a.voicing, 4), style: idx(a.style, 8), harm: idx(a.harm, 8),
    tie: (a.sus ?? 0.45) >= 0.985, sus: 0.05 * Math.pow(2, (a.sus ?? 0.45) * 7.3),
    vel: 0.1 + 0.9 * (a.vel ?? 0.8), prob: a.prob ?? 1, acc: a.acc ?? 0, groove: idx(a.groove, 8),
    delay: ((a.delay ?? 0.5) - 0.5), human: a.human || 0, rnd: a.rnd || 0, cyc: CYCLES[idx(a.cyc, 8)], seed: idx(a.seed, 64),
    pool: (a.pool ?? 0x7F) & 0xFF,
  };
}

// the knobs' texts
export const FMT = {
  steps: v => String(1 + idx(v, 32)),
  pulses: (v, a) => Math.min(1 + idx(a.steps, 32), idx(v, 33)) + '/' + (1 + idx(a.steps, 32)),
  rot: (v, a) => String(idx(v, 32) % (1 + idx(a.steps, 32))),
  div: v => DIVS[idx(v, 9)][0],
  rep: v => idx(v, 9) ? '×' + idx(v, 9) : 'OFF',
  time: v => TIMES[idx(v, 9)][0],
  pace: v => { const x = Math.round((v - 0.5) * 200); return x === 0 ? 'EVEN' : x > 0 ? 'SLOW ' + x : 'FAST ' + (-x); },
  off: v => { const x = idx(v, 15) - 7; return x === 0 ? '0' : (x > 0 ? '+' : '−') + Math.abs(x); },
  pitch: v => { const x = idx(v, 29) - 14; return x === 0 ? '0' : (x > 0 ? '+' : '−') + Math.abs(x); },
  range: v => (1 + idx(v, 4)) + ' OCT',
  phrase: v => PHRASES[idx(v, PHRASES.length)],
  voicing: v => { const n = 1 + idx(v, 4); return n === 1 ? 'MONO' : n + ' NOTES'; },
  style: v => STYLES[idx(v, 8)],
  harm: v => HARMS[idx(v, 8)],
  sus: v => v >= 0.985 ? 'TIE' : Math.round(5 * Math.pow(2, v * 7.3)) + '%',
  vel: v => Math.round((0.1 + 0.9 * v) * 100) + '%',
  prob: v => Math.round(v * 100) + '%',
  acc: v => v < 0.005 ? 'OFF' : Math.round(v * 100) + '%',
  groove: v => GROOVES[idx(v, 8)],
  delay: v => { const x = Math.round((v - 0.5) * 100); return x === 0 ? 'ON GRID' : (x > 0 ? '+' : '−') + Math.abs(x) + '%'; },
  human: v => v < 0.005 ? 'OFF' : Math.round(v * 100) + '%',
  rnd: v => v < 0.005 ? 'OFF' : Math.round(v * 100) + '%',
  cyc: v => { const c = CYCLES[idx(v, 8)]; return c ? String(c) : '∞'; },
  seed: v => '#' + (1 + idx(v, 64)),
};

// a number in [0, 1) from integers (the same everywhere)
export function hash(a, b, c, d) {
  let h = 0x9E3779B9 ^ Math.imul(a | 0, 0x85EBCA6B);
  h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D) ^ Math.imul(b | 0, 0xC2B2AE35);
  h = Math.imul(h ^ (h >>> 13), 0x297A2D39) ^ Math.imul(c | 0, 0x27D4EB2F);
  h = Math.imul(h ^ (h >>> 16), 0x165667B1) ^ Math.imul(d | 0, 0x9E3779B1);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

// Euclid's rhythm: P hits spread as evenly as can be over N steps, turned by R
export function euclid(N, P, R) {
  const out = new Array(N).fill(false);
  if (P <= 0) return out;
  for (let i = 0; i < N; i++) { const j = (i - R + N * 4) % N; out[i] = ((j * P) % N) < P; }
  return out;
}

const GROOVE_T = [[0, 0, 0, 0], [0, 0.28, 0, 0.28], [0, 0.17, 0.67, 0.5], [0, -0.1, -0.06, -0.1], [0, 0.12, 0.1, 0.15], null, [0, 0, 0, 0], [0, 0.22, 0, 0.22]];
const GROOVE_V = [[1, 1, 1, 1], [1, 0.8, 0.95, 0.8], [1, 0.7, 0.9, 0.7], [1, 0.9, 1, 0.9], [1, 0.85, 0.95, 0.85], null, [1, 0.55, 0.8, 0.55], [1, 0.75, 0.92, 0.72]];
// the chords a pulse can be voiced as (scale degrees over its note; n: the scale's length, an octave)
function voicing(style, count, n) {
  const S = [[0, 2, 4, 6], [0, 4, n + 2, n + 6], [0, 3, 6, 9], [0, 4, n, n + 4], [0, 1, 2, 3], [0, 2, 4, 6], [0, 2, 4, 6], [0, n + 2, 2 * n, 2 * n + 4]][style];
  return S.slice(0, count);
}
const HARM_D = n => [[], [n], [-n], [2], [3], [4], [5], [n, -n]];

// the pool: the degrees the phrase walks (over PITCH), lowest first. A kit's: its pads.
export function pool(d, n, kit) {
  const L = [];
  const oct = kit ? 1 : d.range;
  for (let o = 0; o < oct; o++) for (let s = 0; s < 8; s++) if (d.pool & (1 << s)) { const g = s + o * n; if (!L.includes(g)) L.push(g); }
  L.sort((x, y) => x - y);
  return L.length ? L : [0];
}

// where in the pool the j-th pulse of a cycle of P lands
function phraseIdx(ph, j, P, m, rnd, walkFrom) {
  const pp = Math.max(1, P);
  switch (ph) {
    case 0: return j % m;
    case 1: return m - 1 - (j % m);
    case 2: { if (m < 2) return 0; const L = 2 * m - 2, q = j % L; return q < m ? q : L - q; }
    case 3: { const q = j % m, h = q >> 1; return q & 1 ? m - 1 - h : h; }
    case 4: { const c = (m - 1) >> 1, q = j % m, h = (q + 1) >> 1; const x = q & 1 ? c + h : c - h; return Math.max(0, Math.min(m - 1, x)); }
    case 5: return Math.floor(rnd * m);
    case 6: return walkFrom;
    case 7: return j & 1 ? 1 + ((j >> 1) % Math.max(1, m - 1)) % m : 0;
    case 8: return Math.round(Math.sin(Math.PI * (j % pp) / pp) * (m - 1));
    case 9: return (j * 2) % m;
    case 10: return ((j >> 1) + (j & 1) * 2) % m;
    case 11: return j % 4 === 0 ? 0 : (j % m);
  }
  return 0;
}

// the plan of a track: its pattern, its accents, its pool, the number of each step's pulse in its cycle
export function plan(a, n, kit) {
  const d = decode(a);
  const hits = euclid(d.N, d.P, d.R);
  const acc = euclid(d.N, Math.max(1, Math.round(d.P / 3)), d.R);
  const before = new Array(d.N); let c = 0;
  for (let i = 0; i < d.N; i++) { before[i] = c; if (hits[i]) c++; }
  const L = pool(d, n, kit);
  // the distance (in steps) from each step to the next hit (SUSTAIN on TIE)
  const next = new Array(d.N).fill(d.N);
  for (let i = 0; i < d.N; i++) for (let q = 1; q <= d.N; q++) if (hits[(i + q) % d.N]) { next[i] = q; break; }
  return { d, hits, acc, before, L, next, n, kit };
}

// the notes of the track's k-th step since play: [{ dt (16ths after the step's own time), deg, vel, len (16ths), tie }]
// (a pulse, its chord, its harmony, its repeats). pos16: where the step sits in 16ths (its groove)
export function stepEvents(pl, k, pos16 = 0) {
  const { d, hits, acc, before, L, next, n, kit } = pl;
  const i = k % d.N, c = Math.floor(k / d.N);
  const ck = d.cyc ? c % d.cyc : c;            // the cycle the random draws are made for
  const sd = d.seed + 1;
  let hit = hits[i], ghost = false;
  // RANDOM: now and then a step joins in (a ghost) or a pulse drops out
  if (d.rnd > 0) {
    const r = hash(sd, ck, i, 11);
    if (!hit && r < d.rnd * 0.22) { hit = true; ghost = true; }
    else if (hit && r < d.rnd * 0.15) hit = false;
  }
  if (!hit) return [];
  if (d.prob < 1 && hash(sd, ck, i, 23) >= d.prob) return [];
  const j = before[i], m = L.length;
  // the phrase: where in the pool (WALK: its steps from the cycle's start)
  let walk = 0;
  if (d.phrase === 6) { for (let q = 0; q < j; q++) walk += hash(sd, ck, q, 31) < 0.5 ? -1 : 1; walk = ((walk % m) + m) % m; }
  let pi = phraseIdx(d.phrase, j, d.P, m, hash(sd, ck, i, 37), walk);
  if (d.rnd > 0 && hash(sd, ck, i, 41) < d.rnd * 0.6) pi = Math.floor(hash(sd, ck, i, 43) * m);
  const degAt = q => { const o = Math.floor(q / m), r = ((q % m) + m) % m; return L[r] + (kit ? 0 : o * n); };
  // velocity: the base, the accent, the groove, HUMAN
  const g = d.groove, p4 = ((Math.round(pos16) % 4) + 4) % 4, onGrid = Math.abs(pos16 - Math.round(pos16)) < 0.01;
  let vel = d.vel;
  if (d.acc > 0) vel = acc[i] ? vel + d.acc * (1 - vel) : vel * (1 - 0.45 * d.acc);
  let gt = 0;
  if (g === 5) { gt = (hash(sd, ck, i, 53) - 0.5) * 0.5; vel *= 0.75 + 0.25 * hash(sd, ck, i, 59); }
  else if (onGrid) { gt = GROOVE_T[g][p4]; vel *= GROOVE_V[g][p4]; }
  if (ghost) vel *= 0.55;
  if (d.human > 0) { gt += (hash(sd, c, i, 61) - 0.5) * 0.24 * d.human; vel += (hash(sd, c, i, 67) - 0.5) * 0.3 * d.human; }
  vel = Math.max(0.05, Math.min(1, vel));
  const t0 = d.delay * d.div + gt;
  // the gate
  const span = d.tie ? next[i] * d.div : d.sus * d.div;
  // the chord of a pulse and its harmony
  const vo = voicing(d.style, d.voicing, n), hm = HARM_D(n)[d.harm];
  const strum = d.style === 5 ? 1 : d.style === 6 ? -1 : 0;
  const out = [];
  const reps = d.rep;
  let rt = 0, rv = vel, iv = d.time * d.div;
  for (let r = 0; r <= reps; r++) {
    const base = degAt(pi + r * d.off) + d.pitch;
    const len = r < reps ? Math.min(span, iv * 0.92) : (d.tie ? Math.max(0.1, span - rt) : span);
    const degs = [];
    for (const v of vo) degs.push(base + v);
    for (const h of hm) degs.push(base + h);
    degs.forEach((deg, q) => {
      const sq = strum && q < vo.length ? (strum > 0 ? q : vo.length - 1 - q) * 0.16 : 0;
      out.push({ dt: t0 + rt + sq, deg, vel: rv * (q < vo.length ? 1 : 0.8), len: Math.max(0.05, len - sq), tie: d.tie && r === reps });
    });
    rt += iv; iv *= d.pace; rv *= 0.9;
  }
  return out;
}

// → STEPS (BAKE): the first `len16` 16ths of the ALGO as steps; what falls between the 16ths keeps where it falls
// (a note's off, -0.5 .. 0.5 of a step: the grooves, the repeats, the strums stay as they were)
export function bake(a, n, kit, len16) {
  const pl = plan(a, n, kit), steps = {};
  for (let k = 0; k * pl.d.div < len16; k++) {
    const at = k * pl.d.div;
    for (const e of stepEvents(pl, k, at)) {
      const t = at + e.dt, s = Math.round(t);
      if (s < 0 || s >= len16) continue;
      const off = Math.max(-0.49, Math.min(0.49, t - s));
      const L = steps[s] || (steps[s] = []);
      if (L.some(x => x[0] === e.deg)) continue;
      const note = [e.deg, Math.round(e.vel * 100) / 100, Math.max(1, Math.round(e.len))];
      if (Math.abs(off) >= 0.02) note.push(Math.round(off * 1000) / 1000);
      L.push(note);
    }
  }
  return steps;
}

// ------------------------------------------------------------------------------------------------ VARY (0.6.0)
// A STEP track's own notes, played the way a drummer or a bass player would vary them: rules drawn from how groove
// is made (the MPC's swing and its 16ths that lean, funk's ghost notes round the backbeat, the flam, the hi-hat's
// loud 8ths and soft 16ths, the kick that pushes the "and-a", Elektron's trigs that fire one pass in four, the
// acid line's accents, slides and octave jumps, approach notes, call and response between passes, the turnaround
// fill into the top of the loop). Each rule fires at random, but a take's draws are fixed by its SEED (the dice
// draws another), and VARY doses them: 0 is the sequence as written, a rule that fires low still fires higher up.
// Nothing leaves the grid but on purpose: a 1/32 (ratchet, flam), a 16th triplet (a roll, a run), and the FEEL
// (STRAIGHT, SWING at the MPC's 58%, SHUFFLE on the triplet), the same for every off 16th.
// Who plays what: a kit's pads by their names (KICK, SNARE, HAT...) or by how they are used (on the beats, on 2 and
// 4, busy...); a melodic track is a line. The worklet and the page run this same code.
export const FEELS = ['STRAIGHT', 'SWING', 'SHUFFLE'];
const SWING_OF = [0, 0.16, 1 / 3];                        // where an off 16th falls late (of a 16th): 50%, 58%, 66.7%

// the role of each pad (deg) of a kit, from a name or from its use; a melody's notes are a 'line'
export function roleOf(name) {
  name = String(name || '').toUpperCase();
  if (/KICK|BD\b|BASS DRUM/.test(name)) return 'kick';
  if (/SNARE|CLAP|SD\b|RIM|SNAP/.test(name)) return 'back';
  if (/HAT|HH|RIDE|SHAKER|CYM|TICK|CLICK/.test(name)) return 'hat';
  return null;
}
function roleMap(steps, L, kit, hint) {
  const R = new Map(), use = new Map();
  for (const [s, notes] of Object.entries(steps)) for (const [deg] of notes) {
    const u = use.get(deg) || { n: 0, beat: 0, back: 0, off8: 0, one: 0 };
    const pos = (+s) % 16;
    u.n++; if (pos % 4 === 0) u.beat++; if (pos === 4 || pos === 12) u.back++; if (pos % 4 === 2) u.off8++; if (pos === 0) u.one++;
    use.set(deg, u);
  }
  for (const [deg, u] of use) {
    if (!kit) { R.set(deg, typeof hint === 'string' ? hint : 'line'); continue; }
    let r = (hint && typeof hint === 'object' && hint[deg]) || (typeof hint === 'string' ? hint : null);
    if (!r) {
      const dens = u.n / L;
      if (u.one && u.beat / u.n >= 0.75) r = 'kick';
      else if (u.back / u.n >= 0.5) r = 'back';
      else if (dens >= 0.375 || u.off8 / u.n >= 0.6) r = 'hat';
      else if (u.beat / u.n >= 0.5) r = 'kick';
      else r = 'perc';
    }
    R.set(deg, r);
  }
  return R;
}

export function varyPlan(steps, L, amt, seed, n, kit, tie, feel = 0, hint = null) {
  const a = Math.max(0, Math.min(1, amt || 0)), sd = (seed | 0) + 7;
  if (feel === true) feel = 1;
  const sw = SWING_OF[feel | 0] || 0;
  const swing = st => ((st & 1) ? sw * Math.min(1, a * 2.5) : 0);        // (the feel comes in with VARY)
  const notesAt = st => steps[((st % L) + L) % L] || [];
  const roles = roleMap(steps, L, kit, hint);
  const drum = kit || (typeof hint === 'string' && hint !== 'line');     // (a drum machine on the keys: HEX·BD, HEX·SD)
  const hasRole = r => [...roles.values()].includes(r);
  const take = (k, N) => Math.floor(hash(sd, 7, 7, k) * N);              // the take's own choices (one per take)
  const ghostT = [[-1], [1], [-1, 3], [2], [-3, -1], [3]][take(1, 6)];     // where the ghosts sit round a backbeat
  const kickT = [[7], [10], [3, 10], [11], [6, 14], [7, 11], [14]][take(2, 7)];   // where the kick pushes in a bar
  const fillT = take(3, 4);                                                // the turnaround: roll, triplets, ratchets, call
  const variants = [];
  for (let p = 0; p < 4; p++) {
    const ev = Array.from({ length: L }, () => []);
    const rB = (st, d, k) => hash(sd, 1000 + st, d + 64, k);           // the take's bones (every pass)
    const rP = (st, d, k) => hash(sd, p * 977 + st, d + 64, k);         // this pass's own
    const answer = p === 1, fill = p === 3;                              // the 4 passes: theme, answer, theme, turnaround
    const busy = st => notesAt(st).length > 0 || ev[((st % L) + L) % L].length > 0;
    const put = (st, e) => { const i = ((st % L) + L) % L; ev[i].push(e); };
    // 1. the notes as written: dynamics by role and place, lengths, drops off the beat, a line's pitch moves
    for (let st = 0; st < L; st++) {
      for (const [deg, vel, len, off, rr] of notesAt(st)) {
        const role = roles.get(deg), pos = st % 16, beat = pos % 4 === 0, eighth = pos % 2 === 0;
        const o = off || 0;
        // rests: never a beat, never the first of the bar; hats breathe on their 16ths, a line leaves room
        const dropOdds = role === 'hat' ? (eighth ? 0.06 : 0.22) : role === 'line' ? 0.12 : role === 'perc' ? 0.15 : 0.05;
        if (!beat && rP(st, deg, 1) < dropOdds * a * (answer ? 1.5 : 1)) { ev[st].push({ dt: 0, deg, vel, len, drop: 1 }); continue; }
        let v = vel, dg = deg, ln = len, at = st;
        if (role === 'hat') v *= beat ? 1 : eighth ? 1 - 0.12 * a : 1 - 0.42 * a * (0.7 + 0.3 * rB(st, deg, 2));
        else if (role === 'kick') v *= pos === 0 ? 1 : beat ? 1 - 0.08 * a : 1 - 0.22 * a;
        else if (role === 'back') v = Math.min(1, v * (1 + 0.08 * a));
        else if (role === 'line') v = rB(st, deg, 3) < 0.28 + 0.1 * beat ? Math.min(1, v * (1 + 0.3 * a)) : v * (1 - 0.18 * a);   // accents
        else v *= 1 - 0.25 * a * rB(st, deg, 4);
        if (role === 'line') {
          // the octave pop of a bass line (off the beat), or, in the answer, a neighbour of the chord
          if (!beat && rB(st, deg, 5) < 0.22 * a) dg = deg + (rB(st, deg, 6) < 0.75 ? n : -n);
          else if (answer && rP(st, deg, 7) < 0.35 * a) dg = deg + [2, -2, 4, -3, 1][Math.floor(rP(st, deg, 8) * 5)];
          // slides (to the next note) and short notes
          if (len > 0) {
            let gap = 1; while (gap < L && !notesAt(st + gap).length) gap++;
            if (rB(st, deg, 9) < 0.3 * a) ln = gap + 0.1;
            else if (rB(st, deg, 10) < 0.2 * a) ln = 0.5;
          }
          // the push: a note on a beat played a 16th early, when the step before is free
          if (beat && pos !== 0 && !notesAt(st - 1).length && rP(st, deg, 11) < 0.16 * a * (answer ? 1.6 : 1)) at = st - 1;
        } else if (len > 1 && rB(st, deg, 12) < 0.2 * a) ln = Math.max(1, len - 1);
        v = Math.max(0.05, Math.min(1, v));
        put(at, { dt: o + swing(at), deg: dg, vel: v, len: ln, moved: dg !== deg || at !== st, r: rr > 1 ? rr : 0 });   // (0.14.0) its ratchet
        // the flam: a grace note a 1/32 before a backbeat
        if (role === 'back' && !tie && rB(st, deg, 13) < 0.22 * a) put(st, { dt: o + swing(st) - 0.5, deg, vel: v * 0.42, len: 0.3, add: 1 });
        // the hat's double: a 1/32 after the "a" (more in the turnaround)
        if (role === 'hat' && pos % 4 === 3 && !tie && rP(st, deg, 14) < (fill ? 0.45 : 0.14) * a) put(st, { dt: o + swing(st) + 0.5, deg, vel: v * 0.6, len: 0.3, add: 1 });
        // Elektron's 1:4: a kick that answers on the second pass only
        if (role === 'kick' && answer && pos === 0 && !notesAt(st + 3).length && rP(st, deg, 15) < 0.4 * a) put(st + 3, { dt: swing(st + 3), deg, vel: v * 0.7, len: 1, add: 1 });
      }
    }
    // 2. ghost notes round the backbeat (funk's): soft, on the take's places
    for (let st = 0; st < L; st++) for (const [deg] of notesAt(st)) {
      if (roles.get(deg) !== 'back') continue;
      for (const g of ghostT) {
        const s2 = st + g, i2 = ((s2 % L) + L) % L;
        if (notesAt(s2).some(x => x[0] === deg) || ev[i2].some(e => e.deg === deg)) continue;
        if (rB(i2, deg, 20) >= 0.65 * a) continue;
        put(s2, { dt: swing(i2), deg, vel: 0.22 + 0.12 * rB(i2, deg, 21), len: 1, add: 1, ghost: 1 });
      }
    }
    // 3. the kick that pushes (the "and-a", the 3-and): on the take's places in each bar, away from the backbeat
    if (hasRole('kick')) {
      const kd = [...roles].find(([, r]) => r === 'kick')[0];
      for (let b = 0; b * 16 < L; b++) for (const kp of kickT) {
        const s2 = b * 16 + kp; if (s2 >= L) continue;
        if (notesAt(s2).some(x => roles.get(x[0]) === 'kick' || roles.get(x[0]) === 'back')) continue;
        if (rP(s2, kd, 22) >= (answer ? 0.6 : 0.35) * a) continue;
        put(s2, { dt: swing(s2), deg: kd, vel: 0.72, len: 1, add: 1 });
      }
    }
    // 4. a line's approach notes: the scale's neighbour into a note on the beat, from below or above
    for (let st = 0; st < L; st++) for (const [deg, vel] of notesAt(st)) {
      if (roles.get(deg) !== 'line' || st % 4 !== 0 || busy(st - 1)) continue;
      if (rP(st, deg, 23) >= 0.26 * a) continue;
      put(st - 1, { dt: swing(st - 1), deg: deg + (rP(st, deg, 24) < 0.65 ? -1 : 1), vel: vel * 0.6, len: 0.9, add: 1, ghost: 1 });
    }
    // 5. the turnaround (the 4th pass): into the top of the loop, the last beat (the last two, high up)
    if (fill && a > 0.2) {
      const span = a > 0.7 ? 8 : 4, s0 = Math.max(0, L - span);
      if (drum) {
        const sn = [...roles].find(([, r]) => r === 'back'), kk = [...roles].find(([, r]) => r === 'kick');
        const d0 = sn ? sn[0] : kk ? kk[0] : [...roles.keys()][0];
        if (d0 !== undefined) {
          for (let st = s0; st < L; st++) for (const e of ev[st]) if (roles.get(e.deg) === 'back' && !e.add) e.drop = 1;   // (the roll takes over)
          if (fillT === 1) for (let k = 0; k < span * 1.5; k++) { const t = s0 + k * 2 / 3; put(Math.floor(t), { dt: t - Math.floor(t), deg: d0, vel: 0.3 + 0.65 * k / (span * 1.5), len: 0.5, add: 1 }); }
          else if (fillT === 2) for (let k = 0; k < 4; k++) put(L - 2 + (k >> 1), { dt: (k & 1) * 0.5, deg: d0, vel: 0.5 + 0.12 * k, len: 0.3, add: 1 });
          else if (fillT === 3 && kk && sn) for (let st = s0; st < L; st++) put(st, { dt: swing(st), deg: (st & 1) ? sn[0] : kk[0], vel: 0.5 + 0.45 * (st - s0) / span, len: 1, add: 1 });
          else for (let st = s0; st < L; st++) put(st, { dt: swing(st), deg: d0, vel: 0.3 + 0.65 * (st - s0) / span, len: 1, add: 1 });
        }
      } else {
        // a line's run: up the chord in 16th triplets, from the last note it plays, into the top
        let last = null; for (let st = L - 1; st >= 0 && last === null; st--) if (notesAt(st).length) last = notesAt(st)[0];
        if (last) {
          for (let st = s0; st < L; st++) for (const e of ev[st]) e.drop = 1;
          // (up the chord's tones, or down from above them: one run over the span)
          const cnt = Math.round((L - s0) * 1.5), up = fillT !== 3;
          const T = [0, 2, 4, n, n + 2, n + 4, 2 * n, 2 * n + 2, 2 * n + 4, 3 * n, 3 * n + 2, 3 * n + 4];
          for (let k = 0; k < cnt; k++) {
            const t = s0 + k * 2 / 3, d = up ? last[0] + T[k] : last[0] + T[cnt - 1 - k] - n;
            put(Math.floor(t), { dt: t - Math.floor(t), deg: d, vel: 0.45 + 0.5 * k / cnt, len: 0.6, add: 1 });
          }
        }
      }
    }
    variants.push(ev);
  }
  return { L, a, variants };
}
// the notes of the k-th step since play (the pass decides the variant), dropped ones left out
export function varyEvents(vp, k) {
  const L = vp.L, st = ((k % L) + L) % L, p = Math.floor(k / L) % 4;
  return vp.variants[p][st].filter(e => !e.drop);
}

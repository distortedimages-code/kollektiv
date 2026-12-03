// KOLLEKTIV — the audio worklet: the engine (kollektiv.wasm) and the sequencer, sample-accurate to the engine's chunks.
// The page sends the project's patterns and settings; this side plays them and reports where it is. A track plays its
// steps, or (0.2.0) its ALGO: the notes algo.js makes of its rules, queued a step ahead at their own times (repeats,
// grooves, delays fall between the 16ths). Bundled by tools/build_web.sh into web/worklet.js.
import { plan, stepEvents, varyPlan, varyEvents } from './algo.js';
const CH = 32, TRI = 16;
const EMPTY_PAT = { steps: {}, locks: {}, len: 16 };       // (0.8.0) a pattern with nothing on it

class Kollektiv extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.ok = false;
    this.q = [];
    try {
      const mod = new WebAssembly.Module(o.wasm);
      const stub = () => 0;
      this.inst = new WebAssembly.Instance(mod, { wasi_snapshot_preview1: { fd_close: stub, fd_seek: stub, fd_write: stub, proc_exit: stub } });
      this.x = this.inst.exports;
      this.x.kv_init(sampleRate, o.lite ? 1 : 0);
      this.ok = true;
    } catch (e) {
      this.port.postMessage({ type: 'error', message: String(e && e.message || e) });
    }
    // the sequencer
    this.playing = false;
    this.pos = 0;              // samples since play
    this.step = 0;             // the global step that comes next
    this.nextAt = 0;           // when (samples since play)
    this.bpm = 120; this.swing = 0;
    this.root = 0; this.iv = [0, 2, 3, 5, 7, 8, 10];
    this.tracks = [];          // [{ m, base, oct, len, kit, mono, tie, mute, steps: { s: [[deg, vel, len], ...] } }]
    this.solo = 0;             // (0.14.0) the tracks soloed on this phone (a bit each)
    this.rec = null;           // { t } while KEYS records
    this.skip = {};            // notes just recorded on a step (not played again this round): 't:s:deg'
    this.reportEvery = Math.round(sampleRate / 30); this.reportIn = 0;
    this.sel = 0;
    this.held = new Map();     // live keys held: id -> { t, midi, deg, at (step), atPos }
    // ALGO: each track's plan (null: it plays its steps), its next step (k) and where that falls (in 16ths), the notes
    // waiting for their time: { at (samples since play), t, midi, vel, hold }
    this.plans = new Array(8).fill(null);
    // (0.5.0) VARY: a STEP track's notes with more groove (algo.js varyPlan), queued a step ahead like ALGO's; vk:
    // the next step to queue
    this.vplans = new Array(8).fill(null); this.vk = new Array(8).fill(-1);
    this.ak = new Array(8).fill(0); this.aT = new Array(8).fill(0); this.aDiv = new Array(8).fill(0);
    this.queue = [];
    // (0.8.0) PATTERNS: the chain played (a song), where it is in it, the pattern playing and the step it began on; a
    // chain asked for while it plays waits for the pattern's end (pend); id: the taps that built it (more taps of the
    // same burst lengthen it where it is)
    this.chain = [0]; this.ci = 0; this.pat = 0; this.patStart = 0; this.pend = null; this.chainId = -1;
    // p-locks: each track's settings as the page set them (base), the locks its last note applied (active), and, for a
    // step heard on its own (the step's sheet), when its locks let go
    this.base = Array.from({ length: 8 }, () => new Map());
    this.active = Array.from({ length: 8 }, () => new Map());
    this.auditionEnd = new Array(8).fill(-1);
    this.frames = 0;
    this.port.onmessage = e => this.msg(e.data);
    if (this.ok) this.port.postMessage({ type: 'ready', sr: sampleRate });
  }

  msg(d) {
    const x = this.x;
    if (!this.ok) return;
    switch (d.type) {
      case 'song':
        this.tempo(d.bpm); this.swing = d.swing; this.root = d.root; this.iv = d.iv;
        x.kv_set_scale(d.mask); x.kv_set_g(0, d.bpm);
        if (d.tracks) this.tracks = d.tracks;
        for (let t = 0; t < 8; t++) this.replan(t);
        break;
      case 'track': this.tracks[d.t] = d.track; this.replan(d.t); break;
      case 'route': x.kv_mod_route(d.t, d.m, d.r, d.d | 0, d.a, d.u ? 1 : 0); break;     // (0.9.0) a modulator's route
      case 'chain': {
        const c = d.chain && d.chain.length ? d.chain.slice() : [d.pat | 0];
        if (d.now || !this.playing) {
          this.chain = c; this.ci = 0; this.pend = null; this.chainId = d.id;
          const was = this.pat; this.pat = c[0];
          if (this.playing && was !== this.pat) this.patternChanged();
          else for (let t = 0; t < 8; t++) this.replan(t);
        } else if (d.id === this.chainId && !this.pend) { this.chain = c; if (this.ci >= c.length) this.ci = 0; }
        else { this.pend = c; this.chainId = d.id; }
        break;
      }
      case 'machine': x.kv_set_machine(d.t, d.m); break;
      case 'solo': this.solo = d.mask | 0; x.kv_set_solo(this.solo); break;      // (0.14.0) SOLO, on this phone alone
      case 'p':
        if (d.src === 'g') { x.kv_set_g(d.key, d.v); break; }
        this.base[d.t].set(d.src + ':' + d.key, d.v);
        // (a knob a lock holds: the lock goes on being heard until the track's next note)
        if (!this.active[d.t].has(d.src + ':' + d.key)) this.set(d.t, d.src, d.key, d.v);
        break;
      case 'bulk':                       // a whole track's or project's settings at once: [[src, t, key, v], ...]
        for (const [src, t, key, v] of d.list) {
          if (src === 'ip' || src === 'kp' || src === 'st' || src === 'fx') { this.base[t].set(src + ':' + key, v); this.active[t].delete(src + ':' + key); }
          if (src === 'ip') x.kv_set_ip(t, key, v); else if (src === 'kp') x.kv_set_kp(t, key, v); else if (src === 'fx') x.kv_set_fx(t, key, v);
          else if (src === 'md') x.kv_set_md(t, key, v); else if (src === 'mr') x.kv_mod_route(t, key >> 2, key & 3, v[0] | 0, v[1], v[2] | 0);
          else if (src === 'st') x.kv_set_st(t, key, v); else if (src === 'g') x.kv_set_g(key, v);
          else if (src === 'm') x.kv_set_machine(t, v); else if (src === 'slot') x.kv_set_slot(t, key, v);
        }
        break;
      case 'slot': x.kv_set_slot(d.t, d.pad, d.slot); break;
      case 'sample': {
        const n = d.data.length, p = x.kv_alloc(n);
        new Float32Array(x.memory.buffer, p, n).set(d.data);
        x.kv_sample_set(d.slot, p, n, d.rate, d.root || 60, d.ls || 0, d.le || 0);
        break;
      }
      case 'play':
        if (d.on && !this.playing) {
          this.pos = 0; this.step = 0; this.nextAt = 0; this.skip = {}; this.queue = []; this.ak.fill(0); this.aT.fill(0); this.aDiv.fill(0); this.vk.fill(-1);
          if (this.pend) { this.chain = this.pend; this.pend = null; }
          this.ci = 0; this.patStart = 0;
          if (this.pat !== this.chain[0]) { this.pat = this.chain[0]; for (let t = 0; t < 8; t++) this.replan(t); }
          this.port.postMessage({ type: 'pat', pat: this.pat, ci: this.ci, chain: this.chain });
        }
        if (!d.on && this.playing) { x.kv_all_off(); for (let t = 0; t < 8; t++) this.locks(t, null); this.queue = []; }
        this.playing = !!d.on;
        x.kv_transport(this.playing ? 1 : 0);
        break;
      case 'key': {                      // a key on the KEYS grid: on / off
        if (d.on) {
          if (!this.playing && this.active[d.t].size) this.locks(d.t, null);
          x.kv_note_on(d.t, d.midi, d.vel, 0, 1);
          const at = this.recAt(d.t);
          this.held.set(d.id, { t: d.t, midi: d.midi, deg: d.deg, vel: d.vel, at: at.step, atPos: this.pos });
          if (this.rec && this.rec.t === d.t && this.playing) {
            if (at.ahead) this.skip[d.t + ':' + at.step + ':' + d.deg] = 1;
            this.port.postMessage({ type: 'rec', t: d.t, step: at.step, deg: d.deg, vel: d.vel, len: 1, off: at.off });
          }
        } else {
          const h = this.held.get(d.id);
          if (h) {
            x.kv_note_off(h.t, h.midi);
            if (this.rec && this.rec.t === h.t && this.playing) {
              const len = Math.max(1, Math.round((this.pos - h.atPos) / this.stepLen()));
              if (len > 1) this.port.postMessage({ type: 'reclen', t: h.t, step: h.at, deg: h.deg, len });
            }
            this.held.delete(d.id);
          }
        }
        break;
      }
      case 'rec': this.rec = d.on ? { t: d.t } : null; if (d.q !== undefined) this.quant = d.q; break;
      case 'sel': this.sel = d.t; break;
      case 'audition':
        if (!this.playing) { this.locks(d.t, d.locks || null); this.auditionEnd[d.t] = d.locks ? this.frames + (d.hold + 0.8) * sampleRate : -1; }
        if (d.notes) for (const [midi, vel] of d.notes) x.kv_note_on(d.t, midi, vel, d.hold, 0);
        else x.kv_note_on(d.t, d.midi, d.vel, d.hold, 0);
        break;
      case 'alloff': x.kv_all_off(); break;
    }
  }

  set(t, src, key, v) {
    const x = this.x;
    if (src === 'ip') x.kv_set_ip(t, key, v); else if (src === 'kp') x.kv_set_kp(t, key, v); else if (src === 'st') x.kv_set_st(t, key, v);
    else if (src === 'fx') x.kv_set_fx(t, key, v); else if (src === 'md') x.kv_set_md(t, key, v);
  }
  // a note's locks: what the last note locked and this one does not goes back to the page's value, then this one's
  locks(t, list) {
    const act = this.active[t], now = new Map();
    if (list) for (const [src, key, v] of list) now.set(src + ':' + key, [src, key, v]);
    for (const k of act.keys()) if (!now.has(k)) {
      const b = this.base[t].get(k); const [src, key] = k.split(':');
      if (b !== undefined) this.set(t, src, +key, b);
    }
    act.clear();
    for (const [k, [src, key, v]] of now) { this.set(t, src, key, v); act.set(k, 1); }
  }

  stepLen() { return sampleRate * 60 / Math.max(20, this.bpm) / 4; }
  // (0.6.1) a new tempo while it plays: the clock counts samples since play, so everything it holds in samples is
  // scaled to stay on the same beat (without it, a slower tempo put the next step far ahead: silence; a faster one
  // fired a burst of steps at once)
  tempo(v) {
    const r = Math.max(20, this.bpm) / Math.max(20, v);
    this.bpm = v;
    if (!this.playing || Math.abs(r - 1) < 1e-9) return;
    this.pos *= r; this.nextAt *= r;
    for (const e of this.queue) e.at *= r;
    for (const h of this.held.values()) h.atPos *= r;
  }
  // (0.8.0) a track's pattern (steps, locks, len): the one playing, or another (the next one, a step ahead)
  patOf(tr, j = this.pat) { return (tr && tr.pats && tr.pats[j]) || EMPTY_PAT; }
  // the pattern's length: its longest track
  patLen(j = this.pat) { let n = 0; for (const tr of this.tracks) if (tr && tr.pats && tr.pats[j]) n = Math.max(n, tr.pats[j].len || tr.len || 16); return n || 16; }
  nextPat() { return this.pend ? this.pend[0] : this.chain[(this.ci + 1) % this.chain.length]; }
  // the pattern's end: the chain's next (a chain waiting starts from its first)
  advance() {
    if (this.pend) { this.chain = this.pend; this.pend = null; this.ci = 0; }
    else this.ci = (this.ci + 1) % this.chain.length;
    const was = this.pat;
    this.pat = this.chain[this.ci]; this.patStart = this.step;
    if (this.pat !== was) this.patternChanged();
    this.port.postMessage({ type: 'pat', pat: this.pat, ci: this.ci, chain: this.chain });
  }
  // another pattern: VARY's takes made from its steps, what was queued of the last one let go
  patternChanged() {
    this.queue = this.queue.filter(e => e.k === 'a');
    this.skip = {};
    for (let t = 0; t < 8; t++) { this.replan(t); if (this.vplans[t]) this.vk[t] = -1; }
  }
  // a track's ALGO plan, made again when the track or the scale changes; a track that leaves ALGO drops what it queued
  replan(t) {
    const tr = this.tracks[t];
    const was = this.plans[t];
    this.plans[t] = tr && tr.algo ? plan(tr.algo, this.iv.length, !!tr.kit) : null;
    if (was && !this.plans[t]) this.queue = this.queue.filter(e => e.t !== t);
    if (!was && this.plans[t]) { this.aDiv[t] = 0; this.locks(t, null); }
    const vwas = this.vplans[t];
    const pt = this.patOf(tr);
    this.vplans[t] = tr && !tr.algo && tr.vary ? varyPlan(pt.steps, pt.len || tr.len, tr.vary.amt, tr.vary.seed, this.iv.length, !!tr.kit, !!tr.tie, tr.vary.feel | 0, tr.vary.hint) : null;
    if (vwas && !this.vplans[t]) this.queue = this.queue.filter(e => !(e.t === t && e.k === 'v'));
    if (!vwas && this.vplans[t]) this.vk[t] = -1;
  }
  // a queued note still for its track: ALGO's while it plays ALGO, VARY's while it varies, a step's own otherwise
  queued(e, tr) { return e.k === 'a' ? !!tr.algo : e.k === 'v' ? !tr.algo && !!tr.vary : !tr.algo && !tr.vary; }
  midiOf(tr, deg) {
    if (tr.kit) return 36 + (((deg % 16) + 16) % 16);
    const n = this.iv.length, o = Math.floor(deg / n), i = deg - o * n;
    return tr.base + 12 * tr.oct + (tr.nr ? 0 : this.root) + this.iv[i] + 12 * o;
  }
  // (0.14.0) a track silent: muted (the jam's), or another soloed (this phone's)
  muted(t, tr) { return tr.mute || (this.solo && !((this.solo >> t) & 1)); }
  // (0.14.0) RATCHET: a note r times in its step, evenly over it (span: to the next step, swing included), each as
  // loud; the first played now (from: 1) or with the others (from: 0); a ratchet's gate, its slice of the step
  ratchet(t, midi, vel, hold, at, span, r, k, from = 1) {
    const h = Math.max(0.01, Math.min(hold || 1e9, span / r / sampleRate - 0.004));
    for (let j = from; j < r; j++) this.queue.push({ at: Math.max(this.pos, at + j * span / r), t, midi, vel, hold: h, k });
    return h;
  }
  // the time a step starts (samples since play), its swing included
  stepTime(s) { const L = this.stepLen(); return s * L + ((s & 1) ? this.swing * L * 0.5 : 0); }
  // a step's note off the grid (REC unquantised), into the queue at its own time
  queueNote(t, tr, n, at, L) {
    const [deg, vel, len, , r] = n;
    const hold = len > 0 ? Math.max(0.01, len * L / sampleRate - 0.004) : (tr.tie ? 0 : L / sampleRate);
    const midi = this.midiOf(tr, deg);
    if (r > 1) this.ratchet(t, midi, vel, hold, Math.max(this.pos, at), L, r, 's', 0);
    else this.queue.push({ at: Math.max(this.pos, at), t, midi, vel, hold, k: 's' });
    this.queue.sort((a, b) => a.at - b.at);
  }
  // the ALGO tracks' notes up to a step ahead of `upTo` (samples since play), into the queue
  schedule(upTo) {
    const sl = this.stepLen(), now16 = this.pos / sl, horizon = upTo / sl + 1;
    let added = false;
    for (let t = 0; t < 8; t++) {
      const pl = this.plans[t], tr = this.tracks[t];
      if (!pl || !tr) continue;
      const div = pl.d.div;
      // (a new DIVISION, or ALGO just switched on: back on the grid its division makes from the start)
      if (this.aDiv[t] !== div) { this.aDiv[t] = div; this.ak[t] = Math.ceil(now16 / div - 1e-9); this.aT[t] = this.ak[t] * div; }
      let guard = 0;
      while (this.aT[t] < horizon && guard++ < 256) {
        const at16 = this.aT[t], k = this.ak[t];
        const ri = Math.round(at16), sw = Math.abs(at16 - ri) < 1e-6 && (ri & 1) ? this.swing * 0.5 : 0;
        for (const e of stepEvents(pl, k, at16)) {
          const at = Math.max(this.pos, (at16 + sw + e.dt) * sl);
          this.queue.push({ at, t, midi: this.midiOf(tr, e.deg), vel: e.vel, hold: Math.max(0.01, e.len * sl / sampleRate - 0.004), k: 'a' });
          added = true;
        }
        this.ak[t] = k + 1; this.aT[t] = (k + 1) * div;
      }
    }
    // the VARY tracks: their notes a step ahead, each step's variant by its pass
    for (let t = 0; t < 8; t++) {
      const vp = this.vplans[t], tr = this.tracks[t];
      if (!vp || !tr) continue;
      if (this.vk[t] < 0) this.vk[t] = Math.max(this.patStart, Math.ceil(now16 - 1e-9));
      const end = this.patStart + this.patLen();
      let guard = 0;
      while (this.vk[t] < horizon && this.vk[t] < end && guard++ < 64) {
        const k = this.vk[t], sw = (k & 1) ? this.swing * 0.5 : 0;
        for (const e of varyEvents(vp, k - this.patStart)) {
          const hold = e.len > 0 ? Math.max(0.01, e.len * sl / sampleRate - 0.004) : (tr.tie ? 0 : sl / sampleRate);
          const at = Math.max(this.pos, (k + sw + e.dt) * sl), midi = this.midiOf(tr, e.deg);
          if (e.r > 1) this.ratchet(t, midi, e.vel, hold, at, sl, e.r, 'v', 0);
          else this.queue.push({ at, t, midi, vel: e.vel, hold, k: 'v' });
          added = true;
        }
        this.vk[t] = k + 1;
      }
    }
    if (added && this.queue.length > 1) this.queue.sort((a, b) => a.at - b.at);
  }
  // the step a key pressed now lands on (on the track's own length): the nearest 16th (Q 1/16, the default), the
  // nearest 8th (Q 1/8), or (Q OFF) the nearest 16th and how far from it the key was played (off, -0.5 .. 0.5)
  recAt(t) {
    const tr = this.tracks[t]; if (!tr) return { step: 0, off: 0 };
    const L = this.stepLen(), p = this.pos / L, q = this.quant ?? 1;
    let g = q === 2 ? Math.round(p / 2) * 2 : Math.round(p);
    const off = q === 0 ? Math.max(-0.49, Math.min(0.49, p - g)) : 0;
    // (ahead: the step has not played yet in this pass, it must not play the note again: the key was heard)
    const len = this.patOf(tr).len || tr.len, r = g - this.patStart;
    return { step: ((r % len) + len) % len, off: Math.abs(off) < 0.02 ? 0 : off, ahead: g >= this.step };
  }
  recStep(t) { return this.recAt(t).step; }

  fire(s) {
    const x = this.x, L = this.stepLen(), ps = s - this.patStart, pl = this.patLen();
    for (let t = 0; t < this.tracks.length; t++) {
      const tr = this.tracks[t];
      if (!tr || !tr.pats || this.muted(t, tr) || tr.algo) continue;
      const pt = this.patOf(tr), len = pt.len || tr.len, steps = pt.steps, locks = pt.locks;
      const ts = ps % len;
      // (VARY: the step's locks now, its notes from the queue)
      if (this.vplans[t]) {
        if (steps[ts] && steps[ts].length) { this.locks(t, locks && locks[ts]); for (const n of steps[ts]) delete this.skip[t + ':' + ts + ':' + n[0]]; }
        continue;
      }
      // (REC unquantised: the next step's notes played early go now into the queue, at their time; the next step
      // the next pattern's first, at the end of this one)
      const np = ps + 1 >= pl ? this.patOf(tr, this.nextPat()) : pt;
      const nx = np.steps[ps + 1 >= pl ? 0 : (ps + 1) % len];
      if (nx) for (const n of nx) if (n[3] < 0) this.queueNote(t, tr, n, (s + 1 + n[3]) * L, L);
      const notes = steps[ts];
      if (!notes || !notes.length) continue;
      this.locks(t, locks && locks[ts]);
      let rat = false;
      for (const n of notes) {
        const [deg, vel, len, off] = n;
        const key = t + ':' + ts + ':' + deg;
        if (this.skip[key]) { delete this.skip[key]; continue; }
        if (off < 0) continue;                                  // (queued a step ago)
        if (off > 0) { this.queueNote(t, tr, n, (s + off) * L, L); continue; }
        const midi = this.midiOf(tr, deg);
        // the gate: len steps (0: until the next note, for the machines that hold on: HALO, CHOIR)
        let hold = len > 0 ? Math.max(0.01, len * L / sampleRate - 0.004) : (tr.tie ? 0 : L / sampleRate);
        // (0.14.0) a ratchet: the others in the queue, over the step (to the next one, its swing included)
        const r = n[4] | 0;
        if (r > 1) { const at = this.stepTime(s); hold = this.ratchet(t, midi, vel, hold, at, this.stepTime(s + 1) - at, r, 's'); rat = true; }
        x.kv_note_on(t, midi, vel, hold, 0);
      }
      if (rat) this.queue.sort((a, b) => a.at - b.at);
    }
  }

  process(inputs, outputs) {
    const out = outputs[0];
    if (!this.ok || !out || !out[0]) return true;
    const x = this.x, n = out[0].length;
    const L = out[0], R = out[1] || out[0];
    for (let off = 0; off < n; off += CH) {
      const m = Math.min(CH, n - off);
      if (this.playing) {
        // the steps that fall in this chunk start with it
        while (this.pos + m > this.nextAt) {
          if (this.step - this.patStart >= this.patLen()) this.advance();
          this.fire(this.step);
          this.step++;
          const sl = this.stepLen();
          const base = this.step * sl;
          this.nextAt = base + (this.step % 2 === 1 ? this.swing * sl * 0.5 : 0);
          if (this.step > 1e9) this.step = 0;
        }
        // the ALGO tracks' notes that fall in this chunk
        this.schedule(this.pos + m);
        while (this.queue.length && this.queue[0].at < this.pos + m) {
          const e = this.queue.shift(), tr = this.tracks[e.t];
          if (tr && !this.muted(e.t, tr) && this.queued(e, tr)) x.kv_note_on(e.t, e.midi, e.vel, e.hold, 0);
        }
        x.kv_set_pos(this.pos / this.stepLen());   // (0.7.0) where the song is, in 16ths: GLITCH's draws
        this.pos += m;
      }
      x.kv_process(m);
      this.frames += m;
      const mem = x.memory.buffer;
      L.set(new Float32Array(mem, x.kv_out_l(), m), off);
      R.set(new Float32Array(mem, x.kv_out_r(), m), off);
    }
    if (!this.playing) for (let t = 0; t < 8; t++) if (this.auditionEnd[t] >= 0 && this.frames > this.auditionEnd[t]) { this.auditionEnd[t] = -1; this.locks(t, null); }
    this.reportIn -= n;
    if (this.reportIn <= 0) {
      this.reportIn = this.reportEvery;
      const tr = new Float32Array(8 * TRI);
      const mem = x.memory.buffer;
      for (let t = 0; t < 8; t++) {
        const info = new Float32Array(mem, x.kv_track_info(t), TRI);
        tr.set(info, t * TRI);
      }
      const ip = new Float32Array(mem, x.kv_imp_info(this.sel), 340).slice();
      const mi = new Float32Array(mem, x.kv_master_info(), 4).slice();
      const fx = new Float32Array(mem, x.kv_fx_info(this.sel), 8).slice();
      const mo = new Float32Array(mem, x.kv_mod_info(this.sel), 8).slice();          // (0.9.0) the modulators now
      const ml = new Float32Array(mem, x.kv_mod_live(this.sel), 33).slice();         // what their routes move, as it is
      const sl = this.stepLen();
      this.port.postMessage({ type: 'tick', playing: this.playing, step: this.playing ? Math.max(0, this.step - 1) : -1,
        pstep: this.playing ? Math.max(0, this.step - 1 - this.patStart) : -1, pat: this.pat, ci: this.ci,
        frac: this.playing ? ((this.pos - (this.step - 1) * sl) / sl) : 0, tr, ip, mi, fx, mo, ml, qm: x.kv_qmask() }, [tr.buffer, ip.buffer]);
    }
    return true;
  }
}
registerProcessor('kollektiv', Kollektiv);

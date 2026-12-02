// KOLLEKTIV — the machines' screens: pixel art in amber on black, drawn from what the engine reports (EPROM's bytes,
// HALO's chord, CHOIR's formants, TAURUS's pedal, REPLIK8's read head) at the screen's refresh. Also the small tiles
// of the MACHINE page.
import { EP_LABELS, NOTE_NAMES } from './defs.js';

export const AMBER = '#ffb000', AMBER2 = '#ffd36b', DIM = '#4a3300', DIMMER = '#241900', RED = '#ff3b2f', WHITE = '#fff';

// a pixel canvas: everything drawn on a grid of `px` device pixels
export class PixelScreen {
  constructor(canvas, px = 3) { this.c = canvas; this.g = canvas.getContext('2d'); this.px = px; this.resize(); }
  resize() {
    const r = this.c.getBoundingClientRect(), dpr = Math.min(3, window.devicePixelRatio || 1);
    this.c.width = Math.max(1, Math.round(r.width * dpr)); this.c.height = Math.max(1, Math.round(r.height * dpr));
    this.P = Math.max(2, Math.round(this.px * dpr));
    this.W = Math.floor(this.c.width / this.P); this.H = Math.floor(this.c.height / this.P);
    this.g.imageSmoothingEnabled = false;
  }
  clear() { this.g.fillStyle = '#000'; this.g.fillRect(0, 0, this.c.width, this.c.height); }
  dot(x, y, col) { this.g.fillStyle = col; this.g.fillRect(Math.round(x) * this.P, Math.round(y) * this.P, this.P, this.P); }
  rect(x, y, w, h, col) { this.g.fillStyle = col; this.g.fillRect(Math.round(x) * this.P, Math.round(y) * this.P, Math.max(1, Math.round(w)) * this.P, Math.max(1, Math.round(h)) * this.P); }
  frame(x, y, w, h, col) { this.rect(x, y, w, 1, col); this.rect(x, y + h - 1, w, 1, col); this.rect(x, y, 1, h, col); this.rect(x + w - 1, y, 1, h, col); }
  line(x0, y0, x1, y1, col) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy, n = 0;
    for (;;) { this.dot(x0, y0, col); if ((x0 === x1 && y0 === y1) || ++n > 2000) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  }
  text(s, x, y, col, size = 1, align = 'left') {
    const g = this.g, fs = 8 * size * (this.P / 1);
    g.font = '700 ' + Math.round(fs * 0.62) + 'px Silk, monospace';
    g.fillStyle = col; g.textBaseline = 'top'; g.textAlign = align;
    g.fillText(s, Math.round(x) * this.P, Math.round(y) * this.P);
  }
  // dithered fill (the Game Boy's way): every other pixel
  dither(x, y, w, h, col, phase = 0) { for (let j = 0; j < h; j++) for (let i = (j + phase) & 1; i < w; i += 2) this.dot(x + i, y + j, col); }
}

const lerp = (a, b, u) => a + (b - a) * u;

// ------------------------------------------------------------------------------------------------- the machines
export function drawMachine(S, mid, d, t) {
  // d: { info (track info: level, hits, machine, duck, ...), ip (IMPAKT info), track, sample (peaks), playing, step }
  const W = S.W, H = S.H;
  const lvl = d.info ? Math.min(1, d.info[0] * 2) : 0;
  switch (mid) {
    case 'EPROM': return eprom(S, d, t, W, H, lvl);
    case 'HALO': return halo(S, d, t, W, H, lvl);
    case 'CHOIR': return choir(S, d, t, W, H, lvl);
    case 'TAURUS': return taurus(S, d, t, W, H, lvl);
    case 'MUTANT': return mutant(S, d, t, W, H, lvl);
    case 'REPLIK8': return replik(S, d, t, W, H, lvl);
  }
}

function eprom(S, d, t, W, H, lvl) {
  const ip = d.ip || [];
  const on = ip[0] > 0.5;
  // the chip: its pins down both sides, the notch, the quartz window
  const cx = 2, cy = 4, cw = Math.min(34, Math.floor(W * 0.28)), ch = H - 8;
  S.rect(cx + 3, cy, cw - 6, ch, DIMMER); S.frame(cx + 3, cy, cw - 6, ch, on ? AMBER : DIM);
  for (let y = cy + 2; y < cy + ch - 1; y += 3) { S.rect(cx, y, 3, 1, DIM); S.rect(cx + cw - 3, y, 3, 1, DIM); }
  S.rect(cx + cw / 2 - 2, cy, 4, 2, '#000');
  const wx = cx + 7, wy = cy + 5, ww = cw - 14, wh = Math.max(6, ch - 16);
  S.rect(wx, wy, ww, wh, on ? '#1d1400' : '#0e0a00'); S.frame(wx, wy, ww, wh, DIM);
  // the light through the window flickers with the clock
  if (on) { const f = (Math.sin(t * 40) + 1) * 0.5; S.dither(wx + 1, wy + 1, ww - 2, wh - 2, f > 0.5 ? AMBER : DIM, Math.floor(t * 20) & 1); }
  const A = ip[1] | 0, B = ip[2] | 0, C = ip[3] | 0;
  S.text(String(A) + String(B) + String(C), cx + cw / 2, cy + ch - 9, on ? AMBER : DIM, 1, 'center');
  // the stair: the bytes the converter reads
  const N = ip[4] | 0, x0 = cx + cw + 4, w = W - x0 - 2, y0 = 4, h = H - 12;
  S.frame(x0, y0, w, h, DIMMER);
  if (N > 0) {
    let prevY = null;
    for (let j = 0; j < N; j++) {
      const v = ip[16 + j] || 0, xa = x0 + 1 + Math.floor(j * (w - 2) / N), xb = x0 + 1 + Math.floor((j + 1) * (w - 2) / N);
      const y = y0 + h - 2 - Math.round(v / 255 * (h - 3));
      S.rect(xa, y, Math.max(1, xb - xa), 1, on ? AMBER : DIM);
      if (prevY !== null && prevY !== y) S.rect(xa, Math.min(prevY, y), 1, Math.abs(prevY - y) + 1, on ? AMBER2 : DIM);
      prevY = y;
    }
    // the counter
    if (on) { const px = x0 + 1 + Math.floor((ip[8] % 1) * (w - 2)); S.rect(px, y0 + 1, 1, h - 2, RED); }
  }
  const fam = EP_LABELS.EP_FAM[A] || '';
  const nm = EP_LABELS.EP_NAMES[A] ? EP_LABELS.EP_NAMES[A].b[B] + ' ' + EP_LABELS.EP_NAMES[A].c[C] : '';
  S.text(fam + ' · ' + nm, x0, H - 7, on ? AMBER : DIM);
  if (on && ip[7] > 0) S.text(Math.round(ip[7] / 100) / 10 + 'kHz', W - 2, H - 7, DIM, 1, 'right');
}

function halo(S, d, t, W, H, lvl) {
  const ip = d.ip || [];
  const on = ip[0] > 0.5;
  // the halo: a ring that breathes with the chord's level, its notes as lights around it
  const cx = Math.floor(W * 0.2), cy = Math.floor(H / 2), R = Math.min(cx - 3, cy - 3);
  for (let a = 0; a < 64; a++) {
    const th = a / 64 * Math.PI * 2 + t * 0.3, r = R + Math.sin(a * 0.7 + t * 2) * lvl * 2;
    S.dot(cx + Math.cos(th) * r, cy + Math.sin(th) * r * 0.85, a % 2 ? DIM : (on ? AMBER : DIM));
  }
  // the chord's notes on a pitch axis (four octaves from C2), each slot a column, its gain its height
  const x0 = Math.floor(W * 0.4), w = W - x0 - 3, y0 = 4, h = H - 12;
  for (let o = 0; o <= 4; o++) S.rect(x0 + Math.floor(o * w / 4), y0, 1, h, DIMMER);
  if (on) for (let s = 0; s < 18; s++) {
    const p = ip[12 + 3 * s], g = ip[13 + 3 * s];
    if (p < -900 || !(g > 0.005)) continue;
    const x = x0 + Math.round((p + 12) / 48 * w), hh = Math.max(1, Math.round(Math.min(1, g * 2.2) * h));
    S.rect(x, y0 + h - hh, 2, hh, AMBER);
    S.dot(x, y0 + h - hh - 1 - Math.round((Math.sin(t * 3 + s) + 1)), AMBER2);
    // the note on the ring
    const pc = ((Math.round(p) % 12) + 12) % 12, th = pc / 12 * Math.PI * 2 - Math.PI / 2;
    S.rect(cx + Math.cos(th) * (R - 3) - 1, cy + Math.sin(th) * (R - 3) * 0.85 - 1, 2, 2, AMBER2);
  }
  const names = ['5TH', 'SUS2', 'SUS4', 'TRI', 'ADD9', '7TH', '9TH', '11TH', '6/9', 'QRTL', '5THS', 'CLST'];
  S.text(on ? 'CHORD ' + (ip[1] | 0) + ' NOTES' : 'WAITING', x0, H - 7, on ? AMBER : DIM);
}

function choir(S, d, t, W, H, lvl) {
  const ip = d.ip || [];
  const on = ip[0] > 2.5 && ip[1] > 0.5;
  const vowel = ip[5] || 0, env = ip[4] || 0;
  // the mouth: closed on MM, round on OO, wide open on AH, spread on EE; a vibrato's tremble
  const cx = Math.floor(W * 0.18), cy = Math.floor(H / 2);
  const open = [0.05, 0.45, 0.65, 1, 0.7, 0.4][Math.round(vowel)] * (0.3 + 0.7 * env);
  const wide = [0.6, 0.45, 0.6, 0.8, 0.95, 1.1][Math.round(vowel)];
  const rw = Math.max(3, Math.round((H * 0.36) * wide)), rh = Math.max(1, Math.round(H * 0.3 * open + Math.sin(t * 34) * env * 0.8));
  for (let a = 0; a < 48; a++) {
    const th = a / 48 * Math.PI * 2;
    S.dot(cx + Math.cos(th) * rw, cy + Math.sin(th) * rh, on ? AMBER : DIM);
  }
  if (on && rh > 2) S.dither(cx - rw + 2, cy - rh + 2, rw * 2 - 3, rh * 2 - 3, DIM, Math.floor(t * 12) & 1);
  // the formants on a log axis (200 Hz .. 5 kHz)
  const x0 = Math.floor(W * 0.38), w = W - x0 - 3, y0 = 4, h = H - 12;
  S.rect(x0, y0 + h, w, 1, DIMMER);
  for (let f = 0; f < 5; f++) {
    const hz = ip[6 + f] || [700, 1200, 2600, 3300, 4100][f];
    const x = x0 + Math.round(Math.log(hz / 200) / Math.log(25) * w);
    const hh = Math.round((on ? (1 - f * 0.15) * (0.3 + 0.7 * env) : 0.15) * h);
    for (let j = -2; j <= 2; j++) { const hj = Math.round(hh * (1 - Math.abs(j) * 0.3)); S.rect(x + j, y0 + h - hj, 1, hj, on ? (j ? DIM : AMBER) : DIMMER); }
  }
  const singers = ip[13] || 1;
  S.text(on ? ['MM', 'OO', 'OH', 'AH', 'EH', 'EE'][Math.round(vowel)] + ' · ' + NOTE_NAMES[((Math.round(ip[2]) % 12) + 12) % 12] + Math.floor(ip[2] / 12 - 1) : 'SILENT', x0, H - 7, on ? AMBER : DIM);
  if (on) S.text(singers.toFixed(0) + '×', W - 2, H - 7, DIM, 1, 'right');
}

function taurus(S, d, t, W, H, lvl) {
  const info = d.info || [];
  const gate = info[4] > 0.5, note = info[5] | 0;
  // the pedalboard: thirteen pedals, C to C, the one held pressed down
  const n = 13, x0 = 3, w = Math.floor((W - 6) * 0.62), pw = Math.floor(w / 8);
  const whites = [0, 2, 4, 5, 7, 9, 11, 12], blacks = [1, 3, 6, 8, 10];
  const pc = gate ? (note % 12) : -1;
  whites.forEach((p, i) => {
    const down = (p === pc) || (p === 12 && pc === 0 && false);
    const x = x0 + i * pw, y = down ? 6 : 4;
    S.rect(x, y, pw - 1, H - 10, down ? AMBER : DIMMER); S.frame(x, y, pw - 1, H - 10, down ? AMBER2 : DIM);
  });
  const bpos = { 1: 0.65, 3: 1.65, 6: 3.65, 8: 4.65, 10: 5.65 };
  blacks.forEach(p => {
    const down = p === pc, x = x0 + Math.round(bpos[p] * pw), y = down ? 5 : 3;
    S.rect(x, y, Math.max(2, pw - 3), Math.floor(H * 0.45), down ? RED : '#000'); S.frame(x, y, Math.max(2, pw - 3), Math.floor(H * 0.45), down ? RED : DIM);
  });
  // the ladder's swirl: four poles turning, faster as it sings
  const sx = x0 + w + 6, sw = W - sx - 3, cy = Math.floor(H / 2) - 2;
  for (let k = 0; k < 4; k++) for (let i = 0; i < sw; i++) {
    const y = cy + Math.sin(i * 0.25 + t * (3 + k) + k) * (2 + lvl * 6) * (1 - k * 0.2);
    if ((i + k) % 2 === 0) S.dot(sx + i, y, k === 0 ? (gate ? AMBER : DIM) : DIM);
  }
  S.text(gate ? NOTE_NAMES[note % 12] + (Math.floor(note / 12) - 1) : 'PEDALS UP', sx, H - 7, gate ? AMBER : DIM);
}

function mutant(S, d, t, W, H, lvl) {
  const tr = d.track || {}, k = tr.kp || [];
  const chaos = k[2] || 0, index = k[1] || 0, fold = k[3] || 0;
  const active = d.info && d.info[4] > 0;
  // its orbit: a figure of the ratios, torn apart as the loop turns chaotic
  const cx = Math.floor(W * 0.3), cy = Math.floor(H / 2), R = Math.min(cx - 3, cy - 2);
  const ra = 1 + Math.floor((k[0] || 0) * 5), rb = 2 + Math.floor((k[0] || 0) * 7) % 5;
  let px = null, py = null;
  for (let i = 0; i < 160; i++) {
    const u = i / 160 * Math.PI * 2;
    const j = chaos * (Math.sin(i * 12.9898 + t * 7) * 43758.5453 % 1) * (active ? 1 : 0.2);
    const x = cx + Math.sin(ra * u + t * (0.5 + index)) * R * (0.6 + 0.4 * lvl) + j * 4;
    const y = cy + Math.sin(rb * u + Math.sin(u * 3) * fold * 2) * R * 0.9;
    if (px !== null) S.line(px, py, x, y, i % 3 ? DIM : (active ? AMBER : DIM));
    px = x; py = y;
  }
  // the voices: four cells
  const x0 = Math.floor(W * 0.62);
  for (let v = 0; v < 4; v++) { const on = d.info && v < d.info[4]; S.rect(x0 + v * 6, 4, 5, 5, on ? AMBER : DIMMER); }
  S.text('CHAOS ' + Math.round(chaos * 100), x0, 13, chaos > 0.6 ? RED : AMBER);
  S.text('FOLD ' + Math.round(fold * 100), x0, 21, DIM);
  if (active) S.text('MUTATING', x0, H - 7, Math.floor(t * 6) % 2 ? AMBER : RED);
}

function replik(S, d, t, W, H, lvl) {
  const info = d.info || [];
  const n = info[4] | 0, pos = info[5] || 0;
  // a cassette: its two reels turning while it plays
  const cw = Math.min(40, Math.floor(W * 0.32)), cx = 2, cy = 4, ch = H - 10;
  S.frame(cx, cy, cw, ch, n ? AMBER : DIM);
  S.rect(cx + 4, cy + 3, cw - 8, Math.floor(ch * 0.5), DIMMER);
  for (const rx of [cx + Math.floor(cw * 0.3), cx + Math.floor(cw * 0.7)]) {
    const ry = cy + Math.floor(ch * 0.35), r = Math.max(3, Math.floor(ch * 0.2));
    for (let a = 0; a < 6; a++) { const th = a / 6 * Math.PI * 2 + (n ? t * 4 : 0); S.dot(rx + Math.cos(th) * r, ry + Math.sin(th) * r, n ? AMBER : DIM); }
    S.dot(rx, ry, AMBER2);
  }
  S.rect(cx + 6, cy + ch - 5, cw - 12, 2, DIM);
  // the waveform and where it reads
  const x0 = cx + cw + 4, w = W - x0 - 2, y0 = 4, h = H - 12, peaks = d.peaks;
  if (peaks && peaks.length) {
    for (let i = 0; i < w; i++) {
      const p = peaks[Math.floor(i / w * peaks.length)] || 0, hh = Math.max(1, Math.round(p * h));
      S.rect(x0 + i, y0 + Math.floor((h - hh) / 2), 1, hh, n && i / w < pos ? AMBER : DIM);
    }
    if (n) S.rect(x0 + Math.floor(pos * w), y0, 1, h, RED);
  } else S.text('NO SAMPLE', x0, y0 + 4, DIM);
  S.text(d.sampleName || '', x0, H - 7, n ? AMBER : DIM);
}

// the small tiles of the MACHINE page: each machine's idle animation
export function drawTile(S, mid, t, on, lvl = 0) {
  S.clear();
  const W = S.W, H = S.H, col = on ? AMBER : DIM;
  const cx = W / 2, cy = H / 2 - 3;
  switch (mid) {
    case 'EPROM': {
      S.frame(cx - 8, cy - 7, 16, 14, col);
      for (let y = cy - 5; y < cy + 6; y += 3) { S.rect(cx - 11, y, 3, 1, DIM); S.rect(cx + 8, y, 3, 1, DIM); }
      for (let i = 0; i < 10; i++) { const v = Math.floor(((Math.sin(i * 1.7 + t * 2) + 1) * 2)); S.rect(cx - 5 + i, cy + 3 - v, 1, 1, col); }
      break;
    }
    case 'HALO': {
      for (let a = 0; a < 40; a++) { const th = a / 40 * Math.PI * 2 + t * 0.6, r = 8 + Math.sin(a + t * 3) * (0.5 + lvl * 2); S.dot(cx + Math.cos(th) * r, cy + Math.sin(th) * r * 0.8, a % 3 ? DIM : col); }
      for (let i = 0; i < 3; i++) S.rect(cx - 3 + i * 3, cy + 2 - Math.round((Math.sin(t * 2 + i) + 1) * 2) - i, 2, 2, AMBER2);
      break;
    }
    case 'CHOIR': {
      const o = (Math.sin(t * 2.2) + 1) * 0.5;
      for (let a = 0; a < 36; a++) { const th = a / 36 * Math.PI * 2; S.dot(cx + Math.cos(th) * 8, cy + Math.sin(th) * (1 + o * 5), col); }
      for (let i = 0; i < 3; i++) { const y = cy - 9 - ((t * 6 + i * 4) % 12); S.dot(cx + 10 + i * 2, y, DIM); }
      break;
    }
    case 'TAURUS': {
      const press = Math.floor(t * 2) % 8;
      for (let i = 0; i < 8; i++) { const down = i === press; S.rect(cx - 12 + i * 3, cy - 5 + (down ? 2 : 0), 2, 11, down ? AMBER : DIM); }
      break;
    }
    case 'MUTANT': {
      let px = null, py = null;
      for (let i = 0; i < 60; i++) { const u = i / 60 * Math.PI * 2; const x = cx + Math.sin(3 * u + t) * 10, y = cy + Math.sin(2 * u + Math.sin(t * 1.3) * 2) * 7; if (px !== null) S.line(px, py, x, y, i % 2 ? DIM : col); px = x; py = y; }
      break;
    }
    case 'REPLIK8': {
      S.frame(cx - 12, cy - 7, 24, 14, col);
      for (const rx of [cx - 5, cx + 5]) for (let a = 0; a < 5; a++) { const th = a / 5 * Math.PI * 2 + t * 3; S.dot(rx + Math.cos(th) * 3, cy - 1 + Math.sin(th) * 3, col); }
      S.rect(cx - 7, cy + 4, 14, 1, DIM);
      break;
    }
  }
}

// a version's ring for the timeline: eight segments, a track each, in the colour of who touched it last, as thick as
// its notes are many
export function drawRing(c, sum, cur, t = 0) {
  const g = c.getContext('2d'), dpr = Math.min(3, window.devicePixelRatio || 1), s = c.width = c.height = Math.round(64 * dpr);
  g.clearRect(0, 0, s, s);
  const cx = s / 2, cy = s / 2, R = s * 0.42;
  const tracks = (sum && sum.tracks) || [];
  for (let i = 0; i < 8; i++) {
    const tr = tracks[i] || {}, a0 = -Math.PI / 2 + i * Math.PI / 4 + 0.06, a1 = a0 + Math.PI / 4 - 0.12;
    const n = tr.n || 0, w = n ? Math.min(s * 0.16, s * (0.05 + 0.012 * n)) : s * 0.02;
    g.beginPath(); g.arc(cx, cy, R - w / 2, a0, a1); g.lineWidth = w;
    g.strokeStyle = tr.mute ? '#333' : (n ? (tr.c || AMBER) : '#2a2a2a'); g.lineCap = 'butt'; g.stroke();
  }
  g.fillStyle = cur ? AMBER : '#555'; g.font = '700 ' + Math.round(11 * dpr) + 'px Silk, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(sum ? String(sum.bpm) : '', cx, cy);
}

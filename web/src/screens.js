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
    case 'SY·RAW': return syraw(S, d, t, W, H, lvl);
    case 'HEX·BD': case 'HEX·SD': case 'HEX·TM': return hex(S, d, t, W, H, lvl, mid);
    case 'JUNO': return juno(S, d, t, W, H, lvl);
    case '909': return v909(S, d, t, W, H, lvl);
    case 'WEST': return west(S, d, t, W, H, lvl);
    case '808': return v909(S, d, t, W, H, lvl, V8N);
    case 'SDS·8': return sds8(S, d, t, W, H, lvl);
    case 'GLASS': return glass(S, d, t, W, H, lvl);
  }
}
// (0.15.0) GLASS: the quartet's strings (violin, viola, cello; the piano's or the organ's) shaking as they sound, the
// figure's sixteen places and the one playing, its name
const GLF = ['HOLD', 'BROKEN', '3:2', 'ADDITIVE', 'OSCILLATE', 'CYCLE', 'ALBERTI'];
function glass(S, d, t, W, H, lvl) {
  const info = d.info || [], kp = (d.track && d.track.kp) || [];
  const ins = Math.min(3, Math.floor((kp[0] || 0) * 4)), fig = Math.min(6, Math.floor((kp[16] || 0) * 7));
  const names = ins >= 2 ? ['VN', 'VA', 'VC', ins === 2 ? 'PNO' : 'ORG'] : ['VN', 'VA', 'VC', '·'];
  const top = 9, bot = H - 10, sw = Math.min(14, Math.floor((W * 0.5) / 4));
  for (let i = 0; i < 4; i++) {
    const x = 6 + i * sw + Math.floor(sw / 2), e = Math.min(1, (info[4 + i] || 0) * 3);
    const col = e > 0.05 ? (e > 0.5 ? AMBER2 : AMBER) : DIM;
    let py = top;
    for (let y = top; y <= bot; y += 2) {
      const a = e * 3 * Math.sin(Math.PI * (y - top) / (bot - top)) * Math.sin(t * (40 - i * 6) + y * 0.15);
      S.line(x + Math.round(a), py, x + Math.round(a), y, col); py = y;
    }
    S.text(names[i], x, bot + 1, e > 0.05 ? AMBER : DIM, 1, 'center');
  }
  // the figure: its sixteen places, the one playing; its name and the instrument
  const fx = 8 + 4 * sw, cw = Math.max(3, Math.floor((W - fx - 8) / 16)), ph = Math.floor((info[8] || 0) * 16 + 0.01), on = (info[10] || 0) > 0;
  for (let i = 0; i < 16; i++) S.rect(fx + i * cw, bot - 2, cw - 1, 4, on && i === ph ? RED : i % 4 === 0 ? '#3a2700' : '#1c1c1c');
  S.text(GLF[fig], fx, top + 4, on ? AMBER2 : AMBER, 1, 'left');
}
// (0.12.0) 808·OVR: its eleven channels, as the 909's screen; SDS·8: the hexagonal pads (kick, snare, three toms, perc)
// lit by their voices, the gated room's gate
const V8N = ['BD', 'SD', 'LT', 'MT', 'HT', 'RS', 'CP', 'CH', 'OH', 'CY', 'CB'];
const SDN = ['BD', 'SD', 'T1', 'T2', 'T3', 'PC'];
function sds8(S, d, t, W, H, lvl) {
  const info = d.info || [];
  const r = Math.max(5, Math.floor((H - 12) / 4.2)), y1 = 9 + r, y2 = H - 3 - r;
  const pos = [[r + 4, y2 + 1], [r * 3 + 8, y1], [r * 5 + 12, y2 + 1], [r * 7 + 16, y1], [r * 9 + 20, y2 + 1], [r * 11 + 24, y1]];
  for (let i = 0; i < 6; i++) {
    const [x, y] = pos[i], e = Math.min(1, (info[4 + i] || 0) * 2.2);
    if (x + r > W - 14) break;
    hexDraw(S, x, y, r, e > 0.05 ? AMBER2 : DIM, e > 0.05 ? (e > 0.5 ? AMBER : '#3a2700') : null);
    S.text(SDN[i], x, y - 2, e > 0.3 ? '#000' : DIM, 1, 'center');
  }
  // the room's gate: open, shut
  const g = info[10] || 0, gx = W - 9;
  S.frame(gx, 9, 6, H - 12, DIM);
  if (g > 0.02) S.rect(gx + 1, H - 4 - Math.round(g * (H - 14)), 4, Math.max(1, Math.round(g * (H - 14))), RED);
}

// (0.11.0) WEST: its wave folding over itself as hard as the folder drives it, the vactrol's light (gate 1 lit by the
// envelope), its five stages and the one playing, the pulser's hits
function west(S, d, t, W, H, lvl) {
  const info = d.info || [], kp = (d.track && d.track.kp) || [];
  const on = info[4] > 0.5, light = Math.min(1, info[5] || 0), env = info[6] || 0, step = info[7] | 0, flash = info[8] || 9, drive = info[10] || 1, md = info[11] || 0;
  const ww = Math.floor(W * 0.62), cy = Math.floor(H / 2) + 2, amp = (H / 2 - 5) * (0.35 + 0.65 * Math.min(1, env + 0.2));
  let py = null;
  for (let x = 0; x < ww; x++) {
    const ph = x / ww * Math.PI * 4 + t * 2, s0 = Math.sin(ph + md * Math.sin(ph * 2.3)), y = Math.sin(s0 * Math.max(1, drive) * 0.9);
    const yy = cy - y * amp * (on ? 1 : 0.4);
    if (py !== null) S.line(x + 2, py, x + 3, yy, on ? (light > 0.4 ? AMBER2 : AMBER) : DIM); py = yy;
  }
  // the vactrol: a cell lit by the envelope
  const vx = ww + 10, vy = 12;
  S.frame(vx - 4, vy - 4, 9, 9, DIM);
  if (light > 0.02) S.rect(vx - 2, vy - 2, 5, 5, light > 0.6 ? AMBER2 : light > 0.25 ? AMBER : DIM);
  // the five stages, the one playing
  for (let i = 0; i < 5; i++) { const v = (kp[5] || 0) * [0, 7, 3, 10, 5][i] / 10; S.rect(vx + 8 + i * 4, H - 6 - Math.round(v * 8), 3, Math.max(1, Math.round(v * 8)), i === step % 5 && on ? RED : DIM); }
  // the pulser: a flash at each hit
  if (flash < 0.06) S.rect(vx + 8, vy - 3, 18, 2, RED);
  S.text(on ? 'PING' : 'WEST', vx + 16, vy + 4, on ? AMBER : DIM, 1, 'center');
}

// (0.10.0) 909·OVR: its twelve voices as the original's row of keys, each lit as it sounds, and the supply's needle
const V9N = ['BD', 'SD', 'LT', 'MT', 'HT', 'RIM', 'CP', 'CH', 'OH', 'CY', 'RD', 'ZAP'];
function v909(S, d, t, W, H, lvl, names = V9N) {
  const info = d.info || [], kp = (d.track && d.track.kp) || [];
  const gw = Math.floor((W - 24) / 6), gh = Math.floor((H - 12) / 2);
  for (let i = 0; i < names.length; i++) {
    const c = i % 6, r = Math.floor(i / 6), x = 2 + c * gw, y = 9 + r * gh, e = Math.min(1, (info[4 + i] || 0) * 2.2);
    S.frame(x, y, gw - 2, gh - 2, e > 0.05 ? AMBER : DIM);
    if (e > 0.02) S.rect(x + 1, y + gh - 3 - Math.round(e * (gh - 4)), gw - 4, Math.max(1, Math.round(e * (gh - 4))), e > 0.6 ? RED : AMBER);
    S.text(names[i], x + (gw - 2) / 2, y + 2, e > 0.3 ? '#000' : DIM, 1, 'center');
  }
  // the supply: VOLTAGE's needle, the feedbacks under it
  const vx = W - 21, v = kp[40] ?? 0.45, cy = 19;
  for (let a = 0; a <= 16; a++) { const th = Math.PI * (1 + a / 16); S.dot(vx + 10 + Math.cos(th) * 8, cy + Math.sin(th) * 8, a / 16 <= v ? (a > 12 ? RED : AMBER) : DIMMER); }
  const th = Math.PI * (1 + v) + Math.sin(t * 40) * 0.03 * v * lvl * 4;
  S.line(vx + 10, cy, vx + 10 + Math.cos(th) * 7, cy + Math.sin(th) * 7, AMBER2);
  S.text((9 + v * 9).toFixed(0) + 'V', vx + 10, cy + 2, v > 0.75 ? RED : AMBER, 1, 'center');
  const fb = Math.max(kp[41] || 0, kp[42] || 0);
  if (fb > 0.05) for (let i = 0; i < 8; i++) S.dot(vx + 3 + i * 2, H - 6 - Math.round(Math.abs(Math.sin(t * 9 + i * 1.3)) * fb * 4), RED);
}

// (0.2.0) SY·RAW: its two oscillators on a scope (the second detuned, or reset by the first: SYNC), the swarm's shimmer,
// and the voice filter's curve opening with its envelope
const P_IP = { A: 3, B: 4, C: 5, D: 6, E: 7, F: 8, FREQ: 10, RES: 11, FENV: 12 };
function syraw(S, d, t, W, H, lvl) {
  const ip = (d.track && d.track.ip) || {}, info = d.info || [];
  const env = info[4] || 0, fenv = info[5] || 0, on = info[10] > 0.5 && env > 0.01;
  const wave = ip[P_IP.A] ?? 0.2, det = ip[P_IP.B] ?? 0.4, sync = ip[P_IP.C] ?? 0, swarm = ip[P_IP.D] ?? 0, pw = 0.5 - 0.45 * (ip[P_IP.F] ?? 0.3);
  const sw = Math.floor(W * 0.6), y0 = 4, h = H - 12, mid = y0 + h / 2, amp = (h / 2 - 1) * (on ? 0.35 + 0.65 * env : 0.3);
  S.frame(1, y0 - 2, sw, h + 4, DIMMER);
  const osc = (ph, w) => { ph -= Math.floor(ph); const saw = 2 * ph - 1, pul = ph < pw ? 1 : -1; return saw + (pul - saw) * w; };
  const r2 = 1 + det * det * 0.03 + (sync > 0.01 ? sync * 7 : 0), drift = t * det * 2;
  let p1 = null, p2 = null;
  for (let x = 0; x < sw - 2; x++) {
    const ph = x / (sw - 2) * 2.5 + (on ? t * 0.7 : 0);
    const a = osc(ph, wave);
    const ph2 = sync > 0.01 ? (ph - Math.floor(ph)) * r2 : ph * r2 + drift;
    const b = osc(ph2, wave);
    const y1 = mid - a * amp, y2 = mid - b * amp * 0.8;
    if (p1 !== null) { S.line(x + 1, p1, x + 2, y1, on ? AMBER : DIM); S.line(x + 1, p2, x + 2, y2, DIM); }
    p1 = y1; p2 = y2;
    if (swarm > 0.01 && (x + Math.floor(t * 30)) % 7 === 0) S.dot(x + 2, mid - osc(ph * 1.01 + t, 0) * amp * 1.05, on ? AMBER2 : DIMMER);
  }
  // the filter's curve: flat, its peak, its fall (its cutoff moves with the envelope)
  const fx = sw + 4, fw = W - fx - 2, fc = Math.min(1, Math.max(0, (ip[P_IP.FREQ] ?? 1) + ((ip[P_IP.FENV] ?? 0.5) - 0.5) * 2 * fenv)), res = ip[P_IP.RES] ?? 0.1;
  const cxp = fx + Math.round(fc * (fw - 1));
  let prev = null;
  for (let x = 0; x < fw; x++) {
    const u = (fx + x - cxp) / Math.max(1, fw * 0.25);
    let g = u < 0 ? 1 : Math.max(0, 1 - u * 1.6);
    g += res * 1.6 * Math.exp(-u * u * 18);
    const y = y0 + h - 1 - Math.min(h - 1, g * (h * 0.55));
    if (prev !== null) S.line(fx + x - 1, prev, fx + x, y, on ? AMBER : DIM);
    prev = y;
  }
  S.rect(cxp, y0, 1, h, on && fenv > 0.05 ? RED : DIMMER);
  S.text(sync > 0.01 ? 'SYNC' : det > 0.05 ? 'DETUNE' : 'RAW', fx, H - 7, on ? AMBER : DIM);
}

// the HEX kit: the hexagonal pad (struck: it lights and shakes), the pitch's bend falling, the click, tone and noise
function hexPts(cx, cy, r) { const P = []; for (let i = 0; i < 6; i++) { const a = (-90 + i * 60) * Math.PI / 180; P.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return P; }
function hexDraw(S, cx, cy, r, col, fill) {
  const P = hexPts(cx, cy, r);
  if (fill) for (let y = -r; y <= r; y++) { const w = Math.round((r - Math.abs(y) * 0.5) * 0.87); S.rect(cx - w, cy + y, 2 * w + 1, 1, fill); }
  for (let i = 0; i < 6; i++) { const a = P[i], b = P[(i + 1) % 6]; S.line(a[0], a[1], b[0], b[1], col); }
}
function hex(S, d, t, W, H, lvl, mid) {
  const ip = (d.track && d.track.ip) || {}, info = d.info || [];
  const env = info[4] || 0, click = info[7] || 0, bend = info[8] || 0, on = info[10] > 0.5 && env > 0.01;
  const bal = ip[P_IP.C] ?? 0.5;
  // the pad(s): one for the kick and the snare, three for the toms (the size played lit)
  const R = Math.floor(H / 2) - 3, shake = on ? Math.round((Math.sin(t * 90) * 1.2) * env) : 0;
  if (mid === 'HEX·TM') {
    const size = Math.min(2, Math.floor((ip[P_IP.F] ?? 0.5) * 3));
    let xr = 2;
    [[0.42, 0], [0.62, 1], [0.86, 2]].forEach(([k, i], j) => {
      const r = Math.max(3, Math.round(R * k)), x = xr + r + (i === size ? shake : 0);
      xr += 2 * r + 2;
      hexDraw(S, x, H / 2 + (2 - j) * 2 - 2, r, i === size && on ? AMBER2 : DIM, i === size && on ? (env > 0.5 ? AMBER : '#3a2700') : null);
    });
  } else {
    hexDraw(S, 4 + R + shake, H / 2 - 1, R, on ? AMBER2 : DIM, on ? (env > 0.6 ? AMBER : env > 0.2 ? '#6a4800' : '#2a1d00') : DIMMER);
    if (mid === 'HEX·SD') for (let i = 0; i < 18; i++) { const x = 4 + R + (Math.sin(i * 7.1 + t * 40) * R * 0.6), y = H / 2 - 1 + Math.cos(i * 3.3 + t * 33) * R * 0.5; if (on && env * bal > (i / 18) * 0.6) S.dot(x, y, '#000'); }
  }
  // the bend: the pitch falling (or rising) from the hit, drawn as it goes
  const x0 = Math.floor(W * 0.5), w = W - x0 - 3, y0 = 4, h = H - 14;
  S.frame(x0 - 1, y0 - 1, w + 2, h + 2, DIMMER);
  const dir = (ip[P_IP.B] ?? 0.5) - 0.5;
  let prev = null;
  for (let x = 0; x < w; x++) {
    const u = x / w, e = Math.exp(-u * 5);
    const y = y0 + h / 2 - dir * 2 * e * (h / 2 - 1);
    if (prev !== null) S.line(x0 + x - 1, prev, x0 + x, y, on && u < 1 - bend * 0.5 ? AMBER : DIM);
    prev = y;
  }
  // tone / noise, the click
  const bw = Math.round(w * (1 - bal)), nw = w - bw;
  S.rect(x0, H - 8, bw, 2, on ? AMBER : DIM);
  for (let x = 0; x < nw; x++) if (((x * 7 + Math.floor(t * 50)) % 3) === 0) S.dot(x0 + bw + x, H - 8 + (x & 1), on ? AMBER2 : DIM);
  if (click > 0.05) S.text('CLICK', x0 + w, y0, RED, 1, 'right');
}

// JUNO: its six voices (their envelopes, as sliders), the cutoff, the chorus's two taps swaying apart
function juno(S, d, t, W, H, lvl) {
  const info = d.info || [];
  const n = info[4] | 0, cut = info[12] || 0, cm = Math.min(3, Math.floor((info[14] || 0) * 4));
  const x0 = 3, bw = Math.max(3, Math.floor((W * 0.5 - 6) / 6) - 1), y0 = 4, h = H - 13;
  for (let v = 0; v < 6; v++) {
    const e = Math.min(1, info[5 + v] || 0), x = x0 + v * (bw + 2), hh = Math.round(e * (h - 2));
    S.frame(x, y0, bw, h, DIMMER);
    if (hh > 0) S.rect(x + 1, y0 + h - 1 - hh, bw - 2, hh, e > 0.6 ? AMBER2 : AMBER);
    S.text(String(v + 1), x + bw / 2, y0 + h + 2, e > 0.01 ? AMBER : DIM, 1, 'center');
  }
  // the cutoff: a slider's cap
  const cx = x0 + 6 * (bw + 2) + 3;
  S.rect(cx + 1, y0, 1, h, DIMMER);
  S.rect(cx - 1, y0 + h - 2 - Math.round(cut * (h - 3)), 5, 2, n ? RED : DIM);
  // the chorus: two lines, one delay's two taps, swaying opposite ways (I slow, II faster, I+II a quick shimmer)
  const sx = cx + 8, sw = W - sx - 2, mid = y0 + h / 2;
  const rate = cm === 1 ? 0.513 : cm === 2 ? 0.863 : 9.75, depth = cm === 3 ? 1.2 : 4;
  for (let x = 0; x < sw; x++) {
    const sway = cm ? Math.sin(t * rate * Math.PI * 2) * depth : 0;
    const y1 = mid - 4 + Math.sin(x * 0.35 + t * 3) * (1 + lvl * 3) + sway * (x / sw);
    const y2 = mid + 4 + Math.sin(x * 0.35 + t * 3 + 0.6) * (1 + lvl * 3) - sway * (x / sw);
    S.dot(sx + x, y1, n ? AMBER : DIM);
    if (cm) S.dot(sx + x, y2, n ? AMBER2 : DIM);
  }
  S.text(['CHORUS OFF', 'CHORUS I', 'CHORUS II', 'CHORUS I+II'][cm], sx, H - 7, cm ? AMBER : DIM);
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
  if (d.mode === 'SLICER') return slicer(S, d, t, W, H);
  if (d.mode === 'GRANULAR') return granular(S, d, t, W, H);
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
  if (d.syncText) S.text(d.syncText, W - 3, H - 7, Math.floor(t * 2) % 2 && n ? AMBER2 : AMBER, 1, 'right');
}

// (0.3.0) SLICER: the sample along the screen, its cuts numbered, the slice that plays lit
function slicer(S, d, t, W, H) {
  const info = d.info || [], pk = d.src, sl = d.slices || [];
  const x0 = 2, w = W - 4, y0 = 12, h = H - 20;
  if (!pk) { S.text('NO SAMPLE · + SAMPLE', x0 + 2, y0 + 4, DIM); return; }
  for (let q = 0; q < sl.length; q++) {
    const xa = x0 + Math.round(sl[q] * w), xb = x0 + (q + 1 < sl.length ? Math.round(sl[q + 1] * w) : w);
    const on = q === d.playPad;
    if (on) S.rect(xa, y0, Math.max(1, xb - xa), h, '#2a1d00');
    for (let x = xa; x < xb; x++) {
      const v = pk[Math.floor((x - x0) / w * pk.length)] || 0, hh = Math.max(1, Math.round(v * h));
      S.rect(x, y0 + Math.floor((h - hh) / 2), 1, hh, on ? AMBER2 : DIM);
    }
    S.rect(xa, y0 - 2, 1, h + 4, on ? RED : AMBER);
  }
  S.text(sl.length + ' SLICES', x0, H - 7, AMBER);
  if (d.playPad >= 0) S.text('SLICE ' + (d.playPad + 1), W - 3, H - 7, AMBER2, 1, 'right');
}

// GRANULAR: the sample dim, the window being read (a box that breathes), the spectrum it holds in eight bars
function granular(S, d, t, W, H) {
  const info = d.info || [], pk = d.src, k = (d.track && d.track.kp) || [];
  const n = info[4] | 0, pos = info[5] || (k[18] || 0);
  const x0 = 2, w = Math.floor(W * 0.62), y0 = 12, h = H - 20;
  if (pk) for (let x = 0; x < w; x++) {
    const v = pk[Math.floor(x / w * pk.length)] || 0, hh = Math.max(1, Math.round(v * h));
    S.rect(x0 + x, y0 + Math.floor((h - hh) / 2), 1, hh, DIMMER);
  }
  const win = [0.046, 0.093, 0.186, 0.372][Math.min(3, Math.floor((k[20] || 0) * 4))];
  const ww = Math.max(2, Math.round(w * Math.min(0.5, win / Math.max(0.2, d.dur || 4)))) + 2;
  const px = x0 + Math.round(pos * w);
  const br = n ? 0.5 + 0.5 * Math.sin(t * 6) : 0;
  S.frame(px - ww / 2, y0 - 2, ww, h + 4, n ? (br > 0.5 ? AMBER2 : AMBER) : DIM);
  S.rect(px, y0, 1, h, n ? RED : DIM);
  // the spectrum: eight bars
  const bx = x0 + w + 6, bw = Math.max(2, Math.floor((W - bx - 3) / 8) - 1);
  for (let q = 0; q < 8; q++) {
    const v = Math.min(1, (info[8 + q] || 0) * 0.9), hh = Math.round(v * h);
    S.rect(bx + q * (bw + 1), y0 + h - hh, bw, Math.max(1, hh), n ? (q % 2 ? AMBER2 : AMBER) : DIMMER);
  }
  const spd = k[19] || 0;
  S.text(spd < 0.01 ? 'FREEZE' : 'STRETCH', x0, H - 7, n ? AMBER : DIM);
  S.text(n ? n + (n > 1 ? ' VOICES' : ' VOICE') : 'GRANULAR', W - 3, H - 7, n ? AMBER2 : DIM, 1, 'right');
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
    case 'SY·RAW': {
      for (let x = -12; x < 12; x++) {
        const ph = (x + 12) / 12 + t * 0.4, a = 2 * (ph - Math.floor(ph)) - 1, ph2 = ph * 1.04 + t * 0.2, b = 2 * (ph2 - Math.floor(ph2)) - 1;
        S.dot(cx + x, cy - a * 5, col); if (x & 1) S.dot(cx + x, cy - b * 5, DIM);
      }
      break;
    }
    case 'HEX·BD': case 'HEX·SD': case 'HEX·TM': {
      const k = mid === 'HEX·TM' ? 3 : 1, beat = (t * 2) % 1, hit = beat < 0.15;
      for (let j = 0; j < k; j++) {
        const r = k === 1 ? 8 : 3 + j * 2, x = k === 1 ? cx : cx - 9 + j * 8, P = hexPts(x, cy, r);
        for (let i = 0; i < 6; i++) S.line(P[i][0], P[i][1], P[(i + 1) % 6][0], P[(i + 1) % 6][1], hit && (k === 1 || j === Math.floor(t * 2) % 3) ? AMBER2 : col);
      }
      if (mid === 'HEX·SD' && hit) for (let i = 0; i < 10; i++) S.dot(cx + Math.sin(i * 5.3 + t * 30) * 5, cy + Math.cos(i * 2.1 + t * 20) * 4, AMBER2);
      break;
    }
    case 'JUNO': {
      for (let i = 0; i < 6; i++) { const v = (Math.sin(t * 1.5 + i * 0.9) + 1) * 0.5; S.rect(cx - 12 + i * 4, cy - 6, 1, 12, DIM); S.rect(cx - 13 + i * 4, cy + 5 - Math.round(v * 10), 3, 2, i % 2 ? AMBER2 : col); }
      break;
    }
    case '808': {
      const beat = (t * 2) % 1, r = 4 + Math.round((1 - Math.min(1, beat * 3)) * 4);
      for (let a = 0; a < 24; a++) { const th = a / 24 * Math.PI * 2; S.dot(cx - 6 + Math.cos(th) * r, cy + Math.sin(th) * r * 0.8, a % 2 ? DIM : col); }
      for (let i = 0; i < 4; i++) S.rect(cx + 5 + i * 3, cy - 3 + (Math.floor(t * 4) % 4 === i ? -2 : 0), 2, 6, Math.floor(t * 4) % 4 === i ? AMBER2 : DIM);
      break;
    }
    case 'GLASS': {
      // three strings and a bow crossing them, back and forth
      for (let i = 0; i < 3; i++) S.line(cx - 6 + i * 6, cy - 8, cx - 6 + i * 6, cy + 8, col);
      const bx = Math.round(Math.sin(t * 2) * 9);
      S.line(cx - 12 + bx, cy + 3, cx + 12 + bx, cy - 3, AMBER2);
      break;
    }
    case 'SDS·8': {
      const hit = Math.floor(t * 3) % 3;
      for (let j = 0; j < 3; j++) { const P = hexPts(cx - 9 + j * 9, cy + (j % 2 ? -3 : 3), 4); for (let i = 0; i < 6; i++) S.line(P[i][0], P[i][1], P[(i + 1) % 6][0], P[(i + 1) % 6][1], j === hit ? AMBER2 : col); }
      break;
    }
    case 'WEST': {
      let px = null, py = null;
      for (let i = 0; i < 26; i++) { const ph = i / 26 * Math.PI * 4 + t * 2, y = Math.sin(Math.sin(ph) * (2 + Math.sin(t) * 1.5)); const x = cx - 13 + i, yy = cy - y * 6; if (px !== null) S.line(px, py, x, yy, i % 2 ? DIM : col); px = x; py = yy; }
      break;
    }
    case '909': {
      const beat = Math.floor(t * 4) % 8;
      for (let i = 0; i < 8; i++) { const on = i === beat; S.rect(cx - 12 + i * 3, cy + 2, 2, 3, on ? (i % 4 === 0 ? RED : AMBER2) : DIM); }
      for (let a = 0; a < 9; a++) { const th = Math.PI * (1 + a / 8); S.dot(cx + Math.cos(th) * 7, cy - 1 + Math.sin(th) * 7, col); }
      const th = Math.PI * (1.55 + 0.35 * Math.sin(t * 3)); S.line(cx, cy - 1, cx + Math.cos(th) * 6, cy - 1 + Math.sin(th) * 6, AMBER2);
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

// (0.2.0) ALGO's ring: the rhythm's steps round a circle (its pulses lit, the accents brighter, the repeats as dots
// toward the middle), the arm that sweeps it as it plays, a ripple from each pulse it plays and, inside, the pool of
// notes with the one just played. pl: algo.js plan; pos16: where the transport is (16ths, -1 stopped)
export function drawAlgo(S, pl, pos16, t, fx, eventsAt, phraseName, divName) {
  S.clear();
  const { d, hits, acc, L } = pl;
  const W = S.W, H = S.H, cx = Math.floor(W / 2), cy = Math.floor(H / 2), R = Math.max(8, Math.min(cx - 2, cy - 3));
  const N = d.N, playing = pos16 >= 0;
  const kpos = playing ? pos16 / d.div : -1, ki = Math.floor(kpos), cur = playing ? ((ki % N) + N) % N : -1;
  // a pulse just reached: its ripple, its note
  if (playing && ki !== fx.last) {
    fx.last = ki;
    if (hits[cur] || d.rnd > 0) {
      const ev = eventsAt(ki, ki * d.div);
      if (ev.length) { fx.at = t; fx.i = cur; fx.deg = ev[0].deg - d.pitch; fx.n = ev.length; }
    }
  }
  if (!playing) fx.last = -1;
  const age = t - fx.at, rip = playing && age < 0.45 ? age / 0.45 : -1;
  // the ripple (Elektron's flash): a ring growing out of the middle, dithered as it fades
  if (rip >= 0) {
    const rr = R * (0.25 + 0.85 * rip), nn = Math.round(rr * 5);
    for (let q = 0; q < nn; q++) { if (rip > 0.5 && (q & 1)) continue; const a = q / nn * Math.PI * 2; S.dot(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, rip < 0.3 ? AMBER2 : DIM); }
  }
  // the arm
  if (playing) {
    const a = -Math.PI / 2 + Math.PI * 2 * ((((kpos % N) + N) % N) / N);
    S.line(cx, cy, cx + Math.cos(a) * (R - 4), cy + Math.sin(a) * (R - 4), DIM);
  }
  // the steps
  for (let i = 0; i < N; i++) {
    const a = -Math.PI / 2 + Math.PI * 2 * i / N, x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
    const here = i === cur, lit = here && rip >= 0 && fx.i === i && age < 0.15;
    if (hits[i]) {
      const s = acc[i] && d.acc > 0 ? 4 : 3;
      S.rect(x - s / 2, y - s / 2, s + 1, s + 1, lit ? WHITE : here ? AMBER2 : acc[i] && d.acc > 0 ? AMBER2 : AMBER);
      for (let q = 1; q <= Math.min(4, d.rep); q++) S.dot(cx + Math.cos(a) * (R - 3 - q * 2), cy + Math.sin(a) * (R - 3 - q * 2), here ? AMBER : DIM);
    } else S.dot(x, y, here ? AMBER : DIM);
  }
  // the pool, inside: a dot a note, the one just played lit
  const m = L.length, ri = R * 0.42;
  for (let q = 0; q < m; q++) {
    const a = Math.PI * 0.75 + (m > 1 ? q / (m - 1) : 0.5) * Math.PI * 1.5;
    const on = rip >= 0 && L[q] === fx.deg;
    S.rect(cx + Math.cos(a) * ri - (on ? 1 : 0), cy + Math.sin(a) * ri - (on ? 1 : 0), on ? 3 : 1, on ? 3 : 1, on ? AMBER2 : DIM);
  }
  S.text(d.P + '/' + N, cx, cy - 3, AMBER, 1, 'center');
  // the sides: what the rules are
  const lx = 3, rx = W - 3;
  S.text('ALGO', lx, 2, AMBER);
  S.text(divName, lx, 10, DIM);
  if (d.rep) S.text('×' + d.rep, lx, 18, DIM);
  if (d.rnd > 0) S.text('RND ' + Math.round(d.rnd * 100), lx, H - 15, playing && Math.floor(t * 4) % 2 ? AMBER : DIM);
  S.text(d.cyc ? 'CYC ' + (playing ? (Math.floor(Math.max(0, ki) / N) % d.cyc) + 1 : 1) + '/' + d.cyc : 'CYC ∞', lx, H - 7, DIM);
  S.text(phraseName, rx, 2, AMBER, 1, 'right');
  S.text(d.voicing > 1 ? d.voicing + ' NOTES' : 'MONO', rx, 10, DIM, 1, 'right');
  S.text(m + ' IN POOL', rx, 18, DIM, 1, 'right');
}

// ------------------------------------------------------------------------------------------------- (0.7.0) FX
// the track's chain as four boxes, WARP → BITS → GLITCH → DIRT, each lit as it plays a part and drawing what it does:
// WARP its two inputs crossed, BITS a cycle through its bits (its rail sagging), GLITCH its repeats, DIRT its curve
// d: { fx: [WARP mix, BITS mix, GLITCH repeat (0 none), stutters, battery rail, DIRT sag, DIRT mix, level out],
//      track (its fx settings), page (the one open), lvl }
const FXN = ['WARP', 'BITS', 'GLITCH', 'DIRT'];
const WSRC = ['OFF', 'SINE', 'TRI', 'SAW', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'];
const DMOD = ['OFF', 'TRANS', 'GERM', 'DIODE', 'TRIODE', 'FOLDER', 'RECT', 'XOVER', 'BLOWN'];
const tanhA = x => x > 3 ? 1 : x < -3 ? -1 : x * (27 + x * x) / (27 + 9 * x * x);
function dirtCurveJs(m, s, dead) {
  switch (m) {
    case 1: return s >= 0 ? tanhA(s) : (Math.exp(1.6 * Math.max(s, -12)) - 1) * 0.625;
    case 2: { const a = Math.abs(s) - dead; if (a <= 0) return 0; const u = s > 0 ? a : -a; return u >= 0 ? 1 - Math.exp(-u) : (Math.exp(1.3 * Math.max(u, -12)) - 1) * 0.77; }
    case 3: return s / Math.sqrt(Math.sqrt(1 + s ** 4));
    case 4: return s >= 0 ? tanhA(s) : tanhA(0.6 * s) * 1.6667;
    case 5: return Math.sin(s);
    case 6: return 0.35 * tanhA(s) + Math.abs(tanhA(1.5 * s)) - 0.4;
    case 7: { const y = s - Math.max(-dead, Math.min(dead, s)); return tanhA(1.2 * y); }
    case 8: return Math.max(-0.7, Math.min(0.9, tanhA(1.5 * s)));
    default: return s;
  }
}
export function drawFx(S, d, t) {
  const W = S.W, H = S.H, f = (d.track && d.track.fx) || [], info = d.fx || [];
  const idx = (v, n) => Math.max(0, Math.min(n - 1, Math.floor((v || 0) * n)));
  const on = [info[0] > 0.01, info[1] > 0.01, (f[16] || 0) >= 0.005, info[6] > 0.01];
  const bw = Math.floor((W - 3 * 4 - 4) / 4), y0 = 8, bh = H - y0 - 9;
  for (let u = 0; u < 4; u++) {
    const x0 = 2 + u * (bw + 4), sel = u === d.page, col = on[u] ? AMBER : DIM;
    S.frame(x0, y0, bw, bh, sel ? (on[u] ? AMBER2 : AMBER) : (on[u] ? AMBER : DIMMER));
    if (u < 3) for (let k = 0; k < 3; k++) S.dot(x0 + bw + 1 + k, y0 + bh / 2 + (k === 1 ? 0 : 0), on[u] && on[u + 1] ? AMBER : DIM);
    const cx = x0 + 2, cw = bw - 4, cy = y0 + 1 + Math.floor((bh - 8) / 2), ch = Math.max(2, Math.floor((bh - 8) / 2) - 1);
    if (u === 0) {        // WARP: the carrier, the modulator, what they make
      const src = idx(f[0], 12), a = (f[1] || 0) * 5;
      for (let i = 0; i < cw; i++) {
        const p = i / cw * 4 * Math.PI + t * 3, c = Math.sin(p), m = Math.sin(p * (src >= 1 && src <= 3 ? 1.5 : 2.3) + t);
        const ring = c * m, fold = Math.sin(3 * (c + m)), y = a < 1.5 ? c + (fold - c) * Math.min(1, a) : ring;
        S.dot(cx + i, cy - c * ch * 0.4 - ch * 0.5, DIMMER);
        S.dot(cx + i, cy + y * ch * 0.8 * (on[0] ? 1 : 0.3), col);
      }
      S.text(WSRC[src], x0 + bw / 2, y0 + bh - 7, col, 1, 'center');
    } else if (u === 1) { // BITS: a cycle through them, the rail
      const bits = (f[9] || 0) < 0.005 ? 0 : Math.pow(2, 11 - 11 * f[9]), ci = idx(f[8], 11), hold = ci ? Math.max(1, Math.round(cw / ([48, 32, 24, 16, 12, 8, 6, 4, 3, 2][ci - 1] / 2))) : 1;
      const rail = info[4] || 1;
      let hv = 0;
      for (let i = 0; i < cw; i++) {
        if (i % hold === 0) hv = Math.sin(i / cw * 2 * Math.PI + t);
        let v = bits ? Math.round(hv * bits) / bits : hv;
        v = Math.max(-rail, Math.min(rail, v));
        S.dot(cx + i, cy - v * ch, col);
      }
      if ((f[12] || 0) >= 0.005) { S.rect(cx, cy - rail * ch - 1, cw, 1, RED); S.rect(cx, cy + rail * ch + 1, cw, 1, RED); }
      S.text(bits ? (12 - 11 * f[9]).toFixed(0) + 'BIT' : ci ? 'CLOCK' : 'BITS', x0 + bw / 2, y0 + bh - 7, col, 1, 'center');
    } else if (u === 2) { // GLITCH: its repeats as they come
      const rep = info[2] | 0, n = 8, sw = Math.max(2, Math.floor(cw / n) - 1);
      for (let i = 0; i < n; i++) {
        const lit = rep > 0 && i < rep, hgt = Math.max(2, Math.round(ch * 1.6 * (rep > 0 ? Math.pow(0.85, i) : 0.3)));
        S.rect(cx + i * (sw + 1), cy + ch - hgt, sw, hgt, lit ? (i === rep - 1 ? AMBER2 : AMBER) : (on[2] ? DIM : DIMMER));
      }
      S.text(on[2] ? Math.round((f[16] || 0) * 100) + '%' : 'OFF', x0 + bw / 2, y0 + bh - 7, col, 1, 'center');
    } else {              // DIRT: its curve at its drive, the sag as a dot
      const m = idx(f[24], 9) || 1, g = Math.pow(10, (f[25] || 0) * 48 / 20) * (m === 5 ? 0.6 : 1), b = ((f[26] || 0.5) - 0.5) * 2;
      const dead = (m === 2 ? 0.6 : m === 7 ? 0.35 : 0) * Math.abs(b) + (m === 7 ? 0.03 : 0), off = b * 0.9, base = dirtCurveJs(m, off, dead);
      S.line(cx, cy, cx + cw - 1, cy, DIMMER);
      let py = null;
      for (let i = 0; i < cw; i++) {
        const xin = (i / (cw - 1) * 2 - 1) * 0.5, y = dirtCurveJs(m, xin * g + off, dead) - base;
        const yy = cy - Math.max(-1.2, Math.min(1.2, y)) * ch * 0.8;
        if (py !== null) S.line(cx + i - 1, py, cx + i, yy, col); py = yy;
      }
      if (info[5] > 0.02) S.rect(cx + cw - 3, cy + ch - Math.min(ch * 2, info[5] * ch * 2), 2, Math.min(ch * 2, info[5] * ch * 2), RED);
      S.text(DMOD[idx(f[24], 9)], x0 + bw / 2, y0 + bh - 7, col, 1, 'center');
    }
  }
  // the names under the boxes, the open one lit
  for (let u = 0; u < 4; u++) S.text(FXN[u], 2 + u * (bw + 4) + bw / 2, H - 8, u === d.page ? AMBER : DIM, 1, 'center');
}

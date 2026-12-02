// Renders KOLLEKTIV's factory kits for REPLIK8's KIT mode with IMPAKT itself (its web build, impakt-lite.wasm, and its
// factory presets): sixteen one-shots a kit, trimmed, 16-bit mono WAVs in web/kits/<kit>/.
//   node tools/make_kits.mjs /path/to/IMPAKT
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const IMP = process.argv[2] || '/home/claude/distortedimages-code/impakt';
const PR = require(path.join(IMP, 'web/src/presets.js'));
const VOL = new Function(fs.readFileSync(path.join(IMP, 'web/src/preset_levels.js'), 'utf8') + '; return IMPAKT_PRESET_VOL;')();
const P = PR.P, SR = 44100;
const mid = (i, n) => (i + 0.5) / n;
const D = {
  'BD·VA': [.5, .45, .15, .55, .35, .45, .3, .05], 'BD·FM': [.5, .42, mid(3, 24), .45, .3, .15, .4, .1],
  'SD·VA': [.5, .35, .4, .55, .35, .6, .4, .2], 'SD·FM': [.5, .35, mid(6, 24), .45, .3, .6, .35, .55],
  'HH·MT': [.5, .18, .5, .6, .15, .3, .2, .4], 'CP·NZ': [.5, .4, mid(3, 8), .45, .35, .4, .2, .1],
  'FM·X': [.5, .3, mid(0, 4), mid(14, 24), mid(19, 24), .55, .3, .25], 'IMPLS': [.55, .45, mid(5, 32), .45, .35, .45, .3, .2],
  'HEX·BD': [.5, .55, .45, .72, .4, .45, .6, .25], 'HEX·SD': [.5, .4, .7, .62, .62, .5, .55, .35],
  'HEX·TM': [.5, .5, .5, .78, .45, .4, .65, mid(1, 3)], 'DATA': [.5, .4, mid(3, 16), .35, .55, .65, mid(7, 32), .35],
};
const KITS = {
  CLASSIC: [['BD·VA', 'ANALORD 808', 'KICK'], ['BD·VA', 'ACRID 909', 'KICK 2'], ['SD·VA', '909 CRACK', 'SNARE'], ['CP·NZ', '909 CLAP', 'CLAP'],
    ['HH·MT', '909 CLOSED', 'HAT'], ['HH·MT', 'ANALORD OPEN', 'OPEN HAT'], ['HH·MT', 'SHAKER', 'SHAKER'], ['HH·MT', 'RIDE', 'RIDE'],
    ['HEX·TM', 'HEX TOM LOW', 'TOM LO'], ['HEX·TM', 'HEX TOM MID', 'TOM MID'], ['HEX·TM', 'HEX TOM HI', 'TOM HI'], ['SD·VA', 'DILLA RIM', 'RIM'],
    ['HH·MT', 'COWBELL', 'COWBELL'], ['FM·X', 'NORD BELL', 'BELL'], ['BD·FM', 'ACID KICK', 'FM KICK'], ['DATA', '+/- CLICK', 'CLICK']],
  WARPED: [['BD·FM', 'CONFIELD FM', 'KICK'], ['HEX·BD', 'DRUKQS HEX', 'KICK 2'], ['SD·FM', 'CHIASTIC', 'SNARE'], ['SD·VA', 'WINDOWLICKER', 'SNARE 2'],
    ['HH·MT', '606 TICK', 'TICK'], ['HH·MT', 'ICE', 'ICE'], ['HH·MT', 'SHIMMER', 'SHIMMER'], ['CP·NZ', 'SCATTER', 'SCATTER'],
    ['HEX·TM', 'PEW PEW', 'PEW'], ['IMPLS', 'MICROBEATS', 'MICRO'], ['IMPLS', 'BOUNCING BALL', 'BOUNCE'], ['FM·X', 'METAL HIT', 'METAL'],
    ['DATA', 'DATAMATICS', 'DATA'], ['DATA', 'SINE BIT HAT', 'BIT HAT'], ['SD·FM', 'LASER', 'LASER'], ['BD·VA', 'TESTONE', 'TESTONE']],
};
const bytes = fs.readFileSync(path.join(IMP, 'web/impakt-lite.wasm'));
const mod = new WebAssembly.Module(bytes);
const imports = {};
for (const im of WebAssembly.Module.imports(mod)) { imports[im.module] = imports[im.module] || {}; imports[im.module][im.name] = () => 0; }
const x = new WebAssembly.Instance(mod, imports).exports;
const out = {};
for (const [kit, pads] of Object.entries(KITS)) {
  const dir = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'web/kits', kit.toLowerCase());
  fs.mkdirSync(dir, { recursive: true });
  out[kit] = [];
  pads.forEach(([mach, name, label], i) => {
    (x.sk_init_lite || x.sk_init)(SR);
    const m = PR.MACH_IDS.indexOf(mach), list = PR.LIST[mach], pi = list.findIndex(p => p[1] === name);
    if (m < 0 || pi < 0) throw new Error(mach + ' ' + name);
    const vals = PR.resolve(list[pi][2], D[mach], (VOL[mach] || [])[pi] || 0.8, null, null, 0);
    x.sk_set_param(0, P.MACH, (m + 0.5) / 64);
    for (const k in vals) x.sk_set_param(0, +k, vals[k]);
    x.sk_set_param(0, P.REV, 0); x.sk_set_param(0, P.DLY, 0);
    const N = Math.round(SR * 2.2), L = new Float32Array(N);
    x.sk_audition(0, 1, 0);
    for (let o = 0; o < N; o += 128) {
      const n = Math.min(128, N - o);
      x.sk_process(n);
      const l = new Float32Array(x.memory.buffer, x.sk_out_l(), n), r = new Float32Array(x.memory.buffer, x.sk_out_r(), n);
      for (let j = 0; j < n; j++) L[o + j] = 0.5 * (l[j] + r[j]);
    }
    // trim: from the first sound to where it has died 60 dB under its peak, a 5 ms fade at the end
    let pk = 0; for (let j = 0; j < N; j++) pk = Math.max(pk, Math.abs(L[j]));
    let a = 0; while (a < N && Math.abs(L[a]) < pk * 0.001) a++;
    let b = N - 1; while (b > a && Math.abs(L[b]) < pk * 0.001) b--;
    b = Math.min(N, b + Math.round(0.01 * SR));
    const len = b - a, g = pk > 0 ? 0.89 / pk : 1, fade = Math.round(0.005 * SR);
    const buf = Buffer.alloc(44 + len * 2);
    buf.write('RIFF', 0); buf.writeUInt32LE(36 + len * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12); buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32);
    buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(len * 2, 40);
    for (let j = 0; j < len; j++) {
      const f = j > len - fade ? (len - j) / fade : 1;
      buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[a + j] * g * f)) * 32767), 44 + j * 2);
    }
    const file = String(i + 1).padStart(2, '0') + '-' + label.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.wav';
    fs.writeFileSync(path.join(dir, file), buf);
    out[kit].push({ file: 'kits/' + kit.toLowerCase() + '/' + file, label });
    console.log(kit, label.padEnd(10), (len / SR).toFixed(2) + ' s', 'peak', pk.toFixed(3));
  });
}
fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'web/src/data/kits.js'),
  '// generated by tools/make_kits.mjs: KOLLEKTIV\'s factory kits, rendered with IMPAKT\'s drum machines and presets\nexport const KITS = ' + JSON.stringify(out) + ';\n');

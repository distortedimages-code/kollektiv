// KOLLEKTIV — what the page does to a sample before the engine plays it (0.3.0): finds its transients, cuts it into
// slices (at its transients or on a grid), guesses its tempo and its length in beats, and stretches it to the project's
// tempo while keeping its attacks (KOLLEKTIV's own: each stretch of sound from one transient to the next starts as it
// was recorded, its first milliseconds untouched, and only what follows is stretched, by WSOLA, overlapping windows
// of the sample laid where they match best). Plain JS on mono Float32Arrays.

// ---------------------------------------------------------------------------------------------- transients
// an onset strength a hop (energy in four bands, the rises of their logs summed), then the peaks over a moving
// threshold. sens 0..1: more transients as it rises. Returns frame positions, the first always 0
export function onsets(data, rate, sens = 0.5, minGap = 0.06) {
  const hop = 256, win = 1024, n = data.length, F = Math.max(1, Math.floor((n - win) / hop) + 1);
  // four bands by one-pole splits (no FFT); each band's energy over a 1024-sample window, every 256 samples
  const cut = [200, 1200, 5000].map(f => 1 - Math.exp(-2 * Math.PI * f / rate));
  const E = [new Float32Array(F), new Float32Array(F), new Float32Array(F), new Float32Array(F)];
  const ring = [new Float32Array(win), new Float32Array(win), new Float32Array(win), new Float32Array(win)];
  const sum = [0, 0, 0, 0];
  let l1 = 0, l2 = 0, l3 = 0, ri = 0;
  for (let i = 0; i < n; i++) {
    const x = data[i];
    l1 += cut[0] * (x - l1); l2 += cut[1] * (x - l2); l3 += cut[2] * (x - l3);
    const b0 = l1, b1 = l2 - l1, b2 = l3 - l2, b3 = x - l3;
    const sq = [b0 * b0, b1 * b1, b2 * b2, b3 * b3];
    for (let q = 0; q < 4; q++) { sum[q] += sq[q] - ring[q][ri]; ring[q][ri] = sq[q]; }
    ri = (ri + 1) % win;
    // (the window [i - win + 1, i] is frame f when it starts at f * hop)
    const st = i - win + 1;
    if (st >= 0 && st % hop === 0) { const f = st / hop; if (f < F) for (let q = 0; q < 4; q++) E[q][f] = Math.max(0, sum[q]) / win; }
  }
  // the onset strength: each band's rise (log) over the loudest of its frames a window back, weighted to the highs
  const flux = new Float32Array(F), w = [0.7, 1, 1.2, 1.4], back = win / hop;
  for (let f = 1; f < F; f++) {
    let s2 = 0, tot = 0;
    for (let q = 0; q < 4; q++) {
      let ref = 0; for (let r = Math.max(0, f - back); r < f; r++) ref = Math.max(ref, E[q][r]);
      const d = Math.log10(1e-10 + E[q][f]) - Math.log10(1e-10 + ref);
      if (d > 0) s2 += d * w[q];
      tot += E[q][f];
    }
    flux[f] = s2 * Math.min(1, Math.sqrt(tot) * 40);
  }
  // peaks over a moving median plus a margin that falls as sens rises
  const half = 10, delta = 0.08 + (1 - sens) * 0.7, gap = Math.max(1, Math.round(minGap * rate / hop));
  const fine = 64;
  const envAt = j => { let e2 = 0; const a = Math.max(0, j), b = Math.min(n, j + fine); for (let q = a; q < b; q++) e2 += data[q] * data[q]; return Math.sqrt(e2 / fine); };
  const out = [0];
  let last = -gap;
  for (let f = 1; f < F - 1; f++) {
    if (!(flux[f] > flux[f - 1] && flux[f] >= flux[f + 1])) continue;
    const a = Math.max(0, f - half), b = Math.min(F, f + half + 1);
    const srt = Array.from(flux.subarray(a, b)).sort((x, y) => x - y);
    if (flux[f] < srt[srt.length >> 1] + delta || f - last < gap) continue;
    // where exactly: in the frame's window, the sharpest rise of a fine envelope (64 samples) over the 10 ms before it
    let best = f * hop + win - hop, br = 0;
    for (let j = f * hop - hop; j < f * hop + win; j += fine) {
      if (j < 0) continue;
      const now = (envAt(j) + envAt(j + fine) + envAt(j + 2 * fine)) / 3;
      let pre = 0; for (let q = 1; q <= 6; q++) pre += envAt(j - q * fine); pre /= 6;
      const r = now / (pre + 1e-5);
      if (r > br) { br = r; best = j; }
    }
    if (best - out[out.length - 1] > gap * hop * 0.5) { out.push(best); last = f; }
  }
  return out;
}

// the n strongest of a list of onsets (the first kept), in order: for sixteen pads
export function strongest(data, rate, list, max = 16) {
  if (list.length <= max) return list.slice();
  const score = list.map((p, i) => {
    if (i === 0) return Infinity;
    let a = 0, b = 0; const w = Math.round(0.01 * rate);
    for (let j = Math.max(0, p - w); j < p; j++) a += data[j] * data[j];
    for (let j = p; j < Math.min(data.length, p + w); j++) b += data[j] * data[j];
    return (b + 1e-9) / (a + 1e-9);
  });
  const keep = list.map((p, i) => [p, score[i]]).sort((x, y) => y[1] - x[1]).slice(0, max).map(x => x[0]);
  return keep.sort((x, y) => x - y);
}

// equal slices
export function grid(len, n) { return Array.from({ length: n }, (_, i) => Math.round(i * len / n)); }

// ---------------------------------------------------------------------------------------------- tempo
// the tempo a name states ("… 93bpm", "120 BPM", "bpm_128")
export function bpmFromName(name) {
  const m = /(\d{2,3}(?:[.,]\d+)?)\s*-?_?\s*bpm/i.exec(name || '') || /bpm\s*-?_?\s*(\d{2,3})/i.exec(name || '');
  if (!m) return 0;
  const v = parseFloat(m[1].replace(',', '.'));
  return v >= 40 && v <= 260 ? v : 0;
}
// its length in beats: from the tempo its name gives, or the whole number of beats (a power of two first) whose tempo
// falls nearest the project's, between 70 and 180
export function guessBeats(durSec, srcBpm, projBpm) {
  if (srcBpm) return Math.max(1, Math.round(durSec * srcBpm / 60));
  const C = [1, 2, 4, 8, 16, 32, 64, 3, 6, 12, 24, 48];
  let best = 4, bd = Infinity;
  for (const b of C) {
    const bpm = b * 60 / durSec;
    if (bpm < 60 || bpm > 200) continue;
    const d = Math.abs(Math.log2(bpm / projBpm)) + (b & (b - 1) ? 0.15 : 0);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------- the stretch
// ratio: the new length over the old (2: twice as long). Each transient's segment keeps its first `keep` seconds as
// recorded; the rest is stretched (or squeezed) by WSOLA to fill the segment's new length; a few ms cross-fade
// where one segment's tail meets the next attack
export function stretch(data, rate, ratio, sens = 0.5) {
  ratio = Math.max(0.25, Math.min(4, ratio));
  if (Math.abs(ratio - 1) < 1e-4) return data.slice();
  const n = data.length, outLen = Math.round(n * ratio);
  const out = new Float32Array(outLen + 8192);
  const on = onsets(data, rate, sens, 0.08);
  const keep = Math.round(0.025 * rate), xf = Math.round(0.006 * rate);
  const W = 1024, Hs = 256, tol = 192;                        // WSOLA: its window, its output hop, how far it looks
  const hann = new Float32Array(W); for (let j = 0; j < W; j++) hann[j] = 0.5 - 0.5 * Math.cos(2 * Math.PI * j / W);
  for (let s = 0; s < on.length; s++) {
    const a = on[s], b = s + 1 < on.length ? on[s + 1] : n;
    const oa = Math.round(a * ratio), ob = s + 1 < on.length ? Math.round(b * ratio) : outLen;
    const segOut = ob - oa;
    if (segOut <= 0) continue;
    const total = segOut + xf;                                // (and a tail that fades under the next attack)
    const seg = new Float32Array(total);
    // the attack, as it was
    const k = Math.min(keep, b - a, segOut);
    for (let j = 0; j < k; j++) seg[j] = data[a + j];
    const srcLen = b - a - k, dstLen = total - k;
    if (srcLen > W && dstLen > 0) {
      // the rest: WSOLA from a + k (in the source) to fill what is left of the segment (in the output)
      const acc = new Float32Array(dstLen + W), norm = new Float32Array(dstLen + W);
      const alpha = srcLen / Math.max(1, segOut - k);
      let prevSrc = -1;
      for (let o = -Hs; o < dstLen; o += Hs) {
        const ideal = Math.max(0, Math.min(n - W, a + k + Math.round(o * alpha)));
        let cand = ideal;
        if (prevSrc >= 0) {
          // the window that continues the last one best: a cross-correlation over their overlap (every 4th sample)
          const nat = prevSrc + Hs;
          let best = -Infinity;
          for (let d = -tol; d <= tol; d += 4) {
            const c0 = ideal + d; if (c0 < 0 || c0 + W > n || nat + W > n) continue;
            let sum = 0; for (let j = 0; j < W - Hs; j += 4) sum += data[c0 + j] * data[nat + j];
            if (sum > best) { best = sum; cand = c0; }
          }
        }
        for (let j = 0; j < W; j++) { const t = o + j; if (t < 0) continue; acc[t] += data[cand + j] * hann[j]; norm[t] += hann[j]; }
        prevSrc = cand;
      }
      for (let t = 0; t < dstLen; t++) seg[k + t] = norm[t] > 1e-3 ? acc[t] / norm[t] : 0;
      // (the seam between the attack and the stretched rest: a short cross-fade from the recorded continuation)
      const sx = Math.min(xf, dstLen, srcLen);
      for (let j = 0; j < sx; j++) { const u = j / sx; seg[k + j] = data[a + k + j] * (1 - u) + seg[k + j] * u; }
    } else {
      // (too short to stretch: as recorded, cut where the segment ends)
      for (let j = k; j < total; j++) seg[j] = a + j < n ? data[a + j] : 0;
    }
    // into the output: the segment, then its tail fading under what comes next
    for (let j = 0; j < segOut; j++) out[oa + j] += seg[j];
    if (s + 1 < on.length) for (let j = 0; j < xf; j++) out[ob + j] += seg[segOut + j] * (1 - j / xf);
  }
  return out.slice(0, outLen);
}

// a sample's peaks for drawing (P values, 0..1)
export function peaks(data, P = 256) {
  const pk = new Float32Array(P), n = data.length; let mx = 1e-6;
  for (let i = 0; i < P; i++) { let m = 0; const a = Math.floor(i * n / P), b = Math.floor((i + 1) * n / P); for (let j = a; j < b; j++) { const v = Math.abs(data[j]); if (v > m) m = v; } pk[i] = m; mx = Math.max(mx, m); }
  for (let i = 0; i < P; i++) pk[i] /= mx;
  return pk;
}

// a slice cut out: a hair of fade at both ends (no clicks)
export function cut(data, a, b, rate) {
  a = Math.max(0, Math.min(data.length, a)); b = Math.max(a + 1, Math.min(data.length, b));
  const s = data.slice(a, b), fi = Math.min(Math.round(0.0005 * rate), s.length >> 2), fo = Math.min(Math.round(0.004 * rate), s.length >> 2);
  for (let j = 0; j < fi; j++) s[j] *= j / fi;
  for (let j = 0; j < fo; j++) s[s.length - 1 - j] *= j / fo;
  return s;
}

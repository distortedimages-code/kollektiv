// KOLLEKTIV — 909·OVR: a drum machine after the 1983 classic, its circuits pushed past their rails. Sixteen pads on
// twelve voices (each instrument its own: a new hit retriggers it, the closed hats choke the open one):
//
//   KICK      a VCO swept down from a few times its pitch (SWEEP), shaped towards a sine by its transistor (the
//             original's triangle into a shaper), a click and a burst of noise (ATTACK), its decay
//   SNARE     two oscillators a sixth apart (their pitch dropping a little), white noise through a high and a low pass
//             (TONE, SNAPPY), each its own decay
//   TOMS      the kick's circuit higher up, swept harder, a breath of noise
//   RIM       two bridged-T resonators struck by a pulse, driven hard
//   CLAP      noise through a band-pass, four bursts SPREAD apart then a tail
//   HATS, CRASH, RIDE   six square oscillators at inharmonic ratios (METAL) and noise, through a band-pass and a
//             high-pass, then the 6-bit DAC the original's cymbals came out of (BITS: cleaner, or down to 3 bits)
//   ZAP       a sine dropped from very high, fed back onto its own phase
//
// and OVERVOLT (the VOLT page): the whole kit on a higher supply. VOLTAGE pushes every stage into its transistors'
// curve (and shifts their bias: even harmonics); FB FM feeds the mix back into every oscillator's phase and FB AM into
// every voice's amplitude (the kit modulating itself: the more that plays, the stranger it gets); each voice also has
// its own FM and AM from its own output (KICK, SNARE) and its DRIVE. DYNAMICS stretches what the velocity does
// (from flat to a huge range), ACCENT what a hard hit (90 % and up) adds (louder, swept further, driven harder, a
// brighter click), PUNCH the attacks against the body (a transient shaper on the mix), SATURATE the mixer's own
// transistors (4x oversampled), VOLUME.
//
// (c) Yoann — GPL-3.0. KOLLEKTIV's own (no sample of the original: its cymbals are made here, then put through 6 bits).
#include "kv_909.h"
#include "sk_math.h"
#include <cmath>
#include <cstring>

namespace kv {

using sk::clampf; using sk::absf; using sk::maxf; using sk::minf; using sk::exp2f_; using sk::expf_; using sk::powf_;

namespace {
enum { K_TUNE = 0, K_DEC, K_ATK, K_SWP, K_FM, K_AM, K_DRV, K_LVL,
       S_TUNE = 8, S_TONE, S_SNAP, S_DEC, S_FM, S_AM, S_DRV, S_LVL,
       T_LO = 16, T_MI, T_HI, T_DEC, T_SWP, T_FM, T_DRV, T_LVL,
       H_CH = 24, H_OH, H_MET, H_TONE, H_BITS, H_CY, H_RD, H_LVL,
       C_DEC = 32, C_SPR, C_TONE, R_TUNE, R_DRV, Z_PIT, Z_DEC, C_LVL,
       V_VOLT = 40, V_FBFM, V_FBAM, V_DYN, V_ACC, V_PUNCH, V_SAT, V_VOL };
// the pads: the voice each plays, its variant
const int PAD_VOICE[V9_PADS] = { V9_BD, V9_SD, V9_CP, V9_RIM, V9_CH, V9_OH, V9_RD, V9_CY, V9_LT, V9_MT, V9_HT, V9_BD, V9_SD, V9_CH, V9_RD, V9_ZAP };
const int PAD_VAR[V9_PADS]   = { 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0 };
// the six squares of the metal (Hz), the hats' set; the cymbals' are spread lower
const float METAL[6] = { 205.3f, 304.4f, 369.6f, 522.7f, 540.0f, 800.0f };
inline float tanhA (float x) { if (x > 3.0f) return 1.0f; if (x < -3.0f) return -1.0f; const float x2 = x * x; return x * (27.0f + x2) / (27.0f + 9.0f * x2); }
inline float noise (unsigned& r) { r = r * 1664525u + 1013904223u; return (float) (int) r * (1.0f / 2147483648.0f); }
inline float dk (float sec, float sr) { return expf_ (-1.0f / maxf (sec * sr, 1.0f)); }
// a transistor stage: its gain, a bias that moves its point (the even harmonics), what it gives back
inline float stage (float x, float g, float b) { return tanhA (x * g + b) - tanhA (b); }
struct Svf { float a1, a2, a3, k; };
inline Svf svfC (float fc, float sr, float k) { const float g = sk::tanpi (clampf (fc / sr, 1e-5f, 0.45f)); Svf c; c.k = k; c.a1 = 1.0f / (1.0f + g * (g + k)); c.a2 = g * c.a1; c.a3 = g * c.a2; return c; }
inline void svf (const Svf& c, float* z, float x, float& lp, float& bp) { const float v3 = x - z[1], v1 = c.a1 * z[0] + c.a2 * v3, v2 = z[1] + c.a2 * z[0] + c.a3 * v3; z[0] = 2.0f * v1 - z[0]; z[1] = 2.0f * v2 - z[1]; lp = v2; bp = v1; }
inline float quant (float x, float bits) { if (bits >= 11.5f) return x; const float q = exp2f_ (bits - 1.0f); return sk::floorf_ (x * q + 0.5f) / q; }
}

void v9Init (V909& d)
{
    for (int i = 0; i < V9_VOICES; ++i) { d.v[i] = V9Voice(); d.v[i].rng = 0x9E3779B9u * (unsigned) (i + 1); d.lvl[i] = 0.0f; }
    d.bus = d.fast = d.slow = 0.0f;
    d.os.prepare (4);
}

void v9Start (V909& d, const float* kp, int pad, float vel)
{
    pad = ((pad % V9_PADS) + V9_PADS) % V9_PADS;
    const int vi = PAD_VOICE[pad];
    V9Voice& v = d.v[vi];
    // DYNAMICS: from a level that hardly moves with the velocity to a huge range; ACCENT on the hard hits
    const float dyn = kp[V_DYN], acc = vel >= 0.9f ? kp[V_ACC] : 0.0f;
    v.amp = powf_ (clampf (vel, 0.02f, 1.0f), 0.35f + 3.2f * dyn * dyn) * (1.0f + 0.45f * acc);
    v.acc = acc;
    v.var = PAD_VAR[pad];
    const bool was = v.on;
    v.on = 1; v.t = 0.0f; v.choke = 1.0f;
    v.env = 1.0f;
    // (a retrigger keeps the phases running: no click; a fresh start from the top, as the original's resets)
    if (! was) { for (float& p : v.ph) p = 0.0f; for (float& s : v.s) s = 0.0f; v.y = 0.0f; }
    // the closed hats choke the open one
    if (vi == V9_CH && d.v[V9_OH].on) d.v[V9_OH].choke = 0.999f;
}

void v9Render (V909& d, const float* kp, float* out, int n, float sr)
{
    const float dt = 1.0f / sr;
    const float volt = kp[V_VOLT], fbfm = kp[V_FBFM] * kp[V_FBFM], fbam = kp[V_FBAM];
    const float vb = 0.25f * volt * volt;                 // (the bias the higher supply moves)
    const float vg = 0.6f + 1.6f * volt * volt;           // (and the gain it gives every stage)
    // ---- the settings, a chunk at a time
    // KICK
    const float kf0 = 30.0f * exp2f_ (kp[K_TUNE] * 1.7f), kdec = 0.035f * powf_ (30.0f, kp[K_DEC]), katk = kp[K_ATK];
    const float kswp = kp[K_SWP], kfm = kp[K_FM] * kp[K_FM], kam = kp[K_AM], kdrv = 1.0f + 14.0f * kp[K_DRV] * kp[K_DRV];
    // SNARE
    const float sf0 = 150.0f * exp2f_ (kp[S_TUNE] * 1.3f), stone = kp[S_TONE], ssnap = kp[S_SNAP], sdec = kp[S_DEC];
    const float sfm = kp[S_FM] * kp[S_FM], sam = kp[S_AM], sdrv = 1.0f + 10.0f * kp[S_DRV] * kp[S_DRV];
    const Svf snHp = svfC (1400.0f, sr, 1.0f), snLp = svfC (3000.0f * powf_ (4.5f, stone), sr, 1.2f);
    // TOMS
    const float tf[3] = { 65.0f * exp2f_ (kp[T_LO]), 100.0f * exp2f_ (kp[T_MI]), 145.0f * exp2f_ (kp[T_HI]) };
    const float tdec = 0.05f + 0.5f * kp[T_DEC] * kp[T_DEC], tswp = kp[T_SWP], tfm = kp[T_FM] * kp[T_FM], tdrv = 1.0f + 10.0f * kp[T_DRV] * kp[T_DRV];
    // METAL
    const float met = exp2f_ ((kp[H_MET] - 0.5f) * 1.6f), bits = kp[H_BITS] < 0.01f ? 12.0f : 8.0f - 5.0f * kp[H_BITS];
    const Svf hBp = svfC (5500.0f * powf_ (2.2f, kp[H_TONE]), sr, 0.7f), cBp = svfC (3800.0f * powf_ (2.2f, kp[H_TONE]), sr, 0.9f);
    // CLAP, RIM, ZAP
    const float cspr = 0.005f + 0.014f * kp[C_SPR], cdec = 0.04f + 0.4f * kp[C_DEC] * kp[C_DEC];
    const Svf cpBp = svfC (850.0f * powf_ (3.0f, kp[C_TONE]), sr, 0.55f);
    const float rf = 420.0f * exp2f_ ((kp[R_TUNE] - 0.5f) * 1.5f), rdrv = 1.0f + 18.0f * kp[R_DRV] * kp[R_DRV];
    const Svf rA = svfC (rf, sr, 0.035f), rB = svfC (rf * 3.43f, sr, 0.05f);
    const float zhi = 900.0f * powf_ (8.0f, kp[Z_PIT]), zdec = 0.03f + 0.5f * kp[Z_DEC] * kp[Z_DEC];
    // the levels
    const float lk = kp[K_LVL] * kp[K_LVL] * 1.3f, ls = kp[S_LVL] * kp[S_LVL] * 1.3f, lt = kp[T_LVL] * kp[T_LVL] * 1.3f;
    const float lh = kp[H_LVL] * kp[H_LVL] * 1.2f, lc = kp[C_LVL] * kp[C_LVL] * 1.3f;
    // PUNCH, SATURATE, VOLUME
    const float punch = kp[V_PUNCH], sat = kp[V_SAT], vol = kp[V_VOL] * kp[V_VOL] * 1.1f;
    const float fA = 1.0f - expf_ (-1.0f / (0.0005f * sr)), fR = 1.0f - expf_ (-1.0f / (0.03f * sr));
    const float sA = 1.0f - expf_ (-1.0f / (0.02f * sr)), sR = 1.0f - expf_ (-1.0f / (0.15f * sr));
    const float satG = 1.0f + 5.0f * sat * sat * (0.5f + volt), satN = 1.0f / tanhA (minf (satG, 2.5f));

    float pk[V9_VOICES];
    for (int i = 0; i < V9_VOICES; ++i) pk[i] = 0.0f;
    for (int i = 0; i < n; ++i)
    {
        const float bus = d.bus;
        float sum = 0.0f;
        for (int vi = 0; vi < V9_VOICES; ++vi)
        {
            V9Voice& v = d.v[vi];
            if (! v.on) continue;
            const float t = v.t, acc = v.acc;
            float y = 0.0f, alive = 1.0f;
            switch (vi)
            {
                case V9_BD:
                {
                    const bool lng = v.var == 1;
                    const float f0 = kf0 * (lng ? 0.84f : 1.0f);
                    const float pe = (0.8f + 6.0f * kswp * (lng ? 0.6f : 1.0f)) * (1.0f + 0.6f * acc);
                    const float fq = f0 * (1.0f + pe * expf_ (-t / 0.011f) + 0.35f * expf_ (-t / 0.09f));
                    // the oscillator, its phase pushed by its own output (FM) and by the mix (FB FM)
                    v.ph[0] += fq * dt + kfm * 0.035f * v.y + fbfm * 0.03f * bus;
                    v.ph[0] -= sk::floorf_ (v.ph[0]);
                    const float o = tanhA (1.9f * sk::sin2pi (v.ph[0])) * 1.04f;
                    const float dec = kdec * (lng ? 2.3f : 1.0f) * (1.0f + 0.4f * volt);
                    float a = (t < 0.0015f ? t / 0.0015f : 1.0f) * expf_ (-t / dec);
                    a *= 1.0f + kam * 0.9f * v.y + fbam * 0.6f * bus;              // (AM: its own output, the mix)
                    float c = 0.0f;                                                  // the click: a pulse, a burst
                    if (t < 0.02f) c = (katk * (1.0f + acc)) * (t < 0.0006f ? 0.9f : 0.0f) + katk * 0.35f * noise (v.rng) * expf_ (-t / 0.0025f);
                    y = stage (o * a + c, kdrv * vg * (1.0f + 0.6f * acc), vb) * (1.0f / tanhA (minf (kdrv * vg, 3.0f)));
                    v.y = y;
                    alive = a;
                    y *= lk;
                    break;
                }
                case V9_SD:
                {
                    const bool tight = v.var == 1;
                    const float f1 = sf0 * (tight ? 1.22f : 1.0f), pe = 1.0f + (0.45f + 0.5f * acc) * expf_ (-t / 0.007f);
                    const float nz = noise (v.rng);
                    v.ph[0] += f1 * pe * dt + sfm * 0.02f * nz + fbfm * 0.02f * bus; v.ph[0] -= sk::floorf_ (v.ph[0]);
                    v.ph[1] += f1 * 1.62f * pe * dt + sfm * 0.015f * v.y; v.ph[1] -= sk::floorf_ (v.ph[1]);
                    const float td = (0.025f + 0.25f * sdec * sdec) * (tight ? 0.55f : 1.0f), nd = (0.05f + 0.4f * sdec * sdec) * (tight ? 0.6f : 1.0f);
                    const float te = expf_ (-t / td), ne = (t < 0.001f ? t / 0.001f : 1.0f) * expf_ (-t / nd);
                    float lp, bp; svf (snHp, v.s, nz, lp, bp); const float hp = nz - snHp.k * bp - lp;
                    float l2, b2; svf (snLp, v.s + 2, hp, l2, b2);
                    float tone = (0.62f * sk::sin2pi (v.ph[0]) + 0.38f * sk::sin2pi (v.ph[1])) * te * (1.15f - 0.6f * stone);
                    tone *= 1.0f + sam * 1.2f * nz * ne;                              // (AM: the noise rings the tone)
                    const float snap = l2 * ne * (0.2f + 1.5f * ssnap) * (tight ? 1.3f : 1.0f);
                    float x = (tone + snap) * (1.0f + fbam * 0.6f * bus);
                    y = stage (x, sdrv * vg * (1.0f + 0.5f * acc), vb) * (1.0f / tanhA (minf (sdrv * vg, 3.0f)));
                    v.y = y;
                    alive = maxf (te, ne);
                    y *= ls;
                    break;
                }
                case V9_LT: case V9_MT: case V9_HT:
                {
                    const float f0 = tf[vi - V9_LT];
                    const float fq = f0 * (1.0f + (0.25f + 1.6f * tswp) * (1.0f + 0.5f * acc) * expf_ (-t / 0.045f));
                    v.ph[0] += fq * dt + tfm * 0.03f * v.y + fbfm * 0.025f * bus; v.ph[0] -= sk::floorf_ (v.ph[0]);
                    const float a = (t < 0.001f ? t / 0.001f : 1.0f) * expf_ (-t / (tdec * (1.15f - 0.15f * (float) (vi - V9_LT))));
                    const float nz = noise (v.rng) * expf_ (-t / 0.006f) * 0.25f;
                    float x = (tanhA (1.6f * sk::sin2pi (v.ph[0])) + nz) * a * (1.0f + fbam * 0.5f * bus);
                    y = stage (x, tdrv * vg * (1.0f + 0.5f * acc), vb) * (1.0f / tanhA (minf (tdrv * vg, 3.0f)));
                    v.y = y;
                    alive = a;
                    y *= lt;
                    break;
                }
                case V9_RIM:
                {
                    const float ex = t < 0.0004f ? 1.0f : 0.0f;
                    float l1, b1, l2, b2; svf (rA, v.s, ex, l1, b1); svf (rB, v.s + 2, ex, l2, b2);
                    const float x = (b1 * 0.9f + b2 * 0.6f) * 6.0f * (1.0f + fbam * 0.5f * bus);
                    y = stage (x, rdrv * vg * (1.0f + 0.6f * acc), vb) * 0.7f;
                    alive = t < 0.25f ? 1.0f : 0.0f;
                    y *= lc;
                    break;
                }
                case V9_CP:
                {
                    const float nz = noise (v.rng);
                    float lp, bp; svf (cpBp, v.s, nz, lp, bp);
                    float e = 0.0f;
                    for (int b = 0; b < 4; ++b) { const float tb = t - (float) b * cspr; if (tb >= 0.0f) e = maxf (e, expf_ (-tb / (b == 3 ? cdec : 0.0045f)) * (b == 3 ? 0.9f : 1.0f)); }
                    const float x = bp * 2.2f * e * (1.0f + fbam * 0.6f * bus);
                    y = stage (x, vg * (1.0f + 0.5f * acc), vb) * 1.1f;
                    alive = t < 3.0f * cspr + 0.002f ? 1.0f : e;
                    y *= lc;
                    break;
                }
                case V9_CH: case V9_OH: case V9_CY: case V9_RD:
                {
                    // six squares (the cymbals spread lower and wider), noise, then the band-pass, the high-pass, 6 bits
                    const float spread = vi == V9_CY ? 0.79f : vi == V9_RD ? 0.63f : 1.0f;
                    float m = 0.0f;
                    for (int q = 0; q < 6; ++q)
                    {
                        const float f = METAL[q] * met * spread * (vi >= V9_CY ? 1.0f + 0.07f * (float) q : 1.0f);
                        v.ph[q] += f * dt + fbfm * 0.01f * bus; v.ph[q] -= sk::floorf_ (v.ph[q]);
                        m += v.ph[q] < 0.5f ? 1.0f : -1.0f;
                    }
                    m *= 1.0f / 6.0f;
                    const float nz = noise (v.rng);
                    const float mixN = vi == V9_CY ? 0.55f : vi == V9_RD ? 0.18f : 0.35f;
                    const float src = m * (1.0f - mixN) + nz * mixN;
                    float lp, bp; svf (vi >= V9_CY ? cBp : hBp, v.s, src, lp, bp);
                    const float hpIn = bp;
                    v.s[4] += 0.55f * (hpIn - v.s[4]);                                // (a high-pass: what the one-pole leaves)
                    float x = (hpIn - v.s[4]) * 2.6f;
                    float dec;
                    if (vi == V9_CH) dec = (0.008f + 0.12f * kp[H_CH] * kp[H_CH]) * (v.var ? 0.55f : 1.0f);
                    else if (vi == V9_OH) dec = 0.07f + 0.9f * kp[H_OH] * kp[H_OH];
                    else if (vi == V9_CY) dec = 0.35f + 2.6f * kp[H_CY] * kp[H_CY];
                    else dec = 0.4f + 2.6f * kp[H_RD] * kp[H_RD];
                    float a = (t < 0.0005f ? t / 0.0005f : 1.0f) * expf_ (-t / dec);
                    if (vi == V9_RD && v.var)                                            // the bell: two partials ring over it
                    {
                        const float bf = 520.0f * met;
                        x += 0.55f * (sk::sin2pi (t * bf) + 0.6f * sk::sin2pi (t * bf * 1.5f)) * expf_ (-t / (0.25f + 0.6f * kp[H_RD]));
                    }
                    if (v.choke < 1.0f) { v.choke *= 0.995f; a *= v.choke; if (v.choke < 0.01f) a = 0.0f; }
                    x *= a * (1.0f + fbam * 0.4f * bus);
                    y = quant (tanhA (x * (1.0f + volt)) * 0.8f, bits);              // (the 6-bit DAC)
                    alive = a;
                    y *= lh;
                    break;
                }
                case V9_ZAP:
                {
                    const float fq = 50.0f + zhi * expf_ (-t / 0.018f);
                    v.ph[0] += fq * dt + 0.06f * v.y + fbfm * 0.04f * bus; v.ph[0] -= sk::floorf_ (v.ph[0]);
                    const float a = expf_ (-t / zdec);
                    y = stage (sk::sin2pi (v.ph[0]) * a, vg * (1.0f + acc), vb) * 1.2f;
                    v.y = y;
                    alive = a;
                    y *= lc;
                    break;
                }
            }
            y *= v.amp;
            sum += y;
            pk[vi] = maxf (pk[vi], absf (y));
            v.t += dt;
            if (v.t > 0.01f && alive < 1e-4f) v.on = 0;
            if (sk::isBad (v.y)) { v.y = 0.0f; for (float& s : v.s) s = 0.0f; }
        }
        d.bus = clampf (sum, -2.0f, 2.0f);
        // PUNCH: the attacks over the body (two followers: the fast one ahead of the slow one)
        const float a = absf (sum);
        d.fast += (a > d.fast ? fA : fR) * (a - d.fast);
        d.slow += (a > d.slow ? sA : sR) * (a - d.slow);
        if (punch > 0.004f) sum *= minf (1.0f + punch * 3.0f * maxf (0.0f, d.fast - d.slow) / (d.slow + 0.02f), 4.0f);
        // SATURATE: the mixer's transistors, 4x
        if (sat > 0.004f || volt > 0.6f) sum = d.os.process (sum, [&] (float u) { return tanhA (u * satG + vb * 0.5f) - tanhA (vb * 0.5f); }) * satN;
        out[i] = sum * vol;
    }
    for (int vi = 0; vi < V9_VOICES; ++vi) d.lvl[vi] = maxf (pk[vi], d.lvl[vi] * 0.85f);
    if (absf (d.fast) < 1e-20f) d.fast = 0.0f; if (absf (d.slow) < 1e-20f) d.slow = 0.0f;
}

} // namespace kv

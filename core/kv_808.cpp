// KOLLEKTIV — 808·OVR: a drum machine after the 1980 classic, as the 909·OVR is after its successor: its circuits
// pushed past their rails. Sixteen pads on its eleven channels (a switch shares TOM / CONGA, RIM / CLAVES, CLAP /
// MARACAS; the closed hat chokes the open one):
//
//   KICK      a bridged-T resonator rung by a pulse: a sine that drops a little as it starts (SWEEP), as long as
//             DECAY lets it (the boom), TONE the click on its front
//   SNARE     two resonators an octave apart or so (TONE weighs them), white noise high-passed (SNAPPY)
//   TOMS      a resonator dropping a little, a breath of pink noise (NOISE); CONGAS the same, higher, purer, shorter
//   RIM       two resonators struck, very short; CLAVES one, high and woody
//   CLAP      noise through a band-pass, three bursts SPREAD apart and a tail; MARACAS noise high-passed, short
//   HATS, CYMBAL   six square oscillators at the original's inharmonic pitches (METAL detunes them), band-passed and
//             high-passed; the cymbal in two bands, its TONE the balance, its long decay
//   COWBELL   two squares (540 and 800 Hz at its middle) through a band-pass, a fast drop then its tail
//
// OVERVOLT (the VOLT page) as on the 909·OVR: VOLTAGE (every stage pushed, its bias moved), FB FM and FB AM (the kit's
// mix back into every oscillator's phase and every voice's level), DYNAMICS, ACCENT, PUNCH, SATURATE (4x), VOLUME; the
// kick and the snare their own FM and AM from their own output, the voices their DRIVE.
//
// (c) Yoann — GPL-3.0. KOLLEKTIV's own (synthesised: no sample of the original).
#include "kv_808.h"
#include "sk_math.h"
#include <cmath>
#include <cstring>

namespace kv {

using sk::clampf; using sk::absf; using sk::maxf; using sk::minf; using sk::exp2f_; using sk::expf_; using sk::powf_;

namespace {
enum { K_TUNE = 0, K_DEC, K_TONE, K_SWP, K_FM, K_AM, K_DRV, K_LVL,
       S_TUNE = 8, S_TONE, S_SNAP, S_DEC, S_FM, S_AM, S_DRV, S_LVL,
       T_LO = 16, T_MI, T_HI, T_DEC, T_NZ, T_FM, T_DRV, T_LVL,
       H_CH = 24, H_OH, H_CY, H_CYT, H_MET, H_CB, H_CBD, H_LVL,
       C_DEC = 32, C_SPR, R_TUNE, L_TUNE, M_DEC, G_TUNE, P_DRV, C_LVL,
       V_VOLT = 40, V_FBFM, V_FBAM, V_DYN, V_ACC, V_PUNCH, V_SAT, V_VOL };
const int PAD_VOICE[V8_PADS] = { V8_BD, V8_SD, V8_CP, V8_RS, V8_CH, V8_OH, V8_CY, V8_CB, V8_LT, V8_MT, V8_HT, V8_LT, V8_MT, V8_HT, V8_RS, V8_CP };
const int PAD_VAR[V8_PADS]   = { 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1 };
const float METAL[6] = { 205.3f, 304.4f, 369.6f, 522.7f, 540.0f, 800.0f };
inline float tanhA (float x) { if (x > 3.0f) return 1.0f; if (x < -3.0f) return -1.0f; const float x2 = x * x; return x * (27.0f + x2) / (27.0f + 9.0f * x2); }
inline float noise (unsigned& r) { r = r * 1664525u + 1013904223u; return (float) (int) r * (1.0f / 2147483648.0f); }
inline float stage (float x, float g, float b) { return tanhA (x * g + b) - tanhA (b); }
struct Svf { float a1, a2, a3, k; };
inline Svf svfC (float fc, float sr, float k) { const float g = sk::tanpi (clampf (fc / sr, 1e-5f, 0.45f)); Svf c; c.k = k; c.a1 = 1.0f / (1.0f + g * (g + k)); c.a2 = g * c.a1; c.a3 = g * c.a2; return c; }
inline void svf (const Svf& c, float* z, float x, float& lp, float& bp) { const float v3 = x - z[1], v1 = c.a1 * z[0] + c.a2 * v3, v2 = z[1] + c.a2 * z[0] + c.a3 * v3; z[0] = 2.0f * v1 - z[0]; z[1] = 2.0f * v2 - z[1]; lp = v2; bp = v1; }
inline float sq (float p) { return p < 0.5f ? 1.0f : -1.0f; }
}

void v8Init (V808& d)
{
    for (int i = 0; i < V8_VOICES; ++i) { d.v[i] = V8Voice(); d.v[i].rng = 0x85EBCA6Bu * (unsigned) (i + 3); d.lvl[i] = 0.0f; }
    d.bus = d.fast = d.slow = 0.0f;
    d.os.prepare (4);
}

void v8Start (V808& d, const float* kp, int pad, float vel)
{
    pad = ((pad % V8_PADS) + V8_PADS) % V8_PADS;
    const int vi = PAD_VOICE[pad];
    V8Voice& v = d.v[vi];
    const float dyn = kp[V_DYN], acc = vel >= 0.9f ? kp[V_ACC] : 0.0f;
    v.amp = powf_ (clampf (vel, 0.02f, 1.0f), 0.35f + 3.2f * dyn * dyn) * (1.0f + 0.45f * acc);
    v.acc = acc; v.var = PAD_VAR[pad];
    if (! v.on) { for (float& p : v.ph) p = 0.0f; for (float& s : v.s) s = 0.0f; v.y = 0.0f; }
    v.on = 1; v.t = 0.0f; v.choke = 1.0f;
    if (vi == V8_CH && d.v[V8_OH].on) d.v[V8_OH].choke = 0.999f;
}

void v8Render (V808& d, const float* kp, float* out, int n, float sr)
{
    const float dt = 1.0f / sr;
    const float volt = kp[V_VOLT], fbfm = kp[V_FBFM] * kp[V_FBFM], fbam = kp[V_FBAM];
    const float vb = 0.25f * volt * volt, vg = 0.6f + 1.6f * volt * volt;
    // KICK
    const float kf0 = 38.0f * exp2f_ (kp[K_TUNE]), kdec = 0.06f * powf_ (40.0f, kp[K_DEC]), ktone = kp[K_TONE], kswp = kp[K_SWP];
    const float kfm = kp[K_FM] * kp[K_FM], kam = kp[K_AM], kdrv = 1.0f + 14.0f * kp[K_DRV] * kp[K_DRV];
    // SNARE
    const float sf1 = 160.0f * exp2f_ (kp[S_TUNE] * 0.8f), stone = kp[S_TONE], ssnap = kp[S_SNAP], sdec = kp[S_DEC];
    const float sfm = kp[S_FM] * kp[S_FM], sam = kp[S_AM], sdrv = 1.0f + 10.0f * kp[S_DRV] * kp[S_DRV];
    const Svf snHp = svfC (1800.0f, sr, 1.0f);
    // TOMS, CONGAS
    const float tf[3] = { 75.0f * exp2f_ (kp[T_LO]), 110.0f * exp2f_ (kp[T_MI]), 160.0f * exp2f_ (kp[T_HI]) };
    const float cg = 1.45f * exp2f_ (kp[G_TUNE] - 0.5f);
    const float tdec = 0.08f + 0.5f * kp[T_DEC] * kp[T_DEC], tnz = kp[T_NZ], tfm = kp[T_FM] * kp[T_FM], tdrv = 1.0f + 10.0f * kp[T_DRV] * kp[T_DRV];
    const Svf tnLp = svfC (2200.0f, sr, 1.2f);
    // METAL, COWBELL
    const float met = exp2f_ ((kp[H_MET] - 0.5f) * 1.2f);
    const Svf hBp = svfC (7500.0f, sr, 0.6f), cLo = svfC (3400.0f, sr, 0.7f), cHi = svfC (8500.0f, sr, 0.6f);
    const float cbf = exp2f_ (kp[H_CB] - 0.5f);
    const Svf cbBp = svfC (2600.0f * cbf, sr, 0.8f);
    // RIM, CLAVES, CLAP, MARACAS
    const float rf = 520.0f * exp2f_ ((kp[R_TUNE] - 0.5f) * 1.2f), lf = 2500.0f * exp2f_ ((kp[L_TUNE] - 0.5f) * 1.2f);
    const Svf rA = svfC (rf, sr, 0.06f), rB = svfC (rf * 3.17f, sr, 0.08f), lA = svfC (lf, sr, 0.03f);
    const float cspr = 0.006f + 0.014f * kp[C_SPR], cdec = 0.05f + 0.4f * kp[C_DEC] * kp[C_DEC], mdec = 0.02f + 0.1f * kp[M_DEC];
    const Svf cpBp = svfC (1000.0f, sr, 0.6f);
    const float pdrv = 1.0f + 10.0f * kp[P_DRV] * kp[P_DRV];
    // the levels
    const float lk = kp[K_LVL] * kp[K_LVL] * 1.3f, ls = kp[S_LVL] * kp[S_LVL] * 1.3f, lt = kp[T_LVL] * kp[T_LVL] * 1.3f;
    const float lh = kp[H_LVL] * kp[H_LVL] * 1.2f, lc = kp[C_LVL] * kp[C_LVL] * 1.3f;
    const float punch = kp[V_PUNCH], sat = kp[V_SAT], vol = kp[V_VOL] * kp[V_VOL] * 1.1f;
    const float fA = 1.0f - expf_ (-1.0f / (0.0005f * sr)), fR = 1.0f - expf_ (-1.0f / (0.03f * sr));
    const float sA = 1.0f - expf_ (-1.0f / (0.02f * sr)), sR = 1.0f - expf_ (-1.0f / (0.15f * sr));
    const float satG = 1.0f + 5.0f * sat * sat * (0.5f + volt), satN = 1.0f / tanhA (minf (satG, 2.5f));

    float pk[V8_VOICES];
    for (int i = 0; i < V8_VOICES; ++i) pk[i] = 0.0f;
    for (int i = 0; i < n; ++i)
    {
        const float bus = d.bus;
        float sum = 0.0f;
        for (int vi = 0; vi < V8_VOICES; ++vi)
        {
            V8Voice& v = d.v[vi];
            if (! v.on) continue;
            const float t = v.t, acc = v.acc;
            float y = 0.0f, alive = 1.0f;
            switch (vi)
            {
                case V8_BD:
                {
                    const float fq = kf0 * (1.0f + (0.12f + 1.1f * kswp) * (1.0f + 0.5f * acc) * expf_ (-t / 0.035f));
                    v.ph[0] += fq * dt + kfm * 0.035f * v.y + fbfm * 0.03f * bus; v.ph[0] -= sk::floorf_ (v.ph[0]);
                    float a = (t < 0.0008f ? t / 0.0008f : 1.0f) * expf_ (-t / (kdec * (1.0f + 0.3f * volt)));
                    a *= 1.0f + kam * 0.9f * v.y + fbam * 0.6f * bus;
                    const float click = ktone * (1.0f + acc) * expf_ (-t / 0.0011f) * sk::sin2pi (t * 1900.0f) * 0.8f;
                    y = stage (sk::sin2pi (v.ph[0]) * a + click, kdrv * vg * (1.0f + 0.6f * acc), vb) * (1.0f / tanhA (minf (kdrv * vg, 3.0f)));
                    v.y = y; alive = a; y *= lk;
                    break;
                }
                case V8_SD:
                {
                    const float nz = noise (v.rng), pe = 1.0f + 0.12f * expf_ (-t / 0.01f);
                    v.ph[0] += sf1 * pe * dt + sfm * 0.02f * nz + fbfm * 0.02f * bus; v.ph[0] -= sk::floorf_ (v.ph[0]);
                    v.ph[1] += sf1 * 1.88f * pe * dt + sfm * 0.015f * v.y; v.ph[1] -= sk::floorf_ (v.ph[1]);
                    const float e1 = expf_ (-t / (0.08f + 0.15f * sdec)), e2 = expf_ (-t / (0.05f + 0.1f * sdec));
                    const float ne = (t < 0.001f ? t / 0.001f : 1.0f) * expf_ (-t / (0.08f + 0.25f * sdec * sdec));
                    float lp, bp; svf (snHp, v.s, nz, lp, bp); const float hp = nz - snHp.k * bp - lp;
                    float tone = (1.0f - 0.6f * stone) * sk::sin2pi (v.ph[0]) * e1 + (0.4f + 0.6f * stone) * sk::sin2pi (v.ph[1]) * e2;
                    tone *= 1.0f + sam * 1.2f * nz * ne;
                    const float x = (tone * 0.8f + hp * ne * (0.15f + 1.3f * ssnap)) * (1.0f + fbam * 0.6f * bus);
                    y = stage (x, sdrv * vg * (1.0f + 0.5f * acc), vb) * (1.0f / tanhA (minf (sdrv * vg, 3.0f)));
                    v.y = y; alive = maxf (maxf (e1, e2), ne); y *= ls;
                    break;
                }
                case V8_LT: case V8_MT: case V8_HT:
                {
                    const bool conga = v.var == 1;
                    const float f0 = tf[vi - V8_LT] * (conga ? cg : 1.0f);
                    const float fq = f0 * (1.0f + (conga ? 0.05f : 0.12f) * (1.0f + 0.5f * acc) * expf_ (-t / 0.06f));
                    v.ph[0] += fq * dt + tfm * 0.03f * v.y + fbfm * 0.025f * bus; v.ph[0] -= sk::floorf_ (v.ph[0]);
                    const float a = (t < 0.0007f ? t / 0.0007f : 1.0f) * expf_ (-t / (conga ? 0.05f + 0.2f * kp[T_DEC] : tdec));
                    float nzv = 0.0f;
                    if (! conga && tnz > 0.004f) { float lp, bp; svf (tnLp, v.s, noise (v.rng), lp, bp); nzv = lp * tnz * 0.8f; }
                    const float click = conga ? 0.3f * expf_ (-t / 0.0008f) : 0.0f;
                    const float x = (sk::sin2pi (v.ph[0]) + nzv + click) * a * (1.0f + fbam * 0.5f * bus);
                    y = stage (x, tdrv * vg * (1.0f + 0.5f * acc), vb) * (1.0f / tanhA (minf (tdrv * vg, 3.0f)));
                    v.y = y; alive = a; y *= lt;
                    break;
                }
                case V8_RS:
                {
                    const float ex = t < 0.0003f ? 1.0f : 0.0f;
                    float x;
                    if (v.var == 0) { float l1, b1, l2, b2; svf (rA, v.s, ex, l1, b1); svf (rB, v.s + 2, ex, l2, b2); x = (b1 + b2 * 0.7f) * 5.0f; }
                    else { float l1, b1; svf (lA, v.s, ex, l1, b1); x = b1 * 7.0f; }
                    y = stage (x * (1.0f + fbam * 0.5f * bus), pdrv * vg * (1.0f + 0.5f * acc), vb) * 0.7f;
                    alive = t < 0.2f ? 1.0f : 0.0f; y *= lc;
                    break;
                }
                case V8_CP:
                {
                    const float nz = noise (v.rng);
                    float e;
                    if (v.var == 0)
                    {
                        float lp, bp; svf (cpBp, v.s, nz, lp, bp);
                        e = 0.0f;
                        for (int b = 0; b < 4; ++b) { const float tb = t - (float) b * cspr; if (tb >= 0.0f) e = maxf (e, expf_ (-tb / (b == 3 ? cdec : 0.004f)) * (b == 3 ? 0.85f : 1.0f)); }
                        y = stage (bp * 2.2f * e * (1.0f + fbam * 0.6f * bus), pdrv * vg * (1.0f + 0.4f * acc), vb) * 1.1f;
                        alive = t < 3.0f * cspr + 0.002f ? 1.0f : e;
                    }
                    else                                                                // MARACAS
                    {
                        v.s[4] += 0.7f * (nz - v.s[4]);
                        const float hp = nz - v.s[4];
                        e = (t < 0.004f ? t / 0.004f : 1.0f) * expf_ (-t / mdec);
                        y = hp * e * 0.9f;
                        alive = e;
                    }
                    y *= lc;
                    break;
                }
                case V8_CH: case V8_OH: case V8_CY:
                {
                    const float spread = vi == V8_CY ? 0.92f : 1.0f;
                    float m = 0.0f;
                    for (int q = 0; q < 6; ++q)
                    {
                        v.ph[q] += METAL[q] * met * spread * dt + fbfm * 0.01f * bus; v.ph[q] -= sk::floorf_ (v.ph[q]);
                        m += sq (v.ph[q]);
                    }
                    m *= 1.0f / 6.0f;
                    float x, a;
                    if (vi == V8_CY)
                    {
                        float l1, b1, l2, b2; svf (cLo, v.s, m, l1, b1); svf (cHi, v.s + 2, m, l2, b2);
                        const float dl = 0.3f + 2.5f * kp[H_CY] * kp[H_CY], tn = kp[H_CYT];
                        x = (b1 * (1.0f - 0.6f * tn) * expf_ (-t / dl) + b2 * (0.4f + 0.6f * tn) * expf_ (-t / (dl * 0.45f))) * 2.4f;
                        a = (t < 0.0008f ? t / 0.0008f : 1.0f) * expf_ (-t / dl);
                    }
                    else
                    {
                        float lp, bp; svf (hBp, v.s, m, lp, bp);
                        v.s[4] += 0.5f * (bp - v.s[4]);
                        x = (bp - v.s[4]) * 3.0f;
                        const float dc = vi == V8_CH ? 0.012f + 0.06f * kp[H_CH] : 0.08f + 0.6f * kp[H_OH] * kp[H_OH];
                        a = (t < 0.0005f ? t / 0.0005f : 1.0f) * expf_ (-t / dc);
                        x *= a;
                    }
                    if (v.choke < 1.0f) { v.choke *= 0.995f; x *= v.choke; a *= v.choke; if (v.choke < 0.01f) a = 0.0f; }
                    y = tanhA (x * (1.0f + fbam * 0.4f * bus) * (1.0f + volt)) * 0.8f;
                    alive = a; y *= lh;
                    break;
                }
                case V8_CB:
                {
                    v.ph[0] += 540.0f * cbf * dt + fbfm * 0.01f * bus; v.ph[0] -= sk::floorf_ (v.ph[0]);
                    v.ph[1] += 800.0f * cbf * dt; v.ph[1] -= sk::floorf_ (v.ph[1]);
                    float lp, bp; svf (cbBp, v.s, 0.5f * (sq (v.ph[0]) + sq (v.ph[1])), lp, bp);
                    const float a = (t < 0.0005f ? t / 0.0005f : 1.0f) * (0.7f * expf_ (-t / 0.012f) + 0.3f * expf_ (-t / (0.08f + 0.4f * kp[H_CBD])));
                    y = stage (bp * 2.4f * a * (1.0f + fbam * 0.5f * bus), vg * (1.0f + 0.4f * acc), vb);
                    alive = a; y *= lh;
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
        const float a = absf (sum);
        d.fast += (a > d.fast ? fA : fR) * (a - d.fast);
        d.slow += (a > d.slow ? sA : sR) * (a - d.slow);
        if (punch > 0.004f) sum *= minf (1.0f + punch * 3.0f * maxf (0.0f, d.fast - d.slow) / (d.slow + 0.02f), 4.0f);
        if (sat > 0.004f || volt > 0.6f) sum = d.os.process (sum, [&] (float u) { return tanhA (u * satG + vb * 0.5f) - tanhA (vb * 0.5f); }) * satN;
        out[i] = sum * vol;
    }
    for (int vi = 0; vi < V8_VOICES; ++vi) d.lvl[vi] = maxf (pk[vi], d.lvl[vi] * 0.85f);
    if (absf (d.fast) < 1e-20f) d.fast = 0.0f; if (absf (d.slow) < 1e-20f) d.slow = 0.0f;
}

} // namespace kv

// KOLLEKTIV — what EPROM, HALO and CHOIR need from the rest of IMPAKT's engine: the scale quantiser (sk_vintage.cpp's
// qPitch, qInterval; sk_engine.cpp's quantMask, harmMask, harmRoot) and CHOIR's SPACE, the VERB machine's network
// (sk_fx.cpp's fxSetup, VERB case, and fxVerb), copied unchanged; and (0.2.0) SY·RAW, sk_engine.cpp's machine,
// copied unchanged. IMPAKT (c) Yoann, GPL-3.0.
#include "sk_engine.h"

namespace sk {

namespace {
inline int nextPow2 (int x) { int p = 1; while (p < x) p <<= 1; return p; }
inline double floord_ (double x) { return __builtin_floor (x); }
inline double maxd_ (double a, double b) { return a > b ? a : b; }
inline double mind_ (double a, double b) { return a < b ? a : b; }

// cubic Hermite between b[i] and b[i + 1], f in [0, 1]
inline float hermR (const float* b, int mask, int i, float f)
{
    const float xm1 = b[(i - 1) & mask], x0 = b[i & mask], x1 = b[(i + 1) & mask], x2 = b[(i + 2) & mask];
    const float c1 = 0.5f * (x1 - xm1);
    const float c2 = xm1 - 2.5f * x0 + 2.0f * x1 - 0.5f * x2;
    const float c3 = 0.5f * (x2 - xm1) + 1.5f * (x0 - x1);
    return ((c3 * f + c2) * f + c1) * f + x0;
}
// d samples behind the write index w (d >= 3: the four points are all written)
inline float readBehind (const float* b, int mask, int w, float d)
{
    const int di = (int) d;
    const float fd = d - (float) di;
    return hermR (b, mask, w - di - 1, 1.0f - fd);
}
// the same, linear (for the lengths that hardly move: the cheaper read)
inline float readBehindL (const float* b, int mask, int w, float d)
{
    const int di = (int) d;
    const float fd = d - (float) di, a = b[(w - di) & mask], c = b[(w - di - 1) & mask];
    return a + (c - a) * fd;
}
inline float readBehindD (const float* b, int mask, int w, double d)
{
    const int di = (int) d;
    const float fd = (float) (d - (double) di);
    return hermR (b, mask, w - di - 1, 1.0f - fd);
}
// a buffer of length L (any), read at an absolute position (a double) with Hermite
inline float readAbs (const float* b, int L, double pos)
{
    double q = pos - floord_ (pos / (double) L) * (double) L;
    int i = (int) q; if (i >= L) i = L - 1;
    const float f = (float) (q - (double) i);
    const int im1 = i > 0 ? i - 1 : L - 1, i1 = i + 1 < L ? i + 1 : 0, i2 = i1 + 1 < L ? i1 + 1 : 0;
    const float xm1 = b[im1], x0 = b[i], x1 = b[i1], x2 = b[i2];
    const float c1 = 0.5f * (x1 - xm1);
    const float c2 = xm1 - 2.5f * x0 + 2.0f * x1 - 0.5f * x2;
    const float c3 = 0.5f * (x2 - xm1) + 1.5f * (x0 - x1);
    return ((c3 * f + c2) * f + c1) * f + x0;
}
inline float onePole (float hz, float sr) { return 1.0f - expf_ (-TWO_PI * minf (hz, 0.45f * sr) / sr); }

// Walsh-Hadamard of 8 (orthonormal: energy kept)
inline void had8 (float* a)
{
    for (int h = 1; h < 8; h <<= 1)
        for (int i = 0; i < 8; i += h << 1)
            for (int j = i; j < i + h; ++j) { const float x = a[j], y = a[j + h]; a[j] = x + y; a[j + h] = x - y; }
    for (int i = 0; i < 8; ++i) a[i] *= 0.35355339f;
}

// VERB: the lines at SIZE = 1 (ms: primes, no common resonance; the even ones left, the odd ones right), the allpass
// in front of each (under 15 ms), the early reflections (where each line is tapped, how loud), how the input goes in
const float VMS[FX_VL]   = { 151.0f, 163.0f, 181.0f, 193.0f, 211.0f, 227.0f, 241.0f, 257.0f };
const float VAPMS[FX_VL] = { 4.3f, 5.3f, 6.1f, 7.3f, 8.9f, 10.1f, 11.3f, 13.7f };
const float VTAP[2] = { 0.37f, 0.71f }, VTAPG[2] = { 0.42f, 0.28f };
const float VIN[FX_VL]  = { 1, 1, -1, 1, 1, -1, -1, -1 };
const float VOS[FX_VL]  = { 1, 1, 1, -1, -1, 1, -1, -1 };      // (the signs the lines come out with)
// ECHO: the zones (s), its halo's allpasses (ms), the tempo's divisions (16ths)
} // namespace

float qPitch (float st, float baseHz, u32 mask)
{
    mask &= 0xFFFu;
    if (! mask) return st;
    const float m = 69.0f + 12.0f * log2f_ (baseHz * (1.0f / 440.0f)) + st;
    const int n0 = (int) floorf_ (m + 0.5f);
    int best = n0; float bd = 1e9f;
    for (int d = -6; d <= 6; ++d)
    {
        const int nn = n0 + d;
        const int pc = ((nn % 12) + 12) % 12;
        if (! ((mask >> pc) & 1u)) continue;
        const float dist = absf ((float) nn - m);
        if (dist < bd - 1e-4f) { bd = dist; best = nn; }
    }
    return st + ((float) best - m);
}

// an interval over a note on the scale (st, semitones from baseHz), counted in steps of the scale: a third stays the
// scale's third (major or minor as the degree has it), a fifth its fifth, an octave an octave. Where that lands on a
// tritone, a minor second or a major seventh over the note (and that is not what was asked), a step either way
// instead: the one nearer the interval asked, up on a tie (a scale with fewer notes, a chord's: its steps the same way)
float qInterval (float st, int semi, float baseHz, u32 mask)
{
    mask &= 0xFFFu;
    if (! mask) return st + (float) semi;
    int L = 0; for (int c = 0; c < 12; ++c) L += (mask >> c) & 1u;
    if (L < 2 || semi == 0) return semi == 0 ? st : qPitch (st + (float) semi, baseHz, mask);
    const float m = 69.0f + 12.0f * log2f_ (baseHz * (1.0f / 440.0f)) + st;
    const int n0 = (int) floorf_ (m + 0.5f);
    auto in = [mask] (int n) { return ((mask >> (((n % 12) + 12) % 12)) & 1u) != 0u; };
    auto walk = [&] (int k) { int n = n0; const int d = k > 0 ? 1 : -1; for (int i = 0; i != k; i += d) { int g = 0; do n += d; while (! in (n) && ++g < 12); } return n; };
    auto bad = [] (int iv) { const int a = ((iv % 12) + 12) % 12; return a == 1 || a == 6 || a == 11; };
    const float sf = (float) semi * (float) L / 12.0f;
    const int steps = sf >= 0.0f ? (int) floorf_ (sf + 0.5f) : -(int) floorf_ (-sf + 0.5f);
    int n = walk (steps);
    if (bad (n - n0) && ! bad (semi))
    {
        const int up = walk (steps + 1), dn = walk (steps - 1);
        const bool ub = bad (up - n0), db = bad (dn - n0);
        const int du = up - n0 - semi < 0 ? semi - (up - n0) : up - n0 - semi, dd = dn - n0 - semi < 0 ? semi - (dn - n0) : dn - n0 - semi;
        if (! ub && (db || du <= dd)) n = up;
        else if (! db) n = dn;
    }
    return st + (float) (n - n0);
}

u32 Engine::quantMask() const
{
    if (qsrc >= 0 && qsrc < NUM_TRACKS)
    {
        const Track& s = tr[qsrc];
        const int m = machineOf (s.p[P_MACH]);
        if (m == M_HALO && (s.chordPc & 0xFFFu)) return s.chordPc & 0xFFFu;
    }
    return scaleMask & 0xFFFu;
}
u32 Engine::harmMask (int ti) const
{
    return ti == qsrc ? scaleMask & 0xFFFu : quantMask();
}
int Engine::harmRoot (int ti) const
{
    if (qsrc < 0 || qsrc == ti || qsrc >= NUM_TRACKS) return -1;
    const Track& s = tr[qsrc];
    const int m = machineOf (s.p[P_MACH]);
    return m == M_HALO && (s.chordPc & 0xFFFu) ? s.chordRoot : -1;
}

void Engine::fxSetup (FxState& f, int m)
{
    // (IMPAKT's fxSetup, its VERB case: the only network KOLLEKTIV runs)
    f.kind = m; f.sr = sr;
    int used = 0;
    {
        int lm = nextPow2 ((int) (0.5f * sr) + 8), pl = nextPow2 ((int) (1.1f * sr) + 8);
        const int ap = mini (4096, nextPow2 ((int) (0.03f * sr) + 8)), sh = 4096;
        while (FX_VL * lm + 2 * pl + FX_VL * ap + FX_VSH * sh > FX_MEM && lm > 4096) { lm >>= 1; if (pl > 2 * lm) pl >>= 1; }
        f.vLmax = lm; f.vLmask = lm - 1;
        f.vPre0 = FX_VL * lm; f.vPreMask = pl - 1;
        f.vApMax = ap; f.vApMask = ap - 1; f.vAp0 = f.vPre0 + 2 * pl;
        f.vSh0 = f.vAp0 + FX_VL * ap; f.vShMask = sh - 1;
        used = f.vSh0 + FX_VSH * sh;
        f.vW = f.vPreW = 0; f.vGq = 0;
        for (int j = 0; j < FX_VL; ++j)
        {
            f.vDSm[j] = -1.0f; f.vASm[j] = -1.0f; f.vLp[j] = f.vHp[j] = f.vLo[j] = 0.0f;
            for (int k = 0; k < FX_VG; ++k) f.vGr[j][k] = f.rng.bi();
        }
        for (int k = 0; k < FX_VSH; ++k) f.vShF[k] = 0.0f;
        f.vPh = 0.0f; f.vGPh = 0.0f; f.vShPh = 0.0f; f.vShMix = 0.0f; f.vPreSm = -1.0f; f.vFrz = 0.0f; f.vRev = 0.0f; f.vRvAge = 0.0f;
        f.vHpIn[0] = f.vHpIn[1] = 0.0f; f.vTlo[0] = f.vTlo[1] = 0.0f; f.vRt = 0.0f; f.vSize = 0.0f;
    }
    for (int i = 0; i < used; ++i) f.mem[i] = 0.0f;
}

static float fxVerbGain (float v)
{
    if (v >= 0.8f) return 1.0f + 0.25f * (v - 0.8f) / 0.2f;
    const float u = 1.0f - v / 0.8f;
    return 1.0f - 0.92f * u * sqrtf_ (u);
}
// the saturation before the matrix: a cubic, unity at small levels, flat at th (2/3 th out)
static inline float vSat (float x, float th, float ith)
{
    float u = x * ith; u = u > 1.0f ? 1.0f : (u < -1.0f ? -1.0f : u);
    return th * (u - u * u * u * (1.0f / 3.0f));
}
// SHFT: what half the lines are shifted by a pass (semitones): none at the left, then from an octave down to one up
// (10 cents either side of none: a detune)
const float VSHIFT[13] = { 0.0f, -12.0f, -7.0f, -5.0f, -3.0f, -1.0f, -0.1f, 0.1f, 1.0f, 3.0f, 5.0f, 7.0f, 12.0f };

void Engine::fxVerb (FxState& f, const float* P, const float* xL, const float* xR, const float* g, float* wL, float* wR, int n)
{
    float* mem = f.mem;
    const float size = P[P_B], absorb = P[P_D], tilt = (P[P_TUNE] - 0.5f) * 2.0f;
    const float speed = P[P_XA], depth = P[P_XB], pre = P[P_XC], shape = P[P_XD], bass = P[P_XF];
    const int act = idxOf (P[P_XE], 3), shi = idxOf (P[P_XG], 13);
    const float frzT = act == 1 ? f.gestF : 0.0f, revT = act == 2 ? f.gestF : 0.0f;
    // SIZE: from a cupboard (lines of a millisecond: metal, combs) to a stadium; the allpasses shrink with it more slowly
    const float scale = 0.004f * powf_ (250.0f, size), aScale = powf_ (scale, 0.7f);
    const float lim = (float) (f.vLmax - 8), alim = (float) (f.vApMax - 4);
    float dT[FX_VL], aT[FX_VL];
    for (int j = 0; j < FX_VL; ++j)
    {
        dT[j] = clampf (VMS[j] * 0.001f * sr * scale, 3.0f, lim * 0.48f); if (f.vDSm[j] < 0.0f) f.vDSm[j] = dT[j];
        aT[j] = clampf (VAPMS[j] * 0.001f * sr * aScale, 1.5f, alim); if (f.vASm[j] < 0.0f) f.vASm[j] = aT[j];
    }
    const float g0 = fxVerbGain (P[P_C]);
    {
        float L = 0.0f; for (int j = 0; j < FX_VL; ++j) L += f.vDSm[j] + f.vASm[j];
        L *= 1.0f / (float) FX_VL;
        f.vRt = g0 >= 0.9999f ? -1.0f : 3.0f * L / (-0.30103f * log2f_ (maxf (g0, 1e-4f)) * sr);
        f.vSize = f.vDSm[FX_VL - 1] / sr * 1000.0f;
    }
    // ABSRB: the branches' low-pass, 20 kHz down to 250 Hz; BASS: under 220 Hz the tail lasts up to 4 times longer
    const float cD0 = onePole (20000.0f * powf_ (0.0125f, absorb), sr), cLo = onePole (220.0f, sr);
    const float mult = powf_ (4.0f, bass), gLo0 = g0 >= 1.0f ? g0 : powf_ (g0, 1.0f / mult);
    const float cH = onePole (4.0f, sr), cIn = onePole (25.0f, sr);
    const float apG = 0.55f, th = 0.85f, ith = 1.0f / th;
    // the modulation: 0.1 .. 30 Hz; its depth up to the whole length of each line; SHAPE from the sine (each line an
    // eighth of a turn from the next) to grains of random lengths (four on each line, raised cosines, one starting
    // every quarter of the period)
    const float hz = 0.1f * powf_ (300.0f, speed), inc = hz / sr, dep = depth * depth * 0.97f;
    const float shp = clampf (shape, 0.0f, 1.0f);
    // SHFT: two heads over 50 ms windows on each of the last four lines, half their sound shifted (the shift's share
    // fading in and out), going up through a low-pass (7 kHz: it shimmers, it does not screech), going down through a
    // high-pass (90 Hz: it falls, it does not rumble)
    const float ratio = exp2f_ (VSHIFT[shi] * (1.0f / 12.0f)), shW = minf (0.05f * sr, (float) f.vShMask - 8.0f);
    const float shInc = (1.0f - ratio) / shW, shT = shi == 0 ? 0.0f : 0.5f;
    const bool shUp = ratio > 1.0f;
    const float cSh = shUp ? onePole (7000.0f, sr) : onePole (60.0f, sr);
    // (the size slides: a sweep bends the tail, a jump knocks it; the pre-delay too)
    const float kS = 1.0f - expf_ (-1.0f / (0.03f * sr)), kP = 1.0f - expf_ (-1.0f / (0.05f * sr)), kF = 1.0f - expf_ (-1.0f / (0.03f * sr));
    const float preT = pre * pre * 0.5f * sr;
    if (f.vPreSm < 0.0f) f.vPreSm = preT;
    const float gt = exp2f_ (tilt), glo = 1.0f / gt, cT = onePole (650.0f, sr);
    float* preL = mem + f.vPre0;
    float* preR = preL + (f.vPreMask + 1);
    for (int i = 0; i < n; ++i)
    {
        // the input, its low end cleaned, the pre-delay (REV: read backwards, two heads crossfading)
        float xl = xL[i] * g[i], xr = xR[i] * g[i];
        f.vHpIn[0] += cIn * (xl - f.vHpIn[0]); xl -= f.vHpIn[0];
        f.vHpIn[1] += cIn * (xr - f.vHpIn[1]); xr -= f.vHpIn[1];
        preL[f.vPreW] = xl; preR[f.vPreW] = xr;
        f.vPreSm += kP * (preT - f.vPreSm);
        f.vRev += kF * (revT - f.vRev);
        float pl = xl, pr = xr;
        if (f.vPreSm >= 1.0f) { pl = readBehind (preL, f.vPreMask, f.vPreW + 1, f.vPreSm + 1.0f); pr = readBehind (preR, f.vPreMask, f.vPreW + 1, f.vPreSm + 1.0f); }
        if (f.vRev > 0.001f)
        {
            const float Ls = clampf (maxf (f.vPreSm, 0.15f * sr), 64.0f, 0.45f * (float) (f.vPreMask + 1));
            f.vRvAge += 1.0f / Ls; if (f.vRvAge >= 1.0f) f.vRvAge -= 1.0f;
            float rl = 0.0f, rr = 0.0f;
            for (int h = 0; h < 2; ++h)
            {
                float a = f.vRvAge + 0.5f * (float) h; if (a >= 1.0f) a -= 1.0f;
                const float w = sin2pi (0.5f * a), w2 = w * w, d = 2.0f * a * Ls + 3.0f;
                rl += w2 * readBehind (preL, f.vPreMask, f.vPreW + 1, d); rr += w2 * readBehind (preR, f.vPreMask, f.vPreW + 1, d);
            }
            pl += (rl - pl) * f.vRev; pr += (rr - pr) * f.vRev;
        }
        f.vPreW = (f.vPreW + 1) & f.vPreMask;
        // the modulation's clocks
        f.vPh += inc; if (f.vPh >= 1.0f) f.vPh -= 1.0f;
        f.vGPh += inc; if (f.vGPh >= 1.0f) f.vGPh -= 1.0f;
        const int q = (int) (f.vGPh * (float) FX_VG);
        if (q != f.vGq) { f.vGq = q; for (int j = 0; j < FX_VL; ++j) f.vGr[j][q] = f.rng.bi(); }   // a new grain on layer q
        float gw[FX_VG];
        for (int k = 0; k < FX_VG; ++k) { float a = f.vGPh - (float) k / (float) FX_VG; if (a < 0.0f) a += 1.0f; gw[k] = 0.25f - 0.25f * cos2pi (a); }   // (they sum to 1)
        // FREEZE: no loss, no input, the walls open
        f.vFrz += kF * (frzT - f.vFrz);
        const float frz = f.vFrz, cD = cD0 + (1.0f - cD0) * frz, gl = g0 + (1.0f - g0) * frz, gLo = gLo0 + (1.0f - gLo0) * frz;
        float y[FX_VL], z[FX_VL], er[FX_VL];
        for (int j = 0; j < FX_VL; ++j)
        {
            f.vDSm[j] += kS * (dT[j] - f.vDSm[j]);
            f.vASm[j] += kS * (aT[j] - f.vASm[j]);
            const float D = f.vDSm[j];
            const float* lj = mem + j * f.vLmax;
            float ys = 0.0f, yg = 0.0f;
            if (shp < 0.999f) ys = readBehind (lj, f.vLmask, f.vW, clampf (D * (1.0f + dep * sin2pi (f.vPh + 0.125f * (float) j)), 3.0f, lim));
            if (shp > 0.001f) for (int k = 0; k < FX_VG; ++k) yg += gw[k] * readBehindL (lj, f.vLmask, f.vW, clampf (D * (1.0f + dep * f.vGr[j][k]), 3.0f, lim));
            const float yj = ys + (yg - ys) * shp;
            y[j] = yj;
            // the early reflections: the line tapped on its way (they follow SIZE too)
            er[j] = VTAPG[0] * readBehindL (lj, f.vLmask, f.vW, maxf (3.0f, D * VTAP[0])) + VTAPG[1] * readBehindL (lj, f.vLmask, f.vW, maxf (3.0f, D * VTAP[1]));
            // the branch: its absorption, its DC out, its gain (the lows their own), the saturation
            f.vLp[j] += cD * (yj - f.vLp[j]);
            float zj = f.vLp[j];
            f.vHp[j] += cH * (zj - f.vHp[j]); zj -= f.vHp[j];
            f.vLo[j] += cLo * (zj - f.vLo[j]);
            z[j] = vSat (f.vLo[j] * gLo + (zj - f.vLo[j]) * gl, th, ith);
        }
        // the matrix (Hadamard, lossless)
        had8 (z);
        // SHFT: the last four lines shifted in pitch, a pass at a time (the others not: they mix)
        f.vShMix += kF * (shT - f.vShMix);
        if (f.vShMix > 0.0005f)
        {
            f.vShPh += shInc; if (f.vShPh >= 1.0f) f.vShPh -= 1.0f; if (f.vShPh < 0.0f) f.vShPh += 1.0f;
            for (int s2 = 0; s2 < FX_VSH; ++s2)
            {
                float* sb = mem + f.vSh0 + s2 * (f.vShMask + 1);
                const int j = FX_VL - FX_VSH + s2;
                sb[f.vW & f.vShMask] = z[j];
                float ysh = 0.0f;
                for (int h = 0; h < 2; ++h)
                {
                    float a = f.vShPh + 0.5f * (float) h + 0.23f * (float) s2; a -= floorf_ (a);
                    const float w = sin2pi (0.5f * a);
                    ysh += w * w * readBehindL (sb, f.vShMask, f.vW + 1, 2.0f + a * shW);
                }
                f.vShF[s2] += cSh * (ysh - f.vShF[s2]);
                ysh = shUp ? f.vShF[s2] : ysh - f.vShF[s2];
                z[j] += (ysh - z[j]) * f.vShMix;
            }
        }
        // the input (the left into the even lines, the right into the odd ones), the allpass in front of each line
        const float il = pl * 0.5f * (1.0f - frz), ir = pr * 0.5f * (1.0f - frz), den = (i & 1) ? 1e-18f : -1e-18f;
        for (int j = 0; j < FX_VL; ++j)
        {
            float* ap = mem + f.vAp0 + j * f.vApMax;
            const float a = z[j] + VIN[j] * ((j & 1) ? ir : il);
            const float v = readBehindL (ap, f.vApMask, f.vW, f.vASm[j]), u = a + apG * v;
            ap[f.vW & f.vApMask] = u;
            mem[j * f.vLmax + (f.vW & f.vLmask)] = v - apG * u + den;
        }
        f.vW = (f.vW + 1) & f.vLmask;          // (the allpasses' and shifters' buffers divide the lines': one index)
        // out: the even lines left, the odd ones right, each with its reflections
        float L = 0.0f, R = 0.0f;
        for (int j = 0; j < FX_VL; j += 2) L += VOS[j] * (1.0f * y[j] + 0.78f * er[j]);
        for (int j = 1; j < FX_VL; j += 2) R += VOS[j] * (1.0f * y[j] + 0.78f * er[j]);
        f.vTlo[0] += cT * (L - f.vTlo[0]); L = f.vTlo[0] * glo + (L - f.vTlo[0]) * gt;
        f.vTlo[1] += cT * (R - f.vTlo[1]); R = f.vTlo[1] * glo + (R - f.vTlo[1]) * gt;
        wL[i] = L; wR[i] = R;
    }
    for (int j = 0; j < FX_VL; ++j) if (isBad (f.vLp[j]) || isBad (f.vHp[j]) || isBad (f.vLo[j])) { fxSetup (f, M_FXVERB); return; }
}

// ----------------------------------------------------------------- ECHO
// ----------------------------------------------------------------- SY·RAW (0.2.0)
// IMPAKT sk_engine.cpp, machineRender's M_SY_RAW case and the helpers it calls (ampTick, oscSawPulse, acCouple), copied
// unchanged; tuneSt (TUNE, the note, the quantiser) comes from the caller as IMPAKT's machineRender has it
namespace {
inline float ampTickR (Voice& v, float attInc, float coef)
{
    if (v.astage == 0)      { v.aenv += attInc; if (v.aenv >= 1.0f) { v.aenv = 1.0f; v.astage = 1; } }
    else if (v.astage == 1) { if (v.aHoldLeft > 0.0f) v.aHoldLeft -= 1.0f; else v.astage = 2; }
    else                    v.aenv *= v.hrel > 0.0f ? v.hrel : coef;      // (DEC on HOLD: the gate shut, its release)
    return v.ecrv < 0.9995f ? envCurve (v.aenv, v.astage, v.ecrv) : v.aenv;
}
inline float oscSawPulse (float ph, float dt, float wave, float pw)
{
    float saw = 2.0f * ph - 1.0f - polyblep (ph, dt);
    float t2 = ph - pw; if (t2 < 0.0f) t2 += 1.0f;
    float pulse = (ph < pw ? 1.0f : -1.0f) + polyblep (ph, dt) - polyblep (t2, dt);
    return saw + (pulse - saw) * wave;
}
inline float acCouple (Voice& v, float x, float a1, float a2, float a3)
{
    const float v3 = x - v.acI2, v1 = a1 * v.acI1 + a2 * v3, v2 = v.acI2 + a2 * v.acI1 + a3 * v3;
    v.acI1 = 2.0f * v1 - v.acI1; v.acI2 = 2.0f * v2 - v.acI2;
    return x - 1.41421356f * v1 - v2;
}
} // namespace
#define AC(x) acCouple (v, (x), acA1, acA2, acA3)

void Engine::syrawRender (Voice& v, const float* P, float tuneSt, int n, float* out)
{
    const float isr = 1.0f / sr;
    // --- virtual analog: saw/pulse, detune, hard sync, swarm, sub
    {
        float f1 = 65.41f * semis (tuneSt);
        float wave = P[P_A];
        float cents = P[P_B] * P[P_B] * 50.0f;
        float sync = P[P_C];
        float swarm = P[P_D];
        float sub = P[P_E];
        float pw = 0.5f - P[P_F] * 0.45f;
        float r2 = semis (cents * 0.01f);
        if (sync > 0.01f) r2 *= 1.0f + sync * 7.0f;
        float dt1 = minf (f1 * isr, 0.45f), dt2 = minf (f1 * r2 * isr, 0.45f);
        float spc = (5.0f + swarm * 35.0f) * 0.01f;
        float swr[4] = { semis (spc), semis (-spc), semis (spc * 0.5f), semis (-spc * 0.5f) };
        float a = 1.0f / (0.0015f * sr);
        float dc = decayCoef (0.01f * powf_ (400.0f, P[P_DEC]), sr);
        for (int i = 0; i < n; ++i)
        {
            v.ph[0] += dt1;
            bool wrapped = false; float wfrac = 0.0f;
            if (v.ph[0] >= 1.0f) { v.ph[0] -= 1.0f; wrapped = true; wfrac = v.ph[0] / dt1; }
            float o1 = oscSawPulse (v.ph[0], dt1, wave, pw);
            if (sync > 0.01f && wrapped) v.ph[1] = wfrac * dt2;
            else { v.ph[1] += dt2; if (v.ph[1] >= 1.0f) v.ph[1] -= 1.0f; }
            float o2 = oscSawPulse (v.ph[1], dt2, wave, pw);
            v.ph[2] += dt1 * 0.5f; if (v.ph[2] >= 1.0f) v.ph[2] -= 1.0f;
            float sb = oscSawPulse (v.ph[2], dt1 * 0.5f, 1.0f, 0.5f);
            float sw = 0.0f;
            if (swarm > 0.001f)
                for (int k = 0; k < 4; ++k)
                {
                    float dk = minf (dt1 * swr[k], 0.45f);
                    v.ph[3 + k] += dk; if (v.ph[3 + k] >= 1.0f) v.ph[3 + k] -= 1.0f;
                    sw += 2.0f * v.ph[3 + k] - 1.0f - polyblep (v.ph[3 + k], dk);
                }
            float o = (o1 + o2) * 0.5f + sw * swarm * 0.22f + sb * sub * 0.6f;
            out[i] = AC (o) * 1.7f * ampTickR (v, a, dc);
            v.ns++;
        }
        v.level = v.aenv;
    }
}
#undef AC

} // namespace sk

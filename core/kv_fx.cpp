// KOLLEKTIV — FX: each track's insert chain, between its machine and its strip, in this order:
//
//   WARP    Mutable Instruments' Warps (core/mi, MIT) as MIFM1 plays it: the track crossed with another track, or with
//           Warps' own oscillator at the track's note. ALGORITHM sweeps its six cross-modulations (crossfade, fold,
//           analog ring, digital ring, XOR, comparator), TIMBRE their parameter, DRIVE A / B its two inputs' gains (6x
//           oversampled in Warps). The other track can be heard only through it (EAT) or as well (KEEP)
//   BITS    MIFM1's circuit bending (after OTO Machines' Biscuit): SHAPE (rectify, two dividers, fold, the 8-bit word's
//           halves swapped), CLOCK (a sample and hold on a multiple of the note: its aliasing in tune), BITS, MASK (the
//           word's bits muted or inverted), BAND (only the lows, or only the highs, bent), and BATTERY, KOLLEKTIV's: the
//           toy's dying battery, its rail sagging under the loud parts (a clip that comes down, the clock slowing),
//           browning out and crackling when it sags too far
//   GLITCH  a circuit-bent buffer (after Qu-Bit's Data Bender, as MIFM1 plays it): at each 16th, CHANCE that the track
//           stutters on its last SIZE; BEND turns each repeat lower and slower (a tape stopping) or higher; DROP, each
//           repeat's chance of an accident (backwards, or a hole). Drawn from the song's position: every player hears
//           the same glitches
//   DIRT    eight dirty circuits, 8x oversampled (REPLIK8's halfband cascade, flat to 20 kHz, ~90 dB down where it would
//           fold back): a silicon transistor stage, a germanium fuzz (starved by BIAS: it sputters), an op-amp into
//           diodes (its slew limit gives the grit), a triode, a wavefolder, an octave rectifier, a class-B amp's
//           crossover notch, a blown speaker. BIAS moves the operating point (even harmonics, starving), SAG the supply
//           giving way under the load (bloom, compression), TONE a tilt after, LOWS keeps the band under its frequency
//           out of the circuit (the bass stays round and deep, in phase with the rest: the split is made at 8x, its
//           two parts add up to the sound exactly)
//
// Each unit fades in and out (no click as it switches), keeps the track's level (what comes out followed against
// what went in), and works in stereo when the track has a side (HALO's WIDE, CHOIR's SPACE, JUNO's chorus).
//
// (c) Yoann — GPL-3.0. The bits after MIFM1's engine.cc (MPL-2.0, Yoann); Warps MIT (Emilie Gillet).
#include "kv_fx.h"
#include "sk_math.h"
#include "Oversampler.h"
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <new>

extern "C" {
unsigned kvw_size (void);
void kvw_init (void* mem, float sr);
void kvw_set (void* v, float algorithm, float timbre, float level1, float level2, int osc, float note);
void kvw_render (void* v, const float* car, const float* mod, float* out, unsigned n);
}

namespace kv {

using sk::clampf; using sk::absf; using sk::maxf; using sk::minf; using sk::idxOf; using sk::exp2f_; using sk::expf_; using sk::powf_;

namespace {

enum { CH = 32, GL_LEN = 1 << 17, GL_MASK = GL_LEN - 1, WDLY = 32 };
inline unsigned hash32 (unsigned x) { x ^= x >> 16; x *= 0x7FEB352Du; x ^= x >> 15; x *= 0x846CA68Bu; x ^= x >> 16; return x; }
inline float u01 (unsigned h) { return (float) (h >> 8) * (1.0f / 16777216.0f); }
inline float dbg (float db) { return exp2f_ (db * 0.16609640f); }
inline float bip (float v) { return (v - 0.5f) * 2.0f; }
inline float tanhA (float x) { if (x > 3.0f) return 1.0f; if (x < -3.0f) return -1.0f; const float x2 = x * x; return x * (27.0f + x2) / (27.0f + 9.0f * x2); }

// a state-variable filter (A. Simper's, trapezoidal): its coefficients, its state
struct SvfC { float a1 = 1.0f, a2 = 0.0f, a3 = 0.0f, k = 1.41421356f; };
struct Svf { float s1 = 0.0f, s2 = 0.0f; };
inline SvfC svfC (float fc, float sr, float k = 1.41421356f)
{
    const float g = sk::tanpi (clampf (fc / sr, 1e-6f, 0.45f));
    SvfC c; c.k = k; c.a1 = 1.0f / (1.0f + g * (g + k)); c.a2 = g * c.a1; c.a3 = g * c.a2; return c;
}
inline void svf (const SvfC& c, Svf& s, float x, float& lp, float& bp)
{
    const float v3 = x - s.s2, v1 = c.a1 * s.s1 + c.a2 * v3, v2 = s.s2 + c.a2 * s.s1 + c.a3 * v3;
    s.s1 = 2.0f * v1 - s.s1; s.s2 = 2.0f * v2 - s.s2; lp = v2; bp = v1;
}
inline void svfClean (Svf& s) { if (absf (s.s1) < 1e-20f) s.s1 = 0.0f; if (absf (s.s2) < 1e-20f) s.s2 = 0.0f; if (sk::isBad (s.s1) || sk::isBad (s.s2)) s.s1 = s.s2 = 0.0f; }

// the level kept (MIFM1's level_glide): what goes in and out, followed; the gain that brings one to the other (down as
// far as it takes, up `up` at most), glided from chunk to chunk
struct Keep { float fi = 0.0f, fo = 0.0f, g = 1.0f; };
inline void keep (Keep& k, float ei, float eo, float a, float up)
{
    k.fi += (ei - k.fi) * a; k.fo += (eo - k.fo) * a;
    const float t = k.fo > 1e-9f ? minf (sk::sqrtf_ (k.fi / k.fo), up) : 1.0f;
    k.g += (t - k.g) * 0.3f;
    if (k.fi < 1e-20f) k.fi = 0.0f; if (k.fo < 1e-20f) k.fo = 0.0f;
}

// ---------------------------------------------------------------- BITS (MIFM1's, and the battery)
enum { BS_OFF = 0, BS_RECT, BS_DOWN, BS_DOWN3, BS_FOLD, BS_SWAP };
const unsigned char MASK_INV[FB_MASKS] = { 0x00, 0x00, 0x03, 0x00, 0x55, 0x00, 0x18, 0x40, 0x80, 0x00, 0x00, 0x00 };
const unsigned char MASK_CUT[FB_MASKS] = { 0x00, 0x03, 0x00, 0x2A, 0x00, 0x18, 0x00, 0x00, 0x00, 0x80, 0x1F, 0x55 };
const float CLOCK_RATIO[FB_CLOCKS - 1] = { 48.0f, 32.0f, 24.0f, 16.0f, 12.0f, 8.0f, 6.0f, 4.0f, 3.0f, 2.0f };
struct BitsCh
{
    float hold = 0.0f, cnt = 0.0f; int pos = 0, zc = 0;
    float dx = 0.0f, dy = 0.0f;                 // the coupling capacitor
    Svf band;
    float env = 0.0f, cutG = 1.0f; int cut = 0, rest = 0;   // the battery: its load, a brown-out (samples left), its gain
};
struct BitsSet { int on, shape, mask, dc, band; float rate, steps, batt, mix, bandHz; SvfC bc; };
inline float bitsWord (float x, int mask, int swap)
{
    const float s = x * 128.0f, f = sk::floorf_ (s);
    int w = (int) f; w = w < -128 ? -128 : w > 127 ? 127 : w;
    float frac = s - f;
    unsigned u = (unsigned) w & 0xFFu;
    if (swap) u = ((u << 4) | (u >> 4)) & 0xFFu;
    u = (u ^ MASK_INV[mask]) & ~(unsigned) MASK_CUT[mask] & 0xFFu;
    const int v = u >= 128u ? (int) u - 256 : (int) u;
    if (MASK_CUT[mask] & 1u) frac = 0.0f;
    return ((float) v + frac) * (1.0f / 128.0f);
}
inline float bitsShape (const BitsSet& g, BitsCh& c, float x)
{
    if (g.shape == BS_RECT) return 1.6f * absf (x);
    if (g.shape == BS_FOLD) { float u = (3.0f * x + 1.0f) * 0.25f; u -= sk::floorf_ (u); return 1.0f - 4.0f * absf (u - 0.5f); }
    if (! c.pos && x > 0.02f) c.pos = 1, ++c.zc; else if (c.pos && x < -0.02f) c.pos = 0;
    const int flip = g.shape == BS_DOWN ? (c.zc & 1) : (c.zc % 3 == 2);
    if (c.zc >= 6) c.zc -= 6;
    return flip ? -x : x;
}

// ---------------------------------------------------------------- GLITCH
const float GL_SIZE[FG_SIZES] = { 0.125f, 0.25f, 0.5f, 1.0f, 2.0f, 4.0f };   // in 16ths: 1/128 .. 1/4
struct Glitch
{
    int active = 0, rep = 0, hole = 0, rev = 0; long long step = -1;
    int origin = 0; float len = 0.0f, rd = 0.0f, speed = 1.0f, g = 0.0f;
    int count = 0;                              // (the screen's: stutters so far)
};

// ---------------------------------------------------------------- DIRT
enum { DM_OFF = 0, DM_TRANS, DM_GERM, DM_DIODE, DM_TUBE, DM_FOLD, DM_RECT, DM_XOVER, DM_BLOWN };
struct DirtCh
{
    dsp::Oversampler os;
    Svf lo1, lo2;                               // LOWS' low pass (two Butterworths: Linkwitz-Riley's 24 dB/oct)
    float sl = 0.0f, env = 0.0f, dcx = 0.0f, dcy = 0.0f, tl = 0.0f; unsigned rng = 0x1234567u;
};
struct DirtSet { int model, lows; float g0, g1, off, mix0, mix1, sag, dead, slew, lowG, highG, tc, sa, sr, dcR; SvfC lc; };
inline float dirtCurve (int m, float s, float& sl, unsigned& rng, const DirtSet& d)
{
    switch (m)
    {
        case DM_TRANS: return s >= 0.0f ? tanhA (s) : (expf_ (1.6f * maxf (s, -12.0f)) - 1.0f) * 0.625f;
        case DM_GERM:
        {
            const float a = absf (s) - d.dead; if (a <= 0.0f) return 0.0f;
            const float u = s > 0.0f ? a : -a;
            return u >= 0.0f ? 1.0f - expf_ (-u) : (expf_ (1.3f * maxf (u, -12.0f)) - 1.0f) * 0.77f;
        }
        case DM_DIODE:
        {
            const float dl = clampf (s - sl, -d.slew, d.slew); sl += dl;      // (the op-amp's slew)
            const float x = sl, x2 = x * x;
            return x / sk::sqrtf_ (sk::sqrtf_ (1.0f + x2 * x2));
        }
        case DM_TUBE:  return s >= 0.0f ? tanhA (s) : tanhA (0.6f * s) * 1.6667f;
        case DM_FOLD:  return sk::sin2pi (s * 0.15915494f);
        case DM_RECT:  { const float t = tanhA (s); return 0.35f * t + absf (tanhA (1.5f * s)) - 0.4f; }
        case DM_XOVER: { const float y = s - clampf (s, -d.dead, d.dead); return tanhA (1.2f * y); }
        case DM_BLOWN:
        {
            float y = tanhA (1.5f * s);
            const float a = absf (s);
            if (a > 0.8f) { rng = rng * 1664525u + 1013904223u; y += ((float) (rng >> 8) * (1.0f / 8388608.0f) - 1.0f) * (a - 0.8f) * 0.35f; }
            return clampf (y, -0.7f, 0.9f);
        }
        default: return s;
    }
}

} // namespace

struct TrackFx
{
    int t = 0; float sr = 44100.0f;
    // WARP
    void* warps = nullptr; float wOut[CH], wCar[CH], wDly[WDLY + CH]; int wSrc = 0; float wMix = 0.0f, wGate = 0.0f, wPk = 0.0f; Keep wKeep;
    // BITS
    BitsCh bc[2]; Keep bKeep; float bMix = 0.0f;
    // GLITCH
    float* gbuf[2] = { nullptr, nullptr }; int gw = 0; Glitch gl;
    // DIRT
    DirtCh dc[2]; Keep dKeep; float dMix = 0.0f, dLevel = 1.0f, dG = 1.0f; int dModel = DM_TRANS;
    // stereo: held a while after the side goes quiet (its tails)
    int stereo = 0, stereoHold = 0;
    float info[8];
};

TrackFx* fxNew (float sr, int t)
{
    TrackFx* f = new TrackFx();
    f->t = t; f->sr = sr;
    f->warps = std::malloc (kvw_size());
    kvw_init (f->warps, sr);
    std::memset (f->wDly, 0, sizeof (f->wDly));
    for (int c = 0; c < 2; ++c)
    {
        f->gbuf[c] = (float*) std::calloc (GL_LEN, sizeof (float));
        f->dc[c].os.prepare (8);
        f->dc[c].rng = 0x9E3779B9u * (unsigned) (t * 2 + c + 1);
    }
    std::memset (f->info, 0, sizeof (f->info));
    return f;
}

int fxWarpTrack (const float* P) { const int s = idxOf (P[FW_SRC], FW_SRCS); return s >= 4 ? s - 4 : -1; }
bool fxWarpEats (const float* P) { return fxWarpTrack (P) >= 0 && P[FW_HEAR] < 0.5f; }

// the screen's: WARP's mix, BITS' mix, GLITCH stuttering (its repeat, 0 none), DIRT's mix, the battery's rail, DIRT's
// sag, the level in, the level out
void fxInfo (TrackFx* f, float* out) { for (int i = 0; i < 8; ++i) out[i] = f->info[i]; }

void fxProcess (TrackFx* f, const float* P, float note, float* mid, float* side, int n, const FxCtx& c)
{
    float inPk = 0.0f;
    for (int i = 0; i < n; ++i) inPk = maxf (inPk, absf (mid[i]));
    const float sr = c.sr, inv = 1.0f / (float) n;

    // ============================================================ WARP
    {
        const int src = idxOf (P[FW_SRC], FW_SRCS);
        const float mixT = src > 0 ? P[FW_MIX] : 0.0f;
        // (the dry, delayed as Warps delays it)
        float* dl = f->wDly;
        std::memmove (dl, dl + n, sizeof (float) * WDLY);
        std::memcpy (dl + WDLY, mid, sizeof (float) * (size_t) n);
        if (mixT > 1e-4f || f->wMix > 1e-4f)
        {
            if (src > 0) f->wSrc = src;
            const int s = f->wSrc, osc = s >= 1 && s <= 3 ? s : 0, mt = s >= 4 ? s - 4 : -1;
            const float* mod = mt >= 0 && c.dry ? c.dry[mt] : nullptr;
            // Warps' own oscillator sounds while the song plays or the track does (stopped and quiet: it fades)
            f->wPk = maxf (inPk, f->wPk * 0.995f);
            const float gT = osc ? ((c.playing || f->wPk > 1e-4f) ? 1.0f : 0.0f) : 1.0f;
            const float pitch = (float) sk::idxOf (P[FW_PITCH], 49) - 24.0f;
            kvw_set (f->warps, P[FW_ALGO], P[FW_TIMB], 0.2f + 0.8f * P[FW_DRVA], 0.2f + 0.8f * P[FW_DRVB], osc, note + pitch);
            float zero[CH]; std::memset (zero, 0, sizeof (zero));
            if (osc) kvw_render (f->warps, zero, mid, f->wOut, (unsigned) n);
            else kvw_render (f->warps, mid, mod ? mod : zero, f->wOut, (unsigned) n);
            float ei = 0.0f, eo = 0.0f;
            for (int i = 0; i < n; ++i) { ei += mid[i] * mid[i] + (mod ? mod[i] * mod[i] : 0.0f); eo += f->wOut[i] * f->wOut[i]; }
            if (osc) ei = maxf (ei, eo * 0.25f);        // (the oscillator alone: no input to keep it to)
            keep (f->wKeep, ei, eo, 0.02f, 2.0f);
            const float m0 = f->wMix, g0 = f->wGate, g1 = g0 + (gT - g0) * 0.08f;
            for (int i = 0; i < n; ++i)
            {
                const float u = (float) (i + 1) * inv;
                const float m = m0 + (mixT - m0) * u, gg = g0 + (g1 - g0) * u;
                // (the dry as late as Warps: 11 samples, measured (tools/render_fx.mjs); its 6x converters, 72 taps each)
                const float d = dl[WDLY - 11 + i];
                mid[i] = d + m * (f->wOut[i] * f->wKeep.g * gg - d);
                side[i] *= 1.0f - m;
            }
            f->wMix = mixT; f->wGate = g1;
            if (f->wMix < 1e-4f) f->wMix = 0.0f;
        }
        f->info[0] = f->wMix;
    }

    // ============================================================ the rest in stereo if the track has a side
    float sPk = 0.0f;
    for (int i = 0; i < n; ++i) sPk = maxf (sPk, absf (side[i]));
    if (sPk > 1e-6f) { if (! f->stereo) { f->bc[1] = f->bc[0]; f->dc[1].os.reset(); f->dc[1].lo1 = f->dc[0].lo1; f->dc[1].lo2 = f->dc[0].lo2; } f->stereo = 1; f->stereoHold = (int) (sr * 0.5f); }
    else if (f->stereo) { f->stereoHold -= n; if (f->stereoHold <= 0) f->stereo = 0; }
    const int nc = f->stereo ? 2 : 1;
    float L[CH], R[CH];
    float* ch[2] = { L, R };
    if (nc == 2) for (int i = 0; i < n; ++i) { L[i] = mid[i] + side[i]; R[i] = mid[i] - side[i]; }
    else std::memcpy (L, mid, sizeof (float) * (size_t) n);
    bool touched = false;

    // ============================================================ BITS
    {
        BitsSet g;
        const int ci = idxOf (P[FB_CLOCK], FB_CLOCKS) - 1;
        g.rate = 1.0f;
        if (ci >= 0) g.rate = minf (1.0f, 440.0f * exp2f_ ((note - 69.0f) * (1.0f / 12.0f)) * CLOCK_RATIO[ci] / sr);
        const float cr = P[FB_BITS];
        g.steps = cr < 0.005f ? 0.0f : exp2f_ ((12.0f - 11.0f * cr) - 1.0f);
        g.mask = idxOf (P[FB_MASK], FB_MASKS); g.shape = idxOf (P[FB_SHAPE], FB_SHAPES);
        g.batt = P[FB_BATT] < 0.005f ? 0.0f : P[FB_BATT];
        const float b = bip (P[FB_BAND]);
        g.band = b < -0.04f ? -1 : b > 0.04f ? 1 : 0;
        if (g.band) { g.bandHz = g.band < 0 ? 18000.0f * powf_ (125.0f / 18000.0f, -b) : 20.0f * powf_ (400.0f, b); g.bc = svfC (g.bandHz, sr); }
        const int on = g.shape != BS_OFF || g.rate < 1.0f || g.steps > 0.0f || g.mask != 0 || g.batt > 0.0f;
        g.dc = g.shape == BS_RECT || g.shape == BS_SWAP || g.mask != 0;
        const float mixT = on ? P[FB_MIX] : 0.0f;
        if (mixT > 1e-4f || f->bMix > 1e-4f)
        {
            touched = true;
            const float m0 = f->bMix;
            const float atk = 1.0f - expf_ (-1.0f / (0.001f * sr)), rel = 1.0f - expf_ (-1.0f / ((0.25f - 0.15f * g.batt) * sr));
            float ei = 0.0f, eo = 0.0f, rail = 1.0f;
            for (int q = 0; q < nc; ++q)
            {
                BitsCh& s = f->bc[q];
                float* x = ch[q];
                for (int i = 0; i < n; ++i)
                {
                    const float in = x[i];
                    float p = in;
                    if (g.band)
                    {
                        float lp, bp; svf (g.bc, s.band, in, lp, bp);
                        p = g.band < 0 ? lp : in - 1.41421356f * bp - lp;
                    }
                    float y = p, rs = 1.0f;
                    // the battery: the load sags the rail (the clip comes down, the clock slows)
                    if (g.batt > 0.0f)
                    {
                        const float a = absf (p);
                        s.env += (a > s.env ? atk : rel) * (a - s.env);
                        rail = maxf (0.08f, 1.0f - g.batt * 0.92f * minf (1.0f, s.env * 1.7f));
                        rs = 0.3f + 0.7f * rail;
                    }
                    if (g.shape != BS_OFF && g.shape != BS_SWAP) y = bitsShape (g, s, y);
                    if (g.rate < 1.0f) { s.cnt += g.rate * rs; if (s.cnt >= 1.0f) { s.cnt -= 1.0f; s.hold = y; } y = s.hold; }
                    if (g.steps > 0.0f) y = sk::floorf_ (y * g.steps + 0.5f) / g.steps;
                    if (g.mask || g.shape == BS_SWAP) y = bitsWord (y, g.mask, g.shape == BS_SWAP);
                    if (g.dc) { const float z = y - s.dx + 0.99857f * s.dy; s.dx = y; s.dy = z; y = z; }
                    if (g.batt > 0.0f)
                    {
                        // the rail: a softer clip on the way down, harder on the way up (the battery's side)
                        y = y > 0.0f ? rail * tanhA (y / rail) : rail * 1.15f * tanhA (y / (rail * 1.15f));
                        // a brown-out: sagged too far, the toy cuts out for a few ms, its supply recovers, again
                        if (! s.cut && s.rest <= 0 && rail < 0.12f + 0.25f * g.batt * g.batt)
                        {
                            const unsigned h = hash32 ((unsigned) (s.env * 1e6f) ^ (unsigned) (f->t * 977 + q));
                            s.cut = (int) ((0.003f + 0.02f * u01 (h)) * sr); s.rest = (int) (0.03f * sr);
                        }
                        if (s.cut > 0) { if (--s.cut == 0) s.env *= 0.2f; }
                        else if (s.rest > 0) --s.rest;
                        s.cutG += ((s.cut > 0 ? 0.0f : 1.0f) - s.cutG) * 0.02f;
                        y *= s.cutG;
                        // crackle, where it sags
                        if (rail < 0.6f) { const unsigned h = hash32 ((unsigned) i * 2654435761u ^ (unsigned) (s.env * 4e6f)); if ((h & 1023u) < 6u) y += (u01 (h) - 0.5f) * (0.6f - rail) * g.batt * 0.5f; }
                    }
                    const float m = m0 + (mixT - m0) * (float) (i + 1) * inv;
                    const float y2 = p + m * (y - p);
                    ei += p * p; eo += y2 * y2;
                    x[i] = in - p + f->bKeep.g * y2;
                }
                svfClean (s.band);
                if (absf (s.dy) < 1e-20f) s.dy = 0.0f;
            }
            keep (f->bKeep, ei, eo, 0.015f, 1.41f);
            f->bMix = mixT < 1e-4f && m0 < 1e-3f ? 0.0f : mixT;
            f->info[4] = rail;
        }
        else f->info[4] = 1.0f;
        f->info[1] = f->bMix;
    }

    // ============================================================ GLITCH
    {
        const float chance = P[FG_CHANCE] < 0.005f ? 0.0f : P[FG_CHANCE];
        Glitch& gl = f->gl;
        float* b0 = f->gbuf[0]; float* b1 = f->gbuf[1];
        const float mixT = P[FG_MIX];
        if (chance > 0.0f || gl.active || gl.g > 1e-4f)
        {
            touched = true;
            const float spb = c.spb;
            const float bend = bip (P[FG_BEND]), drop = P[FG_DROP];
            const float mult = exp2f_ (-bend * 0.5f);     // (right: each repeat lower, slower)
            for (int i = 0; i < n; ++i)
            {
                // write what comes (both sides: a stutter that starts in stereo has its past), but not over a slice that
                // repeats (a long stutter would otherwise read itself rewritten)
                const bool frozen = gl.active && gl.rep >= 1;
                if (! frozen) b0[f->gw] = ch[0][i], b1[f->gw] = nc == 2 ? ch[1][i] : ch[0][i];
                // a 16th begins: the draw (the same on every player: the track, the step)
                if (c.playing)
                {
                    const double pos = c.pos16 + (double) i / (double) spb;
                    const long long st = (long long) std::floor (pos + 1e-6);
                    if (st != gl.step)
                    {
                        gl.step = st;
                        const float r = u01 (hash32 ((unsigned) st * 2654435761u ^ (unsigned) (f->t + 1) * 0x9E3779B9u ^ 0x5bd1e995u));
                        if (chance > 0.0f && r < chance * 0.75f)
                        {
                            if (! gl.active)
                            {
                                gl.active = 1; gl.rep = 0; gl.origin = f->gw; gl.rd = 0.0f; gl.speed = 1.0f; gl.hole = 0; gl.rev = 0;
                                gl.len = clampf (GL_SIZE[idxOf (P[FG_SIZE], FG_SIZES)] * spb, 64.0f, (float) (GL_LEN / 2));
                                gl.count++;
                            }
                        }
                        else gl.active = 0;
                    }
                }
                else gl.active = 0;
                float o0 = ch[0][i], o1 = nc == 2 ? ch[1][i] : o0;
                const float gT = gl.active ? mixT : 0.0f;
                gl.g += (gT - gl.g) * 0.03f;
                if (gl.g > 1e-4f)
                {
                    float w0 = 0.0f, w1 = 0.0f;
                    if (gl.active)
                    {
                        if (gl.rep == 0) { w0 = o0; w1 = o1; gl.rd += 1.0f; }       // (the slice, as it plays the first time)
                        else if (! gl.hole)
                        {
                            const float at = gl.rev ? gl.len - 1.0f - gl.rd : gl.rd;
                            const float fp = (float) gl.origin + at;
                            const int ip = (int) fp; const float fr = fp - (float) ip;
                            const int a = ip & GL_MASK, bq = (ip + 1) & GL_MASK;
                            const float left = (gl.len - gl.rd) / gl.speed, edge = minf (1.0f, minf (gl.rd / gl.speed, left) * (1.0f / 24.0f));
                            w0 = (b0[a] + fr * (b0[bq] - b0[a])) * edge;
                            w1 = (b1[a] + fr * (b1[bq] - b1[a])) * edge;
                            gl.rd += gl.speed;
                        }
                        else gl.rd += gl.speed;
                        if (gl.rd >= gl.len)
                        {
                            gl.rep++; gl.rd = 0.0f; gl.speed = clampf (gl.speed * mult, 0.125f, 4.0f);
                            const unsigned h = hash32 ((unsigned) gl.step * 0x27d4eb2du ^ (unsigned) gl.rep * 0x165667b1u ^ (unsigned) f->t);
                            const bool acc = u01 (h) < drop * 0.6f;
                            gl.hole = acc && (h & 0x100u); gl.rev = acc && ! (h & 0x100u);
                        }
                    }
                    else { w0 = o0; w1 = o1; }
                    o0 += gl.g * (w0 - o0); o1 += gl.g * (w1 - o1);
                }
                ch[0][i] = o0; if (nc == 2) ch[1][i] = o1;
                if (! frozen) f->gw = (f->gw + 1) & GL_MASK;
            }
        }
        else
        {
            for (int i = 0; i < n; ++i) { b0[f->gw] = ch[0][i]; b1[f->gw] = nc == 2 ? ch[1][i] : ch[0][i]; f->gw = (f->gw + 1) & GL_MASK; }
            gl.step = -1;
        }
        f->info[2] = gl.active ? (float) (gl.rep + 1) : 0.0f;
        f->info[3] = (float) gl.count;
    }

    // ============================================================ DIRT
    {
        const int model = idxOf (P[FD_MODEL], FD_MODELS);
        const float mixT = model ? P[FD_MIX] : 0.0f;
        if (mixT > 1e-4f || f->dMix > 1e-4f)
        {
            touched = true;
            DirtSet d;
            d.model = model ? model : f->dModel;
            f->dModel = d.model;
            const float osr = sr * 8.0f;
            const float drive = P[FD_DRIVE];
            d.g0 = f->dG; d.g1 = dbg (drive * 48.0f) * (d.model == DM_FOLD ? 0.6f : 1.0f);
            const float b = bip (P[FD_BIAS]);
            d.off = b * 0.9f;
            d.dead = (d.model == DM_GERM ? 0.6f : d.model == DM_XOVER ? 0.35f : 0.0f) * absf (b) + (d.model == DM_XOVER ? 0.03f : 0.0f);
            d.slew = (0.012f + 0.4f * (1.0f - drive) * (1.0f - drive)) * 44100.0f / sr;
            d.sag = P[FD_SAG];
            d.sa = 1.0f - expf_ (-1.0f / (0.003f * osr)); d.sr = 1.0f - expf_ (-1.0f / (0.15f * osr));
            const float t = bip (P[FD_TONE]);
            d.lowG = dbg (-t * 7.0f); d.highG = dbg (t * 9.0f);
            d.tc = 1.0f - expf_ (-6.2831853f * 700.0f / osr);
            d.dcR = 1.0f - 6.2831853f * 6.0f / osr;
            d.lows = P[FD_LOWS] > 0.005f;
            if (d.lows) d.lc = svfC (30.0f * powf_ (12.0f, P[FD_LOWS]), osr, 1.41421356f);
            d.mix0 = f->dMix; d.mix1 = mixT;
            float ei = 0.0f, eo = 0.0f, sag = 0.0f;
            for (int q = 0; q < nc; ++q)
            {
                DirtCh& s = f->dc[q];
                float* x = ch[q];
                float gg = d.g0, mm = d.mix0;
                const float dg = (d.g1 - d.g0) * inv / 8.0f, dm = (d.mix1 - d.mix0) * inv / 8.0f;
                float sl0 = d.off; unsigned r0 = 1u;
                const float base = dirtCurve (d.model, d.off, sl0, r0, d);   // (the bias' own point: no step as it moves)
                for (int i = 0; i < n; ++i)
                {
                    const float in = x[i];
                    const float y = s.os.process (in, [&] (float u)
                    {
                        gg += dg; mm += dm;
                        float lo = 0.0f, hi = u;
                        if (d.lows) { float lp, bp, lp2, bp2; svf (d.lc, s.lo1, u, lp, bp); svf (d.lc, s.lo2, lp, lp2, bp2); lo = lp2; hi = u - lo; }
                        const float ge = gg / (1.0f + d.sag * 4.0f * s.env);
                        const float off = d.off - d.sag * s.env * 0.4f;
                        float v = dirtCurve (d.model, hi * ge + off, s.sl, s.rng, d) - base;
                        const float a = absf (v);
                        s.env += (a > s.env ? d.sa : d.sr) * (a - s.env);
                        // the capacitor after it, then the tilt
                        const float z = v - s.dcx + d.dcR * s.dcy; s.dcx = v; s.dcy = z; v = z;
                        s.tl += d.tc * (v - s.tl);
                        v = s.tl * d.lowG + (v - s.tl) * d.highG;
                        return u + mm * (lo + v - u);
                    });
                    ei += in * in; eo += y * y;
                    x[i] = y;
                }
                sag = maxf (sag, s.env);
                svfClean (s.lo1); svfClean (s.lo2);
                if (absf (s.dcy) < 1e-20f) s.dcy = 0.0f; if (absf (s.tl) < 1e-20f) s.tl = 0.0f;
                if (sk::isBad (s.env) || sk::isBad (s.dcy)) { s.env = s.dcy = s.dcx = s.tl = 0.0f; s.os.reset(); }
            }
            keep (f->dKeep, ei, eo, 0.006f, 2.0f);
            const float lv = dbg (bip (P[FD_LEVEL]) * 12.0f), g0 = f->dLevel;
            for (int q = 0; q < nc; ++q) for (int i = 0; i < n; ++i) ch[q][i] *= f->dKeep.g * (g0 + (lv - g0) * (float) (i + 1) * inv);
            f->dLevel = lv; f->dG = d.g1;
            f->dMix = mixT < 1e-4f && d.mix0 < 1e-3f ? 0.0f : mixT;
            f->info[5] = sag;
        }
        else { f->dG = dbg (P[FD_DRIVE] * 48.0f); f->info[5] = 0.0f; }
        f->info[6] = f->dMix;
    }

    if (touched)
    {
        if (nc == 2) for (int i = 0; i < n; ++i) { mid[i] = 0.5f * (L[i] + R[i]); side[i] = 0.5f * (L[i] - R[i]); }
        else std::memcpy (mid, L, sizeof (float) * (size_t) n);
    }
    float outPk = 0.0f;
    for (int i = 0; i < n; ++i) outPk = maxf (outPk, absf (mid[i]));
    f->info[7] = maxf (outPk, f->info[7] * 0.9f);
}

} // namespace kv

// GLASS (0.15.0): see kv_glass.h.
//
// The bowed string. Two delay lines carry the string's velocity waves around its two halves: from the bow to the
// finger and back (its reflection -1, a first-order all-pass for the fraction of a sample the pitch asks: vibrato
// moves it), from the bow to the bridge and back (a symmetric three-tap loss: one sample, its brightness; the
// bridge's reflection -g: what the body hears). At the bow the two incoming waves sum to the string's velocity; the
// bow's friction is solved: stuck (the string goes with the bow) while the force it would take stays under the static
// friction, else slipping on the hyperbolic curve mu(dv) = mud + (mus - mud) v0 / (v0 + |dv|), a quadratic with one
// root. BOW FORCE is set within Schelleng's window (from the bow's speed and its distance to the bridge), so PRESSURE
// keeps the Helmholtz motion from the whistle of too light a bow to the crunch of too heavy a one. Rosin: noise on
// the bow's force and speed, a hiss while it slips. A player: an attack the bow takes to reach its speed, its bite,
// a vibrato that comes in after the note has started (its own rate, depth, a slow drift), intonation a few cents off.
//
// The bodies: two-pole resonators, the violin's measured low modes (A0, CBR, B1-, B1+), a dense irregular top over
// its bridge hill (each body its own, as no two are alike: what makes a vibrato shimmer); the viola's and the cello's
// from the violin's, scaled (their low modes much more than their top). The piano's soundboard, the organ's cabinet.
//
// The felt piano: each note two strings a few cents apart (VIBRATO spreads them), each a delay loop, its stiffness
// (all-passes, their coefficient found so the partials stretch as a felt upright's do: B rising up the keyboard),
// its loss (frequency-dependent: a felt piano dies sooner than a grand). The hammer: a pulse of thick felt, long and
// round, made a little shorter by a harder blow but never short (it stays soft); the strike's position (an eighth
// of the string: its notch); the felt's fluff; the key's thump, the damper's swish; the soundboard.
//
// The combo organ: a Farfisa's footages (16', 8', 4', 2 2/3', 2') of band-limited squares, registered by POSITION,
// its tabs from flute to reed by PRESSURE, its vibrato, its key click, its cabinet.
//
// PROCESS: the chord (the notes held; one note alone: as written, or its triad, seventh, sus, open voicing or added
// ninth, in the jam's scale), over one to three octaves, played as a figure on the song's grid from the chord's start: HOLD,
// BROKEN (up and down), 3:2 (triplets over the bass's eighths), ADDITIVE (1, 1-2, 1-2-3 ... and back), OSCILLATE (two
// notes rocking over a held bass), CYCLE (a figure against accents of three), ALBERTI. PROG walks a progression of
// its own from the note (i VI iv V, i VI III VII, i iv VI V, i VII VI V), BARS each chord.
#include "kv_glass.h"
#include "sk_math.h"
#include <cmath>
#include <cstring>

namespace kv {
namespace {

using sk::clampf; using sk::absf; using sk::maxf; using sk::minf; using sk::exp2f_; using sk::expf_; using sk::powf_;

enum { P_INSTR = 0, P_PRESS, P_POS, P_NOISE, P_ATT, P_VIB, P_PLAYERS, P_LVL,
       B_BODY = 8, B_SIZE, B_WOOD, B_STRING, B_DAMP, B_ROOM, B_MIC, B_WIDTH,
       R_FIG = 16, R_RATE, R_CHORD, R_OCT, R_PROG, R_BARS, R_ACC, R_GATE };
enum { I_QUARTET = 0, I_PIZZ, I_PIANO, I_ORGAN };
enum { T_BOW = 0, T_PIZZ, T_PIANO, T_ORGAN };
enum { S_VIOLIN = 0, S_VIOLA, S_CELLO, S_BOARD, S_DRY = -1 };
enum { F_HOLD = 0, F_BROKEN, F_32, F_ADD, F_OSC, F_CYCLE, F_ALBERTI };

constexpr float MUS = 0.8f, MUD = 0.3f, V0 = 0.12f;      // the friction: static, dynamic, its curve's velocity

inline int sel (float v, int n) { int i = (int) (v * (float) n); return i < 0 ? 0 : i > n - 1 ? n - 1 : i; }
inline unsigned xs (unsigned& s) { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return s; }
inline float bip (unsigned& s) { return (float) (int) xs (s) * (1.0f / 2147483648.0f); }
inline float uni (unsigned& s) { return (float) (xs (s) >> 8) * (1.0f / 16777216.0f); }
inline float mtof (float m) { return 440.0f * exp2f_ ((m - 69.0f) * (1.0f / 12.0f)); }
inline float sat (float x) { return x / (1.0f + absf (x)); }
inline int clampi (int x, int lo, int hi) { return x < lo ? lo : x > hi ? hi : x; }

// ---- the bodies
struct Mode { float f, q, g; };
// the violin: its signature modes (A0, CBR, B1-, B1+) and above them its bridge hill (after Jansson, Bissinger)
const Mode VIOLIN[] = {
    { 275, 12, .55f }, { 405, 22, .22f }, { 470, 28, .95f }, { 535, 30, .9f }, { 650, 22, .45f }, { 790, 24, .42f },
    { 920, 22, .38f }, { 1080, 24, .48f }, { 1270, 22, .42f }, { 1450, 24, .5f }, { 1680, 22, .52f }, { 1900, 20, .58f },
    { 2150, 18, .7f }, { 2400, 16, .82f }, { 2650, 16, .78f }, { 2950, 18, .58f }, { 3300, 20, .44f }, { 3700, 20, .3f },
    { 4200, 22, .22f }, { 4800, 22, .15f }, { 5500, 24, .1f }, { 6500, 24, .06f } };
// the combo organ's cabinet: a small speaker, broad
const Mode CAB[] = { { 140, 1.4f, .55f }, { 380, 1.6f, .8f }, { 900, 1.5f, .9f }, { 1900, 1.8f, .75f }, { 3100, 2.2f, .5f }, { 4700, 2.6f, .2f } };

void modeAdd (GlBody& B, float f, float q, float gain, float sr)
{
    if (B.n >= GL_MODES || f > 0.42f * sr || f < 20.0f) return;
    const int i = B.n++;
    const float w = 6.2831853f * f / sr, r = expf_ (-3.14159265f * f / (q * sr));
    B.b0[i] = (1.0f - r * r) * 0.5f; B.a1[i] = -2.0f * r * std::cos (w); B.a2[i] = r * r; B.g[i] = gain;
    B.y1[i] = B.y2[i] = 0.0f;
}
// a sample through the body (its modes, its direct part)
inline float bodyTick (GlBody& B, float x)
{
    const float d = x - B.x2;
    float y = 0.0f;
    for (int i = 0; i < B.n; ++i)
    {
        const float o = B.b0[i] * d - B.a1[i] * B.y1[i] - B.a2[i] * B.y2[i];
        B.y2[i] = B.y1[i]; B.y1[i] = o; y += B.g[i] * o;
    }
    B.x2 = B.x1; B.x1 = x;
    return (y + B.direct * x) * B.norm;
}
// a body for a slot (violin, viola, cello; the piano's board or the organ's cabinet), its SIZE and WOOD; its level
// found by playing it a sawtooth's spectrum (noise falling 6 dB an octave), kept as loud as what went in
void bodySet (GlBody& B, int slot, int instr, float size, float wood, float sr)
{
    const float sig = (float) (slot * 10 + instr) + std::floor (size * 48.0f) * 100.0f + std::floor (wood * 48.0f) * 10000.0f;
    if (sig == B.sig) return;
    B.sig = sig; B.n = 0;
    const float sc = exp2f_ ((0.5f - size) * 0.6f), qk = exp2f_ ((wood - 0.5f) * 1.8f), gk = 0.75f + 0.5f * wood;
    unsigned r = 0x2545f491u * (unsigned) (slot * 7 + 3);
    if (slot <= S_CELLO)
    {
        const float s0 = slot == S_VIOLIN ? 1.0f : slot == S_VIOLA ? 0.84f : 0.42f;
        // (the lower modes scale with the body; its top much less)
        auto scale = [&] (float f) { const float w = clampf (std::log2 (f / 400.0f) / 3.0f, 0.0f, 1.0f); return f * powf_ (s0, 1.0f - 0.55f * w) * sc; };
        for (const Mode& m : VIOLIN)
        {
            const float jf = 1.0f + 0.05f * bip (r), jg = 0.7f + 0.6f * uni (r);
            modeAdd (B, scale (m.f) * jf, m.q * qk * (0.8f + 0.4f * uni (r)), m.g * gk * (m.f < 600.0f ? 1.0f : jg), sr);
        }
        // a dense irregular top: no two bodies alike
        for (int i = 0; i < GL_MODES - 22; ++i)
        {
            const float f = 700.0f * exp2f_ (uni (r) * 2.4f);
            const float hill = 0.35f + 0.65f * expf_ (-(std::log2 (f / 2500.0f) * std::log2 (f / 2500.0f)) / 0.35f);
            modeAdd (B, scale (f), (18.0f + 18.0f * uni (r)) * qk, (0.25f + 0.45f * uni (r)) * hill * gk, sr);
        }
        B.direct = 0.06f;
    }
    else if (instr == I_ORGAN)
    {
        for (const Mode& m : CAB) modeAdd (B, m.f * sc, m.q * (0.7f + 0.6f * wood), m.g, sr);
        B.direct = 0.35f;
    }
    else
    {
        // the soundboard: modes all the way up, low Q, falling slowly above a kilohertz
        for (int i = 0; i < GL_MODES; ++i)
        {
            const float f = 75.0f * exp2f_ ((float) i * (6.2f / (float) GL_MODES) + 0.18f * bip (r));
            const float tilt = f > 1000.0f ? powf_ (1000.0f / f, 0.45f) : 1.0f;
            modeAdd (B, f * sc, (7.0f + 9.0f * uni (r)) * qk, (0.5f + 0.5f * uni (r)) * tilt * gk, sr);
        }
        B.direct = 0.3f;
    }
    // its level: what a sawtooth's spectrum loses or gains through it
    B.norm = 1.0f; B.x1 = B.x2 = 0.0f;
    unsigned nr = 12345u; float lp = 0.0f, ei = 0.0f, eo = 0.0f;
    for (int i = 0; i < 4096; ++i)
    {
        lp = lp * 0.985f + bip (nr) * 0.06f;
        const float y = bodyTick (B, lp);
        if (i >= 1024) { ei += lp * lp; eo += y * y; }
    }
    B.norm = eo > 1e-12f ? std::sqrt (ei / eo) : 1.0f;
    for (int i = 0; i < B.n; ++i) B.y1[i] = B.y2[i] = 0.0f;
    B.x1 = B.x2 = 0.0f;
}

// ---- the scale, the chords
inline bool inS (int m, unsigned mask) { return (mask >> (((m % 12) + 12) % 12)) & 1u; }
unsigned useMask (unsigned m)
{
    m &= 0xFFFu;
    int c = 0; for (int i = 0; i < 12; ++i) c += (m >> i) & 1;
    return (c < 5 || c > 9) ? 0xAB5u : m;          // (no scale, or all twelve: C major's steps)
}
int snapS (int m, unsigned mask) { for (int d = 0; d < 12; ++d) if (inS (m - d, mask)) return m - d; return m; }
int stepS (int m, int k, unsigned mask)
{
    m = snapS (m, mask);
    while (k > 0) { ++m; if (inS (m, mask)) --k; }
    while (k < 0) { --m; if (inS (m, mask)) ++k; }
    return m;
}
const int CHORDS[5][4] = { { 0, 2, 4, -1 }, { 0, 2, 4, 6 }, { 0, 3, 4, -1 }, { 0, 4, 9, -1 }, { 0, 2, 4, 8 } };   // TRIAD 7TH SUS OPEN ADD9
const int PROGS[5][4] = { { 0, 0, 0, 0 }, { 0, 5, 3, 4 }, { 0, 5, 2, 6 }, { 0, 3, 5, 4 }, { 0, -1, -2, -3 } };
const float RATES[4] = { 2.0f, 4.0f / 3.0f, 1.0f, 2.0f / 3.0f };         // 1/8, 1/8T, 1/16, 1/16T (in 16ths)

void sortI (int* a, int n) { for (int i = 1; i < n; ++i) { int x = a[i], j = i - 1; while (j >= 0 && a[j] > x) { a[j + 1] = a[j]; --j; } a[j + 1] = x; } }
// the figure's notes: the chord (as held, or built on the one note), moved by the progression, over the octaves
int buildTones (const Glass& g, const float* kp, unsigned mask, int off, int* T, int& perOct)
{
    int base[GL_HELD + 4], nb = 0;
    const int ch = sel (kp[R_CHORD], 6);
    if (g.nh >= 2 || ch == 0) for (int i = 0; i < g.nh; ++i) base[nb++] = stepS (g.h[i].midi, off, mask);   // (AS WRITTEN)
    else
    {
        const int root = stepS (g.h[0].midi, off, mask), * c = CHORDS[ch - 1];
        for (int i = 0; i < 4 && c[i] >= 0; ++i) base[nb++] = stepS (root, c[i], mask);
    }
    sortI (base, nb);
    int u = 0; for (int i = 0; i < nb; ++i) if (u == 0 || base[i] != base[u - 1]) base[u++] = base[i];
    nb = u; perOct = nb;
    const int oct = 1 + sel (kp[R_OCT], 3);
    int n = 0;
    for (int o = 0; o < oct; ++o) for (int i = 0; i < nb && n < 24; ++i) T[n++] = base[i] + 12 * o;
    return n;
}

// ---- the voices
int voiceFor (Glass& g)
{
    int best = -1; float bl = 1e9f;
    for (int i = 0; i < GL_VOICES; ++i) if (! g.v[i].on && ! g.v[i].pend) return i;
    for (int i = 0; i < GL_VOICES; ++i) if (g.v[i].on == 2 && ! g.v[i].pend && g.v[i].lvl < bl) { bl = g.v[i].lvl; best = i; }
    if (best >= 0) return best;
    float oldest = -1.0f;
    for (int i = 0; i < GL_VOICES; ++i) if (! g.v[i].chord && ! g.v[i].pend && g.v[i].age > oldest) { oldest = g.v[i].age; best = i; }
    return best >= 0 ? best : 0;
}

// the phase delay of a first-order all-pass (a + z^-1) / (1 + a z^-1) at w (samples)
inline float apDelay (float a, float w) { return 1.0f - 2.0f * std::atan2 (a * std::sin (w), 1.0f + a * std::cos (w)) / w; }

void startString (Glass& g, GlVoice& v, const float* kp, float midi, float vel, bool pizz, float sr)
{
    std::memset (v.dA, 0, sizeof v.dA); std::memset (v.dB, 0, sizeof v.dB);
    v.w = 0; v.apx = v.apy = v.lx1 = v.lx2 = 0.0f;
    v.type = pizz ? T_PIZZ : T_BOW;
    v.cents = (uni (v.rnd) - 0.5f) * (3.0f + 6.0f * kp[P_VIB]);          // (a player's intonation)
    v.f0 = mtof (midi);
    v.P = sr / v.f0;
    const float pos = kp[P_POS];
    v.beta = pizz ? 0.16f + 0.16f * (1.0f - pos) : 0.25f * powf_ (0.16f, pos);
    v.beta = clampf (v.beta, 3.5f / v.P, 0.45f);
    v.DbI = sk::maxi ((int) std::lround (v.beta * v.P), 2);
    const float steel = kp[B_STRING];
    float t60 = (1.0f + 2.6f * steel) * (v.f0 < 200.0f ? 1.35f : 1.0f) * (pizz ? 1.2f : 1.0f);
    v.g = powf_ (10.0f, -3.0f / (t60 * v.f0));
    // (its loss a period: less, the shorter the period; a plucked string's highs ring on as long up the neck)
    v.b0 = minf ((0.22f - 0.1f * steel) * (pizz ? 0.5f * minf (1.0f, 262.0f / v.f0) : std::sqrt (262.0f / v.f0)), 0.25f);
    v.elp = clampf (0.3f * std::log2 (262.0f / v.f0) + 0.05f, 0.0f, 0.5f); v.mlp = 0.0f;
    { const float w = 6.2831853f * v.f0 / sr; v.eDel = v.elp > 0.0f ? std::atan2 (v.elp * std::sin (w), 1.0f - v.elp * std::cos (w)) / w : 0.0f; }
    const float damp = kp[B_DAMP];
    v.gRel = powf_ (10.0f, -3.0f / (maxf (t60 * (1.0f - 0.97f * powf_ (damp, 0.6f)), 0.05f) * v.f0));
    // the player: the bow's speed (the dynamics), its force within Schelleng's window, its attack, its vibrato
    v.vbS = 0.08f + 0.17f * vel;
    const float p = 0.12f + 1.0f * powf_ (kp[P_PRESS], 1.3f);
    v.Fs = p * 2.0f * v.vbS / v.beta;
    v.vb = 0.0f; v.F = 0.0f;
    v.att = 0.012f + 0.28f * kp[P_ATT] * kp[P_ATT];
    v.vibRate = 4.9f + 1.4f * uni (v.rnd);
    v.vibDepth = kp[P_VIB] * 26.0f * (0.75f + 0.5f * uni (v.rnd));
    v.vibOn = 0.12f + 0.28f * uni (v.rnd);
    v.vibPh = uni (v.rnd); v.drift = 0.0f; v.nz1 = v.nz2 = 0.0f;
    // the bridge's motion is about the bow's speed over its distance: its level made even
    v.outK = 0.55f * powf_ (v.beta / 0.1f, 0.7f);
    if (pizz)
    {
        // the finger: a half-sine, longer for a softer pluck
        // (the finger's width against the string's length: a part of the period, under three milliseconds)
        const int L = clampi ((int) minf (v.P * (0.12f + 0.3f * (1.0f - kp[P_PRESS])), 0.003f * sr), 4, GL_EXC);
        const float A = 0.9f * (0.3f + 0.7f * vel);
        for (int i = 0; i < L; ++i) v.exc[i] = A * std::sin (3.14159265f * (float) i / (float) L) * (2.0f / (float) L) * 22.0f * minf (1.0f, std::sqrt ((float) L / 60.0f));
        v.excN = L;
        v.outK = 1.2f;
    }
    (void) g;
}

// the piano: its strings' stiffness (the all-passes' coefficient), their tuning, their loss, the hammer
void startPiano (Glass& g, GlVoice& v, const float* kp, float midi, float vel, float sr)
{
    std::memset (v.dA, 0, sizeof v.dA); std::memset (v.dB, 0, sizeof v.dB);
    v.w = 0; v.type = T_PIANO;
    v.f0 = mtof (midi);
    const float steel = kp[B_STRING];
    // a felt upright's inharmonicity: B rising up the keyboard (the wound bass a little stiff too)
    float B = midi >= 48.0f ? 1.4e-4f * exp2f_ ((midi - 48.0f) / 12.0f * 0.95f) : 1.4e-4f * exp2f_ ((48.0f - midi) / 12.0f * 0.4f);
    B *= 0.5f + 1.5f * steel;
    const float w1 = 6.2831853f * v.f0 / sr;
    int K = sk::mini (14, (int) (0.32f * sr / v.f0));
    v.dsM = v.f0 < 500.0f ? 4 : v.f0 < 1100.0f ? 2 : 0;
    v.dsa = 0.0f;
    if (v.dsM && K >= 3)
    {
        const float D1 = sr / (v.f0 * std::sqrt (1.0f + B)), DK = sr / (v.f0 * std::sqrt (1.0f + B * K * K));
        const float target = D1 - DK, wK = 6.2831853f * v.f0 * (float) K * std::sqrt (1.0f + B * K * K) / sr;
        float lo = -0.95f, hi = 0.0f;
        for (int it = 0; it < 24; ++it)
        {
            const float a = 0.5f * (lo + hi), d = (float) v.dsM * (apDelay (a, w1) - apDelay (a, wK));
            if (d > target) lo = a; else hi = a;
        }
        v.dsa = 0.5f * (lo + hi);
    }
    // the loss: its T60 down the keyboard, a felt upright's shorter than a grand's
    const float t60 = clampf (8.5f * powf_ (261.6f / v.f0, 0.6f), 0.7f, 18.0f) * (0.75f + 0.5f * steel);
    v.lpc = (0.16f + 0.16f * (1.0f - steel)) * minf (1.0f, 262.0f / v.f0);
    const float lpMag = (1.0f - v.lpc) / std::sqrt (1.0f - 2.0f * v.lpc * std::cos (w1) + v.lpc * v.lpc);
    v.pg = minf (powf_ (10.0f, -3.0f / (t60 * v.f0)) / lpMag, 0.99995f);
    const float damp = kp[B_DAMP];
    const float t60r = midi >= 89.0f ? t60 : 0.12f + 0.9f * (1.0f - damp);    // (no dampers up there)
    v.pgRel = minf (powf_ (10.0f, -3.0f / (t60r * v.f0)) / lpMag, v.pg);
    const float lossDelay = std::atan2 (v.lpc * std::sin (w1), 1.0f - v.lpc * std::cos (w1)) / w1;
    // the two strings, VIBRATO spreads them (a few cents: the beating, the second decay)
    const float spread = 0.35f + 2.6f * kp[P_VIB];
    for (int s = 0; s < 2; ++s)
    {
        const float f = v.f0 * exp2f_ ((s ? spread : -spread) * 0.5f / 1200.0f);
        const float D = sr / f - (float) v.dsM * apDelay (v.dsa, 6.2831853f * f / sr) - lossDelay;
        const int I = sk::maxi ((int) (D - 0.5f), 1); const float d = D - (float) I;
        v.pI[s] = I; v.pc[s] = (1.0f - d) / (1.0f + d); v.pfx[s] = v.pfy[s] = 0.0f; v.lp[s] = 0.0f;
        for (int m = 0; m < 4; ++m) v.dsx[s][m] = v.dsy[s][m] = 0.0f;
    }
    // the hammer: thick felt, a long round pulse (a harder blow, a little shorter: never short), struck an eighth
    // along (its notch), the felt's fluff
    // (the hammers: bigger and softer down the keyboard, smaller up it; a harder blow, a little shorter, never short;
    // the felt stiffening as it is pressed: a rounder rise, a sharper peak)
    const float tauMs = clampf ((3.9f - 2.4f * kp[P_PRESS]) * (1.12f - 0.3f * vel) * powf_ (261.6f / v.f0, 0.75f), 0.4f, 6.0f);
    const int L = clampi ((int) (tauMs * 0.001f * sr), 8, 600);
    const int Dc = clampi ((int) (sr / v.f0 / 8.3f), 1, GL_EXC - L - 1);
    const float A = powf_ (vel, 1.35f) * 9.0f / std::sqrt ((float) L) * powf_ (v.f0 / 261.6f, 0.15f);
    std::memset (v.exc, 0, sizeof v.exc);
    float fl = 0.0f;
    for (int i = 0; i < L; ++i)
    {
        const float t = (float) i / (float) L, s = std::sin (3.14159265f * powf_ (t, 0.75f));
        fl += (bip (v.rnd) - fl) * 0.12f;
        const float e = A * (powf_ (s, 1.35f) + kp[P_NOISE] * 0.25f * fl * s);
        v.exc[i] += e; v.exc[i + Dc] -= e * 0.92f;
    }
    v.excN = L + Dc + 1;
    v.thump = 0.0f; v.swish = -1.0f; v.mech = kp[P_NOISE] * vel; v.mlp = 0.0f;
    v.outK = 0.5f;
    (void) g;
}

void startOrgan (GlVoice& v, float midi, float sr)
{
    v.type = T_ORGAN; v.f0 = mtof (midi);
    for (float& p : v.oph) p = 0.0f;
    v.olp = v.olp2 = 0.0f; v.oenv = 0.0f; v.click = 1.0f; v.outK = 0.5f;
    v.vibPh = 0.0f; (void) sr;
}

// a voice's note begun (its string's, its hammer's, its organ's)
void begin (Glass& g, GlVoice& v, const float* kp, float sr)
{
    const int instr = sel (kp[P_INSTR], 4);
    v.on = 1; v.pend = 0; v.fade = 0.0f;
    v.chord = v.pChord; v.key = v.pKey; v.vel = v.pVel; v.age = 0.0f; v.lvl = 0.0f; v.quiet = 0.0f;
    v.hold = v.pChord ? 1e12f : v.pDur; v.wait = v.pWait; v.body = v.pBody; v.pan = v.pPan; v.gain = v.pGain;
    if (instr == I_PIANO) startPiano (g, v, kp, v.pMidi, v.pVel, sr);
    else if (instr == I_ORGAN) startOrgan (v, v.pMidi, sr);
    else startString (g, v, kp, v.pMidi, v.pVel, instr == I_PIZZ, sr);
}

void spawn (Glass& g, const float* kp, int midi, float vel, float durS, int chord, float sr)
{
    const int instr = sel (kp[P_INSTR], 4);
    int m = midi;
    const int lo = instr == I_PIANO ? 21 : instr == I_ORGAN ? 24 : 36, hi = instr == I_PIANO ? 105 : 96;
    while (m < lo) m += 12; while (m > hi) m -= 12;
    const int players = instr == I_PIANO ? 1 : 1 + sel (kp[P_PLAYERS], 4);
    const int bsel = sel (kp[B_BODY], 5);
    const float W = kp[B_WIDTH];
    for (int p = 0; p < players; ++p)
    {
        GlVoice& v = g.v[voiceFor (g)];
        v.rnd = xs (g.rnd) | 1u;
        v.pChord = chord; v.pKey = midi; v.pVel = vel; v.pDur = durS;
        v.pWait = p ? (0.006f + 0.018f * uni (v.rnd)) * (float) p * sr : 0.0f;
        v.pMidi = (float) m + (p ? (uni (v.rnd) - 0.5f) * 0.12f : 0.0f);          // (another player, a little off)
        // its body: the quartet's by register (a cello below the viola's C, a viola below the violin's G)
        if (bsel == 4) v.pBody = S_DRY;
        else if (bsel) v.pBody = bsel - 1;
        else if (instr >= I_PIANO) v.pBody = S_BOARD;
        else v.pBody = m < 48 ? S_CELLO : m < 60 ? S_VIOLA : S_VIOLIN;
        // its place: the quartet's seats; the piano's keyboard; the players spread around them
        float pan = v.pBody == S_VIOLIN ? -0.4f : v.pBody == S_VIOLA ? 0.12f : v.pBody == S_CELLO ? 0.42f : 0.0f;
        if (instr == I_PIANO) pan = ((float) m - 64.0f) / 40.0f;
        if (p) pan += (p & 1 ? 0.28f : -0.28f) * (float) ((p + 1) / 2);
        v.pPan = clampf (pan * W * 1.4f, -0.9f, 0.9f);
        v.pGain = 1.0f / std::sqrt ((float) players);
        // still sounding: it fades for 3 ms first (the cut would click), then begins
        if (v.on && v.lvl > 1e-4f && ! v.pend) { v.pend = 1; v.fade = 1.0f; v.on = 2; }
        else if (v.pend) { }
        else begin (g, v, kp, sr);
    }
}

void releaseVoice (GlVoice& v)
{
    if (v.on != 1) return;
    v.on = 2; v.chord = 0; v.hold = 0.0f;
    if (v.type == T_PIANO) v.swish = 0.0f;
    if (v.type == T_ORGAN) v.click = 0.6f;
}
void releaseChord (Glass& g) { for (auto& v : g.v) if (v.on == 1 && v.chord) releaseVoice (v); }

// ---- the process: a tick of the figure (line A; line B: 3:2's bass)
void figureTick (Glass& g, const float* kp, int fig, int line, long k, const int* T, int n, int perOct, float vel, float tickS, float sr)
{
    if (n <= 0) return;
    const float acc = kp[R_ACC], gate = kp[R_GATE];
    const float dur = maxf (tickS * (0.22f + 0.93f * gate), 0.03f * sr);
    auto play = [&] (int midi, bool accent, int chord = 0, float d = -1.0f) {
        spawn (g, kp, midi, vel * (accent ? 1.0f : 1.0f - 0.45f * acc), d > 0.0f ? d : dur, chord, sr);
    };
    switch (fig)
    {
        case F_HOLD: if (k == 0) for (int i = 0; i < n && i < 6; ++i) play (T[i], i == 0, 1); break;
        case F_BROKEN:
        {
            const int per = n > 1 ? 2 * n - 2 : 1, i = (int) (k % per);
            play (T[i < n ? i : per - i], i == 0);
            break;
        }
        case F_32:
            if (line == 0) { const int top = n - perOct, i = (int) (k % perOct); play (T[top + i], i == 0); }
            else { const int i = (int) (k % 2); play (T[i == 0 ? 0 : sk::mini (2, perOct - 1)], i == 0); }
            break;
        case F_ADD:
        {
            // the groups: 1, 1-2, ... n, then n-1 ... 2 (Glass's additive and subtractive process)
            long len = 0; for (int s = 1; s <= n; ++s) len += s; for (int s = n - 1; s >= 2; --s) len += s;
            long r = k % (len > 0 ? len : 1);
            int s = 1, dir = 1;
            while (r >= s) { r -= s; if (dir > 0 && s == n) dir = -1; s += dir; if (s < 1) s = 1; }
            play (T[r], r == 0);
            break;
        }
        case F_OSC:
            play (T[n >= 3 ? (k & 1 ? n - 1 : n - 2) : (k & 1 ? n - 1 : 0)], (k % 4) == 0);
            break;
        case F_CYCLE: play (T[k % n], (k % 3) == 0); break;
        case F_ALBERTI:
        {
            static const int PAT[4] = { 0, 2, 1, 2 };
            const int oct = n / sk::maxi (perOct, 1), o = (int) ((k / 4) % sk::maxi (oct, 1));
            const int idx = sk::mini (o * perOct + sk::mini (PAT[k % 4], perOct - 1), n - 1);
            play (T[idx], (k % 4) == 0);
            break;
        }
    }
}

void process (Glass& g, const float* kp, double pos, float spb, unsigned mask, float sr)
{
    const int fig = sel (kp[R_FIG], 7);
    const float R = RATES[sel (kp[R_RATE], 4)];
    double rel = pos - g.start;
    if (rel < -0.05) { g.start = pos; rel = 0.0; g.lastA = g.lastB = -1; }     // (the song went back)
    const int prog = sel (kp[R_PROG], 5), bars = 1 << sel (kp[R_BARS], 3);
    const int pi = prog ? (int) ((long) std::floor (rel / (16.0 * bars)) % 4) : 0;
    if (fig != g.fig || pi != g.progI)
    {
        if (fig == F_HOLD || fig == F_OSC || g.fig == F_HOLD || g.fig == F_OSC) releaseChord (g);
        if (fig == F_HOLD && g.fig >= 0) g.lastA = -1;
        if (fig == F_OSC) g.bassDue = 1;                     // (OSCILLATE: its bass, held, under the rocking)
        g.fig = fig; g.progI = pi;
    }
    int T[24], perOct = 1;
    const int n = buildTones (g, kp, useMask (mask), PROGS[prog][pi], T, perOct);
    float vel = 0.0f; for (int i = 0; i < g.nh; ++i) vel = maxf (vel, g.h[i].vel);
    if (fig == F_OSC && g.bassDue && n > 0) { g.bassDue = 0; spawn (g, kp, T[0], vel, 1.0f, 1, sr); }
    const float RA = fig == F_32 ? R * 2.0f / 3.0f : R;
    const long tA = (long) std::floor (rel / RA + 1e-4);
    if (fig == F_HOLD) { if (g.lastA < 0) { figureTick (g, kp, fig, 0, 0, T, n, perOct, vel, RA * spb, sr); g.lastA = 0; } }
    else
    {
        if (tA - g.lastA > 2) g.lastA = tA - 1;
        while (g.lastA < tA) { ++g.lastA; figureTick (g, kp, fig, 0, g.lastA, T, n, perOct, vel, RA * spb, sr); }
    }
    if (fig == F_32)
    {
        const long tB = (long) std::floor (rel / R + 1e-4);
        if (tB - g.lastB > 2) g.lastB = tB - 1;
        while (g.lastB < tB) { ++g.lastB; figureTick (g, kp, fig, 1, g.lastB, T, n, perOct, vel, R * spb, sr); }
    }
    g.tickPh = (float) ((g.lastA < 0 ? 0 : g.lastA) % 16) / 16.0f;
}

// ---- a voice's sample
inline float stringTick (GlVoice& v, const float* kp, float sr, float rosin)
{
    // the bow: on while the note is, lifted after (its speed and force falling away)
    const bool held = v.on == 1;
    if (v.type == T_BOW)
    {
        if (held)
        {
            v.vb += (v.vbS - v.vb) * (1.0f - expf_ (-3.0f / (v.att * sr)));
            const float bite = 1.0f + 0.35f * (1.0f - kp[P_ATT]) * expf_ (-v.age / (0.035f * sr));
            v.F = v.Fs * (0.3f + 0.7f * minf (v.vb / v.vbS, 1.0f)) * bite;
        }
        else { v.vb *= 0.9985f; v.F *= 0.9975f; }
    }
    // the player's pitch: intonation, a slow drift, the vibrato coming in
    v.drift += (bip (v.rnd) * 2.0f - v.drift) * 0.0004f;
    float cents = v.cents + v.drift;
    if (v.type == T_BOW || v.type == T_PIZZ)
    {
        const float on = clampf ((v.age / sr - v.vibOn) / 0.3f, 0.0f, 1.0f);
        if (on > 0.0f && held) { v.vibPh += v.vibRate / sr; v.vibPh -= v.vibPh >= 1.0f ? 1.0f : 0.0f; cents += v.vibDepth * on * sk::sin2pi (v.vibPh); }
    }
    const float P = v.P * exp2f_ (-cents * (1.0f / 1200.0f));
    // (a long string loses its highs more in a period: a one-pole more, the lower the note; its delay taken off)
    const float elp = v.elp, eDel = v.eDel;
    const float Dn = maxf (P - (float) v.DbI - 1.0f - eDel, 1.5f);
    // the loop to the finger: its fraction (an all-pass), the finger's reflection
    const int I = (int) (Dn - 0.5f); const float d = Dn - (float) I, c = (1.0f - d) / (1.0f + d);
    const float xa = v.dA[(v.w - I) & GL_DM];
    const float ya = c * xa + v.apx - c * v.apy; v.apx = xa; v.apy = ya;
    const float a = -0.9995f * ya;
    // the loop to the bridge: its loss, the bridge's reflection
    const float xb = v.dB[(v.w - v.DbI) & GL_DM];
    const float gg = held ? v.g : v.gRel;
    float yb = gg * (v.b0 * xb + (1.0f - 2.0f * v.b0) * v.lx1 + v.b0 * v.lx2); v.lx2 = v.lx1; v.lx1 = xb;
    if (elp > 0.0f) { v.mlp = (1.0f - elp) * yb + elp * v.mlp; yb = v.mlp; }
    const float b = -yb;
    // the bow on the string: stuck, or slipping on the friction's curve; rosin in its force and its speed
    float delta = 0.0f;
    if (v.type == T_BOW && v.F > 1e-6f)
    {
        v.nz1 += (bip (v.rnd) - v.nz1) * 0.3f; v.nz2 += (bip (v.rnd) - v.nz2) * 0.04f;
        const float FE = v.F * (1.0f + rosin * 0.45f * v.nz1), vbE = v.vb * (1.0f + rosin * 0.07f * v.nz2);
        const float dvp = vbE - (a + b), u = absf (dvp);
        if (u <= FE * MUS) delta = dvp;
        else
        {
            const float bq = u - V0 - FE * MUD;
            const float x = 0.5f * (bq + std::sqrt (bq * bq + 4.0f * V0 * (u - FE * MUS)));
            delta = dvp - (dvp > 0.0f ? x : -x) + rosin * 0.012f * v.vbS * bip (v.rnd);     // (the hiss of the slip)
        }
    }
    else if (v.type == T_PIZZ && v.age < (float) v.excN) delta = v.exc[(int) v.age];
    v.dA[v.w & GL_DM] = b + delta;
    v.dB[v.w & GL_DM] = a + delta;
    ++v.w;
    return yb * v.outK;
}

inline float pianoTick (GlVoice& v, float sr)
{
    const bool held = v.on == 1;
    const float gg = held ? v.pg : v.pgRel;
    const float e = v.age < (float) v.excN ? v.exc[(int) v.age] : 0.0f;
    float out = 0.0f;
    for (int s = 0; s < 2; ++s)
    {
        float* d = s ? v.dB : v.dA;
        const float x = d[(v.w - v.pI[s]) & GL_DM];
        float y = v.pc[s] * x + v.pfx[s] - v.pc[s] * v.pfy[s]; v.pfx[s] = x; v.pfy[s] = y;
        for (int m = 0; m < v.dsM; ++m) { const float o = v.dsa * y + v.dsx[s][m] - v.dsa * v.dsy[s][m]; v.dsx[s][m] = y; v.dsy[s][m] = o; y = o; }
        v.lp[s] = (1.0f - v.lpc) * y + v.lpc * v.lp[s];
        y = gg * v.lp[s];
        d[v.w & GL_DM] = y + e;
        out += y;
    }
    ++v.w;
    out *= v.outK;
    // the mechanism: the key's thump (with the hammer), the damper's swish (when it comes down)
    if (v.mech > 0.0f)
    {
        float m = 0.0f;
        if (v.thump < 0.06f * sr)
        {
            const float t = v.thump / sr;
            v.mlp += (bip (v.rnd) - v.mlp) * 0.03f;
            m += (std::sin (6.2831853f * 88.0f * t) * 0.6f + v.mlp * 2.0f) * expf_ (-t / 0.014f);
            v.thump += 1.0f;
        }
        if (v.swish >= 0.0f && v.swish < 0.15f * sr)
        {
            const float t = v.swish / sr;
            v.mlp += (bip (v.rnd) - v.mlp) * 0.08f;
            m += v.mlp * 0.5f * (t < 0.01f ? t / 0.01f : expf_ (-(t - 0.01f) / 0.05f));
            v.swish += 1.0f;
        }
        out += m * v.mech * 0.035f;
    }
    return out;
}

inline float blep (float t, float dt)
{
    if (t < dt) { t /= dt; return t + t - t * t - 1.0f; }
    if (t > 1.0f - dt) { t = (t - 1.0f) / dt; return t * t + t + t + 1.0f; }
    return 0.0f;
}
inline float organTick (GlVoice& v, const float* kp, float sr)
{
    const bool held = v.on == 1;
    // the vibrato (the Farfisa's: on from the start), the footages registered by POSITION
    v.vibPh += 6.1f / sr; v.vibPh -= v.vibPh >= 1.0f ? 1.0f : 0.0f;
    const float pf = exp2f_ (kp[P_VIB] * 0.04f * sk::sin2pi (v.vibPh));
    static const float MUL[5] = { 0.5f, 1.0f, 2.0f, 3.0f, 4.0f };
    const float pos = kp[P_POS];
    const float wt[5] = { clampf (0.9f - 1.2f * pos, 0.0f, 1.0f), 1.0f, clampf (0.25f + pos, 0.0f, 1.0f),
                          clampf (pos * 1.6f - 0.6f, 0.0f, 0.8f), clampf (pos * 1.4f - 0.3f, 0.0f, 0.9f) };
    float s = 0.0f;
    for (int j = 0; j < 5; ++j)
    {
        if (wt[j] <= 0.0f) continue;
        const float dt = minf (v.f0 * pf * MUL[j] / sr, 0.45f);
        float& p = v.oph[j];
        p += dt; p -= p >= 1.0f ? 1.0f : 0.0f;
        float q = p + 0.5f; q -= q >= 1.0f ? 1.0f : 0.0f;
        s += wt[j] * ((p < 0.5f ? 1.0f : -1.0f) + blep (p, dt) - blep (q, dt));
    }
    // its tabs: flute (soft) to reed (its edge), PRESSURE; a little drive
    const float press = kp[P_PRESS], c = expf_ (-6.2831853f * (500.0f + 6500.0f * press * press) / sr);
    v.olp = (1.0f - c) * s + c * v.olp; v.olp2 = (1.0f - c) * v.olp + c * v.olp2;
    float o = v.olp2 + (s - v.olp) * 0.35f * press;
    const float target = held ? 1.0f : 0.0f, k = held ? 1.0f - expf_ (-1.0f / ((0.001f + 0.06f * kp[P_ATT]) * sr)) : 1.0f - expf_ (-1.0f / (0.012f * sr));
    v.oenv += (target - v.oenv) * k;
    o = sat (o * (0.8f + 1.2f * press)) * v.oenv;
    // the key's click
    if (v.click > 0.0f) { o += bip (v.rnd) * v.click * kp[P_NOISE] * 0.5f; v.click *= 0.985f; if (v.click < 1e-3f) v.click = 0.0f; }
    return o * v.outK;
}

} // namespace

void glInit (Glass& g)
{
    for (auto& v : g.v) { v.on = 0; v.lvl = 0.0f; }
    for (auto& b : g.body) { b.sig = -1.0f; b.n = 0; b.quiet = 1 << 30; }
    g.nh = 0; g.chordOn = 0; g.lastA = g.lastB = -1; g.progI = -1; g.fig = -1;
    std::memset (g.er, 0, sizeof g.er); std::memset (g.fd, 0, sizeof g.fd);
    g.erW = g.fdW = 0; for (float& x : g.fdLP) x = 0.0f; g.roomLP = 0.0f; g.micLP[0] = g.micLP[1] = 0.0f;
    g.lvl = 0.0f; for (float& x : g.bodyLvl) x = 0.0f;
}

void glStart (Glass& g, const float* kp, int midi, int key, float vel, float holdSec, unsigned mask, double pos16, float sr)
{
    (void) kp; (void) mask;
    const bool pad = holdSec > 1000.0f;
    // a note well after the chord's start: a new chord (the pads add to the one held)
    if (g.nh > 0 && ! pad && pos16 - g.start > 0.25) { g.nh = 0; }
    if (g.nh == 0) { releaseChord (g); g.start = pos16; g.lastA = g.lastB = -1; g.progI = -1; g.fig = -1; g.chordOn = 1; }
    int i = 0; while (i < g.nh && g.h[i].key != key) ++i;
    if (i == g.nh) { if (g.nh >= GL_HELD) return; ++g.nh; }
    g.h[i] = { key, midi, clampf (vel, 0.05f, 1.0f), pad ? 1e15f : maxf (holdSec, 0.02f) * sr };
}

void glRelease (Glass& g, int key)
{
    for (int i = 0; i < g.nh; ++i) if (g.h[i].key == key) { g.h[i] = g.h[--g.nh]; break; }
    if (g.nh == 0 && g.chordOn) { g.chordOn = 0; releaseChord (g); }
}

void glAllOff (Glass& g)
{
    g.nh = 0; g.chordOn = 0;
    for (auto& v : g.v) releaseVoice (v);
}

void glRender (Glass& g, const float* kp, float* mid, float* side, int n, float sr, double pos16, float spb, unsigned mask)
{
    // the chord's notes: their gates
    for (int i = 0; i < g.nh; )
    {
        g.h[i].left -= (float) n;
        if (g.h[i].left <= 0.0f) g.h[i] = g.h[--g.nh]; else ++i;
    }
    if (g.nh == 0 && g.chordOn) { g.chordOn = 0; releaseChord (g); }
    if (g.nh > 0) process (g, kp, pos16, spb, mask, sr);
    // the bodies (their modes as set)
    const int instr = sel (kp[P_INSTR], 4);
    for (int s = 0; s < 4; ++s) bodySet (g.body[s], s, instr, kp[B_SIZE], kp[B_WOOD], sr);
    float bin[4][64], dm[64], ds[64];
    std::memset (bin, 0, sizeof bin); std::memset (dm, 0, sizeof dm); std::memset (ds, 0, sizeof ds);
    bool used[4] = { false, false, false, false };
    const float rosin = 0.08f + 0.92f * kp[P_NOISE];
    const float mic = kp[B_MIC];
    int active = 0;
    const float fadeK = 1.0f / (0.003f * sr);
    for (auto& v : g.v)
    {
        if (v.pend && ! v.on) begin (g, v, kp, sr);
        if (! v.on) continue;
        ++active;
        const bool dry = v.body < 0;
        float* bi = dry ? nullptr : bin[v.body];
        if (! dry) used[v.body] = true;
        const float dk = (dry ? 1.0f : (v.type == T_PIANO ? 0.35f : v.type == T_ORGAN ? 0.3f : 0.1f)) * v.gain;
        const float bk = v.gain;
        float pk = v.lvl;
        for (int i = 0; i < n; ++i)
        {
            if (v.wait > 0.0f) { v.wait -= 1.0f; continue; }
            if (v.on == 1 && ! v.chord) { v.hold -= 1.0f; if (v.hold <= 0.0f) releaseVoice (v); }
            float y;
            if (v.type == T_PIANO) y = pianoTick (v, sr);
            else if (v.type == T_ORGAN) y = organTick (v, kp, sr);
            else y = stringTick (v, kp, sr, rosin);
            v.age += 1.0f;
            if (v.pend) { y *= v.fade; v.fade -= fadeK; if (v.fade <= 0.0f) { v.on = 0; break; } }
            if (bi) bi[i] += y * bk;
            dm[i] += y * dk; ds[i] += y * dk * v.pan;
            const float a = absf (y); pk = a > pk ? a : pk * 0.9997f;
        }
        v.lvl = pk;
        if (sk::isBad (v.lvl) || sk::isBad (v.apy) || sk::isBad (v.lp[0]))
        {
            v.on = 0; std::memset (v.dA, 0, sizeof v.dA); std::memset (v.dB, 0, sizeof v.dB);
            v.apx = v.apy = v.lx1 = v.lx2 = v.lp[0] = v.lp[1] = v.pfx[0] = v.pfy[0] = v.pfx[1] = v.pfy[1] = 0.0f; continue;
        }
        if (v.on == 2 && v.lvl < 2e-5f && ! v.pend) v.on = 0;
        if (v.pend && ! v.on) begin (g, v, kp, sr);              // (its fade done: the note that waited)
        if (v.age > 40.0f * sr && v.on == 1 && ! v.chord) releaseVoice (v);
    }
    // the bodies: each its seat
    const float W = kp[B_WIDTH];
    for (int s = 0; s < 4; ++s)
    {
        GlBody& B = g.body[s];
        if (used[s]) B.quiet = 0; else B.quiet += n;
        if (B.quiet > (int) sr) { g.bodyLvl[s] *= 0.9f; continue; }
        const float pan = clampf ((s == S_VIOLIN ? -0.4f : s == S_VIOLA ? 0.12f : s == S_CELLO ? 0.42f : 0.0f) * W * 1.4f, -0.9f, 0.9f);
        float pk = g.bodyLvl[s] * 0.97f;
        for (int i = 0; i < n; ++i)
        {
            const float y = bodyTick (B, bin[s][i]);
            dm[i] += y; ds[i] += y * pan;
            pk = maxf (pk, absf (y));
        }
        g.bodyLvl[s] = pk;
        if (sk::isBad (B.x1) || sk::isBad (pk)) { for (int i = 0; i < B.n; ++i) B.y1[i] = B.y2[i] = 0.0f; B.x1 = B.x2 = 0.0f; g.bodyLvl[s] = 0.0f; }
    }
    // the microphone (close: all of it; further: the highs fall, the room comes up) and the small room
    const float room = kp[B_ROOM] * kp[B_ROOM] * 0.85f * (0.7f + 0.9f * mic);
    const float lpc = expf_ (-6.2831853f * (18000.0f - 13500.0f * mic) / sr);
    const float t60 = 0.32f + 0.55f * kp[B_ROOM];
    static const int LEN[4] = { 557, 743, 937, 1153 };
    static const int ERT[8] = { 279, 428, 578, 789, 1027, 1279, 1543, 1871 };
    static const float ERG[8] = { 0.42f, 0.36f, 0.31f, 0.27f, 0.23f, 0.2f, 0.17f, 0.14f };
    float fb[4]; for (int j = 0; j < 4; ++j) fb[j] = powf_ (10.0f, -3.0f * (float) LEN[j] / (t60 * sr));
    const float lvl = kp[P_LVL] * kp[P_LVL] * 1.6f;
    float pk = g.lvl * 0.995f;
    for (int i = 0; i < n; ++i)
    {
        g.micLP[0] = (1.0f - lpc) * dm[i] + lpc * g.micLP[0];
        g.micLP[1] = (1.0f - lpc) * ds[i] + lpc * g.micLP[1];
        float m = g.micLP[0], sd = g.micLP[1];
        if (room > 0.002f)
        {
            g.roomLP += (m - g.roomLP) * 0.5f;
            g.er[g.erW & 4095] = g.roomLP;
            float em = 0.0f, es = 0.0f;
            for (int j = 0; j < 8; ++j) { const float x = g.er[(g.erW - ERT[j]) & 4095] * ERG[j]; em += x; es += (j & 1) ? -x : x; }
            ++g.erW;
            // the tail: four lines, a Hadamard, damped
            float o[4];
            for (int j = 0; j < 4; ++j) { o[j] = g.fd[j][(g.fdW - LEN[j] + 1280 * 4) % 1280]; g.fdLP[j] += (o[j] - g.fdLP[j]) * 0.42f; o[j] = g.fdLP[j]; }
            const float h0 = 0.5f * (o[0] + o[1] + o[2] + o[3]), h1 = 0.5f * (o[0] - o[1] + o[2] - o[3]);
            const float h2 = 0.5f * (o[0] + o[1] - o[2] - o[3]), h3 = 0.5f * (o[0] - o[1] - o[2] + o[3]);
            const float in = em * 0.35f;
            g.fd[0][g.fdW] = in + h0 * fb[0]; g.fd[1][g.fdW] = in + h1 * fb[1];
            g.fd[2][g.fdW] = in + h2 * fb[2]; g.fd[3][g.fdW] = in + h3 * fb[3];
            g.fdW = (g.fdW + 1) % 1280;
            m += room * (em + 0.6f * (o[0] + o[1] + o[2] + o[3]) * 0.5f);
            sd += room * (es * 0.8f + 0.6f * (o[0] - o[1] + o[2] - o[3]) * 0.5f);
        }
        m *= lvl; sd *= lvl;
        mid[i] += m; side[i] += sd;
        pk = maxf (pk, absf (m));
    }
    g.lvl = pk;
    g.age += n;
    (void) active;
}

} // namespace kv

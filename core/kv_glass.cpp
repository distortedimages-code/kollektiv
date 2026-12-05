// GLASS (0.15.0; 0.16.0: modal strings, convolved bodies, a better room, people playing): see kv_glass.h.
//
// The bowed string, as Friktion (and Modalys before it) makes one: its modes, each a resonator with its own frequency
// (a little stretched: the string is stiff) and its own damping (sigma0 + sigma2 f^2: the highs die first, what
// rounds the Helmholtz corner as a real string does), each coupled to the bow by its shape there (sin n pi beta) and
// heard at the bridge by its slope (n Y_n). Each sample the modes are run without the bow, the string's velocity at
// the bow summed; the bow's friction is solved against it (stuck while the force it would take stays under the
// static friction, else slipping on mu(dv) = mud + (mus - mud) v0 / (v0 + |dv|): a quadratic, one root), its force
// given back to the modes. BOW FORCE is set within Schelleng's window (from the bow's speed and its distance to the
// bridge), so PRESSURE keeps the Helmholtz motion from the whistle of too light a bow to the crunch of too heavy a
// one. Rosin: noise in the bow's force and speed, a hiss while it slips. A player: a bow pushed then pulled, its
// speed and weight wandering a little, its attack, its bite; a vibrato that comes in after the note has begun, its
// rate and depth wandering; intonation a few cents off. PIZZ: the same modes, a finger's pulse.
//
// The bodies: a convolution (a head of 32-sample blocks: no latency; a tail of 256-sample blocks) with a response
// built of hundreds of modes: the instrument's measured low ones (the violin's A0, CBR, B1-, B1+; the viola's and the
// cello's lower), then a dense irregular top (a mode every few tens of hertz, its gain a Rayleigh draw under the
// body's curve: its bridge hill, its fall above), each microphone its own above 700 Hz (the stereo of a pair close to
// it). Built in the background a few modes a chunk, as SIZE (the modes scaled) and WOOD (their Q) ask. The piano's
// soundboard and the organ's cabinet the same way.
//
// The felt piano: each note two or three strings a few cents apart (VIBRATO spreads them), each a delay loop, stiff
// (all-passes: the partials stretch as a felt upright's), its loss (a felt piano dies sooner than a grand); the
// hammer: thick felt, a long round pulse (shorter up the keyboard, never short), struck an eighth along, its fluff;
// the key's thump, the damper's swish; the soundboard.
//
// The combo organ: a Farfisa's footages (16', 8', 4', 2 2/3', 2') of band-limited squares, registered by POSITION,
// its tabs from flute to reed by PRESSURE, its vibrato, its key click, its cabinet.
//
// The room: early reflections, eight lines (a Hadamard between them, damped, two of them moving a little).
//
// PROCESS: the chord (the notes held; one note alone: as written, or its triad, seventh, sus, open voicing or added
// ninth, in the jam's scale), over one to three octaves, played as a figure on the song's grid from the chord's start:
// HOLD, BROKEN, 3:2 (triplets over the bass's eighths), ADDITIVE (1, 1-2, 1-2-3 ... and back), OSCILLATE (two notes
// rocking over a held bass), CYCLE (a figure against accents of three), ALBERTI. PROG walks a progression of its own
// from the note (i VI iv V, i VI III VII, i iv VI V, i VII VI V), BARS each chord. Played by people: each note a few
// milliseconds late, its weight a little different, the phrase swelling and falling, the bow turning each note.
#include "kv_glass.h"
#include "sk_math.h"
#include <cmath>
#include <cstring>

namespace kv {
#ifdef GL_BENCH
int glStuck = 0, glSlip = 0;
#endif
namespace {

using sk::clampf; using sk::absf; using sk::maxf; using sk::minf; using sk::exp2f_; using sk::expf_; using sk::powf_;

enum { P_INSTR = 0, P_PRESS, P_POS, P_NOISE, P_ATT, P_VIB, P_PLAYERS, P_LVL,
       B_BODY = 8, B_SIZE, B_WOOD, B_STRING, B_DAMP, B_ROOM, B_MIC, B_WIDTH,
       R_FIG = 16, R_RATE, R_CHORD, R_OCT, R_PROG, R_BARS, R_ACC, R_GATE };
enum { I_QUARTET = 0, I_PIZZ, I_PIANO, I_ORGAN };
enum { T_BOW = 0, T_PIZZ, T_PIANO, T_ORGAN };
enum { S_VIOLIN = 0, S_VIOLA, S_CELLO, S_BOARD, S_DRY = -1 };
enum { BT_VIOLIN = 0, BT_VIOLA, BT_CELLO, BT_BOARD, BT_CAB };
enum { F_HOLD = 0, F_BROKEN, F_32, F_ADD, F_OSC, F_CYCLE, F_ALBERTI };

constexpr float MUS = 0.8f, MUD = 0.3f, V0 = 0.12f;      // the friction: static, dynamic, its curve's velocity
constexpr float TWO_PI = 6.2831853f, PI = 3.14159265f;

inline int sel (float v, int n) { int i = (int) (v * (float) n); return i < 0 ? 0 : i > n - 1 ? n - 1 : i; }
inline unsigned xs (unsigned& s) { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return s; }
inline float bip (unsigned& s) { return (float) (int) xs (s) * (1.0f / 2147483648.0f); }
inline float uni (unsigned& s) { return (float) (xs (s) >> 8) * (1.0f / 16777216.0f); }
inline float mtof (float m) { return 440.0f * exp2f_ ((m - 69.0f) * (1.0f / 12.0f)); }
inline float sat (float x) { return x / (1.0f + absf (x)); }
inline int clampi (int x, int lo, int hi) { return x < lo ? lo : x > hi ? hi : x; }

// ---- the FFT (radix 2, in place; forward e^-i)
struct FftT { int n = 0, lg = 0; float c[256], s[256]; short rev[512]; };
FftT F64, F512; bool fftReady = false;
void fftPrep (FftT& F, int n)
{
    F.n = n; F.lg = 0; while ((1 << F.lg) < n) ++F.lg;
    for (int i = 0; i < n / 2; ++i) { F.c[i] = (float) std::cos (6.283185307179586 * i / n); F.s[i] = (float) -std::sin (6.283185307179586 * i / n); }
    for (int i = 0; i < n; ++i) { int r = 0; for (int b = 0; b < F.lg; ++b) if (i & (1 << b)) r |= 1 << (F.lg - 1 - b); F.rev[i] = (short) r; }
}
void fft (const FftT& F, float* re, float* im)
{
    const int n = F.n;
    for (int i = 0; i < n; ++i) { const int j = F.rev[i]; if (j > i) { float t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (int len = 2; len <= n; len <<= 1)
    {
        const int half = len >> 1, step = n / len;
        for (int i = 0; i < n; i += len)
            for (int j = 0; j < half; ++j)
            {
                const float wr = F.c[j * step], wi = F.s[j * step];
                const int a = i + j, b = a + half;
                const float tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
                re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
            }
    }
}
void ifft (const FftT& F, float* re, float* im)
{
    const int n = F.n; const float k = 1.0f / (float) n;
    for (int i = 0; i < n; ++i) im[i] = -im[i];
    fft (F, re, im);
    for (int i = 0; i < n; ++i) { re[i] *= k; im[i] = -im[i] * k; }
}

// ---- the bodies: their responses, built of modes
struct LowMode { float f, q, g; };
const LowMode LOW_VN[] = { { 275, 16, 1.0f }, { 405, 28, .35f }, { 470, 38, 1.1f }, { 535, 42, 1.0f }, { 640, 30, .5f }, { 760, 32, .45f }, { 900, 30, .4f } };
const LowMode LOW_VA[] = { { 228, 15, 1.0f }, { 335, 26, .35f }, { 392, 34, 1.05f }, { 462, 38, 1.0f }, { 560, 30, .5f }, { 650, 30, .45f } };
const LowMode LOW_VC[] = { { 100, 14, .6f }, { 148, 24, .35f }, { 186, 32, .8f }, { 218, 36, .75f }, { 262, 30, .5f }, { 312, 30, .45f }, { 372, 30, .4f }, { 440, 30, .4f } };
struct BodyType { const LowMode* low; int nLow; int nDense; float fLo, fHi, len; float gain, hp; };
const BodyType BTYPES[5] = {
    { LOW_VN, 7, 420, 600.0f, 15000.0f, 4096, 1.0f, 190.0f },
    { LOW_VA, 6, 400, 500.0f, 13000.0f, 4096, 1.0f, 160.0f },
    { LOW_VC, 8, 460, 260.0f, 10000.0f, 8192, 1.0f, 62.0f },
    { nullptr, 0, 650, 40.0f, 10000.0f, 8192, 1.0f, 40.0f },
    { nullptr, 0, 60, 90.0f, 7000.0f, 1024, 1.0f, 100.0f } };
inline float hill (float f, float fc, float g, float w) { const float x = std::log2 (f / fc) / w; return g * expf_ (-x * x); }
// the body's curve (dB): its bridge hill, its fall above, its low end left to its own modes
float envDb (int type, float f)
{
    switch (type)
    {
        case BT_VIOLIN: return hill (f, 2600.0f, 5.0f, 0.5f) + hill (f, 1200.0f, -2.0f, 0.35f) - (f > 3800.0f ? 16.0f * std::log2 (f / 3800.0f) : 0.0f)
                               - (f > 10000.0f ? 12.0f * std::log2 (f / 10000.0f) : 0.0f) - (f < 700.0f ? 6.0f * std::log2 (700.0f / f) : 0.0f);
        case BT_VIOLA: return hill (f, 2100.0f, 4.5f, 0.5f) - (f > 3000.0f ? 15.0f * std::log2 (f / 3000.0f) : 0.0f)
                              - (f > 9000.0f ? 12.0f * std::log2 (f / 9000.0f) : 0.0f) - (f < 600.0f ? 6.0f * std::log2 (600.0f / f) : 0.0f);
        case BT_CELLO: return hill (f, 1350.0f, 4.0f, 0.55f) - (f > 2200.0f ? 14.0f * std::log2 (f / 2200.0f) : 0.0f)
                              - (f > 7000.0f ? 12.0f * std::log2 (f / 7000.0f) : 0.0f) - (f < 300.0f ? 5.0f * std::log2 (300.0f / f) : 0.0f);
        case BT_BOARD: return - (f < 110.0f ? 8.0f * std::log2 (110.0f / f) : 0.0f) - (f > 900.0f ? 4.0f * std::log2 (f / 900.0f) : 0.0f)
                              - (f > 5000.0f ? 10.0f * std::log2 (f / 5000.0f) : 0.0f);
        default: return hill (f, 1800.0f, 3.0f, 0.6f) - (f < 150.0f ? 12.0f * std::log2 (150.0f / f) : 0.0f) - (f > 3500.0f ? 18.0f * std::log2 (f / 3500.0f) : 0.0f);
    }
}
// a body's slot (violin, viola, cello; the board: the piano's soundboard or the organ's cabinet) and what it is built as
inline int typeOf (int slot, int instr) { return slot < S_BOARD ? slot : instr == I_ORGAN ? BT_CAB : BT_BOARD; }
inline float sigOf (int type, float size, float wood) { return (float) type + 10.0f * std::floor (size * 24.0f) + 1000.0f * std::floor (wood * 24.0f); }

// a little of a response built (a chunk's share); true once it is ready
bool convBuild (GlConv& C, int type, float size, float wood, float sr)
{
    const BodyType& T = BTYPES[type];
    if (C.bStage == 0)
    {
        C.bStage = 1; C.bMode = 0; C.bNModes = T.nLow + T.nDense; C.bPart = 0;
        C.bLen = (int) T.len; C.bRnd = 0x9e3779b9u * (unsigned) (type * 13 + 7);
        std::memset (C.ir, 0, sizeof C.ir);
    }
    const float fs = exp2f_ ((0.5f - size) * 0.6f), qk = exp2f_ ((wood - 0.5f) * 1.4f);
    if (C.bStage == 1)
    {
        // the modes, a budget a chunk: each rung (a phasor turned and shrunk), into both microphones
        int budget = 14000;
        while (C.bMode < C.bNModes && budget > 0)
        {
            float f, q, aL, aR, pL, pR;
            if (C.bMode < T.nLow)
            {
                const LowMode& m = T.low[C.bMode];
                f = m.f * (1.0f + 0.02f * bip (C.bRnd)); q = m.q * qk; aL = aR = 2.2f * m.g * std::sqrt (f / (25.0f * q)); pL = pR = 0.0f;
                aR *= 1.0f + 0.06f * bip (C.bRnd);
            }
            else
            {
                f = T.fLo + (T.fHi - T.fLo) * uni (C.bRnd);
                q = (type == BT_CAB ? 2.0f + 4.0f * uni (C.bRnd) : type == BT_BOARD ? 15.0f + 30.0f * uni (C.bRnd) : 22.0f + 30.0f * uni (C.bRnd)) * qk;
                // (a mode's peak grows with its Q and falls with its frequency: its amplitude scaled back so the modes,
                // spread evenly, follow the body's curve rather than pile up low)
                const float e = powf_ (10.0f, envDb (type, f) / 20.0f) * 0.5f * std::sqrt (f / (25.0f * q));
                // (a Rayleigh draw each microphone: above 700 Hz the two hear it differently)
                const float r1 = std::sqrt (-2.0f * std::log (maxf (uni (C.bRnd), 1e-6f))), r2 = std::sqrt (-2.0f * std::log (maxf (uni (C.bRnd), 1e-6f)));
                const float p1 = TWO_PI * uni (C.bRnd), p2 = TWO_PI * uni (C.bRnd);
                const bool shared = f < 700.0f || type == BT_CAB;
                aL = e * r1; aR = shared ? e * r1 : e * r2; pL = p1; pR = shared ? p1 : p2;
            }
            ++C.bMode;
            f *= fs;
            if (f > 0.45f * sr || f < 20.0f) continue;
            const float w = TWO_PI * f / sr, d = expf_ (-PI * f / (q * sr));
            const int L = sk::mini (C.bLen, (int) (9.2f * q / (PI * f) * sr) + 1);
            const float cw = std::cos (w), sw = std::sin (w);
            const float kL1 = aL * std::cos (pL), kL2 = aL * std::sin (pL), kR1 = aR * std::cos (pR), kR2 = aR * std::sin (pR);
            float c = 1.0f, s = 0.0f;
            for (int t = 0; t < L; ++t)
            {
                C.ir[0][t] += kL1 * s + kL2 * c; C.ir[1][t] += kR1 * s + kR2 * c;
                const float nc = (c * cw - s * sw) * d, ns = (c * sw + s * cw) * d; c = nc; s = ns;
            }
            budget -= L;
        }
        if (C.bMode >= C.bNModes)
        {
            // below its lowest mode a body hardly radiates (a high-pass, two poles); its end faded; its level: as loud as
            // white noise through it
            const int L = C.bLen, f0 = (int) (L * 0.8f);
            const float wc = std::tan (PI * T.hp * exp2f_ ((0.5f - size) * 0.6f) / sr), k2 = wc * wc, q = 1.0f / (1.0f + 1.4142f * wc + k2);
            const float b0 = q, b1 = -2.0f * q, a1 = 2.0f * (k2 - 1.0f) * q, a2 = (1.0f - 1.4142f * wc + k2) * q;
            double e = 0.0;
            for (int ch = 0; ch < 2; ++ch)
            {
                float x1 = 0.0f, x2 = 0.0f, y1 = 0.0f, y2 = 0.0f;
                for (int t = 0; t < L; ++t)
                {
                    const float x = C.ir[ch][t], y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
                    x2 = x1; x1 = x; y2 = y1; y1 = y;
                    C.ir[ch][t] = t >= f0 ? y * (0.5f + 0.5f * std::cos (PI * (float) (t - f0) / (float) (L - f0))) : y;
                    e += (double) C.ir[ch][t] * C.ir[ch][t];
                }
            }
            const float k = e > 1e-20 ? (float) (1.0 / std::sqrt (e * 0.5)) * T.gain : 0.0f;
            for (int ch = 0; ch < 2; ++ch) for (int t = 0; t < L; ++t) C.ir[ch][t] *= k;
            C.bStage = 2; C.bPart = 0;
        }
        return false;
    }
    // its spectra: the head's in one go, the tail's two partitions a chunk
    if (C.bPart == 0)
    {
        for (int ch = 0; ch < 2; ++ch) for (int p = 0; p < CV_HP; ++p)
        {
            float re[CV_HN], im[CV_HN];
            for (int i = 0; i < CV_HN; ++i) { re[i] = i < CV_HB ? C.ir[ch][p * CV_HB + i] : 0.0f; im[i] = 0.0f; }
            fft (F64, re, im);
            for (int b = 0; b < CV_HK; ++b) { C.hHr[ch][p][b] = re[b]; C.hHi[ch][p][b] = im[b]; }
        }
        C.tp = sk::mini (CV_TP, (C.bLen - CV_HP * CV_HB + CV_TB - 1) / CV_TB);
        C.bPart = 1;
        return false;
    }
    for (int k = 0; k < 2 && C.bPart - 1 < C.tp; ++k, ++C.bPart)
    {
        const int p = C.bPart - 1, off = CV_HP * CV_HB + p * CV_TB;
        for (int ch = 0; ch < 2; ++ch)
        {
            float re[CV_TN], im[CV_TN];
            for (int i = 0; i < CV_TN; ++i) { re[i] = (i < CV_TB && off + i < C.bLen) ? C.ir[ch][off + i] : 0.0f; im[i] = 0.0f; }
            fft (F512, re, im);
            for (int b = 0; b < CV_TK; ++b) { C.hTr[ch][p][b] = re[b]; C.hTi[ch][p][b] = im[b]; }
        }
    }
    if (C.bPart - 1 >= C.tp) { C.bStage = 0; C.ready = 1; C.len = C.bLen; return true; }
    return false;
}

// a chunk (32 samples) through a body: the head now, the tail computed a block ahead; two outputs
void convRun (GlConv& C, const float* x, float* oL, float* oR, int n)
{
    float re[CV_TN], im[CV_TN];
    std::memmove (C.inH, C.inH + CV_HB, CV_HB * sizeof (float));
    for (int i = 0; i < CV_HB; ++i) C.inH[CV_HB + i] = i < n ? x[i] : 0.0f;
    for (int i = 0; i < CV_HN; ++i) { re[i] = C.inH[i]; im[i] = 0.0f; }
    fft (F64, re, im);
    const int hp = C.hPos;
    for (int b = 0; b < CV_HK; ++b) { C.xHr[hp][b] = re[b]; C.xHi[hp][b] = im[b]; }
    // both outputs at once: Z = Y_L + i Y_R (each Hermitian), one inverse transform
    float zr[CV_HN], zi[CV_HN];
    for (int b = 0; b < CV_HK; ++b)
    {
        float lr = 0.0f, li = 0.0f, rr = 0.0f, ri = 0.0f;
        for (int p = 0; p < CV_HP; ++p)
        {
            const int q = (hp - p + CV_HP) % CV_HP;
            const float xr = C.xHr[q][b], xi = C.xHi[q][b];
            lr += xr * C.hHr[0][p][b] - xi * C.hHi[0][p][b]; li += xr * C.hHi[0][p][b] + xi * C.hHr[0][p][b];
            rr += xr * C.hHr[1][p][b] - xi * C.hHi[1][p][b]; ri += xr * C.hHi[1][p][b] + xi * C.hHr[1][p][b];
        }
        zr[b] = lr - ri; zi[b] = li + rr;
        if (b > 0 && b < CV_HN / 2) { zr[CV_HN - b] = lr + ri; zi[CV_HN - b] = -li + rr; }
    }
    ifft (F64, zr, zi);
    C.hPos = (hp + 1) % CV_HP;
    for (int i = 0; i < n; ++i) { oL[i] = zr[CV_HB + i] + C.outT[0][C.tFill + i]; oR[i] = zi[CV_HB + i] + C.outT[1][C.tFill + i]; }
    // the tail: this block's input kept; at its end, the next block's output
    for (int i = 0; i < CV_HB; ++i) C.inT[CV_TB + C.tFill + i] = i < n ? x[i] : 0.0f;
    C.tFill += CV_HB;
    if (C.tFill >= CV_TB)
    {
        C.tFill = 0;
        if (C.tp > 0)
        {
            for (int i = 0; i < CV_TN; ++i) { re[i] = C.inT[i]; im[i] = 0.0f; }
            fft (F512, re, im);
            const int tq = C.tPos;
            for (int b = 0; b < CV_TK; ++b) { C.xTr[tq][b] = re[b]; C.xTi[tq][b] = im[b]; }
            for (int b = 0; b < CV_TK; ++b)
            {
                float lr = 0.0f, li = 0.0f, rr = 0.0f, ri = 0.0f;
                for (int p = 0; p < C.tp; ++p)
                {
                    const int q = (tq - p + CV_TP) % CV_TP;
                    const float xr = C.xTr[q][b], xi = C.xTi[q][b];
                    lr += xr * C.hTr[0][p][b] - xi * C.hTi[0][p][b]; li += xr * C.hTi[0][p][b] + xi * C.hTr[0][p][b];
                    rr += xr * C.hTr[1][p][b] - xi * C.hTi[1][p][b]; ri += xr * C.hTi[1][p][b] + xi * C.hTr[1][p][b];
                }
                re[b] = lr - ri; im[b] = li + rr;
                if (b > 0 && b < CV_TN / 2) { re[CV_TN - b] = lr + ri; im[CV_TN - b] = -li + rr; }
            }
            ifft (F512, re, im);
            for (int i = 0; i < CV_TB; ++i) { C.outT[0][i] = re[CV_TB + i]; C.outT[1][i] = im[CV_TB + i]; }
            C.tPos = (tq + 1) % CV_TP;
        }
        std::memmove (C.inT, C.inT + CV_TB, CV_TB * sizeof (float));
    }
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

// the string's modes' coefficients at a pitch factor (the vibrato's), with their dampings (the release's)
void modesTune (GlVoice& v, float pf, float sr)
{
    for (int m = 0; m < v.nm; ++m)
    {
        const float r = expf_ (-v.sg[m] * v.relK / sr);
        v.c1[m] = 2.0f * r * std::cos (v.w[m] * pf); v.c2[m] = r * r;
    }
    v.pf = pf;
}

void startString (GlVoice& v, const float* kp, float midi, float vel, bool pizz, float dir, float sr)
{
    v.type = pizz ? T_PIZZ : T_BOW;
    v.cents = (uni (v.rnd) - 0.5f) * (3.0f + 6.0f * kp[P_VIB]);          // (a player's intonation)
    v.f0 = mtof (midi);
    const float steel = kp[B_STRING], pos = kp[P_POS];
    v.beta = pizz ? 0.16f + 0.16f * (1.0f - pos) : 0.25f * powf_ (0.16f, pos);
    v.beta = clampf (v.beta, 0.02f, 0.45f);
    // the modes: up to 11 kHz (12 plucked; all of them: a low string cut short rings at its edge, the bow skipping), stretched a little (the string is stiff), each its damping (the highs die
    // first: a gut string's sooner than a steel one's)
    const float B = (0.4f + 2.5f * steel) * 1e-5f * (v.f0 < 200.0f ? 0.6f : 1.0f);
    const float t60 = (1.0f + 2.6f * steel) * (v.f0 < 200.0f ? 1.35f : 1.0f) * (pizz ? 1.2f : 1.0f);
    const float t60hi = 0.09f + 0.25f * steel;
    const float s0 = 6.91f / t60, s2 = maxf (0.0f, (6.91f / t60hi - s0) / (4000.0f * 4000.0f));
    const int nmax = sk::mini (GL_NM, (int) ((pizz ? 12000.0f : 11000.0f) / v.f0));
    float sp = 0.0f; v.nm = 0;
    for (int m = 1; m <= sk::maxi (nmax, 3); ++m)
    {
        const float fm = (float) m * v.f0 * std::sqrt (1.0f + B * (float) (m * m));
        if (fm > 0.45f * sr) break;
        const int i = v.nm++;
        v.w[i] = TWO_PI * fm / sr; v.sg[i] = s0 + s2 * fm * fm;
        v.phi[i] = std::sin ((float) m * PI * v.beta); v.psi[i] = (float) m;
        v.y1[i] = v.y2[i] = 0.0f;
        sp += v.phi[i] * v.phi[i];
    }
    v.gk = 1.0f / (sr * maxf (sp, 1e-4f));          // (the string's admittance at the bow: one)
    v.relK = 1.0f;
    modesTune (v, 1.0f, sr);
    // the player: the bow's speed (the dynamics; pushed or pulled), its force within Schelleng's window, its attack;
    // the vibrato; the wandering
    v.vbS = (0.08f + 0.17f * vel) * dir;
    const float p = 0.12f + 1.0f * powf_ (kp[P_PRESS], 1.3f);
    v.Fs = p * 2.0f * absf (v.vbS) / v.beta;
    v.vb = 0.0f; v.F = 0.0f;
    v.att = 0.012f + 0.28f * kp[P_ATT] * kp[P_ATT];
    v.vibRate = 4.9f + 1.4f * uni (v.rnd);
    v.vibDepth = kp[P_VIB] * 26.0f * (0.75f + 0.5f * uni (v.rnd));
    v.vibOn = 0.12f + 0.28f * uni (v.rnd);
    v.vibPh = uni (v.rnd); v.vibW = 0.0f; v.drift = 0.0f; v.nz1 = v.nz2 = 0.0f; v.wob = v.wobF = 0.0f;
    v.bowLeft = (2.2f + 2.5f * uni (v.rnd)) * (0.6f + 0.8f * (1.0f - vel)); v.chg = 0.0f;
    // (the bridge's force: about the string's displacement, which falls with the pitch; its level made even)
    v.outK = 400.0f * v.f0 / 261.6f * powf_ (v.beta / 0.1f, 0.5f);
    if (pizz)
    {
        // the finger: a half-sine, a part of the period long (a softer pluck: longer), under three milliseconds
        const int L = clampi ((int) minf ((sr / v.f0) * (0.12f + 0.3f * (1.0f - kp[P_PRESS])), 0.003f * sr), 4, GL_EXC);
        const float A = 40.0f * (0.3f + 0.7f * vel) / (float) L * powf_ (261.6f / v.f0, 0.8f);
        for (int i = 0; i < L; ++i) v.exc[i] = A * std::sin (PI * (float) i / (float) L);
        v.excN = L;
    }
}

// the piano: its strings' stiffness (the all-passes' coefficient), their tuning, their loss, the hammer
void startPiano (GlVoice& v, const float* kp, float midi, float vel, float sr)
{
    std::memset (v.dA, 0, sizeof v.dA);
    v.dw = 0; v.type = T_PIANO; v.nm = 0;
    v.f0 = mtof (midi);
    v.ns = midi >= 46.0f ? 3 : 2;
    const float steel = kp[B_STRING];
    // a felt upright's inharmonicity: B rising up the keyboard (the wound bass a little stiff too)
    float B = midi >= 48.0f ? 1.4e-4f * exp2f_ ((midi - 48.0f) / 12.0f * 0.95f) : 1.4e-4f * exp2f_ ((48.0f - midi) / 12.0f * 0.4f);
    B *= 0.5f + 1.5f * steel;
    const float w1 = TWO_PI * v.f0 / sr;
    const int K = sk::mini (14, (int) (0.32f * sr / v.f0));
    v.dsM = v.f0 < 500.0f ? 4 : v.f0 < 1100.0f ? 2 : 0;
    v.dsa = 0.0f;
    if (v.dsM && K >= 3)
    {
        const float D1 = sr / (v.f0 * std::sqrt (1.0f + B)), DK = sr / (v.f0 * std::sqrt (1.0f + B * K * K));
        const float target = D1 - DK, wK = TWO_PI * v.f0 * (float) K * std::sqrt (1.0f + B * K * K) / sr;
        float lo = -0.95f, hi = 0.0f;
        for (int it = 0; it < 24; ++it)
        {
            const float a = 0.5f * (lo + hi), d = (float) v.dsM * (apDelay (a, w1) - apDelay (a, wK));
            if (d > target) lo = a; else hi = a;
        }
        v.dsa = 0.5f * (lo + hi);
    }
    // the loss: its T60 down the keyboard, a felt upright's shorter than a grand's; its highs' a period (less up it)
    const float t60 = clampf (8.5f * powf_ (261.6f / v.f0, 0.6f), 0.7f, 18.0f) * (0.75f + 0.5f * steel);
    v.lpc = (0.16f + 0.16f * (1.0f - steel)) * minf (1.0f, 262.0f / v.f0);
    const float lpMag = (1.0f - v.lpc) / std::sqrt (1.0f - 2.0f * v.lpc * std::cos (w1) + v.lpc * v.lpc);
    v.pg = minf (powf_ (10.0f, -3.0f / (t60 * v.f0)) / lpMag, 0.99995f);
    const float damp = kp[B_DAMP];
    const float t60r = midi >= 89.0f ? t60 : 0.12f + 0.9f * (1.0f - damp);    // (no dampers up there)
    v.pgRel = minf (powf_ (10.0f, -3.0f / (t60r * v.f0)) / lpMag, v.pg);
    const float lossDelay = std::atan2 (v.lpc * std::sin (w1), 1.0f - v.lpc * std::cos (w1)) / w1;
    // the strings, VIBRATO spreads them (a few cents: the beating, the second decay)
    const float spread = 0.35f + 2.6f * kp[P_VIB];
    for (int s = 0; s < v.ns; ++s)
    {
        const float c = v.ns == 3 ? (float) (s - 1) : (s ? 0.5f : -0.5f);
        const float f = v.f0 * exp2f_ (c * spread * (0.8f + 0.4f * uni (v.rnd)) / 1200.0f);
        const float D = sr / f - (float) v.dsM * apDelay (v.dsa, TWO_PI * f / sr) - lossDelay;
        const int I = sk::maxi ((int) (D - 0.5f), 1); const float d = D - (float) I;
        v.pI[s] = I; v.pc[s] = (1.0f - d) / (1.0f + d); v.pfx[s] = v.pfy[s] = 0.0f; v.lp[s] = 0.0f;
        for (int m = 0; m < 4; ++m) v.dsx[s][m] = v.dsy[s][m] = 0.0f;
    }
    // the hammer: bigger and softer down the keyboard; a harder blow, a little shorter, never short; the felt
    // stiffening as it is pressed (a rounder rise, a sharper peak); struck an eighth along; its fluff
    const float tauMs = clampf ((3.9f - 2.4f * kp[P_PRESS]) * (1.12f - 0.3f * vel) * powf_ (261.6f / v.f0, 0.75f), 0.4f, 6.0f);
    const int L = clampi ((int) (tauMs * 0.001f * sr), 8, 600);
    const int Dc = clampi ((int) (sr / v.f0 / 8.3f), 1, GL_EXC - L - 1);
    const float A = powf_ (vel, 1.35f) * 9.0f / std::sqrt ((float) L) * powf_ (v.f0 / 261.6f, 0.15f) * (v.ns == 3 ? 0.8f : 1.0f);
    std::memset (v.exc, 0, sizeof v.exc);
    float fl = 0.0f;
    for (int i = 0; i < L; ++i)
    {
        const float t = (float) i / (float) L, s = std::sin (PI * powf_ (t, 0.75f));
        fl += (bip (v.rnd) - fl) * 0.12f;
        const float e = A * (powf_ (s, 1.35f) + kp[P_NOISE] * 0.25f * fl * s);
        v.exc[i] += e; v.exc[i + Dc] -= e * 0.92f;
    }
    v.excN = L + Dc + 1;
    v.thump = 0.0f; v.swish = -1.0f; v.mech = kp[P_NOISE] * vel; v.mlp = 0.0f;
    v.outK = 1.0f;
}

void startOrgan (GlVoice& v, float midi)
{
    v.type = T_ORGAN; v.f0 = mtof (midi); v.nm = 0;
    for (float& p : v.oph) p = 0.0f;
    v.olp = v.olp2 = 0.0f; v.oenv = 0.0f; v.click = 1.0f; v.outK = 0.35f;
    v.vibPh = 0.0f;
}

// a voice's note begun (its string's, its hammer's, its organ's)
void begin (GlVoice& v, const float* kp, float sr)
{
    const int instr = sel (kp[P_INSTR], 4);
    v.on = 1; v.pend = 0; v.fade = 0.0f;
    v.chord = v.pChord; v.key = v.pKey; v.vel = v.pVel; v.age = 0.0f; v.lvl = 0.0f;
    v.hold = v.pChord ? 1e12f : v.pDur; v.wait = v.pWait; v.body = v.pBody; v.gain = v.pGain;
    if (instr == I_PIANO) startPiano (v, kp, v.pMidi, v.pVel, sr);
    else if (instr == I_ORGAN) startOrgan (v, v.pMidi);
    else startString (v, kp, v.pMidi, v.pVel, instr == I_PIZZ, v.pDir, sr);
}

// a note: as many players as asked, each a voice (a little late, a little off), its body (the quartet's by register)
void spawn (Glass& g, const float* kp, int midi, float vel, float durS, int chord, float late, float dir, float sr)
{
    const int instr = sel (kp[P_INSTR], 4);
    int m = midi;
    const int lo = instr == I_PIANO ? 21 : instr == I_ORGAN ? 24 : 36, hi = instr == I_PIANO ? 105 : 96;
    while (m < lo) m += 12; while (m > hi) m -= 12;
    const int players = instr == I_PIANO ? 1 : 1 + sel (kp[P_PLAYERS], 4);
    const int bsel = sel (kp[B_BODY], 5);
    for (int p = 0; p < players; ++p)
    {
        GlVoice& v = g.v[voiceFor (g)];
        v.rnd = xs (g.rnd) | 1u;
        v.pChord = chord; v.pKey = midi; v.pVel = vel * (p ? 0.85f + 0.15f * uni (v.rnd) : 1.0f); v.pDur = durS;
        v.pWait = late + (p ? (0.006f + 0.018f * uni (v.rnd)) * (float) p * sr : 0.0f);
        v.pMidi = (float) m + (p ? (uni (v.rnd) - 0.5f) * 0.12f : 0.0f);          // (another player, a little off)
        v.pDir = p & 1 ? -dir : dir;
        if (bsel == 4) v.pBody = S_DRY;
        else if (bsel) v.pBody = bsel - 1;
        else if (instr >= I_PIANO) v.pBody = S_BOARD;
        else v.pBody = m < 48 ? S_CELLO : m < 60 ? S_VIOLA : S_VIOLIN;
        v.pGain = 1.0f / std::sqrt ((float) players);
        // still sounding: it fades for 8 ms first (the cut would click), then begins
        if (v.on && v.lvl > 1e-4f && ! v.pend) { v.pend = 1; v.fade = 1.0f; v.on = 2; }
        else if (! v.pend) begin (v, kp, sr);
    }
}

void releaseVoice (GlVoice& v, const float* kp, float sr)
{
    if (v.on != 1) return;
    v.on = 2; v.chord = 0; v.hold = 0.0f;
    if (v.type == T_PIANO) v.swish = 0.0f;
    if (v.type == T_ORGAN) v.click = 0.6f;
    if (v.type == T_BOW || v.type == T_PIZZ)
    {
        // the finger lifts, the hair leaves: DAMP shortens its ringing
        const float t60 = 6.91f / maxf (v.sg[0], 1e-3f), t60r = maxf (t60 * (1.0f - 0.97f * powf_ (kp[B_DAMP], 0.6f)), 0.05f);
        v.relK = maxf (1.0f, t60 / t60r);
        modesTune (v, v.pf, sr);
    }
}
void releaseChord (Glass& g, const float* kp, float sr) { for (auto& v : g.v) if (v.on == 1 && v.chord) releaseVoice (v, kp, sr); }

// ---- the process: a tick of the figure (line A; line B: 3:2's bass), played by people
void figureTick (Glass& g, const float* kp, int fig, int line, long k, const int* T, int n, int perOct, float vel, float tickS, float sr)
{
    if (n <= 0) return;
    const int instr = sel (kp[P_INSTR], 4);
    const float acc = kp[R_ACC], gate = kp[R_GATE];
    const float dur = maxf (tickS * (0.22f + 0.93f * gate), 0.03f * sr);
    // the phrase: a slow swell over two bars
    g.phrase += TWO_PI / 32.0f; if (g.phrase > TWO_PI) g.phrase -= TWO_PI;
    auto play = [&] (int midi, bool accent, int chord = 0) {
        // a little late (less on the accents, less from a pianist), its weight a little different, the bow turning
        const float spread = instr == I_PIANO ? 0.005f : instr == I_ORGAN ? 0.002f : 0.011f;
        const float late = (accent ? 0.3f : 1.0f) * spread * uni (g.rnd) * sr + (k & 1 ? 0.002f * sr : 0.0f);
        const float w = vel * (accent ? 1.0f : 1.0f - 0.45f * acc) * (0.92f + 0.16f * uni (g.rnd)) * (1.0f + 0.08f * std::sin (g.phrase));
        if (! chord) g.bowDir = -g.bowDir;
        spawn (g, kp, midi, clampf (w, 0.05f, 1.0f), dur, chord, chord ? 0.008f * uni (g.rnd) * sr : late, g.bowDir, sr);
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
        if (fig == F_HOLD || fig == F_OSC || g.fig == F_HOLD || g.fig == F_OSC) releaseChord (g, kp, sr);
        if (fig == F_HOLD && g.fig >= 0) g.lastA = -1;
        if (fig == F_OSC) g.bassDue = 1;                     // (OSCILLATE: its bass, held, under the rocking)
        g.fig = fig; g.progI = pi;
    }
    int T[24], perOct = 1;
    const int n = buildTones (g, kp, useMask (mask), PROGS[prog][pi], T, perOct);
    float vel = 0.0f; for (int i = 0; i < g.nh; ++i) vel = maxf (vel, g.h[i].vel);
    if (fig == F_OSC && g.bassDue && n > 0) { g.bassDue = 0; spawn (g, kp, T[0], vel, 1.0f, 1, 0.0f, 1.0f, sr); }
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

// ---- a voice's chunk
// the string (bowed, plucked): its pitch this chunk (intonation, a slow drift, the vibrato coming in and wandering),
// then each sample: the modes, the bow
void stringChunk (GlVoice& v, const float* kp, float* out, int n, float sr, float rosin, float fadeK)
{
    const bool held = v.on == 1;
    v.drift += (bip (v.rnd) * 2.0f - v.drift) * 0.012f;
    v.vibW += (bip (v.rnd) - v.vibW) * 0.02f;
    float cents = v.cents + v.drift;
    const float on = clampf ((v.age / sr - v.vibOn) / 0.35f, 0.0f, 1.0f);
    if (on > 0.0f && held && v.type == T_BOW)
    {
        v.vibPh += v.vibRate * (1.0f + 0.1f * v.vibW) * (float) n / sr; v.vibPh -= v.vibPh >= 1.0f ? 1.0f : 0.0f;
        cents += v.vibDepth * (1.0f + 0.3f * v.vibW) * on * sk::sin2pi (v.vibPh);
    }
    const float pf = exp2f_ (cents * (1.0f / 1200.0f));
    if (absf (pf - v.pf) > 2e-6f) modesTune (v, pf, sr);
    const float kAtt = 1.0f - expf_ (-3.0f / (v.att * sr)), biteK = 0.35f * (1.0f - kp[P_ATT]);
    // a long note: the bow runs out and turns (a few seconds of it, less played loud), the turn quick (40 ms), the
    // string catching again after it
    const float kChg = 1.0f - expf_ (-3.0f / (0.04f * sr));
    if (v.type == T_BOW && v.on == 1)
    {
        v.bowLeft -= (float) n / sr;
        if (v.bowLeft <= 0.0f) { v.vbS = -v.vbS; v.chg = 0.06f * sr; v.bowLeft = (2.2f + 2.5f * uni (v.rnd)) * (0.6f + 0.8f * (1.0f - v.vel)); }
    }
    // free (the bow lifted, the pluck done, nothing waiting): the modes ring on their own, one pass; those died out
    // (the highest first) dropped
    if (! v.pend && v.wait <= 0.0f && (v.type == T_BOW ? v.on == 2 && v.F <= 0.02f * v.Fs : v.age >= (float) v.excN))
    {
        if (v.on == 1 && ! v.chord) { v.hold -= (float) n; if (v.hold <= 0.0f) releaseVoice (v, kp, sr); }
        const int nm = v.nm;
        for (int i = 0; i < n; ++i)
        {
            float y = 0.0f;
            for (int m = 0; m < nm; ++m) { const float d = v.c1[m] * v.y1[m] - v.c2[m] * v.y2[m]; v.y2[m] = v.y1[m]; v.y1[m] = d; y += v.psi[m] * d; }
            out[i] = y * v.outK;
        }
        v.age += (float) n; v.F = 0.0f;
        while (v.nm > 0 && v.psi[v.nm - 1] * (absf (v.y1[v.nm - 1]) + absf (v.y2[v.nm - 1])) * v.outK < 1e-6f) --v.nm;
        return;
    }
    const int nm = v.nm;
    for (int i = 0; i < n; ++i)
    {
        if (v.wait > 0.0f) { v.wait -= 1.0f; out[i] = 0.0f; continue; }
        if (v.on == 1 && ! v.chord) { v.hold -= 1.0f; if (v.hold <= 0.0f) { releaseVoice (v, kp, sr); } }
        // the bow: on while the note is (its speed and weight wandering a little), lifted after
        float f = 0.0f;
        if (v.type == T_BOW)
        {
            if (v.on == 1)
            {
                v.vb += (v.vbS - v.vb) * (v.chg > 0.0f ? kChg : kAtt);
                if (v.chg > 0.0f) v.chg -= 1.0f;
                const float bite = 1.0f + biteK * expf_ (-v.age / (0.035f * sr));
                v.F = v.Fs * (0.04f + 0.96f * minf (absf (v.vb / v.vbS), 1.0f)) * bite;
            }
            else { v.vb *= 0.999f; v.F *= 0.9943f; }          // (the bow lifted: quickly, the string left ringing)
        }
        // the modes, without the bow: the string's velocity at the bow
        float vh = 0.0f;
        for (int m = 0; m < nm; ++m) { const float p = v.c1[m] * v.y1[m] - v.c2[m] * v.y2[m]; v.yp[m] = p; vh += v.phi[m] * (p - v.y1[m]); }
        vh *= sr;
        if (v.type == T_BOW && v.F > 0.02f * v.Fs)
        {
            v.wob += (bip (v.rnd) - v.wob) * 0.0004f; v.wobF += (bip (v.rnd) - v.wobF) * 0.0003f;
            v.nz1 += (bip (v.rnd) - v.nz1) * 0.3f; v.nz2 += (bip (v.rnd) - v.nz2) * 0.04f;
            const float FE = v.F * (1.0f + rosin * 0.45f * v.nz1 + 0.12f * v.wobF);
            const float vbE = v.vb * (1.0f + rosin * 0.07f * v.nz2 + 0.08f * v.wob);
            const float dvp = vbE - vh, u = absf (dvp);
#ifdef GL_BENCH
            if (u <= FE * MUS) ++kv::glStuck; else ++kv::glSlip;
#endif
            if (u <= FE * MUS) f = dvp;                                     // (stuck: the string goes with the bow)
            else
            {
                const float bq = u - V0 - FE * MUD;
                const float x = 0.5f * (bq + std::sqrt (bq * bq + 4.0f * V0 * (u - FE * MUS)));
                f = dvp - (dvp > 0.0f ? x : -x) + rosin * 0.012f * v.vbS * bip (v.rnd);     // (slipping; the hiss of it)
            }
        }
        else if (v.type == T_PIZZ && v.age < (float) v.excN) f = v.exc[(int) v.age];
        // the bow's (the finger's) force given back to the modes; the bridge hears their slopes
        const float gf = v.gk * f;
        float y = 0.0f;
        for (int m = 0; m < nm; ++m) { const float d = v.yp[m] + gf * v.phi[m]; v.y2[m] = v.y1[m]; v.y1[m] = d; y += v.psi[m] * d; }
        y *= v.outK;
        if (v.pend) { y *= v.fade; v.fade -= fadeK; if (v.fade <= 0.0f) { v.on = 0; for (int j = i; j < n; ++j) out[j] = 0.0f; return; } }
        out[i] = y;
        v.age += 1.0f;
    }
}

inline float pianoTick (GlVoice& v, float sr)
{
    const bool held = v.on == 1;
    const float gg = held ? v.pg : v.pgRel;
    const float e = v.age < (float) v.excN ? v.exc[(int) v.age] : 0.0f;
    float out = 0.0f;
    for (int s = 0; s < v.ns; ++s)
    {
        float* d = v.dA[s];
        const float x = d[(v.dw - v.pI[s]) & GL_DM];
        float y = v.pc[s] * x + v.pfx[s] - v.pc[s] * v.pfy[s]; v.pfx[s] = x; v.pfy[s] = y;
        for (int m = 0; m < v.dsM; ++m) { const float o = v.dsa * y + v.dsx[s][m] - v.dsa * v.dsy[s][m]; v.dsx[s][m] = y; v.dsy[s][m] = o; y = o; }
        v.lp[s] = (1.0f - v.lpc) * y + v.lpc * v.lp[s];
        y = gg * v.lp[s];
        d[v.dw & GL_DM] = y + e * (2.0f / (float) v.ns);
        out += y;
    }
    ++v.dw;
    out *= v.outK;
    // the mechanism: the key's thump (with the hammer), the damper's swish (when it comes down)
    if (v.mech > 0.0f)
    {
        float m = 0.0f;
        if (v.thump < 0.06f * sr)
        {
            const float t = v.thump / sr;
            v.mlp += (bip (v.rnd) - v.mlp) * 0.03f;
            m += (std::sin (TWO_PI * 88.0f * t) * 0.6f + v.mlp * 2.0f) * expf_ (-t / 0.014f);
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
    const float press = kp[P_PRESS], c = expf_ (-TWO_PI * (500.0f + 6500.0f * press * press) / sr);
    v.olp = (1.0f - c) * s + c * v.olp; v.olp2 = (1.0f - c) * v.olp + c * v.olp2;
    float o = v.olp2 + (s - v.olp) * 0.35f * press;
    const float target = held ? 1.0f : 0.0f, k = held ? 1.0f - expf_ (-1.0f / ((0.001f + 0.06f * kp[P_ATT]) * sr)) : 1.0f - expf_ (-1.0f / (0.012f * sr));
    v.oenv += (target - v.oenv) * k;
    o = sat (o * (0.8f + 1.2f * press)) * v.oenv;
    if (v.click > 0.0f) { o += bip (v.rnd) * v.click * kp[P_NOISE] * 0.5f; v.click *= 0.985f; if (v.click < 1e-3f) v.click = 0.0f; }
    return o * v.outK;
}

} // namespace

#ifdef GL_BENCH
// (the bench: a body's response, built as glRender would)
int glBenchIR (int type, float size, float wood, float* L, float* R)
{
    static GlConv C;
    if (! fftReady) { fftPrep (F64, CV_HN); fftPrep (F512, CV_TN); fftReady = true; }
    C.bStage = 0; C.ready = 0;
    int chunks = 0;
    while (! convBuild (C, type, size, wood, 44100.0f)) ++chunks;
    for (int i = 0; i < C.len; ++i) { L[i] = C.ir[0][i]; R[i] = C.ir[1][i]; }
    return C.len * 100000 + chunks;
}
#endif

void glInit (Glass& g)
{
    if (! fftReady) { fftPrep (F64, CV_HN); fftPrep (F512, CV_TN); fftReady = true; }
    for (auto& v : g.v) { v.on = 0; v.pend = 0; v.lvl = 0.0f; }
    for (auto& b : g.body)
    {
        b.ready = 0; b.bStage = 0; b.want = b.building = b.sig = -1.0f; b.stable = 0; b.tp = 0;
        std::memset (b.xHr, 0, sizeof b.xHr); std::memset (b.xHi, 0, sizeof b.xHi);
        std::memset (b.xTr, 0, sizeof b.xTr); std::memset (b.xTi, 0, sizeof b.xTi);
        std::memset (b.inH, 0, sizeof b.inH); std::memset (b.inT, 0, sizeof b.inT); std::memset (b.outT, 0, sizeof b.outT);
        b.hPos = b.tPos = b.tFill = 0; b.lvl = 0.0f; b.xf = 0.0f; b.quiet = 1 << 30;
    }
    g.nh = 0; g.chordOn = 0; g.lastA = g.lastB = -1; g.progI = -1; g.fig = -1; g.bowDir = 1.0f; g.phrase = 0.0f;
    std::memset (g.er, 0, sizeof g.er); std::memset (g.fd, 0, sizeof g.fd);
    g.erW = g.fdW = 0; for (float& x : g.fdLP) x = 0.0f; g.modPh = 0.0f; g.micLP[0] = g.micLP[1] = 0.0f; g.inLP = 0.0f;
    g.lvl = 0.0f; for (float& x : g.bodyLvl) x = 0.0f;
}

void glStart (Glass& g, const float* kp, int midi, int key, float vel, float holdSec, unsigned mask, double pos16, float sr)
{
    (void) mask;
    const bool pad = holdSec > 1000.0f;
    // a note well after the chord's start: a new chord (the pads add to the one held)
    if (g.nh > 0 && ! pad && pos16 - g.start > 0.25) { g.nh = 0; }
    if (g.nh == 0) { releaseChord (g, kp, sr); g.start = pos16; g.lastA = g.lastB = -1; g.progI = -1; g.fig = -1; g.chordOn = 1; }
    int i = 0; while (i < g.nh && g.h[i].key != key) ++i;
    if (i == g.nh) { if (g.nh >= GL_HELD) return; ++g.nh; }
    g.h[i] = { key, midi, clampf (vel, 0.05f, 1.0f), pad ? 1e15f : maxf (holdSec, 0.02f) * sr };
}

void glRelease (Glass& g, int key)
{
    for (int i = 0; i < g.nh; ++i) if (g.h[i].key == key) { g.h[i] = g.h[--g.nh]; break; }
    if (g.nh == 0 && g.chordOn) { g.chordOn = 0; for (auto& v : g.v) if (v.on == 1 && v.chord) { v.chord = 0; v.hold = 1.0f; } }   // (let go next sample)
}

void glAllOff (Glass& g)
{
    g.nh = 0; g.chordOn = 0;
    for (auto& v : g.v) if (v.on == 1) { v.chord = 0; v.hold = 1.0f; }
}

void glRender (Glass& g, const float* kp, float* mid, float* side, int n, float sr, double pos16, float spb, unsigned mask)
{
    if (! fftReady) { fftPrep (F64, CV_HN); fftPrep (F512, CV_TN); fftReady = true; }
    // the chord's notes: their gates
    for (int i = 0; i < g.nh; )
    {
        g.h[i].left -= (float) n;
        if (g.h[i].left <= 0.0f) g.h[i] = g.h[--g.nh]; else ++i;
    }
    if (g.nh == 0 && g.chordOn) { g.chordOn = 0; releaseChord (g, kp, sr); }
    if (g.nh > 0) process (g, kp, pos16, spb, mask, sr);
    // the bodies: what each should be; one built a little each chunk (the ones in use first)
    const int instr = sel (kp[P_INSTR], 4);
    bool built = false;
    for (int pass = 0; pass < 2 && ! built; ++pass)
        for (int s = 0; s < 4 && ! built; ++s)
        {
            GlConv& C = g.body[s];
            const bool inUse = C.quiet < (int) (2.0f * sr) || (s == S_BOARD) == (instr >= I_PIANO);
            if ((pass == 0) != inUse) continue;
            const int type = typeOf (s, instr);
            const float want = sigOf (type, kp[B_SIZE], kp[B_WOOD]);
            if (want != C.want) { C.want = want; C.stable = 0; }
            else if (C.stable < 1000) ++C.stable;
            if (C.bStage == 0 && C.sig != want && (C.stable > 6 || ! C.ready)) C.building = want;
            if (C.building >= 0.0f && C.building != C.sig)
            {
                if (C.bStage != 0 && C.building != C.want && C.stable > 6) { C.bStage = 0; C.building = C.want; }    // (asked otherwise meanwhile: again)
                if (convBuild (C, typeOf (s, instr), kp[B_SIZE], kp[B_WOOD], sr)) C.sig = C.building;
                built = true;
            }
        }
    // the voices, each into its body (or dry)
    float bin[4][64], dry[64];
    std::memset (bin, 0, sizeof bin); std::memset (dry, 0, sizeof dry);
    bool used[4] = { false, false, false, false };
    const float rosin = 0.08f + 0.92f * kp[P_NOISE];
    const float fadeK = 1.0f / (0.008f * sr);
    for (auto& v : g.v)
    {
        if (v.pend && ! v.on) begin (v, kp, sr);
        if (! v.on) continue;
        float y[64];
        if (v.type == T_BOW || v.type == T_PIZZ) stringChunk (v, kp, y, n, sr, rosin, fadeK);
        else
        {
            for (int i = 0; i < n; ++i)
            {
                if (v.wait > 0.0f) { v.wait -= 1.0f; y[i] = 0.0f; continue; }
                if (v.on == 1 && ! v.chord) { v.hold -= 1.0f; if (v.hold <= 0.0f) releaseVoice (v, kp, sr); }
                float s = v.type == T_PIANO ? pianoTick (v, sr) : organTick (v, kp, sr);
                v.age += 1.0f;
                if (v.pend) { s *= v.fade; v.fade -= fadeK; if (v.fade <= 0.0f) { v.on = 0; for (int j = i; j < n; ++j) y[j] = 0.0f; break; } }
                y[i] = s;
            }
        }
        float* dst = v.body < 0 ? dry : bin[v.body];
        if (v.body >= 0) used[v.body] = true;
        float pk = v.lvl;
        for (int i = 0; i < n; ++i) { dst[i] += y[i] * v.gain; const float a = absf (y[i]); pk = a > pk ? a : pk * 0.9997f; }
        v.lvl = pk;
        if (sk::isBad (v.lvl))
        {
            v.on = 0; v.pend = 0; v.lvl = 0.0f;
            for (int m = 0; m < GL_NM; ++m) v.y1[m] = v.y2[m] = 0.0f;
            std::memset (v.dA, 0, sizeof v.dA); for (int s = 0; s < 3; ++s) { v.lp[s] = v.pfx[s] = v.pfy[s] = 0.0f; }
            continue;
        }
        if (v.on == 2 && (v.lvl < 1e-4f || (v.type <= T_PIZZ && v.nm == 0)) && ! v.pend) v.on = 0;
        if (v.pend && ! v.on) begin (v, kp, sr);              // (its fade done: the note that waited)
        if (v.age > 40.0f * sr && v.on == 1 && ! v.chord) releaseVoice (v, kp, sr);
    }
    // the bodies: two microphones each, its seat across the stereo (the quartet's: violins left, the cello right)
    float L[64], R[64];
    for (int i = 0; i < n; ++i) { L[i] = R[i] = dry[i] * 0.7f; }
    const float W = kp[B_WIDTH];
    for (int s = 0; s < 4; ++s)
    {
        GlConv& C = g.body[s];
        if (used[s]) C.quiet = 0; else if (C.quiet < (1 << 29)) C.quiet += n;
        if (C.quiet > (int) (1.5f * sr)) { g.bodyLvl[s] *= 0.9f; continue; }
        float oL[64], oR[64];
        if (C.ready) convRun (C, bin[s], oL, oR, n);
        if (C.xf < 1.0f)
        {
            // (still being built: dry meanwhile; then into the body over 20 ms)
            const float dk = C.ready ? 1.0f / (0.02f * sr) : 0.0f;
            for (int i = 0; i < n; ++i)
            {
                const float d = bin[s][i] * 0.5f;
                oL[i] = C.ready ? d + (oL[i] - d) * C.xf : d; oR[i] = C.ready ? d + (oR[i] - d) * C.xf : d;
                C.xf = minf (1.0f, C.xf + dk);
            }
        }
        const float pan = clampf ((s == S_VIOLIN ? -0.4f : s == S_VIOLA ? 0.12f : s == S_CELLO ? 0.42f : 0.0f) * W * 1.4f, -0.9f, 0.9f);
        const float a = (pan + 1.0f) * PI * 0.25f, gl = std::cos (a) * 1.4142f, gr = std::sin (a) * 1.4142f;
        // (WIDTH: the two microphones apart, or together)
        const float spread = 0.35f + 0.65f * W;
        float pk = g.bodyLvl[s] * 0.97f;
        for (int i = 0; i < n; ++i)
        {
            const float m = 0.5f * (oL[i] + oR[i]), d = 0.5f * (oL[i] - oR[i]) * spread;
            L[i] += (m + d) * gl; R[i] += (m - d) * gr;
            pk = maxf (pk, absf (m));
        }
        g.bodyLvl[s] = pk;
        if (sk::isBad (pk)) { glInit (g); return; }
    }
    // the microphone (close: all of it; further: the highs fall, the room comes up) and the small room
    const float mic = kp[B_MIC], room = kp[B_ROOM] * kp[B_ROOM] * 0.9f * (0.6f + 0.9f * mic);
    const float lpc = expf_ (-TWO_PI * (18000.0f - 13000.0f * mic) / sr), direct = 1.0f - 0.35f * mic;
    static const int LEN[8] = { 631, 709, 787, 877, 971, 1063, 1171, 1291 };
    static const int ERT[10] = { 137, 207, 304, 366, 481, 560, 666, 789, 939, 1063 };
    static const float ERG[10] = { 0.55f, 0.5f, 0.45f, 0.4f, 0.36f, 0.32f, 0.28f, 0.25f, 0.21f, 0.18f };
    const float t60 = 0.35f + 0.65f * kp[B_ROOM];
    float fb[8]; for (int j = 0; j < 8; ++j) fb[j] = powf_ (10.0f, -3.0f * (float) LEN[j] / (t60 * sr));
    const float lvl = kp[P_LVL] * kp[P_LVL] * 1.6f;
    float pk = g.lvl * 0.995f;
    for (int i = 0; i < n; ++i)
    {
        g.micLP[0] = (1.0f - lpc) * L[i] + lpc * g.micLP[0];
        g.micLP[1] = (1.0f - lpc) * R[i] + lpc * g.micLP[1];
        float l = g.micLP[0] * direct, r = g.micLP[1] * direct;
        if (room > 0.002f)
        {
            g.inLP += (0.5f * (L[i] + R[i]) - g.inLP) * 0.45f;
            g.er[g.erW & 4095] = g.inLP;
            float el = 0.0f, eR = 0.0f;
            for (int j = 0; j < 10; ++j) { const float x = g.er[(g.erW - ERT[j]) & 4095] * ERG[j]; if (j & 1) eR += x; else el += x; }
            ++g.erW;
            // the eight lines: read (two moving a little), damped, mixed (a Hadamard), fed back
            g.modPh += 0.6f / sr; if (g.modPh >= 1.0f) g.modPh -= 1.0f;
            float o[8];
            for (int j = 0; j < 8; ++j)
            {
                float rd = (float) LEN[j];
                if (j == 2) rd += 2.5f * sk::sin2pi (g.modPh); else if (j == 5) rd += 2.0f * sk::sin2pi (g.modPh + 0.37f);
                const int ri = (int) rd; const float fr = rd - (float) ri;
                const float a0 = g.fd[j][(g.fdW - ri) & 2047], a1 = g.fd[j][(g.fdW - ri - 1) & 2047];
                o[j] = a0 + (a1 - a0) * fr;
                g.fdLP[j] += (o[j] - g.fdLP[j]) * 0.38f; o[j] = g.fdLP[j];
            }
            // (a fast Walsh-Hadamard of eight)
            float h[8]; for (int j = 0; j < 8; ++j) h[j] = o[j];
            for (int len = 1; len < 8; len <<= 1) for (int a = 0; a < 8; a += len << 1) for (int b = a; b < a + len; ++b) { const float x = h[b], y = h[b + len]; h[b] = x + y; h[b + len] = x - y; }
            const float in = 0.3f * (el + eR);
            for (int j = 0; j < 8; ++j) g.fd[j][g.fdW & 2047] = in * (j & 1 ? -1.0f : 1.0f) + h[j] * 0.35355339f * fb[j];
            ++g.fdW;
            l += room * (el + 0.55f * (o[0] + o[2] + o[4] + o[6]) * 0.5f);
            r += room * (eR + 0.55f * (o[1] + o[3] + o[5] + o[7]) * 0.5f);
        }
        l *= lvl; r *= lvl;
        mid[i] += 0.5f * (l + r); side[i] += 0.5f * (l - r);
        pk = maxf (pk, absf (l) + absf (r));
    }
    g.lvl = pk * 0.5f;
    g.age += n;
}

} // namespace kv

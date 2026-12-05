// KOLLEKTIV — the sound engine (WebAssembly).
//
// Eight tracks, each one machine:
//   EPROM   IMPAKT's analogue VCO clocking an 8-bit ROM of 512 waves (sk_eprom.cpp, unchanged)
//   HALO    IMPAKT's chord pads, their progressions built in the scale (sk_halo.cpp, unchanged)
//   CHOIR   IMPAKT's sung voice and its own big space (sk_choir.cpp, unchanged)
//   TAURUS  MIFM1's monophonic bass after the Taurus pedals and the Minimoog (mi_taurus.cc, unchanged)
//   MUTANT  KOLLEKTIV's own: three operators in a loop that can turn chaotic, a sine folder, mutations at each note
//   REPLIK8 REPLIK8's sample voice: its band-limited read and its ALIASING (Polyphase), its analog filter models
//           (VAFilter, oversampled), its envelopes; a melodic sample or a kit of sixteen
//   SY·RAW  IMPAKT's raw VA (saw / pulse, detune, sync, swarm, sub), through IMPAKT's voice filter and its envelope
//   HEX·BD / HEX·SD / HEX·TM  IMPAKT's hexagonal-pad analog kit (sk_kit.cpp, unchanged), tuned into the scale
//   JUNO    KOLLEKTIV's own homage to a 1984 six-voice polysynth: DCO, sub, noise, HPF, a 4-pole OTA low-pass, ADSR,
//           its LFO, and the BBD chorus (I, II, I+II)
// then a strip per track (an MS-20 filter, a drive, the ducking, level, pan, two sends), a tempo delay, IMPAKT's VERB
// (its FX machine's network) on a send, IMPAKT's master (sk_master: a Distressor-style compressor, seven drives, the clipper) and REPLIK8's
// look-ahead limiter last. Every note is pulled into the project's scale (IMPAKT's quantiser), or into the chord a
// HALO track plays when the project follows it.
//
// The page's sequencer (the audio worklet) calls kv_note_on / kv_note_off between kv_process calls; the engine renders
// in chunks of 32 samples (IMPAKT's).
//
// (c) Yoann — GPL-3.0. IMPAKT and REPLIK8 code GPL-3.0, MIFM1 and fm1-base code MPL-2.0.
#include "sk_engine.h"
#include "sk_master.h"
#include "sk_vintage.h"
#include "sk_fft.h"
#include "bridge.h"
#include "VAFilter.h"
#include "Oversampler.h"
#include "Polyphase.h"
#include "Limiter.h"
#include "kv_fx.h"
#include "kv_mod.h"
#include "kv_909.h"
#include "kv_808.h"
#include "kv_glass.h"
#include <cmath>
#include <cstdlib>
#include <cstring>

#define EXPORT(name) extern "C" __attribute__((export_name(#name)))

namespace kv {

using sk::u32;
enum { NT = 8, CH = 32, KP = 48, MAXQ = 128, NUM_FTYPES_K = 4 };     // (0.10.0: KP 48, the 909's)
enum Machine { KM_EPROM = 0, KM_HALO, KM_CHOIR, KM_TAURUS, KM_MUTANT, KM_REPLIK,
               KM_SYRAW, KM_HEXBD, KM_HEXSD, KM_HEXTM, KM_JUNO,          // (0.2.0)
               KM_V909,                                                    // (0.10.0) 909·OVR
               KM_WEST,                                                    // (0.11.0) IMPAKT's WEST, on macros
               KM_V808, KM_SDS8,                                           // (0.12.0) 808·OVR, SDS·8
               KM_GLASS,                                                   // (0.15.0) GLASS
               KM_COUNT };
// the strip
static unsigned SOLO = 0u;          // (0.14.0) the tracks soloed on this phone (a bit each; 0: none)
enum Strip { S_CUT = 0, S_RES, S_FTYP, S_DRV, S_VOL, S_PAN, S_DLY, S_REV, S_DUCK, S_MUTE, S_QUANT,
             S_SPREAD,                                                    // (0.7.0) MIFM1's SPREAD
             S_COUNT };
// the project's settings
enum Global {
    G_BPM = 0, G_SWING,
    G_DTIME, G_DFB, G_DTONE, G_DWIDTH,                          // DELAY: division, feedback, tone, ping-pong
    G_RALGO, G_RTIME, G_RSIZE, G_RDAMP, G_RMOD,                 // REVERB: ROOM / HALL / SPACE
    G_DKSRC, G_DKMODE, G_DKATK, G_DKREL,                         // DUCK: source track (0 off), AUDIO / TRIG, its shape
    G_CON, G_CIN, G_CATK, G_CREL, G_CRATIO, G_CMIX, G_COUT,     // COMP (IMPAKT's master compressor)
    G_DRON, G_DRMODEL, G_DRAMT, G_DRMIX,                         // DRIVE (IMPAKT's master drive)
    G_CLIP,                                                      // the clipper
    G_LON, G_LCEIL, G_LREL, G_LDRV,                              // LIMIT (REPLIK8's)
    G_VOL,
    G_QSRC,                                                      // FOLLOW: the HALO track whose chord the others follow (0 none)
    G_RPRE, G_RTONE, G_RSHIM,                                    // (0.1.3) REVERB, IMPAKT's VERB: pre-delay, tilt, shimmer
    G_COUNT
};

inline float clampf (float x, float a, float b) { return x < a ? a : (x > b ? b : x); }
inline float dbg (float db) { return std::pow (10.0f, db * 0.05f); }
inline float semis (float s) { return std::exp2 (s * (1.0f / 12.0f)); }
inline float mtof (float m) { return 440.0f * std::exp2 ((m - 69.0f) * (1.0f / 12.0f)); }
inline u32 hash32 (u32 x) { x ^= x >> 16; x *= 0x7FEB352Du; x ^= x >> 15; x *= 0x846CA68Bu; x ^= x >> 16; return x; }
struct Rand { u32 s = 0x1234567u; float uni() { s = s * 1664525u + 1013904223u; return (float) (s >> 8) * (1.0f / 16777216.0f); } float bi() { return uni() * 2.0f - 1.0f; } };

float SR = 44100.0f;
sk::Engine E;                 // IMPAKT's machines (the slim engine: sk_engine.h here)
float G[G_COUNT];
int   playing = 0;
double nowS = 0.0;

// ============================================================================ MUTANT
// Three sines in a loop: C modulates B, B modulates A (the carrier), and A's output comes back into C's phase (CHAOS):
// at small amounts a growl, then a loop that no longer settles (noise, screams). RATIO picks B's and C's ratios
// (harmonic to inharmonic), INDEX their depth, FOLD a sine folder on A, MOTION a slow wander of the ratios and the
// index, BITE a pitch dive and a burst of index at the note, DECAY its length (HOLD at the top: as long as the gate),
// MUTATE how far each note strays from the last (its ratios, its index; past half, now and then another ratio set).
// Rendered at twice the rate, brought down by IMPAKT's half-band (sk_os.h).
enum { MU_RATIO = 0, MU_INDEX, MU_CHAOS, MU_FOLD, MU_MOTION, MU_BITE, MU_DECAY, MU_MUTATE, MU_ATK, MU_SPREAD, MU_K };
const int MU_NR = 16;
const float MU_RB[MU_NR] = { 1.0f, 1.0f, 2.0f, 2.0f, 3.0f, 1.0f, 0.5f, 1.5f, 2.0f, 3.5f, 1.4142f, 2.76f, 0.71f, 4.2f, 5.19f, 11.3f };
const float MU_RC[MU_NR] = { 1.0f, 2.0f, 1.0f, 3.0f, 1.0f, 3.0f, 1.0f, 3.0f, 5.0f, 7.0f, 2.0f, 1.41f, 3.14f, 0.5f, 7.37f, 0.27f };
enum { MU_VOICES = 4 };
struct MuVoice
{
    int active, note, key, held, stage;  // stage: 0 attack, 1 decay / hold, 2 release (key: the note asked, before the scale)
    float vel, holdLeft, age;
    double pa, pb, pc;
    float lastA, lastA2;
    float env, ienv, penv;
    float rbJ, rcJ, iJ; int set;
    float wd, wdT; int wdN;
    float lfo;
    float pitch, target;            // glide (MIDI)
    float dcx, dcy;
    sk::HalfbandDown<16> os;
};
struct Mutant
{
    MuVoice v[MU_VOICES];
    Rand rng;
    int lastSet;
    float lvl;
};

void muStart (Mutant& m, const float* k, int note, int key, float vel, float hold)
{
    // a free voice, or the oldest
    int pick = -1; float oldest = -1.0f;
    for (int i = 0; i < MU_VOICES; ++i) if (! m.v[i].active) { pick = i; break; }
    if (pick < 0) for (int i = 0; i < MU_VOICES; ++i) if (m.v[i].age > oldest) { oldest = m.v[i].age; pick = i; }
    MuVoice& v = m.v[pick];
    const bool fresh = ! v.active;
    v.active = 1; v.note = note; v.key = key; v.vel = vel; v.age = 0.0f;
    v.held = hold > 1000.0f; v.holdLeft = hold * SR; v.stage = 0;
    if (fresh) { v.pa = v.pb = v.pc = 0.0; v.lastA = v.lastA2 = 0.0f; v.env = 0.0f; v.dcx = v.dcy = 0.0f; v.os.reset (sk::HB2); v.wd = v.wdT = 0.0f; v.wdN = 0; v.lfo = m.rng.uni(); }
    v.pitch = v.target = (float) note;
    v.penv = 1.0f; v.ienv = 1.0f;
    // MUTATE: this note's ratios and index off the knob's; past half, now and then another set altogether
    const float mu = k[MU_MUTATE];
    const int base = (int) clampf (k[MU_RATIO] * (float) MU_NR, 0.0f, (float) (MU_NR - 1));
    v.set = base;
    if (mu > 0.5f && m.rng.uni() < (mu - 0.5f) * 1.6f) v.set = (int) (m.rng.uni() * (float) MU_NR) % MU_NR;
    v.rbJ = 1.0f + mu * mu * 0.12f * m.rng.bi();
    v.rcJ = 1.0f + mu * mu * 0.2f * m.rng.bi();
    v.iJ = 1.0f + mu * 0.6f * m.rng.bi();
}

void muRelease (Mutant& m, int note)
{
    for (auto& v : m.v) if (v.active && v.key == note && v.stage < 2) { v.held = 0; v.holdLeft = 0.0f; }
}

void muRender (Mutant& m, const float* k, float* out, int n)
{
    for (int i = 0; i < n; ++i) out[i] = 0.0f;
    const float h = 0.5f / SR;                                  // (phase step per Hz at twice the rate)
    const float index = k[MU_INDEX] * k[MU_INDEX] * 5.0f, chaos = k[MU_CHAOS], fold = k[MU_FOLD];
    const float motion = k[MU_MOTION], bite = k[MU_BITE];
    const bool holdD = k[MU_DECAY] >= 0.98f;
    const float decT = 0.03f * std::pow (200.0f, k[MU_DECAY]);
    const float decC = std::exp (-1.0f / (decT * SR)), relC = std::exp (-1.0f / (0.18f * SR));
    const float atkInc = 1.0f / (SR * (0.0008f + 0.4f * k[MU_ATK] * k[MU_ATK]));
    const float peC = std::exp (-1.0f / ((0.004f + 0.03f * (1.0f - bite)) * SR));
    const float ieC = std::exp (-1.0f / (0.07f * SR));
    const float lfoHz = 0.08f + 5.0f * motion * motion;
    const float spread = k[MU_SPREAD];
    float pk = 0.0f;
    for (auto& v : m.v)
    {
        if (! v.active) continue;
        const float rb = MU_RB[v.set] * v.rbJ, rc = MU_RC[v.set] * v.rcJ;
        // the wander (MOTION): a new place every 0.2 .. 1 s, glided to
        if (--v.wdN <= 0) { v.wdT = m.rng.bi(); v.wdN = (int) ((0.2f + 0.8f * m.rng.uni()) * SR / (float) CH); }
        v.wd += (v.wdT - v.wd) * (0.6f * (float) CH / SR);
        v.lfo += lfoHz * (float) n / SR; v.lfo -= std::floor (v.lfo);
        const float lfoV = std::sin (6.2831853f * v.lfo);
        const float mot = motion * (0.6f * lfoV + 0.4f * v.wd);
        // the index falls 3 dB an octave over C4 (what would alias stays under)
        const float keyK = v.note > 60 ? std::exp2 (-(float) (v.note - 60) / 24.0f) : 1.0f;
        const float idx0 = index * v.iJ * (0.45f + 0.55f * v.vel) * keyK * (1.0f + 0.5f * mot);
        const float rbM = rb * (1.0f + 0.03f * motion * v.wd), rcM = rc * (1.0f - 0.05f * motion * lfoV);
        const float detune = 1.0f + spread * 0.004f * v.wd;
        for (int i = 0; i < n; ++i)
        {
            // envelopes
            if (v.stage == 0) { v.env += atkInc; if (v.env >= 1.0f) { v.env = 1.0f; v.stage = 1; } }
            else if (v.stage == 1)
            {
                if (holdD) { if (! v.held && v.holdLeft <= 0.0f) v.stage = 2; }
                else { v.env *= decC; if (! v.held && v.holdLeft <= 0.0f) v.stage = 2; }
            }
            else v.env *= relC;
            if (! v.held && v.holdLeft > 0.0f) v.holdLeft -= 1.0f;
            v.penv *= peC; v.ienv = 1.0f + (v.ienv - 1.0f) * ieC;
            const float f0 = mtof (v.pitch + bite * 30.0f * v.penv) * detune;
            const float idx = idx0 * (1.0f + bite * 2.5f * (v.ienv - 1.0f + v.penv));
            const float idxC = idx * (0.35f + 0.65f * chaos);
            float y2[2];
            for (int s = 0; s < 2; ++s)
            {
                const float fb = 0.5f * (v.lastA + v.lastA2);
                const float c = std::sin (6.2831853f * (float) (v.pc + (double) (chaos * chaos * 1.3f * fb)));
                const float b = std::sin (6.2831853f * (float) (v.pb + (double) (idxC * c)));
                float a = std::sin (6.2831853f * (float) (v.pa + (double) (idx * b)));
                v.lastA2 = v.lastA; v.lastA = a;
                if (fold > 0.001f) a = std::sin (1.5707963f * a * (1.0f + fold * 5.0f));
                y2[s] = a;
                v.pa += (double) (f0 * h); v.pa -= std::floor (v.pa);
                v.pb += (double) (f0 * rbM * h); v.pb -= std::floor (v.pb);
                v.pc += (double) (f0 * rcM * h); v.pc -= std::floor (v.pc);
            }
            float y = v.os.process (y2[0], y2[1]);
            const float hp = y - v.dcx + 0.9995f * v.dcy; v.dcx = y; v.dcy = hp;
            out[i] += hp * v.env * (0.55f + 0.45f * v.vel) * 0.32f;
        }
        v.age += (float) n;
        if (v.stage == 2 && v.env < 1e-4f) v.active = 0;
        if (! holdD && v.stage == 1 && v.env < 1e-4f) v.active = 0;
    }
    for (int i = 0; i < n; ++i) pk = std::fmax (pk, std::fabs (out[i]));
    m.lvl = pk;
}

// ============================================================================ REPLIK8's sample voice
// A sample: mono floats at their own rate; its root (MIDI), its loop (frames; le <= ls: none)
struct Sample { float* data = nullptr; int len = 0; float rate = 44100.0f; int root = 60; int ls = 0, le = 0; };
enum { NSAMP = 128 };
Sample SAMP[NSAMP];

enum { RK_SLOT = 0, RK_TUNE, RK_START, RK_LOOP, RK_ALIAS, RK_ATK, RK_DEC, RK_REV,
       RK_FMODEL, RK_CUT, RK_RES, RK_FENV, RK_FDEC, RK_FDRV, RK_FTYPE, RK_KIT,
       // (0.3.0) SYNC's speed (0: as recorded; else 2^((v - 0.5) * 8)), and GRANULAR, the spectral voice: on, its
       // POSITION, SPEED (0: frozen), WINDOW, SMEAR, SCATTER, BLUR, SHIMMER, WIDTH, RELEASE
       RK_SPEED, RK_GRAN, RK_GPOS, RK_GSPD, RK_GWIN, RK_GSMR, RK_GJIT, RK_GBLUR, RK_GSHIM, RK_GWIDE, RK_GREL, RK_K };
enum { RK_VOICES = 8, KIT_PADS = 16 };
const dsp::Polyphase* RKB = nullptr;            // the voices' kernels: REPLIK8's band-limited read, light for phones
struct RkEnv { int stage = 0; float v = 0.0f; };       // 0 idle 1 attack 2 decay 3 sustain 4 release
struct RkVoice
{
    int active = 0, note = 0, key = 0, held = 0, slot = 0, dir = 1, oneShot = 0;
    float vel = 1.0f, holdLeft = 0.0f, age = 0.0f, fade = 1.0f, fadeInc = 0.0f;
    double pos = 0.0, step = 1.0;
    RkEnv amp, flt;
    dsp::VAFilter f;
    dsp::Oversampler os;
    float dcx = 0.0f, dcy = 0.0f;
};
struct Replik
{
    RkVoice v[RK_VOICES];
    int slots[KIT_PADS];            // the samples the pads play (KIT), slots[0] the melodic one
    float lvl;
    float pos;                       // for the screen: where the newest voice reads (0..1), its sample
    int   posSlot;
    dsp::FilterSettings fs; int fsModel = -1, fsType = -1; float fsRes = -1.0f, fsDrv = -1.0f;
};

// how a voice reads its sample (REPLIK8's readFrame, mono, without its octave copies): the band-limited read below
// ALIASING 0, then through a softer kernel, linear, the nearest sample, and past it the images (the high pass)
inline float rkAt (const Sample& s, int64_t k, bool wraps)
{
    if (k < 0) return 0.0f;
    if (wraps && k >= s.le) k = s.ls + (k - s.ls) % (s.le - s.ls);
    return k < s.len ? s.data[k] : 0.0f;
}
float rkRead (const Sample& s, double p, double speed, float a, bool loop)
{
    const bool wraps = loop && s.le > s.ls + 1;
    const double ip = std::floor (p), frac = p - ip;
    const dsp::Polyphase& B = *RKB;
    const double top = B.top();
    double clean = 1.0 / std::fmax (1.0e-6, std::fabs (speed)) - (1.0 - top);
    clean = clean < 0.05 ? 0.05 : (clean > top ? top : clean);
    auto band = [&] (const dsp::Polyphase& K, double cutoff) -> float
    {
        const int T = K.taps();
        const int64_t k0 = (int64_t) ip - T / 2 + 1;
        const auto pk = K.pick (cutoff, frac);
        if (k0 >= 0 && k0 + T <= (int64_t) (wraps ? (s.le < s.len ? s.le : s.len) : s.len)) return K.apply (s.data + k0, pk);
        float g[dsp::Polyphase::maxTaps];
        for (int j = 0; j < T; ++j) g[j] = rkAt (s, k0 + j, wraps);
        return K.apply (g, pk);
    };
    auto linear = [&] () { const int64_t k = (int64_t) ip; const float a0 = rkAt (s, k, wraps); return a0 + (float) frac * (rkAt (s, k + 1, wraps) - a0); };
    auto drop = [&] () { return rkAt (s, (int64_t) ip, wraps); };
    if (a <= 0.0f) return (frac < 1.0e-9 && std::fabs (speed - 1.0) < 1.0e-9) ? drop() : band (B, clean);
    if (a <= 0.25f) return band (B, top * std::pow (clean / top, 1.0 - (double) a / 0.25));
    if (a <= 0.36f) { const float x = band (B, top), y = band (dsp::Polyphase::soft(), 0.95); return x + (a - 0.25f) / 0.11f * (y - x); }
    if (a <= 0.51f) { const float x = band (dsp::Polyphase::soft(), 0.95), y = linear(); return x + (a - 0.36f) / 0.15f * (y - x); }
    if (a <= 0.89f) { const float x = linear(), y = drop(); return x + (a - 0.51f) / 0.38f * (y - x); }
    const float t = (a - 0.89f) / 0.11f, o = drop(), l = linear();
    const float nn = rkAt (s, (int64_t) std::floor (p + 0.5), wraps);
    return o + t * ((nn - l) * 3.0f - o);
}
inline float rkTick (RkEnv& e, float atk, float decC, float sus, float relC)
{
    switch (e.stage)
    {
        case 1: e.v += atk; if (e.v >= 1.0f) { e.v = 1.0f; e.stage = 2; } break;
        case 2: e.v = sus + (e.v - sus) * decC; if (std::fabs (e.v - sus) < 1e-4f) { e.v = sus; e.stage = 3; } break;
        case 3: e.v = sus; break;
        case 4: e.v *= relC; if (e.v < 1e-4f) { e.v = 0.0f; e.stage = 0; } break;
        default: break;
    }
    return e.v;
}

void rkStart (Replik& r, const float* k, int note, int key, float vel, float hold)
{
    const bool kit = k[RK_KIT] >= 0.5f;
    const int pad = kit ? ((note - 36) % KIT_PADS + KIT_PADS) % KIT_PADS : 0;
    const int slot = r.slots[pad];
    if (slot < 0 || slot >= NSAMP || ! SAMP[slot].data) return;
    // KIT: a pad cuts its own last hit (a hat closes on itself)
    int pick = -1; float oldest = -1.0f;
    for (int i = 0; i < RK_VOICES; ++i)
    {
        RkVoice& o = r.v[i];
        if (o.active && kit && o.slot == slot && o.fadeInc == 0.0f) { o.fadeInc = 1.0f / (0.004f * SR); }
    }
    for (int i = 0; i < RK_VOICES; ++i) if (! r.v[i].active) { pick = i; break; }
    if (pick < 0) for (int i = 0; i < RK_VOICES; ++i) if (r.v[i].age > oldest) { oldest = r.v[i].age; pick = i; }
    RkVoice& v = r.v[pick];
    const Sample& s = SAMP[slot];
    v.active = 1; v.note = note; v.key = key; v.vel = vel; v.slot = slot; v.age = 0.0f; v.fade = 1.0f; v.fadeInc = 0.0f;
    // (KIT: a hit plays its sample out, whatever its gate; MELO: the gate holds it, then its release)
    v.oneShot = kit; v.held = kit || hold > 1000.0f; v.holdLeft = hold * SR;
    v.dir = k[RK_REV] >= 0.5f ? -1 : 1;
    const float st = (kit ? 0.0f : (float) (note - s.root)) + (k[RK_TUNE] - 0.5f) * 48.0f;
    // (SYNC by PITCH: the page sets the speed that brings the sample's beats onto the project's tempo)
    const double speed = k[RK_SPEED] <= 0.001f ? 1.0 : std::exp2 (((double) k[RK_SPEED] - 0.5) * 8.0);
    v.step = (double) (s.rate / SR) * (double) semis (st) * speed;
    const double start = (double) clampf (k[RK_START], 0.0f, 0.98f) * (double) s.len;
    v.pos = v.dir > 0 ? start : (double) s.len - 1.0 - start;
    v.amp.stage = 1; v.amp.v = 0.0f; v.flt.stage = 1; v.flt.v = 0.0f;
    v.f.reset(); v.os.reset(); v.dcx = v.dcy = 0.0f;
    r.posSlot = slot;
}

void rkRelease (Replik& r, int note)
{
    for (auto& v : r.v) if (v.active && v.key == note && ! v.oneShot) { v.held = 0; v.holdLeft = 0.0f; }
}

void rkRender (Replik& r, const float* k, float* out, int n)
{
    for (int i = 0; i < n; ++i) out[i] = 0.0f;
    // the filter: REPLIK8's models (OFF, MOOG, MS-20, SEM, OSCAR, WASP, POLIVOKS), at twice the rate
    const int model = (int) clampf (k[RK_FMODEL] * 7.0f, 0.0f, 6.0f);
    const int type = (int) clampf (k[RK_FTYPE] * 4.0f, 0.0f, 3.0f);
    if (model != r.fsModel || type != r.fsType || std::fabs (k[RK_RES] - r.fsRes) > 1e-4f || std::fabs (k[RK_FDRV] - r.fsDrv) > 1e-4f)
    {
        r.fs.model = (dsp::FilterModel) model; r.fs.type = (dsp::FilterType) type;
        r.fs.res = k[RK_RES]; r.fs.drive = k[RK_FDRV];
        r.fsModel = model; r.fsType = type; r.fsRes = k[RK_RES]; r.fsDrv = k[RK_FDRV];
        for (auto& v : r.v) v.f.set (r.fs);
    }
    const float a = k[RK_ALIAS];
    const bool loop = k[RK_LOOP] >= 0.5f;
    const float atk = 1.0f / (SR * (0.0005f + 0.8f * k[RK_ATK] * k[RK_ATK]));
    const bool holdD = k[RK_DEC] >= 0.98f;
    const float decT = 0.02f * std::pow (300.0f, k[RK_DEC]);
    const float decC = std::exp (-1.0f / (decT * SR)), relC = std::exp (-1.0f / (0.12f * SR));
    const float sus = holdD ? 1.0f : 0.0f;
    const float fdecC = std::exp (-1.0f / ((0.01f * std::pow (300.0f, k[RK_FDEC])) * SR));
    const float cutOct = k[RK_CUT] * 10.0f, envOct = (k[RK_FENV] - 0.5f) * 2.0f * 7.0f;
    float pk = 0.0f;
    for (auto& v : r.v)
    {
        if (! v.active) continue;
        const Sample& s = SAMP[v.slot];
        if (! s.data) { v.active = 0; continue; }
        for (int i = 0; i < n; ++i)
        {
            if (! v.held && v.holdLeft > 0.0f) { v.holdLeft -= 1.0f; if (v.holdLeft <= 0.0f) { v.amp.stage = v.amp.stage ? 4 : 0; v.flt.stage = v.flt.stage ? 4 : 0; } }
            const float e = rkTick (v.amp, atk, decC, sus, relC);
            const float fe = rkTick (v.flt, atk, fdecC, 0.0f, relC);
            float x = rkRead (s, v.pos, v.step, a, loop);
            v.pos += v.step * (double) v.dir;
            if (loop && s.le > s.ls + 1)
            {
                if (v.dir > 0 && v.pos >= (double) s.le) v.pos -= (double) (s.le - s.ls);
                if (v.dir < 0 && v.pos < (double) s.ls) v.pos += (double) (s.le - s.ls);
            }
            else if (v.pos >= (double) s.len + 64.0 || v.pos < -64.0) { v.amp.stage = 0; v.amp.v = 0.0f; }
            if (model > 0)
            {
                const float oct = cutOct + envOct * fe;
                auto& f = v.f;
                x = v.os.process (x, [&f, oct] (float u) { return f.tick (u, oct); });
            }
            if (v.fadeInc > 0.0f) { v.fade -= v.fadeInc; if (v.fade <= 0.0f) { v.fade = 0.0f; v.amp.stage = 0; v.amp.v = 0.0f; } }
            const float hp = x - v.dcx + 0.9995f * v.dcy; v.dcx = x; v.dcy = hp;
            out[i] += hp * e * v.fade * (0.3f + 0.7f * v.vel);
        }
        v.age += (float) n;
        if (v.amp.stage == 0) v.active = 0;
        r.pos = (float) (v.pos / (double) (s.len > 0 ? s.len : 1));
    }
    for (int i = 0; i < n; ++i) pk = std::fmax (pk, std::fabs (out[i]));
    r.lvl = pk;
}

// ============================================================================ GRANULAR (0.3.0): REPLIK8's spectral voice
// A sample frozen or stretched to any length, after Paul Nasca's Paulstretch: a window of the sample (WINDOW: 46 ms to
// 370 ms) is taken at the POSITION (plus where SPEED has carried the voice since its note: 0 holds it, a frozen
// spectrum; up to the sample's own speed), its spectrum's magnitudes kept, BLURred into the last ones, moved to the
// note's pitch (the bins stretched), an octave above added (SHIMMER), the phases thrown at random (SMEAR: from the
// sample's own to none of them), and laid back, a window every half window. Two such voices with their own phases make
// the sides (WIDTH). SCATTER moves each window's place at random.
enum { GR_VOICES = 4, GR_MAXN = 16384 };
const int GR_SIZES[4] = { 2048, 4096, 8192, 16384 };
struct GrVoice
{
    int active = 0, key = 0, held = 0, N = 0, H = 0, oi = 0, frames = 0;
    float vel = 1.0f, holdLeft = 0.0f, age = 0.0f, ratio = 1.0f, at = 0.0f;
    double travel = 0.0;
    RkEnv amp;
    u32 rng = 1;
    float *ola0 = nullptr, *ola1 = nullptr, *out0 = nullptr, *out1 = nullptr, *prev = nullptr;
};
struct Gran
{
    GrVoice v[GR_VOICES];
    float* mem = nullptr;
    float pos = 0.0f, bands[8] = {}, lvl = 0.0f;
};
sk::RFFT<GR_MAXN>* GRF[4] = {};
float* GRWIN[4][2] = {};                         // per size: the analysis window (Hann), the synthesis one (sine)
float GRre[GR_MAXN / 2 + 1], GRim[GR_MAXN / 2 + 1], GRmag[GR_MAXN / 2 + 1], GRsh[GR_MAXN / 2 + 1], GRx[GR_MAXN];
float GRpr[GR_MAXN / 2 + 1], GRpi[GR_MAXN / 2 + 1];      // the source's phases (unit vectors)

inline float grRand (u32& s) { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (float) (s >> 8) * (1.0f / 16777216.0f); }

void grInit (Gran& g)
{
    if (g.mem) return;
    const int per = 2 * GR_MAXN + 2 * (GR_MAXN / 2) + (GR_MAXN / 2 + 1);
    g.mem = (float*) std::calloc ((size_t) per * GR_VOICES, sizeof (float));
    for (int i = 0; i < GR_VOICES; ++i)
    {
        float* m = g.mem + (size_t) i * per;
        GrVoice& v = g.v[i];
        v.ola0 = m; v.ola1 = m + GR_MAXN; v.out0 = m + 2 * GR_MAXN; v.out1 = v.out0 + GR_MAXN / 2; v.prev = v.out1 + GR_MAXN / 2;
        v.rng = 0x1234567u + (u32) i * 7919u;
    }
    for (int z = 0; z < 4; ++z) if (! GRF[z])
    {
        const int N = GR_SIZES[z];
        GRF[z] = new sk::RFFT<GR_MAXN>(); GRF[z]->init (N);
        GRWIN[z][0] = (float*) std::malloc ((size_t) N * sizeof (float)); GRWIN[z][1] = (float*) std::malloc ((size_t) N * sizeof (float));
        for (int j = 0; j < N; ++j)
        {
            const double u = ((double) j + 0.5) / (double) N;
            GRWIN[z][0][j] = (float) (0.5 - 0.5 * std::cos (6.283185307179586 * u));
            GRWIN[z][1][j] = (float) std::sin (3.141592653589793 * u);
        }
    }
}

void grStart (Gran& g, const Replik& r, const float* k, int note, int key, float vel, float hold)
{
    const int slot = r.slots[0];
    if (slot < 0 || slot >= NSAMP || ! SAMP[slot].data) return;
    grInit (g);
    if (! g.mem) return;
    int pick = -1; float oldest = -1.0f;
    for (int i = 0; i < GR_VOICES; ++i) if (g.v[i].active && g.v[i].key == key) { pick = i; break; }
    if (pick < 0) for (int i = 0; i < GR_VOICES; ++i) if (! g.v[i].active) { pick = i; break; }
    if (pick < 0) for (int i = 0; i < GR_VOICES; ++i) if (g.v[i].age > oldest) { oldest = g.v[i].age; pick = i; }
    GrVoice& v = g.v[pick];
    const Sample& s = SAMP[slot];
    const int z = (int) clampf (k[RK_GWIN] * 4.0f, 0.0f, 3.0f);
    const bool fresh = ! v.active || v.N != GR_SIZES[z];
    if (fresh)
    {
        v.N = GR_SIZES[z]; v.H = v.N / 2; v.oi = v.H; v.frames = 0; v.travel = 0.0;
        std::memset (v.ola0, 0, sizeof (float) * GR_MAXN); std::memset (v.ola1, 0, sizeof (float) * GR_MAXN);
        v.amp.stage = 1; v.amp.v = 0.0f;
    }
    else v.amp.stage = 1;                         // (the same key again: its attack from where it is)
    v.active = 1; v.key = key; v.vel = vel; v.age = 0.0f;
    v.held = hold > 1000.0f; v.holdLeft = hold * SR;
    v.ratio = semis ((float) (note - s.root) + (k[RK_TUNE] - 0.5f) * 48.0f);
}

void grRelease (Gran& g, int key)
{
    for (auto& v : g.v) if (v.active && v.key == key) { v.held = 0; v.holdLeft = 0.0f; }
}

// the next window of a voice: its hop's samples into out0 / out1
void grFrame (Gran& g, GrVoice& v, const Sample& s, const float* k)
{
    const int N = v.N, H = v.H, nb = N / 2;
    const int z = N == 2048 ? 0 : N == 4096 ? 1 : N == 8192 ? 2 : 3;
    sk::RFFT<GR_MAXN>& F = *GRF[z];
    const float* wa = GRWIN[z][0]; const float* ws = GRWIN[z][1];
    const int len = s.len;
    // where: the POSITION, what SPEED carried it, SCATTER (up to half a second either side)
    const double spd = k[RK_GSPD] < 0.01f ? 0.0 : 0.004 * std::pow (250.0, (double) k[RK_GSPD]);
    const float jit = k[RK_GJIT] * k[RK_GJIT];
    double c = (double) k[RK_GPOS] * (double) len + v.travel + (double) ((grRand (v.rng) - 0.5f) * jit * s.rate);
    v.travel += (double) H * spd * (double) (s.rate / SR);
    double st = c - (double) (N / 2) * (double) (s.rate / SR);
    st = std::fmod (st, (double) len); if (st < 0.0) st += (double) len;
    int p = (int) st;
    for (int j = 0; j < N; ++j) { GRx[j] = s.data[p] * wa[j]; if (++p >= len) p = 0; }
    F.forward (GRx, GRre, GRim);
    // the magnitudes, blurred into the last window's
    const float blur = v.frames ? k[RK_GBLUR] * 0.97f : 0.0f;
    for (int b = 0; b <= nb; ++b)
    {
        float m = std::sqrt (GRre[b] * GRre[b] + GRim[b] * GRim[b]);
        if (m > 1e-12f) { GRpr[b] = GRre[b] / m; GRpi[b] = GRim[b] / m; } else { GRpr[b] = 1.0f; GRpi[b] = 0.0f; }
        m = blur * v.prev[b] + (1.0f - blur) * m;
        v.prev[b] = m; GRmag[b] = m;
    }
    // to the note's pitch (and SHIMMER's octave above it)
    const float r = v.ratio, shim = k[RK_GSHIM];
    for (int b = 0; b <= nb; ++b)
    {
        const float q = (float) b / r;
        float m = 0.0f;
        if (q < (float) nb) { const int i = (int) q; const float f = q - (float) i; m = GRmag[i] + f * (GRmag[i + 1] - GRmag[i]); }
        if (shim > 0.001f) { const float q2 = q * 0.5f; const int i = (int) q2; const float f = q2 - (float) i; m += shim * (GRmag[i] + f * (GRmag[i + 1] - GRmag[i])); }
        GRsh[b] = m;
    }
    GRsh[0] = 0.0f; GRsh[nb] = 0.0f;
    // the screen: eight bands (log), of the voice just made
    for (int q = 0; q < 8; ++q)
    {
        const int b0 = (int) (2.0f * std::exp2 ((float) q * (float) (std::log2 ((double) nb / 2.0) / 8.0))), b1 = (int) (2.0f * std::exp2 ((float) (q + 1) * (float) (std::log2 ((double) nb / 2.0) / 8.0)));
        float a = 0.0f; for (int b = b0; b < b1 && b < nb; ++b) a += GRsh[b];
        g.bands[q] = std::fmax (g.bands[q] * 0.6f, std::log10 (1.0f + a / (float) std::max (1, b1 - b0) * 40.0f / (float) N * 64.0f));
    }
    // the phases: the sample's own turned by SMEAR's share of a random turn; one set a side (WIDTH)
    const float smear = k[RK_GSMR], wide = k[RK_GWIDE];
    const float gain = 1.633f / std::sqrt (std::fmax (0.25f, r));
    for (int side = 0; side < (wide > 0.005f ? 2 : 1); ++side)
    {
        for (int b = 1; b < nb; ++b)
        {
            const float m = GRsh[b];
            if (m <= 0.0f) { GRre[b] = GRim[b] = 0.0f; continue; }
            const float th = grRand (v.rng) * smear;
            const float c = sk::cos2pi (th), sn = sk::sin2pi (th);
            float ur = c, ui = sn;
            if (smear < 0.999f)
            {
                // (the source's phase at the bin the magnitude came from, turned)
                int sb = (int) ((float) b / r + 0.5f); if (sb > nb) sb = nb;
                ur = GRpr[sb] * c - GRpi[sb] * sn; ui = GRpr[sb] * sn + GRpi[sb] * c;
            }
            GRre[b] = m * ur; GRim[b] = m * ui;
        }
        GRre[0] = GRim[0] = 0.0f; GRre[nb] = GRim[nb] = 0.0f;
        F.inverse (GRre, GRim, GRx);
        float* ola = side ? v.ola1 : v.ola0;
        for (int j = 0; j < N; ++j) ola[j] += GRx[j] * ws[j] * gain;
        float* out = side ? v.out1 : v.out0;
        std::memcpy (out, ola, sizeof (float) * (size_t) H);
        std::memmove (ola, ola + H, sizeof (float) * (size_t) (N - H));
        std::memset (ola + (N - H), 0, sizeof (float) * (size_t) H);
    }
    if (wide <= 0.005f) std::memcpy (v.out1, v.out0, sizeof (float) * (size_t) H);
    v.frames++; v.oi = 0;
    g.pos = (float) (std::fmod (c, (double) len) / (double) len); if (g.pos < 0.0f) g.pos += 1.0f;
}

void grRender (Gran& g, const Replik& r, const float* k, float* mid, float* side, int n)
{
    if (! g.mem) return;
    const int slot = r.slots[0];
    if (slot < 0 || slot >= NSAMP || ! SAMP[slot].data) { for (auto& v : g.v) v.active = 0; return; }
    const Sample& s = SAMP[slot];
    const float atk = 1.0f / (SR * (0.002f + 4.0f * k[RK_ATK] * k[RK_ATK]));
    const bool holdD = k[RK_DEC] >= 0.98f;
    const float decC = std::exp (-1.0f / ((0.05f * std::pow (200.0f, k[RK_DEC])) * SR));
    const float relC = std::exp (-1.0f / ((0.05f * std::pow (160.0f, k[RK_GREL])) * SR));
    const float sus = holdD ? 1.0f : 0.0f, wide = k[RK_GWIDE];
    float pk = 0.0f;
    for (auto& v : g.v)
    {
        if (! v.active) continue;
        for (int i = 0; i < n; ++i)
        {
            if (! v.held && v.holdLeft > 0.0f) { v.holdLeft -= 1.0f; if (v.holdLeft <= 0.0f && v.amp.stage) v.amp.stage = 4; }
            const float e = rkTick (v.amp, atk, decC, sus, relC);
            if (v.oi >= v.H) grFrame (g, v, s, k);
            const float a = v.out0[v.oi], b = v.out1[v.oi]; v.oi++;
            const float amp = e * (0.4f + 0.6f * v.vel) * 0.7f;
            mid[i] += 0.5f * (a + b) * amp;
            side[i] += 0.5f * (a - b) * amp * wide;
            pk = std::fmax (pk, std::fabs (a) * amp);
        }
        v.age += (float) n;
        if (v.amp.stage == 0) v.active = 0;
    }
    g.lvl = pk;
}

// ============================================================================ JUNO (0.2.0)
// KOLLEKTIV's own homage to the six-voice polysynth of 1984, written here from its block diagram: per voice one DCO
// (its saw and its pulse, switched in or out; the pulse's width by hand or swept by the LFO), the square an octave
// below and white noise; a four-pole OTA low-pass (the IR3109's ladder: zero-delay feedback, the input clipped like an
// OTA's, self-oscillation at the top of RES) moved by the ADSR (its polarity: ENV below 12 o'clock inverts it), the LFO
// and the keyboard; the VCA on the ADSR or on the gate. After the six voices, the track's: the four-position high-pass
// (a bass boost, flat, two cuts) and the BBD chorus (I: 0.51 Hz, II: 0.86 Hz, I+II: a fast shallow 9.75 Hz), its two
// taps swept in opposite directions to the two sides. The voices run at twice the rate (IMPAKT's half-band to come back).
enum { JU_RANGE = 0, JU_SAW, JU_PULSE, JU_PW, JU_PWM, JU_SUB, JU_NOISE, JU_VIB,
       JU_CUT, JU_RES, JU_ENV, JU_FLFO, JU_KYBD, JU_HPF, JU_VCA, JU_CHORUS,
       JU_ATK, JU_DEC, JU_SUS, JU_REL, JU_LRATE, JU_LDEL, JU_DRIFT, JU_K };
enum { JU_VOICES = 6, JU_CHO = 1024, JU_CHO_MASK = JU_CHO - 1 };
struct JuVoice
{
    int active, key, held, stage;          // stage: 0 attack, 1 decay, 2 sustain, 3 release
    float note, vel, holdLeft, age;
    float env, gv;                          // the ADSR, the gate's own (VCA on GATE)
    float ph, sp;                           // the DCO's phase, the sub's (half the rate)
    float z[4];                             // the ladder's states
    float g, G, B, G2, G4;                  // its coefficients (retuned every other sample)
    float drC, drP;                         // this voice's own offsets (the voice chips differ): cutoff, pitch
    sk::HalfbandDown<16> os;
};
struct Juno
{
    JuVoice v[JU_VOICES];
    int rr = 0;
    float lfoPh = 0.0f, lfoDel = 1.0f, lfo = 0.0f;
    float cho[2][JU_CHO]; int cw = 0; float choPh = 0.0f, choLp[2] = { 0.0f, 0.0f }, choTri = 0.0f;
    float hp1 = 0.0f, hp2 = 0.0f, ls = 0.0f;
    Rand rng;
    float lvl = 0.0f, cutShown = 0.0f;
};

inline float juTime (float v, float lo, float ratio) { return lo * std::pow (ratio, v); }

void juStart (Juno& J, const float* k, int note, int key, float vel, float hold)
{
    // the voice that holds this key already, a free one (in turn: the chips' differences go round), the oldest
    int pick = -1;
    bool anyOn = false;
    for (int i = 0; i < JU_VOICES; ++i) if (J.v[i].active && J.v[i].stage < 3) anyOn = true;
    for (int i = 0; i < JU_VOICES; ++i) if (J.v[i].active && J.v[i].key == key) { pick = i; break; }
    if (pick < 0) for (int q = 0; q < JU_VOICES; ++q) { const int i = (J.rr + q) % JU_VOICES; if (! J.v[i].active) { pick = i; J.rr = (i + 1) % JU_VOICES; break; } }
    if (pick < 0)
    {
        // the oldest released voice, else the oldest
        float oldest = -1.0f;
        for (int i = 0; i < JU_VOICES; ++i) if (J.v[i].stage == 3 && J.v[i].age > oldest) { oldest = J.v[i].age; pick = i; }
        if (pick < 0) for (int i = 0; i < JU_VOICES; ++i) if (J.v[i].age > oldest) { oldest = J.v[i].age; pick = i; }
    }
    JuVoice& v = J.v[pick];
    if (! v.active)
    {
        v.env = 0.0f; v.gv = 0.0f; v.ph = J.rng.uni(); v.sp = v.ph * 0.5f;
        for (float& z : v.z) z = 0.0f;
        v.os.reset (sk::HB2);
    }
    // (the LFO's delay starts over when a note comes after all were let go)
    if (! anyOn) J.lfoDel = 0.0f;
    v.active = 1; v.key = key; v.note = (float) note; v.vel = vel; v.age = 0.0f; v.stage = 0;
    v.held = hold > 1000.0f; v.holdLeft = hold * SR;
    (void) k;
}

void juRelease (Juno& J, int key)
{
    for (auto& v : J.v) if (v.active && v.key == key && v.stage < 3) { v.held = 0; v.holdLeft = 0.0f; }
}

void juRender (Juno& J, const float* k, float* mid, float* side, int n)
{
    for (int i = 0; i < n; ++i) { mid[i] = 0.0f; side[i] = 0.0f; }
    const float sr2 = 2.0f * SR, isr2 = 1.0f / sr2;
    // the LFO: a triangle, 0.1 .. 30 Hz; its delay fades it in (0 .. 3 s)
    const float lRate = juTime (k[JU_LRATE], 0.1f, 300.0f);
    const float lDel = 3.0f * k[JU_LDEL] * k[JU_LDEL];
    const float range = k[JU_RANGE] < 1.0f / 3.0f ? -12.0f : k[JU_RANGE] < 2.0f / 3.0f ? 0.0f : 12.0f;
    const bool sawOn = k[JU_SAW] >= 0.5f, pulseOn = k[JU_PULSE] >= 0.5f;
    const bool pwmLfo = k[JU_PWM] >= 0.5f;
    const float sub = k[JU_SUB], noise = k[JU_NOISE];
    const float vib = k[JU_VIB] * k[JU_VIB] * 2.5f;
    const float envAmt = (k[JU_ENV] - 0.5f) * 2.0f * 8.0f;                 // octaves, signed (the polarity switch)
    const float fLfo = k[JU_FLFO] * k[JU_FLFO] * 4.0f, kybd = k[JU_KYBD];
    const float kRes = k[JU_RES] * 4.6f, comp = 1.0f + 0.3f * std::fmin (kRes, 4.0f);
    const float cut0 = k[JU_CUT] * 11.25f;                                   // octaves over 8 Hz (8 Hz .. 19 kHz)
    const bool vcaGate = k[JU_VCA] >= 0.5f;
    const float atk = 1.0f / (juTime (k[JU_ATK], 0.0015f, 2000.0f) * SR);
    const float decC = std::exp (-4.0f / (juTime (k[JU_DEC], 0.003f, 4000.0f) * SR));
    const float relC = std::exp (-4.0f / (juTime (k[JU_REL], 0.003f, 4000.0f) * SR));
    const float sus = k[JU_SUS];
    const float gC = 1.0f - std::exp (-1.0f / (0.002f * SR));
    const float drift = k[JU_DRIFT];
    float cutSum = 0.0f; int nAct = 0;
    float lfoBuf[CH];
    for (int i = 0; i < n; ++i)
    {
        J.lfoPh += lRate / SR; if (J.lfoPh >= 1.0f) J.lfoPh -= 1.0f;
        const float tri = 1.0f - 4.0f * std::fabs (J.lfoPh - 0.5f);
        if (J.lfoDel < 1.0f) J.lfoDel = lDel > 0.001f ? std::fmin (1.0f, J.lfoDel + 1.0f / (lDel * SR)) : 1.0f;
        lfoBuf[i] = tri * J.lfoDel;
    }
    J.lfo = lfoBuf[n - 1];
    for (auto& v : J.v)
    {
        if (! v.active) continue;
        ++nAct;
        const float pBase = v.note + range + drift * v.drP * 0.12f;
        for (int i = 0; i < n; ++i)
        {
            // the gate: a held key, or the step's length
            if (v.stage < 3 && ! v.held) { v.holdLeft -= 1.0f; if (v.holdLeft <= 0.0f) v.stage = 3; }
            // the ADSR
            if (v.stage == 0) { v.env += atk; if (v.env >= 1.0f) { v.env = 1.0f; v.stage = 1; } }
            else if (v.stage == 1 || v.stage == 2) { v.env = sus + (v.env - sus) * decC; }
            else v.env *= relC;
            v.gv += ((v.stage < 3 ? 1.0f : 0.0f) - v.gv) * gC;
            const float lf = lfoBuf[i];
            const float f = mtof (pBase + vib * lf);
            const float dt = std::fmin (f * isr2, 0.45f);
            const float pw = 0.5f - 0.45f * k[JU_PW] * (pwmLfo ? 0.5f + 0.5f * lf : 1.0f);
            const float oct = cut0 + envAmt * v.env + fLfo * lf + kybd * (v.note - 60.0f) * (1.0f / 12.0f) + drift * v.drC * 0.3f;
            const float fc = std::fmin (8.0f * std::exp2 (oct), 0.42f * sr2);
            cutSum += oct;
            const float gg = sk::tanpi (fc * isr2);
            v.G = gg / (1.0f + gg); v.B = 1.0f / (1.0f + gg); v.G2 = v.G * v.G; v.G4 = v.G2 * v.G2;
            float xs[2];
            for (int s = 0; s < 2; ++s)
            {
                v.ph += dt; if (v.ph >= 1.0f) v.ph -= 1.0f;
                v.sp += dt * 0.5f; if (v.sp >= 1.0f) v.sp -= 1.0f;
                float x = 0.0f;
                if (sawOn) x += 2.0f * v.ph - 1.0f - sk::polyblep (v.ph, dt);
                if (pulseOn)
                {
                    float t2 = v.ph - pw; if (t2 < 0.0f) t2 += 1.0f;
                    x += (v.ph < pw ? 1.0f : -1.0f) + sk::polyblep (v.ph, dt) - sk::polyblep (t2, dt);
                }
                if (sub > 0.001f)
                {
                    float t2 = v.sp - 0.5f; if (t2 < 0.0f) t2 += 1.0f;
                    x += sub * ((v.sp < 0.5f ? 1.0f : -1.0f) + sk::polyblep (v.sp, dt * 0.5f) - sk::polyblep (t2, dt * 0.5f));
                }
                // (the noise floor of the circuit: what a self-oscillating filter starts from, with no oscillator on)
                x += (noise > 0.001f ? noise : 0.0004f) * J.rng.bi();
                x *= 0.5f;
                // the ladder
                const float S = v.G2 * v.G * v.B * v.z[0] + v.G2 * v.B * v.z[1] + v.G * v.B * v.z[2] + v.B * v.z[3];
                const float y4 = (v.G4 * x + S) / (1.0f + kRes * v.G4);
                float u = sk::softclip (x - kRes * y4);
                for (int q = 0; q < 4; ++q) { const float vv = (u - v.z[q]) * v.G; const float y = vv + v.z[q]; v.z[q] = y + vv; u = y; }
                xs[s] = u * comp;
            }
            const float y = v.os.process (xs[0], xs[1]);
            const float amp = (vcaGate ? v.gv : v.env) * (0.55f + 0.45f * v.vel);
            mid[i] += y * amp * 0.6f;
        }
        v.age += (float) n;
        for (float& z : v.z) if (! (z == z) || std::fabs (z) > 1e4f) z = 0.0f;
        if (v.stage == 3 && v.env < 1e-4f && v.gv < 1e-4f) v.active = 0;
    }
    J.cutShown = nAct ? clampf (cutSum / (float) (nAct * n) / 11.25f, 0.0f, 1.0f) : J.cutShown * 0.95f;
    // the high-pass: 0 a bass boost, 1 flat, 2 and 3 two cuts
    const int hp = (int) clampf (k[JU_HPF] * 4.0f, 0.0f, 3.0f);
    if (hp == 0)
    {
        const float c = 1.0f - std::exp (-6.2831853f * 110.0f / SR);
        for (int i = 0; i < n; ++i) { J.ls += c * (mid[i] - J.ls); mid[i] += 0.7f * J.ls; }
    }
    else if (hp >= 2)
    {
        const float c = 1.0f - std::exp (-6.2831853f * (hp == 2 ? 230.0f : 700.0f) / SR);
        for (int i = 0; i < n; ++i)
        {
            J.hp1 += c * (mid[i] - J.hp1); const float a = mid[i] - J.hp1;
            J.hp2 += c * (a - J.hp2); mid[i] = a - J.hp2;
        }
    }
    // the chorus: two taps of one delay, their times swept by a triangle in opposite directions
    const int cm = (int) clampf (k[JU_CHORUS] * 4.0f, 0.0f, 3.0f);
    if (cm > 0)
    {
        const float rate = cm == 1 ? 0.513f : cm == 2 ? 0.863f : 9.75f;
        const float ctr = 0.0035f * SR, dep = (cm == 3 ? 0.0002f : 0.00185f) * SR;
        const float lpc = 1.0f - std::exp (-6.2831853f * 9000.0f / SR);
        for (int i = 0; i < n; ++i)
        {
            J.choPh += rate / SR; if (J.choPh >= 1.0f) J.choPh -= 1.0f;
            const float tri = 1.0f - 4.0f * std::fabs (J.choPh - 0.5f);
            const float x = mid[i];
            J.cho[0][J.cw] = x;
            float w[2];
            for (int c = 0; c < 2; ++c)
            {
                const float d = ctr + (c ? -dep : dep) * tri;
                const int di = (int) d; const float fr = d - (float) di;
                const float a = J.cho[0][(J.cw - di) & JU_CHO_MASK], b = J.cho[0][(J.cw - di - 1) & JU_CHO_MASK];
                J.choLp[c] += lpc * (a + fr * (b - a) - J.choLp[c]);
                w[c] = J.choLp[c];
            }
            J.cw = (J.cw + 1) & JU_CHO_MASK;
            mid[i] = 0.8f * (x + 0.5f * (w[0] + w[1]));
            side[i] = 0.8f * 0.5f * (w[0] - w[1]);
            J.choTri = tri;
        }
    }
    float pk = 0.0f; for (int i = 0; i < n; ++i) pk = std::fmax (pk, std::fabs (mid[i]));
    J.lvl = pk;
}

// ============================================================================ the tracks
struct KTrack
{
    int machine = KM_EPROM;
    float kp[KP];                   // TAURUS (0..7), MUTANT, REPLIK8: their knobs
    float st[S_COUNT];
    // IMPAKT voices: their DC blocker, their choke fade
    float dcx[2], dcy[2], choke[2]; int choking[2], tail[2];
    // (0.2.0) SY·RAW's and the HEX kit's voice filter (IMPAKT's track filter: the MS-20 model, its envelope)
    sk::Ms20Filter vf[2]; float vfenv[2], vfLast[2]; int vfOn[2];
    Juno ju;
    V909 v9;                        // (0.10.0)
    V808 v8; SDS8 sd;               // (0.12.0)
    Glass gl;                       // (0.15.0)
    // TAURUS: its gate, held by a key, or for a time
    int tGate, tHeld, tNote; float tHoldLeft;
    Mutant mu;
    Replik rk;
    Gran gr;
    // the strip
    sk::Ms20Filter flt; float fcS = -1.0f, resS = 0.0f; int ftOn = 0;
    float volS = -1.0f, panS = 0.5f, drvS = 0.0f;
    float lvl = 0.0f;               // the meter (peak, decaying)
    int   hits = 0;                 // a count of the notes it played (the screen's flashes)
    float duckG = 1.0f;
    float mid[CH], side[CH];
    // (0.7.0) the FX chain (kv_fx.cpp), its settings; the note it plays (WARP's oscillator, BITS' clock); a track
    // heard only through another's WARP fades out (eatG)
    TrackFx* fx = nullptr; float fxp[FX_N]; float lastMidi = 48.0f, eatG = 1.0f;
    float lastVel = 0.8f, gateLeft = 0.0f;           // (0.9.0) the last note's velocity, its gate (samples left)
    // (0.7.0) SPREAD (MIFM1's): its highs' filters, its delay and two all-passes, the knob glided, running
    float spH1[2], spH2[2]; float spLine[832], spAp1[200], spAp2[264]; int spAt[3]; float spS = 0.0f; int spRun = 0;
};
KTrack T[NT];
float dryMid[NT][CH];                // (0.7.0) the machines as they sounded before their strips: WARP's modulators
double songPos16 = 0.0;              // (0.7.0) where the song is, in 16ths (the worklet's clock, each chunk)

// ============================================================================ (0.9.0) MOD
// Every setting a route can land on has a base (what the page, a p-lock set) and, while routed, a value modulated
// from it each chunk; a route that goes away leaves its setting back at its base
float ipB[NT][sk::NUM_PARAMS], kpB[NT][KP], stB[NT][S_COUNT], fxB[NT][FX_N], gB[G_COUNT];
struct TrackMod
{
    ModState st[MOD_N]; int ty[MOD_N];
    float mdB[MOD_N][MOD_KEYS], mdL[MOD_N][MOD_KEYS];       // the modulators' own settings (8), AMT (9): base, live
    ModRoute r[MOD_N][MOD_ROUTES];
    float val[MOD_N]; int uni[MOD_N];
    int list[MOD_N * MOD_ROUTES], count = 0;                // the settings routed last chunk
};
TrackMod TM[NT];
float masterPrev[CH];                // the master as it sounded the last chunk (FOLLOW's MASTER)
double modPos16 = 0.0; int modWasPlaying = 0;
inline bool liveOfOk (int sp, int k) { return sp >= MS_IP && sp <= MS_MD && k >= 0; }
inline float* liveOf (int t, int code)
{
    const int sp = code >> 10, k = code & 1023;
    switch (sp)
    {
        case MS_IP: return k < sk::NUM_PARAMS ? &E.tr[t].p[k] : nullptr;
        case MS_KP: return k < KP ? &T[t].kp[k] : nullptr;
        case MS_ST: return k < S_COUNT ? &T[t].st[k] : nullptr;
        case MS_FX: return k < FX_N ? &T[t].fxp[k] : nullptr;
        case MS_G:  return k < G_COUNT ? &G[k] : nullptr;
        case MS_MD: return (k >> 4) < MOD_N && (k & 15) < MOD_KEYS ? &TM[t].mdL[k >> 4][k & 15] : nullptr;
        default: return nullptr;
    }
}
inline float baseOf (int t, int code)
{
    const int sp = code >> 10, k = code & 1023;
    switch (sp)
    {
        case MS_IP: return ipB[t][k];
        case MS_KP: return kpB[t][k];
        case MS_ST: return stB[t][k];
        case MS_FX: return fxB[t][k];
        case MS_G:  return gB[k];
        case MS_MD: return TM[t].mdB[k >> 4][k & 15];
        default: return 0.0f;
    }
}
// what a route may move: not a track's MUTE, nor the tempo and the swing
inline bool modable (int code) { const int sp = code >> 10, k = code & 1023; return liveOfOk (sp, k) && ! (sp == MS_ST && k == S_MUTE) && ! (sp == MS_G && k <= G_SWING); }
inline bool routed (int t, int code) { for (int i = 0; i < TM[t].count; ++i) if (TM[t].list[i] == code) return true; return false; }
// a setting set from outside: its base, and its value too unless a route moves it (then the next chunk does)
inline void setBase (int t, int code, float v)
{
    const int sp = code >> 10, k = code & 1023;
    switch (sp)
    {
        case MS_IP: ipB[t][k] = v; break;
        case MS_KP: kpB[t][k] = v; break;
        case MS_ST: stB[t][k] = v; break;
        case MS_FX: fxB[t][k] = v; break;
        case MS_G:  gB[k] = v; break;
        case MS_MD: TM[t].mdB[k >> 4][k & 15] = v; break;
        default: return;
    }
    bool any = false;
    if (sp == MS_G) { for (int q = 0; q < NT && ! any; ++q) any = routed (q, code); }
    else any = routed (t, code);
    if (! any) { float* p = liveOf (t, code); if (p) *p = v; }
}
// each chunk: the modulators' values (from the song's place, the notes, the last chunk's sound), then every setting
// a route lands on at its base plus what the routes give it (a route's depth from -1 to 1: the whole of the setting's
// range; BI takes the modulator from -1 to 1, UNI from 0 to 1)
void modChunk (int n)
{
    const float spb = 60.0f / std::fmax (G[G_BPM], 20.0f) * SR * 0.25f;
    if (playing) modPos16 = songPos16; else modPos16 += (double) n / (double) spb;    // (stopped: on at the tempo)
    int hits[NT], gate[NT]; float vel[NT];
    for (int t = 0; t < NT; ++t)
    {
        KTrack& k = T[t];
        if (k.gateLeft > 0.0f) k.gateLeft -= (float) n;
        hits[t] = k.hits; vel[t] = k.lastVel; gate[t] = k.gateLeft > 0.0f;
    }
    ModCtx c;
    c.pos16 = modPos16; c.spb = spb; c.sr = SR; c.n = n; c.hits = hits; c.vel = vel; c.gate = gate;
    for (int t = 0; t < NT; ++t) c.audio[t] = dryMid[t];
    c.audio[8] = masterPrev;
    for (int t = 0; t < NT; ++t)
    {
        TrackMod& M = TM[t];
        // which modulators matter: one with a route (or one another's route reads)
        int codes[MOD_N * MOD_ROUTES]; float sums[MOD_N * MOD_ROUTES]; int cnt = 0;
        c.t = t;
        for (int m = 0; m < MOD_N; ++m)
        {
            bool used = false;
            for (int r = 0; r < MOD_ROUTES; ++r) if (M.r[m][r].dest && std::fabs (M.r[m][r].depth) > 1e-4f) used = true;
            if (! used && M.ty[m] != MT_FOLLOW && M.ty[m] != MT_ENV) { M.val[m] = 0.0f; continue; }
            M.val[m] = modTick (M.st[m], M.ty[m], M.mdL[m], c, M.uni[m]);
            if (! used) continue;
            const float v = M.val[m], amt = M.mdL[m][MK_AMT];
            for (int r = 0; r < MOD_ROUTES; ++r)
            {
                const ModRoute& R = M.r[m][r];
                if (! R.dest || std::fabs (R.depth) <= 1e-4f || ! modable (R.dest)) continue;
                const float x = R.uni ? (M.uni[m] ? v : 0.5f * (v + 1.0f)) : (M.uni[m] ? 2.0f * v - 1.0f : v);
                const float add = x * R.depth * amt;
                int j = 0; while (j < cnt && codes[j] != R.dest) ++j;
                if (j == cnt) { codes[cnt] = R.dest; sums[cnt] = 0.0f; ++cnt; }
                sums[j] += add;
            }
        }
        // the settings no longer routed: back to their bases
        for (int i = 0; i < M.count; ++i)
        {
            const int code = M.list[i];
            bool still = false; for (int j = 0; j < cnt; ++j) if (codes[j] == code) still = true;
            if (! still) { float* p = liveOf (t, code); if (p) *p = baseOf (t, code); }
        }
        for (int j = 0; j < cnt; ++j) { float* p = liveOf (t, codes[j]); if (p) *p = clampf (baseOf (t, codes[j]) + sums[j], 0.0f, 1.0f); M.list[j] = codes[j]; }
        M.count = cnt;
    }
}
void modDefaults (TrackMod& M)
{
    for (int m = 0; m < MOD_N; ++m)
    {
        M.st[m] = ModState(); M.ty[m] = m < 2 ? MT_WAVE : MT_FOLLOW; M.val[m] = 0.0f; M.uni[m] = 0;
        for (int k = 0; k < MOD_KEYS; ++k) M.mdB[m][k] = 0.0f;
        float* d = M.mdB[m];
        if (m < 2) { d[0] = (m == 0 ? 7.5f : 9.5f) / 13.0f; d[1] = 0.5f / 64.0f; d[5] = 0.5f / 3.0f; }        // WAVE: SINE, 1 BAR / 4 BARS
        else { d[0] = 0.05f; d[1] = 0.35f; d[2] = 0.5f; d[4] = 0.3f; d[5] = 0.45f; }                         // FOLLOW: SELF
        d[MK_TYPE] = ((float) M.ty[m] + 0.5f) / 4.0f; d[MK_AMT] = 1.0f;
        for (int k = 0; k < MOD_KEYS; ++k) M.mdL[m][k] = M.mdB[m][k];
        for (int r = 0; r < MOD_ROUTES; ++r) M.r[m][r] = ModRoute();
    }
    M.count = 0;
}
float busL[CH], busR[CH], dlyIn[CH * 2], revInL[CH], revInR[CH];
float outL[4096], outR[4096];

// the side buffers IMPAKT's track posts write (HALO's WIDE, CHOIR's SPACE)
float hwSide[CH], cvSide[CH];

inline int impMachine (int km)
{
    switch (km)
    {
        case KM_EPROM: return sk::M_EPROM;
        case KM_HALO:  return sk::M_HALO;
        case KM_SYRAW: return sk::M_SY_RAW;
        case KM_HEXBD: return sk::M_HEXBD;
        case KM_HEXSD: return sk::M_HEXSD;
        case KM_HEXTM: return sk::M_HEXTM;
        case KM_WEST:  return sk::M_WEST;
        default:       return sk::M_CHOIR;
    }
}
inline bool isImp (int km) { return km == KM_EPROM || km == KM_HALO || km == KM_CHOIR || km == KM_SYRAW || km == KM_HEXBD || km == KM_HEXSD || km == KM_HEXTM || km == KM_WEST; }
inline bool isHex (int m) { return m == sk::M_HEXBD || m == sk::M_HEXSD || m == sk::M_HEXTM; }
// the MIDI note an IMPAKT machine plays at its own pitch (TUNE at 12 o'clock): EPROM and SY·RAW at C2, HALO at C3,
// CHOIR at C4; the HEX drums at "60": the page sends them their scale's degrees over 60, the root left out (a kick in
// A minor is not tuned up a sixth), and the voice pulls itself into the scale from its own pitch
inline float impBase (int m) { return (m == sk::M_EPROM || m == sk::M_SY_RAW) ? 36.0f : (m == sk::M_HALO || m == sk::M_WEST) ? 48.0f : 60.0f; }

// a fresh IMPAKT track's settings (IMPAKT sk_engine.cpp defaultTrack, the parts these machines and their screens read)
void impDefaults (sk::Track& t, int m)
{
    using namespace sk;
    for (int p = 0; p < NUM_PARAMS; ++p) t.p[p] = 0.5f;
    t.p[P_MACH] = machineVal (m);
    t.p[P_DEC] = 0.4f; t.p[P_VOL] = 0.8f; t.p[P_PAN] = 0.5f; t.p[P_DLY] = 0.0f; t.p[P_REV] = 0.0f;
    t.p[P_NOTE] = 0.5f; t.p[P_VEL] = 100.0f / 127.0f; t.p[P_GATE] = 0.0f; t.p[P_ATK] = 0.0f;
    t.p[P_HSWL] = 0.55f; t.p[P_HGLD] = 0.0f; t.p[P_HMOD] = 0.5f / (float) HALO_MODES; t.p[P_HINV] = 0.0f;
    t.p[P_HDRF] = 0.3f; t.p[P_HAIR] = 0.15f; t.p[P_HWID] = 0.5f;
    t.p[P_HARM] = 1.5f / (float) NUM_HARM;                      // (PURE: what the page starts a new track on)
    t.p[P_HUNI] = 0.0f; t.p[P_HSUB] = 0.0f; t.p[P_HCUT] = 1.0f; t.p[P_HOPN] = 0.0f; t.p[P_HVIB] = 0.0f; t.p[P_HWRM] = 0.0f;
    t.p[P_CSWL] = 0.45f; t.p[P_CFRM] = 0.5f; t.p[P_CEFF] = 0.45f; t.p[P_CVRT] = 0.4f; t.p[P_CPRT] = 0.5f / (float) CHOIR_PARTN;
    t.p[P_CSCP] = 0.35f; t.p[P_CDRF] = 0.4f;
    t.p[P_CSPC] = 0.35f; t.p[P_CSIZ] = 0.6f; t.p[P_CDCY] = 0.6f; t.p[P_CDMP] = 0.35f; t.p[P_CMOD] = 0.4f;
    t.p[P_CSHM] = 0.5f / (float) CHOIR_SHIMS; t.p[P_CPRE] = 0.15f;
    t.p[P_GDTN] = 0.0f; t.p[P_GVAR] = 0.0f; t.p[P_GSHN] = 0.0f; t.p[P_GDRP] = 0.0f;
    for (int q = P_S1; q <= P_S35; ++q) t.p[q] = 0.0f;
    for (int q = P_S36; q <= P_S70; ++q) t.p[q] = 0.0f;
    t.p[P_ECRV] = 1.0f;
    t.p[P_FTYP] = 0.0f; t.p[P_FREQ] = 1.0f; t.p[P_RES] = 0.1f; t.p[P_FENV] = 0.5f; t.p[P_FDEC] = 0.3f;
    t.mute = 0;
}

void stripDefaults (KTrack& k)
{
    k.st[S_CUT] = 1.0f; k.st[S_RES] = 0.1f; k.st[S_FTYP] = 0.0f; k.st[S_DRV] = 0.0f; k.st[S_VOL] = 0.8f; k.st[S_PAN] = 0.5f;
    k.st[S_DLY] = 0.0f; k.st[S_REV] = 0.0f; k.st[S_DUCK] = 0.0f; k.st[S_MUTE] = 0.0f; k.st[S_QUANT] = 1.0f;
    k.st[S_SPREAD] = 0.0f;
}
// the FX a new track has: all off, at their middles (kv_fx.h)
void fxDefaults (float* p)
{
    for (int i = 0; i < FX_N; ++i) p[i] = 0.0f;
    p[FW_TIMB] = 0.5f; p[FW_DRVA] = 0.5f; p[FW_DRVB] = 0.5f; p[FW_PITCH] = 0.5f; p[FW_MIX] = 1.0f;
    p[FB_BAND] = 0.5f; p[FB_MIX] = 1.0f;
    p[FG_SIZE] = 2.5f / 6.0f; p[FG_BEND] = 0.5f; p[FG_MIX] = 1.0f;
    p[FD_DRIVE] = 0.4f; p[FD_BIAS] = 0.5f; p[FD_TONE] = 0.5f; p[FD_LOWS] = 0.4f; p[FD_MIX] = 1.0f; p[FD_LEVEL] = 0.5f;
}

// ---- (0.7.0) SPREAD (MIFM1 0.16.19, the mixer's): a side made from the track itself, added to the left and taken from
// the right (complementary combs: Lauridsen's pseudo-stereo, 1954; the side diffused through all-pass filters, as
// Orban's and Polyverse's Wider do). The track's highs (above 150 Hz: two Butterworth high-passes, Linkwitz-Riley's
// 24 dB/oct), delayed 8 to 19 ms, then through two of Schroeder's all-passes (a short, dense run of echoes, its combs
// irregular, never a flanger's teeth), each track its own lengths (two tracks spread never comb alike). Left plus
// right is the track as it was, its lows the same on both sides: summed to mono (a club's bass, a phone), nothing
// cancels, nothing combs. The side at the middle's gain on the quieter side (hard to one side, a point stays a point)
const int SP_LEN[NT] = { 353, 419, 487, 557, 613, 683, 751, 827 };
const int SP_AP[NT][2] = { { 113, 181 }, { 127, 199 }, { 139, 211 }, { 151, 223 }, { 163, 233 }, { 173, 241 }, { 191, 257 }, { 197, 263 } };
void spreadSide (KTrack& k, int t, const float* x, float* y, int n, float g0, float g1)
{
    const int len = SP_LEN[t], m1 = SP_AP[t][0], m2 = SP_AP[t][1];
    float pk = 0.0f;
    for (int i = 0; i < n; ++i) pk = std::fmax (pk, std::fabs (x[i]));
    if (! k.spRun)
    {
        if (pk < 1e-6f) { for (int i = 0; i < n; ++i) y[i] = 0.0f; return; }
        std::memset (k.spLine, 0, sizeof (k.spLine)); std::memset (k.spAp1, 0, sizeof (k.spAp1)); std::memset (k.spAp2, 0, sizeof (k.spAp2));
        k.spH1[0] = k.spH1[1] = k.spH2[0] = k.spH2[1] = 0.0f; k.spAt[0] = k.spAt[1] = k.spAt[2] = 0; k.spRun = 1;
    }
    const float gg = sk::tanpi (150.0f / SR), kk = 1.41421356f, a1 = 1.0f / (1.0f + gg * (gg + kk)), a2 = gg * a1, a3 = gg * a2;
    auto hp = [&] (float* z, float v) { const float v3 = v - z[1], b1 = a1 * z[0] + a2 * v3, l2 = z[1] + a2 * z[0] + a3 * v3; z[0] = 2.0f * b1 - z[0]; z[1] = 2.0f * l2 - z[1]; return v - kk * b1 - l2; };
    int at = k.spAt[0], i1 = k.spAt[1], i2 = k.spAt[2];
    const float G = 0.6f;
    float mx = 0.0f;
    for (int i = 0; i < n; ++i)
    {
        const float hi = hp (k.spH2, hp (k.spH1, x[i]));
        float d = k.spLine[at]; k.spLine[at] = hi; if (++at == len) at = 0;
        float w = d + G * k.spAp1[i1]; d = k.spAp1[i1] - G * w; k.spAp1[i1] = w; if (++i1 == m1) i1 = 0;
        w = d + G * k.spAp2[i2]; d = k.spAp2[i2] - G * w; k.spAp2[i2] = w; if (++i2 == m2) i2 = 0;
        y[i] = d * (g0 + (g1 - g0) * (float) (i + 1) / (float) n);
        mx = std::fmax (mx, std::fabs (w));
    }
    k.spAt[0] = at; k.spAt[1] = i1; k.spAt[2] = i2;
    for (int j = 0; j < 2; ++j) { if (std::fabs (k.spH1[j]) < 1e-20f) k.spH1[j] = 0.0f; if (std::fabs (k.spH2[j]) < 1e-20f) k.spH2[j] = 0.0f; }
    if (pk < 1e-6f && mx < 1e-7f) k.spRun = 0;          // (its echoes gone: at rest until the next sound)
}

void westDefaults (int t);            // (0.11.0, below)
void setMachine (int t, int km)
{
    KTrack& k = T[t];
    if (km < 0 || km >= KM_COUNT) return;
    // what was playing stops (a quick fade for IMPAKT's voices)
    sk::Track& tk = E.tr[t];
    for (int j = 0; j < 2; ++j) if (tk.voice[j].active) k.choking[j] = 1;
    if (k.machine == KM_TAURUS) { taurus_gate (t, 0); taurus_silence (t); k.tGate = 0; }
    for (auto& v : k.mu.v) v.active = 0;
    for (auto& v : k.rk.v) v.active = 0;
    for (auto& v : k.ju.v) v.active = 0;
    for (auto& v : k.gr.v) v.active = 0;
    if (km == KM_V909 && k.machine != KM_V909) v9Init (k.v9);
    if (km == KM_V808 && k.machine != KM_V808) v8Init (k.v8);
    if (km == KM_SDS8 && k.machine != KM_SDS8) sdInit (k.sd);
    if (km == KM_GLASS && k.machine != KM_GLASS) glInit (k.gl);
    if (km == KM_WEST && k.machine != KM_WEST) { westDefaults (t); E.tr[t].wsNext = 0; E.tr[t].wsShake = 0.0f; }
    // (0.3.0) another machine: its own settings start from nothing (the page sends them all), not the last one's
    if (km != k.machine) std::memset (k.kp, 0, sizeof (k.kp));
    k.machine = km;
    if (isImp (km)) tk.p[sk::P_MACH] = sk::machineVal (impMachine (km));
    if (km == KM_TAURUS) { taurus_reset (t); float d[8]; taurus_defaults (d); for (int i = 0; i < 8; ++i) k.kp[i] = d[i]; }
    for (int i = 0; i < KP; ++i) kpB[t][i] = k.kp[i];
    ipB[t][sk::P_MACH] = tk.p[sk::P_MACH];
}

// ---- SY·RAW's and the HEX kit's filter: IMPAKT's track filter (the MS-20 model) and its envelope (FENV, from the
// note, FDEC), retuned every four samples along the chunk; wide open (LP at its top, HP at its bottom) out of the way
void voiceFilter (KTrack& k, int j, const float* P, float* x, int n)
{
    using namespace sk;
    int ft = idxOf (P[P_FTYP], NUM_FTYPES_K);
    if (ft > 2) ft = 0;                                   // (IMPAKT's COMB: the low-pass here)
    const float fenvAmt = (P[P_FENV] - 0.5f) * 2.0f;
    const float fcoef = decayCoef (0.005f * powf_ (400.0f, P[P_FDEC]), SR);
    const float fn1 = clampf (P[P_FREQ] + fenvAmt * k.vfenv[j], 0.0f, 1.0f);
    const float fn0 = k.vfLast[j] < 0.0f ? fn1 : k.vfLast[j];
    k.vfenv[j] *= powf_ (fcoef, (float) n);
    k.vfLast[j] = fn1;
    const float rs = P[P_RES];
    const bool open = (ft == 0 && fn0 >= 0.999f && fn1 >= 0.999f) || (ft == 2 && fn0 <= 0.001f && fn1 <= 0.001f);
    if (open) { k.vfOn[j] = 0; return; }
    if (! k.vfOn[j]) { k.vf[j].reset(); k.vfOn[j] = 1; }
    const int mode = ft == 0 ? MS_LP : ft == 1 ? MS_BP : MS_HP;
    const float rs2 = rs * rs, rs8 = rs2 * rs2 * rs2 * rs2;
    const float K = 2.0f - 1.0f / (0.5f + 24.0f * rs2) + 0.141f * rs8;
    float bypass = 0.0f;
    for (int i = 0; i < n; ++i)
    {
        if ((i & 3) == 0)
        {
            const float u = (float) (i + 4) / (float) n;
            const float fn = fn0 + (fn1 - fn0) * (u > 1.0f ? 1.0f : u);
            k.vf[j].set (20.0f * exp2f_ (fn * 9.9658f), K, SR);
            if (ft == 0)      { const float o = clampf ((fn - 0.94f) * (1.0f / 0.06f), 0.0f, 1.0f); bypass = o * o * (3.0f - 2.0f * o); }
            else if (ft == 2) { const float o = clampf (1.0f - fn * (1.0f / 0.05f), 0.0f, 1.0f); bypass = o * o * (3.0f - 2.0f * o); }
            else bypass = 0.0f;
        }
        const float d = x[i], y = k.vf[j].tick (d, mode);
        x[i] = y + (d - y) * bypass;
    }
}

// ---- (0.11.0) WEST on macros. IMPAKT's WEST (EaseLFO's whole panel, its pulser, its sequencer, BYOD's spring:
// sixty-odd settings) played from eight macros, each moving several of them, and a VOICE page of the few that are
// choices rather than amounts. The rest at IMPAKT's own defaults (its MACH table: d, sd)
const float WS_SD[70] = { 0, 0.25f, 0, 0.15f, 0.65f, 0.3f, 0.25f,  2.5f / 3, 0.5f / 3, 0.25f, 0.5f, 0.6f, 0, 0,  16.5f / 17, 0.5f, 0.6f, 0, 1, 0, 0,
    0.5f, 0.5f, 0.5f, 0.5f, 0.5f, 0.9f, 0.125f,  0.125f, 0, 0, 0, 0.125f, 0.15f, 0.45f,
    0.5f / 3, 0.25f, 0.0625f, 0.5f, 1.5f / 8, 1.5f / 8, 0.0625f, 0.5f,  2.5f / 3, 1.5f / 6, 1.5f / 3, 1, 1.5f / 3, 0.125f, 0.5f / 32,
    0, 1.5f / 8, 1, 0.5f / 3, 0.5f / 3, 0, 1.5f / 8, 1, 0.70710678f,  0.0625f, 0.5f, 0.5f, 0.5f, 0.5f, 0.5f, 0, 0, 0, 0, 0 };
inline float& wsq (float* p, int q) { return p[sk::sideParam (q)]; }
void westDefaults (int t)
{
    float* p = E.tr[t].p;
    p[sk::P_TUNE] = 0.5f; p[sk::P_DEC] = 0.4f;
    p[sk::P_A] = 0.15f; p[sk::P_B] = 0.5f; p[sk::P_C] = 0.2f; p[sk::P_D] = 5.5f / 16.0f; p[sk::P_E] = 0.5f / 11.0f; p[sk::P_F] = 1.5f / 7.0f;
    for (int q = 0; q < 67; ++q) wsq (p, q) = WS_SD[q];
    p[sk::P_ECRV] = 1.0f;
    for (int i = 0; i < sk::NUM_PARAMS; ++i) ipB[t][i] = p[i];
}
// RATIO's walk from the harmonic to the metallic (WEST's 16 ratios, as indexes)
const int WS_RAT_WALK[16] = { 3, 7, 1, 10, 12, 6, 2, 4, 11, 14, 5, 8, 9, 13, 15, 0 };
// the five stages of STAGES: a contour, in semitones (WEST's sequence goes to the pitch, +-12)
const float WS_CONTOUR[5] = { 0.0f, 7.0f, 3.0f, 10.0f, 5.0f };
void westMacros (int t)
{
    const float* m = T[t].kp;
    float* p = E.tr[t].p;
    auto st = [] (int i, int n) { return ((float) i + 0.5f) / (float) n; };
    const float fold = m[0], ring = m[1], ratio = m[2], body = m[3], bounce = m[4], stages = m[5], chaos = m[6], space = m[7];
    // FOLD: the folder's drive, the blend to the other wave as it goes far, the warmth leaving, the velocity's say
    p[sk::P_A] = 0.03f + 0.9f * fold;
    wsq (p, 0) = fold > 0.6f ? (fold - 0.6f) * 1.4f : 0.0f;
    wsq (p, 6) = 0.45f * (1.0f - fold);
    wsq (p, 5) = 0.25f + 0.45f * fold;
    // RING: the index, the mod osc on the timbre, the envelope on the index
    p[sk::P_C] = ring * sk::sqrtf_ (ring) * 0.95f;
    wsq (p, 12) = 0.45f * ring;
    wsq (p, 11) = 0.5f + 0.4f * ring;
    // RATIO: harmonic ratios first, then the bars' and bells', the mod osc a little off as it goes
    p[sk::P_D] = st (WS_RAT_WALK[sk::idxOf (ratio, 16)], 16);
    wsq (p, 10) = 0.5f + 0.08f * ratio * ratio;
    // BODY: a pluck to a bloom: the decay, the attack and the sustain coming in, gate 1 ringing (RESO) past halfway
    p[sk::P_DEC] = 0.12f + 0.78f * body;
    wsq (p, 30) = body > 0.6f ? (body - 0.6f) * 1.2f : 0.0f;
    wsq (p, 31) = 0.4f * body * body;
    wsq (p, 28) = body > 0.5f ? st (1, 4) : st (0, 4);
    wsq (p, 29) = body > 0.5f ? 0.15f + 0.6f * (body - 0.5f) : 0.0f;
    // BOUNCE: the pulser: off, then faster and longer bursts that bounce closer and fade (a ball let fall)
    if (bounce < 0.04f) { p[sk::P_E] = st (0, 11); }
    else
    {
        p[sk::P_E] = st (sk::mini (10, 3 + (int) (bounce * 5.0f)), 11);
        wsq (p, 14) = st (sk::mini (15, 1 + (int) (bounce * 11.0f)), 17);
        wsq (p, 15) = 0.5f + 0.45f * bounce;
        wsq (p, 16) = 0.55f + 0.35f * bounce;
        wsq (p, 18) = 1.0f - 0.35f * sk::maxf (0.0f, bounce - 0.7f) / 0.3f;
    }
    // STAGES: the five stages on the pitch, a contour that grows from nothing to an octave's span
    wsq (p, 27) = st (0, 4); wsq (p, 26) = 0.9f;
    for (int i = 0; i < 5; ++i) wsq (p, 21 + i) = 0.5f + (WS_CONTOUR[i] * stages * (i == 0 ? 0.0f : 1.0f)) / 24.0f;
    wsq (p, 48) = st (0, 4);
    // CHAOS: random timbres, a loose pulser, the pitch wandering, the mod osc set free, the spring's delays wandering
    wsq (p, 20) = 0.6f * chaos; wsq (p, 19) = 0.4f * chaos; wsq (p, 3) = 0.12f + 0.45f * chaos;
    wsq (p, 9) = chaos > 0.75f ? st (1, 2) : st (0, 2);
    wsq (p, 65) = chaos;
    // SPACE: the spring: its share, its size and decay, darker as it grows, knocked by the hits past halfway
    wsq (p, 33) = 0.65f * space; wsq (p, 61) = 0.3f + 0.6f * space; wsq (p, 34) = 0.3f + 0.6f * space;
    wsq (p, 64) = 0.6f - 0.3f * space; wsq (p, 66) = sk::maxf (0.0f, space - 0.4f) * 0.8f;
    // VOICE: TUNE, SYMMETRY, the other wave, the folder, the mod wave, GLIDE, LAYER (gate 2's mod osc), DRONE (gate 1 open)
    p[sk::P_TUNE] = m[8]; p[sk::P_B] = m[9];
    wsq (p, 35) = st (sk::idxOf (m[10], 3), 3); wsq (p, 1) = st (sk::idxOf (m[11], 2), 2); wsq (p, 7) = st (sk::idxOf (m[12], 3), 3);
    wsq (p, 2) = m[13];
    wsq (p, 13) = m[14]; wsq (p, 54) = st (0, 3); wsq (p, 53) = st (0, 3);
    wsq (p, 50) = 0.6f * m[15];
}

// ---- IMPAKT's machines: a note (IMPAKT's startVoice, without its locks, modulators and draws)
void impNoteOn (int t, int midi, float vel, float holdSec, int pad)
{
    using namespace sk;
    KTrack& k = T[t];
    Track& tk = E.tr[t];
    const int m = impMachine (k.machine);
    tk.p[P_MACH] = machineVal (m);
    const float* P = tk.p;
    const float base = impBase (m);
    const float note = (float) midi - base;
    Voice& old = tk.voice[tk.cur];
    const bool reuse = (m == M_HALO || m == M_CHOIR || m == M_WEST) && old.active && old.machine == m && ! k.choking[tk.cur];
    if (! reuse)
    {
        if (old.active) k.choking[tk.cur] = 1;
        tk.cur ^= 1;
    }
    Voice& v = tk.voice[tk.cur];
    const int vi = tk.cur;
    v.ti = t;
    // the hold (IMPAKT's holdSetup): DEC at its top holds EPROM while its gate is open; a key held holds them all
    const bool hold = (m == M_EPROM || m == M_SY_RAW) && P[P_DEC] >= DEC_HOLD;
    const bool padHeld = pad && (hold || m == M_HALO || m == M_CHOIR || m == M_WEST);
    v.hrel = hold ? decayCoef (HOLD_REL, SR) : 0.0f;
    if (padHeld) holdSec = HOLD_OPEN;
    v.quant = k.st[S_QUANT] >= 0.5f;
    if (reuse)
    {
        v.vel = vel; v.note = note; v.holdSec = holdSec; v.level = 1.0f; v.ns = 0;
    }
    else
    {
        v.active = 1; v.machine = m; v.vel = vel; v.note = note; v.holdSec = holdSec; v.ns = 0; v.level = 1.0f;
        v.aenv = 0.0f; v.astage = 0; v.aHoldLeft = holdSec * SR; v.ecrv = P[P_ECRV];
        v.hs.fresh = 1; v.cs.fresh = 1;
        for (int i = 0; i < 8; ++i) v.ph[i] = 0.0f;
        v.penv = v.menv = v.cenv = v.ienv = 1.0f; v.acI1 = v.acI2 = 0.0f;
        k.dcx[vi] = k.dcy[vi] = 0.0f; k.choke[vi] = 1.0f; k.choking[vi] = 0; k.tail[vi] = 0;
        k.vf[vi].reset(); k.vfOn[vi] = 0; k.vfLast[vi] = -1.0f;
    }
    k.vfenv[vi] = 1.0f;
    v.hold = padHeld ? 1 : 0; v.gateShut = 0;            // (0.11.0: WEST's sustain holds while the key does)
    switch (m)
    {
        case M_EPROM: E.epromTrigger (v, P); v.aHoldLeft = holdSec * SR; break;
        case M_HALO:  E.haloTrigger (v, P); break;
        case M_CHOIR: E.choirTrigger (v, P); break;
        case M_SY_RAW: for (int q = 3; q < 7; ++q) v.ph[q] = v.rng.uni(); break;        // (IMPAKT's trigger)
        case M_HEXBD: case M_HEXSD: case M_HEXTM: E.hexTrigger (v, P); v.aHoldLeft = 0.0f; break;   // (one-shots)
        case M_WEST: v.padHeld = v.sus = 0; E.padHit = pad ? 1 : 0; E.westTrigger (v, P); E.padHit = 0; break;
        default: break;
    }
    k.hits++;
}

void impNoteOff (int t, int midi)
{
    using namespace sk;
    KTrack& k = T[t];
    Track& tk = E.tr[t];
    const int m = impMachine (k.machine);
    const float note = (float) midi - impBase (m);
    for (int j = 0; j < 2; ++j)
    {
        Voice& v = tk.voice[j];
        if (! v.active || v.holdSec < HOLD_OPEN - 1.0f || std::fabs (v.note - note) > 0.5f) continue;
        if (v.machine == M_HALO) { if (v.hs.held) v.hs.holdLeft = 0.5f; v.holdSec = 0.0f; continue; }
        if (v.machine == M_CHOIR) { if (v.cs.held) v.cs.holdLeft = 0.5f; v.holdSec = 0.0f; continue; }
        if (v.machine == M_WEST) { v.gateShut = 1; continue; }
        // (IMPAKT's letGo)
        v.aHoldLeft = 0.0f; if (v.astage == 1) v.astage = 2;
        v.hrel = decayCoef (HOLD_REL, SR); v.holdSec = 0.0f;
    }
}

void impRender (int t, int n)
{
    using namespace sk;
    KTrack& k = T[t];
    Track& tk = E.tr[t];
    float* mid = k.mid; float* side = k.side;
    const float* P = tk.p;
    float buf[CH];
    const float R = 1.0f - 6.2831853f * 10.0f / SR, chokeDec = 1.0f / (0.003f * SR);
    for (int j = 0; j < 2; ++j)
    {
        Voice& v = tk.voice[j];
        if (! v.active) continue;
        const float tuneRaw = (P[P_TUNE] - 0.5f) * 48.0f + v.note;
        const u32 qm = v.quant ? (v.machine == M_HALO ? E.harmMask (t) : E.quantMask()) : 0u;
        const float baseHz = (v.machine == M_EPROM || v.machine == M_SY_RAW) ? 65.41f : v.machine == M_CHOIR ? 261.63f : 130.8128f;
        const float tuneSt = qm ? qPitch (tuneRaw, baseHz, qm) : tuneRaw;
        v.ecrv = P[P_ECRV];
        switch (v.machine)
        {
            case M_EPROM: E.epromRender (v, P, tuneSt, n, buf); break;
            case M_HALO:  E.haloRender (v, P, tuneRaw, qm, n, buf); break;
            case M_CHOIR: E.choirRender (v, P, tuneRaw, tuneSt, qm, n, buf); break;
            case M_SY_RAW: E.syrawRender (v, P, tuneSt, n, buf); break;
            case M_HEXBD: case M_HEXSD: case M_HEXTM: E.hexRender (v, P, tuneRaw, v.quant ? E.quantMask() : 0u, n, buf); break;
            case M_WEST: E.westRender (v, P, tuneSt, n, buf); for (int i = 0; i < n; ++i) buf[i] *= 1.8f; break;   // (+5 dB: level with the others)
            default: for (int i = 0; i < n; ++i) buf[i] = 0.0f; break;
        }
        if (v.machine == M_SY_RAW || isHex (v.machine)) voiceFilter (k, j, P, buf, n);
        const float amp = v.vel * P[P_VOL];
        for (int i = 0; i < n; ++i)
        {
            const float s = buf[i];
            const float y = s - k.dcx[j] + R * k.dcy[j]; k.dcx[j] = s; k.dcy[j] = y;
            if (k.choking[j]) { k.choke[j] -= chokeDec; if (k.choke[j] < 0.0f) k.choke[j] = 0.0f; }
            mid[i] += y * amp * k.choke[j];
        }
        if (! (k.dcy[j] == k.dcy[j]) || std::fabs (k.dcy[j]) > 1e6f) { v.active = 0; k.dcx[j] = k.dcy[j] = 0.0f; continue; }
        if (k.choking[j] && k.choke[j] <= 0.0f) { v.active = 0; k.choking[j] = 0; continue; }
        if (v.level < 1e-4f) { k.tail[j] += n; if (k.tail[j] > (int) (SR * 0.03f)) v.active = 0; }
        else k.tail[j] = 0;
    }
    // the track's own posts: CHOIR's SPACE (its reverb, the middle into the track, the sides apart), HALO's WIDE
    const int pm = machineOf (P[P_MACH]);
    // (0.11.0) WEST's spring (in the track's FX memory, as CHOIR's SPACE: one or the other)
    if (pm == M_WEST || (pm != M_CHOIR && tk.cvOn && E.fx[t].kind == WS_KIND))
    {
        for (int i = 0; i < n; ++i) cvSide[i] = 0.0f;
        E.westSpace (tk, t, P, mid, cvSide, n);
        if (tk.cvOn) for (int i = 0; i < n; ++i) side[i] += cvSide[i];
    }
    else if (pm == M_CHOIR || tk.cvOn)
    {
        E.choirSpace (tk, t, P, mid, cvSide, n);
        if (tk.cvOn) for (int i = 0; i < n; ++i) side[i] += cvSide[i];
    }
    if ((pm == M_HALO && P[P_HWID] > 0.0005f) || tk.wide.on)
    {
        E.haloWide (tk, P, mid, hwSide, n);
        for (int i = 0; i < n; ++i) side[i] += hwSide[i];
    }
}

// a note on any machine. holdSec: how long its gate stays open (a key held: pad, until kv_note_off)
void noteOn (int t, int midi, float vel, float holdSec, int pad)
{
    if (t < 0 || t >= NT) return;
    KTrack& k = T[t];
    vel = clampf (vel, 0.0f, 1.0f);
    if (pad) holdSec = sk::HOLD_OPEN;
    const int key = midi;
    // the quantiser on the machines of KOLLEKTIV's own (IMPAKT's quantise themselves): the scale, or the chord followed
    // (0.3.0: not REPLIK8's: its notes are the scale's degrees from the sample's own pitch, as the page sends them)
    if (! isImp (k.machine) && k.st[S_QUANT] >= 0.5f && k.machine != KM_REPLIK && k.machine != KM_V909 && k.machine != KM_V808 && k.machine != KM_SDS8)
    {
        const u32 qm = E.quantMask();
        if (qm && qm != 0xFFFu) midi = (int) std::lround ((float) midi + sk::qPitch (0.0f, mtof ((float) midi), qm));
    }
    k.lastMidi = (float) midi;
    k.lastVel = vel; k.gateLeft = std::fmax (holdSec, 0.005f) * SR;
    if (k.machine == KM_TAURUS)
    {
        taurus_set (t, (float) midi, k.kp);
        if (k.tGate) taurus_gate (t, 0);          // (each note presses the pedal again: its contours start over, gliding)
        taurus_gate (t, 1);
        k.tGate = 1; k.tNote = key; k.tHeld = pad; k.tHoldLeft = holdSec * SR;
        k.hits++;
        return;
    }
    if (k.machine == KM_MUTANT) { muStart (k.mu, k.kp, midi, key, vel, holdSec); k.hits++; return; }
    if (k.machine == KM_REPLIK)
    {
        if (k.kp[RK_GRAN] >= 0.5f) grStart (k.gr, k.rk, k.kp, midi, key, vel, holdSec);
        else rkStart (k.rk, k.kp, midi, key, vel, holdSec);
        k.hits++; return;
    }
    if (k.machine == KM_JUNO) { juStart (k.ju, k.kp, midi, key, vel, holdSec); k.hits++; return; }
    if (k.machine == KM_V909) { v9Start (k.v9, k.kp, midi - 36, vel); k.hits++; return; }    // (its pads: 36 up)
    if (k.machine == KM_V808) { v8Start (k.v8, k.kp, midi - 36, vel); k.hits++; return; }
    if (k.machine == KM_SDS8) { sdStart (k.sd, k.kp, midi - 36, vel, E.quantMask()); k.hits++; return; }
    if (k.machine == KM_GLASS) { glStart (k.gl, k.kp, midi, key, vel, holdSec, E.quantMask(), modPos16, SR); k.hits++; return; }
    impNoteOn (t, midi, vel, holdSec, pad);
}

void noteOff (int t, int midi)
{
    if (t < 0 || t >= NT) return;
    KTrack& k = T[t];
    k.gateLeft = 0.0f;
    if (k.machine == KM_TAURUS) { if (k.tGate && k.tHeld && k.tNote == midi) { taurus_gate (t, 0); k.tGate = 0; k.tHeld = 0; } return; }
    if (k.machine == KM_MUTANT) { muRelease (k.mu, midi); return; }
    if (k.machine == KM_REPLIK) { rkRelease (k.rk, midi); grRelease (k.gr, midi); return; }
    if (k.machine == KM_JUNO) { juRelease (k.ju, midi); return; }
    if (k.machine == KM_GLASS) { glRelease (k.gl, midi); return; }
    if (k.machine == KM_V909 || k.machine == KM_V808 || k.machine == KM_SDS8) return;   // (one-shots)
    // (IMPAKT's: the voice holding this key, if it still does: a key let go after another was pressed leaves the new one)
    impNoteOff (t, midi);
}

void allOff()
{
    for (int t = 0; t < NT; ++t)
    {
        KTrack& k = T[t];
        sk::Track& tk = E.tr[t];
        for (int j = 0; j < 2; ++j) if (tk.voice[j].active) k.choking[j] = 1;
        if (k.tGate) { taurus_gate (t, 0); k.tGate = 0; }
        for (auto& v : k.mu.v) if (v.active) { v.held = 0; v.holdLeft = 0.0f; v.stage = 2; }
        for (auto& v : k.rk.v) if (v.active) { v.held = 0; v.holdLeft = 0.0f; if (v.amp.stage) v.amp.stage = 4; }
        for (auto& v : k.ju.v) if (v.active) { v.held = 0; v.holdLeft = 0.0f; v.stage = 3; }
        if (k.machine == KM_GLASS) glAllOff (k.gl);
        for (auto& v : k.gr.v) if (v.active) { v.held = 0; v.holdLeft = 0.0f; if (v.amp.stage) v.amp.stage = 4; }
    }
}

// ============================================================================ the sends and the master
// DELAY: a ping-pong on the tempo; its repeats darkened or thinned (TONE), a little saturated
enum { DL_LEN = 1 << 18, DL_MASK = DL_LEN - 1 };
float *dlL = nullptr, *dlR = nullptr; int dlW = 0;
float dlTime = -1.0f, dlLp[2], dlHp[2];
const float DL_DIV[10] = { 0.5f, 2.0f / 3.0f, 1.0f, 4.0f / 3.0f, 1.5f, 2.0f, 3.0f, 4.0f, 6.0f, 8.0f };   // in 16ths
// REVERB: IMPAKT's VERB (its FX machine's eight-line network, as CHOIR's SPACE runs it), on a send
sk::FxState* verb = nullptr;
float revL[CH], revR[CH], dOutL[CH], dOutR[CH];
const int SHIM_TO[5] = { 0, 12, 11, 1, 7 };        // OFF, an octave up, a fifth up, an octave down, a detune (VERB's SHFT)
sk::Master* master = nullptr;
sk::MasterParams mp;
dsp::Limiter* lim = nullptr;
dsp::LimiterSettings limS;
float duckEnv = 0.0f, duckTrig = 0.0f; int duckPrevHits = 0;
float masterPk = 0.0f, limGr = 0.0f;
int liteMaster = 0;

void sendsAndMaster (int n, float* L, float* R)
{
    // ---- DELAY
    const float spb = 60.0f / std::fmax (G[G_BPM], 20.0f) * SR * 0.25f;      // samples a 16th
    const float target = clampf (spb * DL_DIV[(int) clampf (G[G_DTIME] * 10.0f, 0.0f, 9.0f)], 16.0f, (float) (DL_LEN - 8));
    if (dlTime < 0.0f) dlTime = target;
    const float fb = G[G_DFB] * 0.95f, width = G[G_DWIDTH];
    const float tone = G[G_DTONE];
    const float lpC = 1.0f - std::exp (-6.2831853f * (tone < 0.5f ? 800.0f * std::pow (16.0f, tone * 2.0f) : 16000.0f) / SR);
    const float hpC = 1.0f - std::exp (-6.2831853f * (tone > 0.5f ? 40.0f * std::pow (20.0f, (tone - 0.5f) * 2.0f) : 30.0f) / SR);
    for (int i = 0; i < n; ++i)
    {
        dlTime += (target - dlTime) * 0.0005f;
        const float d = dlTime;
        const int di = (int) d; const float fr = d - (float) di;
        auto tap = [&] (const float* b) { const int a = (dlW - di) & DL_MASK, c = (dlW - di - 1) & DL_MASK; return b[a] + fr * (b[c] - b[a]); };
        float yl = tap (dlL), yr = tap (dlR);
        // tone in the loop
        dlLp[0] += lpC * (yl - dlLp[0]); dlLp[1] += lpC * (yr - dlLp[1]);
        float tl = dlLp[0], tr = dlLp[1];
        dlHp[0] += hpC * (tl - dlHp[0]); dlHp[1] += hpC * (tr - dlHp[1]);
        tl -= dlHp[0]; tr -= dlHp[1];
        const float inL = dlyIn[2 * i], inR = dlyIn[2 * i + 1], inM = 0.5f * (inL + inR);
        // ping-pong: the sound enters on the left, its repeats cross from side to side (WIDTH: how much)
        const float xl = std::tanh (inL * (1.0f - width) + inM * width + fb * (tr * width + tl * (1.0f - width)));
        const float xr = std::tanh (inR * (1.0f - width) + fb * (tl * width + tr * (1.0f - width)));
        dlL[dlW] = xl; dlR[dlW] = xr;
        dlW = (dlW + 1) & DL_MASK;
        dOutL[i] = yl; dOutR[i] = yr;
    }
    // ---- REVERB: IMPAKT's VERB, set from the page's knobs (SIZE a room to a cathedral, DECAY just under endless at
    // its top, DAMP its absorption, TONE its tilt, MOVE its lines' wander, PRE, SHIMMER half its lines shifted)
    {
        float Pv[sk::NUM_PARAMS];
        for (int k = 0; k < sk::NUM_PARAMS; ++k) Pv[k] = 0.0f;
        const float mod = G[G_RMOD];
        Pv[sk::P_TUNE] = 0.5f + (G[G_RTONE] - 0.5f) * 0.6f;
        Pv[sk::P_B] = 0.45f + 0.5f * G[G_RSIZE];
        Pv[sk::P_C] = 0.35f + 0.43f * G[G_RTIME];
        Pv[sk::P_D] = 0.05f + 0.75f * G[G_RDAMP];
        Pv[sk::P_XA] = 0.22f + 0.3f * mod;
        Pv[sk::P_XB] = 0.06f + 0.4f * mod;
        Pv[sk::P_XC] = G[G_RPRE] * 0.65f;
        Pv[sk::P_XD] = 0.0f;
        Pv[sk::P_XE] = 0.5f / 3.0f;
        Pv[sk::P_XF] = 0.35f;
        Pv[sk::P_XG] = ((float) SHIM_TO[(int) clampf (G[G_RSHIM] * 5.0f, 0.0f, 4.0f)] + 0.5f) / 13.0f;
        float g1[CH];
        for (int i = 0; i < n; ++i) g1[i] = 1.0f;
        if (verb->sr != SR) E.fxSetup (*verb, sk::M_FXVERB);
        E.fxVerb (*verb, Pv, revInL, revInR, g1, revL, revR, n);
    }
    for (int i = 0; i < n; ++i) { L[i] += 1.4f * revL[i] + dOutL[i]; R[i] += 1.4f * revR[i] + dOutR[i]; }
    // ---- MASTER (IMPAKT's: comp, drive, clipper) then LIMIT (REPLIK8's)
    mp.compOn = G[G_CON] >= 0.5f ? 1 : 0;
    mp.cIn = G[G_CIN]; mp.cAtk = G[G_CATK]; mp.cRel = G[G_CREL]; mp.cRatio = G[G_CRATIO];
    mp.cDist = 0.0f; mp.cDet = 0.0f; mp.cMix = G[G_CMIX]; mp.cOut = G[G_COUT];
    mp.drvOn = G[G_DRON] >= 0.5f ? 1 : 0;
    mp.dModel = G[G_DRMODEL]; mp.dDrive = G[G_DRAMT]; mp.dMix = G[G_DRMIX];
    mp.dBias = 0.5f; mp.dTone = 0.5f; mp.dChar = 0.5f; mp.dOut = 0.5f; mp.dPos = 0.75f;
    mp.eqOn = 0;
    mp.clip = G[G_CLIP]; mp.vol = G[G_VOL];
    master->process (L, R, n, mp, 0);
    limS.on = G[G_LON] >= 0.5f;
    limS.ceilingDb = -12.0f + 12.0f * G[G_LCEIL];
    limS.releaseMs = 10.0f * std::pow (100.0f, G[G_LREL]);
    limS.driveDb = 12.0f * G[G_LDRV];
    lim->set (limS);
    lim->process (L, R, n);
    float pk = 0.0f;
    for (int i = 0; i < n; ++i) pk = std::fmax (pk, std::fmax (std::fabs (L[i]), std::fabs (R[i])));
    masterPk = std::fmax (pk, masterPk * 0.97f);
}

void renderChunk (int n, float* L, float* R)
{
    modChunk (n);
    for (int i = 0; i < n; ++i) { L[i] = R[i] = 0.0f; dlyIn[2 * i] = dlyIn[2 * i + 1] = 0.0f; revInL[i] = revInR[i] = 0.0f; }
    E.running = playing; E.bpm = G[G_BPM];
    const int qs = (int) clampf (G[G_QSRC] * 9.0f, 0.0f, 8.0f) - 1;
    E.qsrc = (qs >= 0 && T[qs].machine == KM_HALO) ? qs : -1;
    // ---- DUCK: what the source track played (AUDIO: its level; TRIG: each of its notes fires an envelope)
    const int dsrc = (int) clampf (G[G_DKSRC] * 9.0f, 0.0f, 8.0f) - 1;
    const bool dTrig = G[G_DKMODE] >= 0.5f;
    const float dAtk = 0.001f + 0.03f * G[G_DKATK], dRel = 0.03f + 0.6f * G[G_DKREL];
    float mixPre[NT];
    // ---- the machines
    for (int t = 0; t < NT; ++t)
    {
        KTrack& k = T[t];
        for (int i = 0; i < n; ++i) { k.mid[i] = 0.0f; k.side[i] = 0.0f; }
        if (k.machine == KM_WEST) westMacros (t);
        switch (k.machine)
        {
            case KM_EPROM: case KM_HALO: case KM_CHOIR: case KM_SYRAW: case KM_HEXBD: case KM_HEXSD: case KM_HEXTM: case KM_WEST: impRender (t, n); break;
            case KM_JUNO: juRender (k.ju, k.kp, k.mid, k.side, n); break;
            case KM_V909: v9Render (k.v9, k.kp, k.mid, n, SR); break;
            case KM_V808: v8Render (k.v8, k.kp, k.mid, n, SR); break;
            case KM_SDS8: sdRender (k.sd, k.kp, k.mid, k.side, n, SR); break;
            case KM_GLASS: glRender (k.gl, k.kp, k.mid, k.side, n, SR, modPos16, 60.0f / std::fmax (G[G_BPM], 20.0f) * SR * 0.25f, E.quantMask()); break;
            case KM_TAURUS:
            {
                if (k.tGate && ! k.tHeld && k.tHoldLeft > 0.0f) { k.tHoldLeft -= (float) n; if (k.tHoldLeft <= 0.0f) { taurus_gate (t, 0); k.tGate = 0; } }
                taurus_render (t, k.mid, (uint32_t) n);
                for (int i = 0; i < n; ++i) k.mid[i] *= 0.9f;
                break;
            }
            case KM_MUTANT: muRender (k.mu, k.kp, k.mid, n); break;
            case KM_REPLIK:
                rkRender (k.rk, k.kp, k.mid, n);
                grRender (k.gr, k.rk, k.kp, k.mid, k.side, n);
                break;
            default: break;
        }
        // (IMPAKT's tracks keep their own: a machine changed away from CHOIR still lets its SPACE ring out)
        if (! isImp (k.machine) && (E.tr[t].voice[0].active || E.tr[t].voice[1].active || E.tr[t].cvOn))
        {
            impRender (t, n);
        }
    }
    // (0.7.0) the machines as they sound now, for WARP; the tracks another's WARP eats
    int eat[NT] = { 0 };
    for (int t = 0; t < NT; ++t)
    {
        std::memcpy (dryMid[t], T[t].mid, sizeof (float) * (size_t) n);
        const int m = fxWarpTrack (T[t].fxp);
        if (m >= 0 && m != t && fxWarpEats (T[t].fxp) && T[t].fxp[FW_MIX] > 0.01f) eat[m] = 1;
    }
    FxCtx fctx;
    fctx.sr = SR; fctx.spb = 60.0f / std::fmax (G[G_BPM], 20.0f) * SR * 0.25f; fctx.pos16 = songPos16; fctx.playing = playing;
    float* dryp[NT]; for (int t = 0; t < NT; ++t) dryp[t] = dryMid[t];
    fctx.dry = dryp;
    // the duck's envelope (from the source's dry sound)
    if (dsrc >= 0)
    {
        KTrack& s = T[dsrc];
        if (dTrig)
        {
            // each of the source's notes: up in ATK, then down in REL, whatever its level
            if (s.hits != duckPrevHits) { duckTrig = 1.0f; duckPrevHits = s.hits; }
            if (duckTrig > 0.0f) { duckEnv += (float) n / (dAtk * SR); if (duckEnv >= 1.0f) { duckEnv = 1.0f; duckTrig = 0.0f; } }
            else duckEnv *= std::exp (-(float) n / (dRel * SR));
        }
        else
        {
            float pk = 0.0f; for (int i = 0; i < n; ++i) pk = std::fmax (pk, std::fabs (s.mid[i]));
            const float x = clampf (pk * 1.6f, 0.0f, 1.0f);
            if (x > duckEnv) duckEnv += (x - duckEnv) * (1.0f - std::exp (-(float) n / (dAtk * SR)));
            else duckEnv *= std::exp (-(float) n / (dRel * SR));
        }
    }
    else duckEnv = 0.0f;
    // ---- the strips
    for (int t = 0; t < NT; ++t)
    {
        KTrack& k = T[t];
        float* mid = k.mid; float* side = k.side;
        // (0.7.0) the FX chain: WARP, BITS, GLITCH, DIRT
        fxProcess (k.fx, k.fxp, k.lastMidi, mid, side, n, fctx);
        // the filter (IMPAKT's MS-20 model): LP / BP / HP; wide open, out of the way
        const int ft = (int) clampf (k.st[S_FTYP] * 3.0f, 0.0f, 2.0f);
        const float cut = k.st[S_CUT], res = k.st[S_RES];
        const bool on = ft == 0 ? cut < 0.995f : (ft == 2 ? cut > 0.005f : true);
        if (on)
        {
            if (! k.ftOn) { k.flt.reset(); k.fcS = cut; k.resS = res; }
            const float c0 = k.fcS, r0 = k.resS;
            for (int i = 0; i < n; i += 4)
            {
                const float u = (float) (i + 4) / (float) n;
                const float c = c0 + (cut - c0) * u, r = r0 + (res - r0) * u;
                const float fc = 20.0f * std::exp2 (c * 9.9658f);
                const float r2 = r * r, r8 = r2 * r2 * r2 * r2;
                const float K = 2.0f - 1.0f / (0.5f + 24.0f * r2) + 0.141f * r8;
                k.flt.set (fc, K, SR);
                const int mode = ft == 0 ? sk::MS_LP : ft == 1 ? sk::MS_BP : sk::MS_HP;
                for (int j = i; j < i + 4 && j < n; ++j) mid[j] = k.flt.tick (mid[j], mode);
            }
            k.fcS = cut; k.resS = res;
        }
        k.ftOn = on;
        // the drive: a soft saturation, its level given back
        const float drv = k.st[S_DRV];
        if (drv > 0.001f || k.drvS > 0.001f)
        {
            const float d0 = k.drvS;
            for (int i = 0; i < n; ++i)
            {
                const float d = d0 + (drv - d0) * (float) (i + 1) / (float) n;
                const float g = 1.0f + d * d * 18.0f;
                mid[i] = std::tanh (mid[i] * g) / std::sqrt (g) * (1.0f + 0.4f * d);
            }
        }
        k.drvS = drv;
        // level, pan, duck, mute
        // (0.14.0) SOLO: on this phone alone (the page's own mask), the others silent as a mute would have them
        const float mute = (k.st[S_MUTE] >= 0.5f || (SOLO && ! (SOLO & (1u << t)))) ? 0.0f : 1.0f;
        const float vol = k.st[S_VOL] * k.st[S_VOL] * 1.25f * mute;
        const float duck = (dsrc >= 0 && t != dsrc) ? 1.0f - k.st[S_DUCK] * duckEnv * 0.94f : 1.0f;
        if (k.volS < 0.0f) k.volS = vol;
        // (0.7.0) eaten by another's WARP: faded out (heard through it)
        const float eg0 = k.eatG, eg1 = eat[t] ? 0.0f : 1.0f;
        k.eatG = eg0 + (eg1 - eg0) * 0.12f;
        const float v0 = k.volS * k.duckG * eg0, v1 = vol * duck * k.eatG;
        const float p0 = k.panS, p1 = k.st[S_PAN];
        // (0.7.0) SPREAD: its side from the track's highs (the knob eased: its first half the most of the width)
        float sp[CH];
        const float spW = k.st[S_SPREAD];
        const float spS0 = k.spS;
        k.spS += (spW - k.spS) * 0.3f; if (k.spS < 1e-4f && spW <= 0.0f) k.spS = 0.0f;
        const bool spOn = k.spS > 0.0f || spS0 > 0.0f || k.spRun;
        if (spOn)
        {
            auto wid = [] (float w) { w = clampf (w, 0.0f, 1.0f); return 0.8f * w * (2.0f - w); };
            spreadSide (k, t, mid, sp, n, wid (spS0), wid (k.spS));
        }
        float pk = 0.0f;
        for (int i = 0; i < n; ++i)
        {
            const float u = (float) (i + 1) / (float) n;
            const float g = v0 + (v1 - v0) * u, pn = p0 + (p1 - p0) * u;
            const float gl = std::cos (pn * 1.5707963f) * 1.41421f, gr = std::sin (pn * 1.5707963f) * 1.41421f;
            const float m = mid[i] * g, sd = (side[i] + (spOn ? sp[i] * std::fmin (gl, gr) : 0.0f)) * g;
            const float l = m * gl + sd, r = m * gr - sd;
            L[i] += l; R[i] += r;
            dlyIn[2 * i] += l * k.st[S_DLY]; dlyIn[2 * i + 1] += r * k.st[S_DLY];
            revInL[i] += l * k.st[S_REV]; revInR[i] += r * k.st[S_REV];
            pk = std::fmax (pk, std::fmax (std::fabs (l), std::fabs (r)));
        }
        k.volS = vol; k.duckG = duck; k.panS = p1;
        mixPre[t] = pk;
        k.lvl = std::fmax (pk, k.lvl * 0.92f);
    }
    (void) mixPre;
    sendsAndMaster (n, L, R);
    for (int i = 0; i < n; ++i) masterPrev[i] = 0.5f * (L[i] + R[i]);
    E.now += (double) n;
    nowS += (double) n;
}

void init (float sr)
{
    SR = sr;
    E.sr = sr; E.bpm = 120.0f; E.running = 0; E.now = 0.0; E.clockAnchor = 0.0; E.posAnchor = 0.0;
    E.scaleMask = 0xFFFu; E.qsrc = -1;
    sk::epromFactory();
    {
        const float gg = sk::tanpi (20.0f / sr);
        E.acA1 = 1.0f / (1.0f + gg * (gg + 1.41421356f)); E.acA2 = gg * E.acA1; E.acA3 = gg * E.acA2;
    }
    for (int t = 0; t < NT; ++t)
    {
        impDefaults (E.tr[t], sk::M_EPROM);
        E.tr[t].cur = 0; E.tr[t].hProg = 0; E.tr[t].hWalk = 0; E.tr[t].chordPc = 0; E.tr[t].chordRoot = 0;
        E.tr[t].ribOn = 0; E.tr[t].cvOn = 0; E.tr[t].cvMix = 0.0f; E.tr[t].cvQuiet = 0.0f; E.tr[t].wide.on = 0;
        for (int j = 0; j < 2; ++j)
        {
            sk::Voice& v = E.tr[t].voice[j];
            std::memset (&v, 0, sizeof (v));
            v.rng.seed (777u + (u32) t * 131u + (u32) j * 9973u);
        }
        E.fx[t].kind = -1;
        KTrack& k = T[t];
        std::memset (k.kp, 0, sizeof (k.kp));
        stripDefaults (k);
        for (int j = 0; j < 2; ++j) { k.dcx[j] = k.dcy[j] = 0.0f; k.choke[j] = 1.0f; k.choking[j] = 0; k.tail[j] = 0; }
        k.tGate = 0; k.tHeld = 0; k.tHoldLeft = 0.0f;
        k.mu.rng.s = 0xABCDu + (u32) t * 7919u; k.mu.lvl = 0.0f;
        for (auto& v : k.mu.v) { v.active = 0; v.os.reset (sk::HB2); }
        for (int p = 0; p < KIT_PADS; ++p) k.rk.slots[p] = -1;
        k.rk.lvl = 0.0f; k.rk.pos = 0.0f; k.rk.posSlot = -1;
        for (auto& v : k.rk.v) { v.f.prepare (2.0 * (double) sr); v.os.prepare (2); v.active = 0; }
        for (int j = 0; j < 2; ++j) { k.vf[j].reset(); k.vfenv[j] = 0.0f; k.vfLast[j] = -1.0f; k.vfOn[j] = 0; }
        k.ju.rng.s = 0x5EEDu + (u32) t * 104729u;
        for (int q = 0; q < JU_VOICES; ++q)
        {
            JuVoice& v = k.ju.v[q];
            std::memset (&v, 0, sizeof (v));
            v.os.reset (sk::HB2);
            // (each voice its own: the cutoff and the pitch a voice chip sits at, the same at every load)
            v.drC = (float) ((hash32 (0xC0FFEEu + (u32) (t * 8 + q)) >> 8) & 0xFFFF) / 32768.0f - 1.0f;
            v.drP = (float) ((hash32 (0xBEEFu + (u32) (t * 8 + q)) >> 8) & 0xFFFF) / 32768.0f - 1.0f;
        }
        std::memset (k.ju.cho, 0, sizeof (k.ju.cho));
        v9Init (k.v9); v8Init (k.v8); sdInit (k.sd);
        k.machine = KM_EPROM;
        if (! k.fx) k.fx = fxNew (sr, t);
        fxDefaults (k.fxp);
        k.lastMidi = 48.0f; k.eatG = 1.0f; k.spRun = 0; k.spS = 0.0f;
    }
    taurus_init();
    for (int t = 0; t < NT; ++t)
    {
        for (int p = 0; p < sk::NUM_PARAMS; ++p) ipB[t][p] = E.tr[t].p[p];
        for (int i = 0; i < KP; ++i) kpB[t][i] = T[t].kp[i];
        for (int i = 0; i < S_COUNT; ++i) stB[t][i] = T[t].st[i];
        for (int i = 0; i < FX_N; ++i) fxB[t][i] = T[t].fxp[i];
        modDefaults (TM[t]);
    }
    std::memset (masterPrev, 0, sizeof (masterPrev)); modPos16 = 0.0;
    // the sends, the master
    if (! dlL) { dlL = (float*) std::calloc (DL_LEN, sizeof (float)); dlR = (float*) std::calloc (DL_LEN, sizeof (float)); }
    dlLp[0] = dlLp[1] = dlHp[0] = dlHp[1] = 0.0f;
    if (! verb) verb = new sk::FxState();
    E.fxSetup (*verb, sk::M_FXVERB);
    if (! master) master = new sk::Master();
    master->init (sr, liteMaster);
    if (! lim) lim = new dsp::Limiter();
    lim->prepare (sr);
    if (! RKB) RKB = new dsp::Polyphase (32, 64, 24, 7.0, 0.92, 0.23);
    (void) dsp::Polyphase::soft();
    std::memset (&mp, 0, sizeof (mp));
    // the project's settings as a new project has them
    G[G_BPM] = 120.0f; G[G_SWING] = 0.0f;
    G[G_DTIME] = 0.55f; G[G_DFB] = 0.4f; G[G_DTONE] = 0.4f; G[G_DWIDTH] = 0.7f;
    G[G_RALGO] = 0.5f; G[G_RTIME] = 0.45f; G[G_RSIZE] = 0.6f; G[G_RDAMP] = 0.45f; G[G_RMOD] = 0.3f;
    G[G_DKSRC] = 0.0f; G[G_DKMODE] = 1.0f; G[G_DKATK] = 0.1f; G[G_DKREL] = 0.35f;
    G[G_CON] = 1.0f; G[G_CIN] = 0.15f; G[G_CATK] = 0.45f; G[G_CREL] = 0.35f; G[G_CRATIO] = (2.0f + 0.5f) / 10.0f;
    G[G_CMIX] = 1.0f; G[G_COUT] = 0.5f;
    G[G_DRON] = 0.0f; G[G_DRMODEL] = (1.0f + 0.5f) / 8.0f; G[G_DRAMT] = 0.2f; G[G_DRMIX] = 0.5f;
    G[G_CLIP] = 0.1f;
    G[G_LON] = 1.0f; G[G_LCEIL] = 0.975f; G[G_LREL] = 0.4f; G[G_LDRV] = 0.0f;
    G[G_VOL] = 0.82f; G[G_QSRC] = 0.0f;
    G[G_RPRE] = 0.15f; G[G_RTONE] = 0.5f; G[G_RSHIM] = 0.0f;
    for (int g = 0; g < G_COUNT; ++g) gB[g] = G[g];
}

} // namespace kv

// ============================================================================ the page's side
// (the C runtime's start-up: the sysroot's constructors, run once before kv_init)
extern "C" void __wasm_call_ctors (void);
static int ctorsDone = 0;

EXPORT(kv_init)        void   kv_init (float sr, int lite)           { if (! ctorsDone) { __wasm_call_ctors(); ctorsDone = 1; } kv::liteMaster = lite; kv::init (sr); }
EXPORT(kv_process)     void   kv_process (int n)
{
    n = n > 4096 ? 4096 : n;
    for (int off = 0; off < n; off += kv::CH)
    {
        const int m = n - off < kv::CH ? n - off : kv::CH;
        kv::renderChunk (m, kv::outL + off, kv::outR + off);
    }
}
EXPORT(kv_out_l)       float* kv_out_l()                            { return kv::outL; }
EXPORT(kv_out_r)       float* kv_out_r()                            { return kv::outR; }
EXPORT(kv_set_machine) void   kv_set_machine (int t, int m)          { if (t >= 0 && t < kv::NT) kv::setMachine (t, m); }
EXPORT(kv_set_ip)      void   kv_set_ip (int t, int p, float v)      { if (t >= 0 && t < kv::NT && p >= 0 && p < sk::NUM_PARAMS) kv::setBase (t, kv::MS_IP * 1024 + p, kv::clampf (v, 0.0f, 1.0f)); }
EXPORT(kv_get_ip)      float  kv_get_ip (int t, int p)               { return (t >= 0 && t < kv::NT && p >= 0 && p < sk::NUM_PARAMS) ? kv::E.tr[t].p[p] : 0.0f; }
EXPORT(kv_set_kp)      void   kv_set_kp (int t, int k, float v)      { if (t >= 0 && t < kv::NT && k >= 0 && k < kv::KP) kv::setBase (t, kv::MS_KP * 1024 + k, kv::clampf (v, 0.0f, 1.0f)); }
EXPORT(kv_set_st)      void   kv_set_st (int t, int s, float v)      { if (t >= 0 && t < kv::NT && s >= 0 && s < kv::S_COUNT) kv::setBase (t, kv::MS_ST * 1024 + s, kv::clampf (v, 0.0f, 1.0f)); }
EXPORT(kv_set_fx)      void   kv_set_fx (int t, int k, float v)      { if (t >= 0 && t < kv::NT && k >= 0 && k < kv::FX_N) kv::setBase (t, kv::MS_FX * 1024 + k, kv::clampf (v, 0.0f, 1.0f)); }
// (0.9.0) MOD: a modulator's key (m * 16 + slot: its 8 settings, TYPE 8, AMT 9), a route (its setting, depth, UNI),
// what they play (for the screen: each one's value, then whether it is 0..1)
EXPORT(kv_set_md)      void   kv_set_md (int t, int key, float v)
{
    if (t < 0 || t >= kv::NT || key < 0 || (key >> 4) >= kv::MOD_N) return;
    const int m = key >> 4, k = key & 15;
    v = kv::clampf (v, 0.0f, 1.0f);
    if (k == kv::MK_TYPE) { const int ty = sk::idxOf (v, kv::MT_COUNT); if (ty != kv::TM[t].ty[m]) { kv::TM[t].ty[m] = ty; kv::TM[t].st[m] = kv::ModState(); } }
    kv::setBase (t, kv::MS_MD * 1024 + key, v);
}
EXPORT(kv_mod_route)   void   kv_mod_route (int t, int m, int r, int dest, float depth, int uni)
{
    if (t < 0 || t >= kv::NT || m < 0 || m >= kv::MOD_N || r < 0 || r >= kv::MOD_ROUTES) return;
    kv::ModRoute& R = kv::TM[t].r[m][r];
    R.dest = dest; R.depth = kv::clampf (depth, -1.0f, 1.0f); R.uni = uni ? 1 : 0;
}
// the settings the track's routes move, as they are now: [count, code, value, code, value, ...]
static float MODLIVE[1 + 2 * kv::MOD_N * kv::MOD_ROUTES];
EXPORT(kv_mod_live)    const float* kv_mod_live (int t)
{
    MODLIVE[0] = 0.0f;
    if (t < 0 || t >= kv::NT) return MODLIVE;
    const kv::TrackMod& M = kv::TM[t];
    for (int i = 0; i < M.count; ++i) { const float* p = kv::liveOf (t, M.list[i]); MODLIVE[1 + 2 * i] = (float) M.list[i]; MODLIVE[2 + 2 * i] = p ? *p : 0.0f; }
    MODLIVE[0] = (float) M.count;
    return MODLIVE;
}
static float MODINFO[8];
EXPORT(kv_mod_info)    const float* kv_mod_info (int t)
{
    if (t < 0 || t >= kv::NT) return MODINFO;
    for (int m = 0; m < kv::MOD_N; ++m)
    {
        kv::ModState& st = kv::TM[t].st[m];
        const int ty = kv::TM[t].ty[m];
        MODINFO[m] = (ty == kv::MT_ENV || ty == kv::MT_FOLLOW) ? st.pkVal : kv::TM[t].val[m];
        if (ty == kv::MT_ENV || ty == kv::MT_FOLLOW) st.pkVal = kv::TM[t].val[m];
        MODINFO[4 + m] = (float) kv::TM[t].uni[m];
    }
    return MODINFO;
}
EXPORT(kv_set_pos)     void   kv_set_pos (double p)                  { kv::songPos16 = p; }
static float FXINFO[8];
EXPORT(kv_fx_info)     const float* kv_fx_info (int t)               { if (t >= 0 && t < kv::NT) kv::fxInfo (kv::T[t].fx, FXINFO); return FXINFO; }
EXPORT(kv_set_g)       void   kv_set_g (int g, float v)              { if (g < 0 || g >= kv::G_COUNT) return; if (g == kv::G_BPM) { kv::G[g] = kv::gB[g] = kv::clampf (v, 30.0f, 300.0f); return; } kv::setBase (0, kv::MS_G * 1024 + g, kv::clampf (v, 0.0f, 1.0f)); }
EXPORT(kv_set_solo)    void   kv_set_solo (int mask)                 { kv::SOLO = (unsigned) mask & 0xFFu; }
EXPORT(kv_set_scale)   void   kv_set_scale (int mask)                { kv::E.scaleMask = (unsigned) mask & 0xFFFu; if (! kv::E.scaleMask) kv::E.scaleMask = 0xFFFu; }
EXPORT(kv_set_slot)    void   kv_set_slot (int t, int pad, int s)    { if (t >= 0 && t < kv::NT && pad >= 0 && pad < kv::KIT_PADS) kv::T[t].rk.slots[pad] = s; }
EXPORT(kv_note_on)     void   kv_note_on (int t, int midi, float vel, float holdSec, int pad) { kv::noteOn (t, midi, vel, holdSec, pad); }
EXPORT(kv_note_off)    void   kv_note_off (int t, int midi)          { kv::noteOff (t, midi); }
EXPORT(kv_all_off)     void   kv_all_off()                           { kv::allOff(); }
EXPORT(kv_transport)   void   kv_transport (int on)
{
    if (on && ! kv::playing)
    {
        // (HALO's progressions start again with the transport; EPROM's tempo-locked scans count from here)
        for (int t = 0; t < kv::NT; ++t) { kv::E.tr[t].hProg = 0; kv::E.tr[t].hWalk = 0; }
        kv::E.clockAnchor = kv::E.now; kv::E.posAnchor = 0.0;
    }
    kv::playing = on ? 1 : 0;
}
// the samples: the page asks for room, writes the floats there, then hands them to a slot
EXPORT(kv_alloc)       float* kv_alloc (int n)                       { return (float*) std::malloc ((size_t) (n > 0 ? n : 1) * sizeof (float)); }
EXPORT(kv_free)        void   kv_free (float* p)                     { std::free (p); }
EXPORT(kv_sample_set)  void   kv_sample_set (int s, float* data, int len, float rate, int root, int ls, int le)
{
    if (s < 0 || s >= kv::NSAMP) return;
    kv::Sample& x = kv::SAMP[s];
    // the voices still reading the old one stop
    for (int t = 0; t < kv::NT; ++t) for (auto& v : kv::T[t].rk.v) if (v.active && v.slot == s) v.active = 0;
    if (x.data && x.data != data) std::free (x.data);
    x.data = data; x.len = len; x.rate = rate; x.root = root; x.ls = ls; x.le = le;
}
// for the screen: per track its level, its notes count, and what its machine shows
static float INFO[64];
EXPORT(kv_track_info)  const float* kv_track_info (int t)
{
    for (float& x : INFO) x = 0.0f;
    if (t < 0 || t >= kv::NT) return INFO;
    kv::KTrack& k = kv::T[t];
    INFO[0] = k.lvl; INFO[1] = (float) k.hits; INFO[2] = (float) k.machine; INFO[3] = kv::duckEnv * k.st[kv::S_DUCK];
    if (k.machine == kv::KM_MUTANT)
    {
        int n = 0; float pa = 0.0f, pb = 0.0f;
        for (auto& v : k.mu.v) if (v.active) { ++n; pa = (float) v.pa; pb = (float) v.pb; INFO[7] = v.env; INFO[8] = v.lastA; }
        INFO[4] = (float) n; INFO[5] = pa; INFO[6] = pb;
    }
    else if (k.machine == kv::KM_REPLIK)
    {
        int n = 0; for (auto& v : k.rk.v) if (v.active) ++n;
        INFO[4] = (float) n; INFO[5] = k.rk.pos; INFO[6] = (float) k.rk.posSlot;
        if (k.kp[kv::RK_GRAN] >= 0.5f)
        {
            // GRANULAR: its voices, where the newest reads, eight bands of its spectrum
            int g = 0; for (auto& v : k.gr.v) if (v.active) ++g;
            INFO[4] = (float) g; INFO[5] = k.gr.pos; INFO[7] = 1.0f;
            for (int q = 0; q < 8; ++q) { INFO[8 + q] = g ? k.gr.bands[q] : 0.0f; k.gr.bands[q] *= 0.9f; }
        }
    }
    else if (k.machine == kv::KM_TAURUS) { INFO[4] = (float) k.tGate; INFO[5] = (float) k.tNote; }
    else if (k.machine == kv::KM_V909) { for (int q = 0; q < kv::V9_VOICES; ++q) INFO[4 + q] = k.v9.lvl[q]; }
    else if (k.machine == kv::KM_V808) { for (int q = 0; q < kv::V8_VOICES; ++q) INFO[4 + q] = k.v8.lvl[q]; }
    else if (k.machine == kv::KM_SDS8) { for (int q = 0; q < kv::SD_VOICES; ++q) INFO[4 + q] = k.sd.lvl[q]; INFO[10] = k.sd.gate; }
    else if (k.machine == kv::KM_GLASS)
    {
        for (int q = 0; q < 4; ++q) INFO[4 + q] = k.gl.bodyLvl[q];
        INFO[8] = k.gl.tickPh; int a = 0; for (auto& v : k.gl.v) a += v.on ? 1 : 0; INFO[9] = (float) a; INFO[10] = (float) k.gl.nh;
    }
    else if (k.machine == kv::KM_WEST) { float w[sk::WS_INFO + 8]; kv::E.westInfo (t, w); for (int q = 0; q < 12; ++q) INFO[4 + q] = w[q]; }
    else if (k.machine == kv::KM_JUNO)
    {
        int n = 0;
        for (int q = 0; q < kv::JU_VOICES; ++q) { const auto& v = k.ju.v[q]; if (v.active) ++n; INFO[5 + q] = v.active ? (k.kp[kv::JU_VCA] >= 0.5f ? v.gv : v.env) : 0.0f; }
        INFO[4] = (float) n; INFO[11] = k.ju.choTri; INFO[12] = k.ju.cutShown; INFO[13] = k.ju.lfo; INFO[14] = k.kp[kv::JU_CHORUS];
    }
    else if (k.machine == kv::KM_SYRAW || k.machine == kv::KM_HEXBD || k.machine == kv::KM_HEXSD || k.machine == kv::KM_HEXTM)
    {
        const int c = kv::E.tr[t].cur;
        const sk::Voice& v = kv::E.tr[t].voice[c];
        INFO[4] = v.active ? v.aenv : 0.0f; INFO[5] = v.active ? k.vfenv[c] : 0.0f; INFO[6] = v.ph[0]; INFO[7] = v.active ? v.cenv : 0.0f;
        INFO[8] = v.active ? v.penv : 0.0f; INFO[9] = v.vel; INFO[10] = v.active ? 1.0f : 0.0f;
    }
    return INFO;
}
static float IMPINFO[sk::EP_INFO + sk::HALO_INFO + 8];
EXPORT(kv_imp_info)    const float* kv_imp_info (int t)
{
    if (t < 0 || t >= kv::NT) return IMPINFO;
    const int km = kv::T[t].machine;
    if (km == kv::KM_EPROM) kv::E.epromInfo (t, IMPINFO);
    else kv::E.haloInfo (t, IMPINFO);         // (HALO's chord, or CHOIR's voice: haloInfo hands over to choirInfo)
    return IMPINFO;
}
static float MINFO[4];
EXPORT(kv_master_info) const float* kv_master_info()
{
    MINFO[0] = kv::masterPk; MINFO[1] = kv::master ? kv::master->comp.grPeak : 0.0f;
    MINFO[2] = kv::lim ? kv::lim->shownReduction.load() : 0.0f; MINFO[3] = kv::duckEnv;
    if (kv::master) kv::master->comp.grPeak = 0.0f;
    return MINFO;
}
EXPORT(kv_qmask)       int    kv_qmask()                             { return (int) kv::E.quantMask(); }

// ---- the MIFM1 bridge's few services (TAURUS: its state a track, its finish; the tuning is the equal one)
static unsigned char MFSTATE[MF_TRACKS][MF_STATE_BYTES] __attribute__((aligned (16)));
extern "C" void* mf_state (int t) { return MFSTATE[t < 0 ? 0 : (t >= MF_TRACKS ? MF_TRACKS - 1 : t)]; }
extern "C" void mf_forget (void) {}
extern "C" float mi_tuned (float note) { return note; }
extern "C" void mi_finish (float* y, uint32_t n, float g, float* dcx, float* dcy)
{
    // (MIFM1 mi_shared.cc: the coupling capacitor, ~5 Hz, and a soft knee over 0.8)
    float px = *dcx, py = *dcy;
    for (uint32_t j = 0; j < n; ++j)
    {
        const float yv = g * y[j], yd = yv - px + 0.9993f * py;
        px = yv; py = yd;
        float ay = yd < 0.0f ? -yd : yd, o = yd;
        if (ay > 0.8f) { const float z = (ay - 0.8f) * 2.5f; ay = 0.8f + 0.4f * z / (1.0f + z); o = yd < 0.0f ? -ay : ay; }
        y[j] = o;
    }
    *dcx = px; *dcy = (py < 0.0f ? -py : py) < 1e-20f ? 0.0f : py;
}
// (MIFM1 mi_filter.cc, 0.16.30: the ladder's stages' g at a cutoff, its feedback's scale; TAURUS' ladder; at 44.1 kHz)
extern "C" float ladder_g (float hz, float* kc)
{
    const float kPi = 3.14159265358979f, kInvSr = 1.0f / 44100.0f;
    const float w = kPi * hz * kInvSr, wk = 0.284952f, ak = 0.250230f;
    const float a = w <= wk ? w * (0.999615f + w * (-0.973237f + w * (2.37433f - 1.59619f * w)))
                            : 0.3f - (0.3f - ak) * std::exp2 (-25.3813f * (w - wk));
    *kc = 0.998467f + a * (-1.84811f + a * (-10.4595f + a * (32.3894f - 21.0662f * a)));
    return a * (2.0f * 0.312f);
}
extern "C" void put_s (char* b, int n, int* at, const char* s) { while (*s && *at < n - 1) b[(*at)++] = *s++; if (n > 0) b[*at < n ? *at : n - 1] = 0; }
extern "C" void put_i (char* b, int n, int* at, int x)
{
    char t[16]; int k = 0; unsigned u = x < 0 ? (unsigned) -x : (unsigned) x;
    do { t[k++] = (char) ('0' + u % 10u); u /= 10u; } while (u && k < 15);
    if (x < 0 && *at < n - 1) b[(*at)++] = '-';
    while (k && *at < n - 1) b[(*at)++] = t[--k];
    if (n > 0) b[*at < n ? *at : n - 1] = 0;
}
extern "C" void put_time (char* b, int n, int* at, float s) { put_i (b, n, at, (int) (s * 1000.0f)); put_s (b, n, at, "ms"); }

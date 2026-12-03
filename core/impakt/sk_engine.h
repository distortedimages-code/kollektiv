// KOLLEKTIV — a slim stand-in for IMPAKT's sk_engine.h: only what EPROM, HALO, CHOIR and the HEX kit (sk_eprom.cpp,
// sk_halo.cpp, sk_choir.cpp, sk_kit.cpp, copied from IMPAKT unchanged), SY·RAW (kv_impakt.cpp) and the VERB machine's
// network (kv_impakt.cpp) need.
// The machines' sources compile against this header instead of IMPAKT's whole engine (128 MB of state): the same
// names, the same parameter numbers, the voices and tracks reduced to the fields these machines read and write.
// IMPAKT (c) Yoann, GPL-3.0.
#pragma once
#if defined (__clang__)
 #pragma clang diagnostic ignored "-Wsign-conversion"
#endif
#include "sk_math.h"
#include "sk_os.h"
#include "sk_halo.h"
#include "sk_choir.h"
#include "sk_eprom.h"
#include "sk_west.h"        // (0.11.0) WEST
#include "sk_spring.h"

namespace sk {

enum { NUM_TRACKS = 8, NUM_STEPS = 64, NUM_MACHINES = 48, CHUNK = 32 };
constexpr float DEC_HOLD = 0.99f, HOLD_REL = 0.25f, HOLD_OPEN = 3600.0f;
enum { MACH_SLOTS = 64 };
inline int   machineOf (float v)  { const int m = idxOf (v, MACH_SLOTS); return m < NUM_MACHINES ? m : NUM_MACHINES - 1; }
inline float machineVal (int m)   { return ((float) m + 0.5f) / (float) MACH_SLOTS; }
enum { NUM_ORG = 36 };
enum { NUM_ULOOP_SYNTH = 4, NUM_ULOOP_SRC = NUM_ULOOP_SYNTH + NUM_ORG, MAX_PART = 24, MAX_BURST = 32 };

enum Machine {
    M_BD_VA = 0, M_BD_FM, M_SD_VA, M_SD_FM, M_HH_MT, M_CP_NZ,
    M_FM_X, M_NOISE, M_IMPLS, M_SY_RAW, M_BYTE,
    M_ULOOP, M_BUG, M_CHAOS, M_VOX, M_CZPD, M_FRACT,
    M_ITERA, M_TRIO,
    M_SINUS, M_DATA, M_FMZ, M_HARD,         // pure sine (Pan Sonic), binary data (Ikeda), wild FM, industrial kick
    M_HEXBD, M_HEXSD, M_HEXTM,              // the hexagonal-pad analog kit (bass, snare, toms): tone + noise + click
    M_MACRO,                                // the 24 models of Plaits (sk_macro.h, Mutable Instruments, MIT)
    M_RAM,                                  // live sampler: REC trigs record the track's buffer, PLAY trigs play it
    M_HALO,                                 // chords for pads (sk_halo): TUNE + NOTE a degree, CHRD, PROG, SPRD, WAVE, BLOOM
    M_BREAK,                                // the break slicer (sk_break): SLOT, MODE (SYNC / VARI), SLCE, LEN, DUST, SIDE (PLAY / CHOP)
    // the FX machines (sk_fx): the track takes another one's output (SRC, A) through its effect, MIX (E), SIDE (F:
    // MAIN / MORE); on the MORE side, P_XF, P_XG, P_XA .. P_XE (ACT: what a trig does, P_XE)
    M_FXVERB, M_FXECHO, M_FXBEND, M_FXTAPE, M_FXCODEC,
    M_STRUM,                                // strummed chords on plucked strings (sk_strum): HALO's harmony, a string a note
    M_CHOIR,                                // a sung voice (sk_choir): glottal source, formants, glides, a ribbon, its own space
    M_ALLOY,                                // metallic sounds (sk_alloy): an impact, an object of modes, FM, sines, a comb, a DAC
    M_CHIMERA,                              // the sampler on the bank (sk_chimera, sk_bank): FAMILLE (VARI) and GREFFE
    M_FXFUZZ,                               // v68: an FX machine (sk_fuzz): three bands, a germanium fuzz circuit on each
    M_CUBE,                                 // v74: a dual wavetable voice in a cube of 512 waves (sk_cube)
    M_WEST,                                 // v76: a west coast voice: folder, low-pass gate, pulser, five steps, spring (sk_west)
    M_FXWEFT,                               // v78: an FX machine (sk_weft): Mutable Instruments' Warps, the meta-modulator (MIT)
    M_HOWL,                                 // v81: a guitar held up to a screaming amp, its own chords (sk_howl)
    M_FXSTENCIL,                            // v83: an FX machine (sk_stencil): a stereo delay of zones, our VERB in its repeats
    M_MANTRA,                               // v84: eight voices that breathe and drive each other (sk_mantra), the Lyra-8's homage
    M_RADIO,                                // v87: the radio (sk_radio): four receivers the host tunes, LIVE, LOOP, DIG, the air
    M_EPROM                                 // v91: an analogue VCO clocking an 8-bit ROM of 512 waves (sk_eprom)
};

enum Param {
    P_MACH = 0,
    P_TUNE, P_DEC, P_A, P_B, P_C, P_D, P_E, P_F,                     // SYN
    P_FTYP, P_FREQ, P_RES, P_FENV, P_FDEC, P_DRV, P_BITS, P_SRR,     // FLT
    P_VOL, P_PAN, P_DLY, P_REV, P_LSPD, P_LDEP, P_LDST, P_LWAV,      // AMP / LFO 1
    P_NOTE, P_VEL, P_PROB, P_MICR, P_RTRG, P_RCNT, P_RVEL, P_GATE,   // TRIG
    P_SPC, P_ATK, P_CHOK, P_DUCK,                                    // AMP (RND depth — was the spectral send —, attack, choke group, ducking)
    P_L2SP, P_L2DP, P_L2DS, P_L2WV,                                  // LFO 2
    P_IR, P_IMIX, P_IPRE, P_IDCY, P_IGAT, P_ITON, P_IFB, P_IREV,     // BOX
    P_PNCH,                                                          // AMP: punch (transient at the onset)
    // RAM, the REC side of the machine: source, take length, level, threshold, overdub, input monitor, and the
    // buffer its PLAY trigs read (its own or another track's). Its PLAY side uses TUNE DEC A..E (F: the switch)
    P_RSRC, P_RLEN, P_RLEV, P_RTHR, P_ROVD, P_RMON, P_RBUF,
    // RAM, its PRISM side: spectral resynthesis of the take (dry / resynthesis, oscillators, blur, glide, band centre and
    // width (pass on the right of 12 o'clock, notch on the left), speed of the take under it)
    P_PMIX, P_PVOI, P_PBLR, P_PGLD, P_PCTR, P_PWID, P_PSPD,
    // PRISM v2 (v39): oscillator wave (SINE > TRI > SAW > PULSE), DYN (loud partials richer), octave, spectral warp
    // around the band centre, tempo slices, spectral tilt, scale quantiser on / off
    P_PWAV, P_PDYN, P_POCT, P_PWRP, P_PSLC, P_PTLT, P_PQNT,
    // TONE (v42, projects v10): high-pass and low-pass (12 dB/oct), low shelf (gain, frequency), mid bell (gain,
    // frequency), high shelf (gain, frequency), at the end of the track, after its BOX
    P_HPF, P_LPF, P_LOW, P_LOWF, P_MID, P_MIDF, P_HIGH, P_HIGF,
    // two envelope followers (v42): source, input gain, band, trigger threshold (0 = follower; above, the level
    // crossing it fires an attack / decay envelope), attack, decay, depth (bipolar), destination (the LFO list)
    P_E1SR, P_E1GN, P_E1BD, P_E1TG, P_E1AT, P_E1DC, P_E1DP, P_E1DS,
    P_E2SR, P_E2GN, P_E2BD, P_E2TG, P_E2AT, P_E2DC, P_E2DP, P_E2DS,
    // HALO, its VOICE side (v47, projects v13; F is its switch, CHORD / VOICE): swell, glide (voice leading), mode,
    // inversion, drift, air, width
    P_HSWL, P_HGLD, P_HMOD, P_HINV, P_HDRF, P_HAIR, P_HWID,
    // BREAK, its CHOP side (v50, projects v14; F is its switch, PLAY / CHOP): the chances of another slice, of a reversed
    // one, of a stutter, of a pitch jump, of a silent slice (v51, projects v15: was the ghost notes' weight); the seed of
    // the draws (0 = free); the chance of the same 16th in another slot (v51: was SYNC / VARI, now B)
    P_BRND, P_BREV, P_BSTU, P_BPJM, P_BSKP, P_BSED, P_BSWP,
    // the FX machines, their MORE side (v52, projects v16; F is its switch, MAIN / MORE): five settings whose meaning
    // is the machine's (see sk_fx.h), the last one ACT (what a trig does)
    P_XA, P_XB, P_XC, P_XD, P_XE,
    P_XF, P_XG,                             // v17: two more on the MORE side (VERB: BASS, SHFT; ECHO: PING, DUCK; TAPE: WIDE; CODEC: JOIN)
    // TRIG, its MORE page (v58): the retrig's curve (centre: even; right: the hits close in, faster and faster; left:
    // they spread out), the transposition jump (-12 .. +12, scale degrees when the track is quantised: each trig
    // that has one adds it, the track's notes climb or fall) and its range (1 .. 24 semitones, then back to the start)
    P_RCRV, P_JUMP, P_JRNG,
    // v59 (projects v19): the harmony of HALO and STRUM (FREE: as built; PURE: no clashing extension, no diminished or
    // augmented fifth, an open low register, a note of the last chord that clashes with the new one let go fast;
    // LEAD: PURE, and the upper voices led to the nearest notes of the next chord)
    P_HARM,
    // HALO, its TONE side (with AIR): unison, sub-octave, the voices' low-pass (CUT) and how far each one opens with
    // its swell (OPEN), vibrato, warmth
    P_HUNI, P_HSUB, P_HCUT, P_HOPN, P_HVIB, P_HWRM,
    // STRUM, its PLAY side (with MODE, INV, HARM and WIDE): humanise, accent, ring (the last chord's strings ring on);
    // its STRING side: material, pick, damping, body, palm mute, doubled courses, stiffness
    P_SHUM, P_SACC, P_SRNG, P_SMAT, P_SPCK, P_SDMP, P_SBDY, P_SMUT, P_SDBL, P_SSTF,
    // CHOIR, its VOICE side: swell, formant size, effort, vibrato rate, parts, scoop, drift; its SPACE side (the
    // machine's own reverb): mix, size, decay, damping, modulation, shimmer, pre-delay
    P_CSWL, P_CFRM, P_CEFF, P_CVRT, P_CPRT, P_CSCP, P_CDRF,
    P_CSPC, P_CSIZ, P_CDCY, P_CDMP, P_CMOD, P_CSHM, P_CPRE,
    // v60 (projects v20): HALO and STRUM, their AGE side (a fourth): voice cards out of tune (DTUN), unequal (VARI),
    // a sheen over the top (SHEN), tape dropouts (DROP); STRUM's AIR (the pick's breath, the strings' air)
    P_GDTN, P_GVAR, P_GSHN, P_GDRP, P_SAIR,
    // v61 (projects v21): a machine's side pages, settings whose meaning is the machine's (21; 35 since v63, projects
    // v23); ALLOY's (sk_alloy.h, the names below): IMPACT S1..S7, NOISE S8..S14, FM S15..S21, COLOR S22..S28, SPACE
    // S29..S35
    P_S1, P_S2, P_S3, P_S4, P_S5, P_S6, P_S7, P_S8, P_S9, P_S10, P_S11, P_S12, P_S13, P_S14,
    P_S15, P_S16, P_S17, P_S18, P_S19, P_S20, P_S21,
    P_S22, P_S23, P_S24, P_S25, P_S26, P_S27, P_S28, P_S29, P_S30, P_S31, P_S32, P_S33, P_S34, P_S35,
    // v64 (projects v24): the trig's pan drawn at each hit (RPAN, the TRIG row's MORE page: centre none, to the right
    // a draw on either side, to the left left and right in turn), the track's spread (SPRD, TONE's MORE page) and the
    // frequency under which it stays centred (MONO)
    P_RPAN, P_SPRD, P_SMON,
    // v65 (projects v25): the trig's decay drawn at each hit (RDEC, the TRIG row's MORE page: centre none, to the right a
    // draw at each hit, to the left LOOP, a draw per step of the pattern that comes back with it) and the seed of LOOP's
    // draws (RDSD: a new one each time RDEC leaves its centre to the left); per LFO, SLW (the time the SLEW wave takes to
    // reach each new draw, a share of its cycle), LEN (how many draws the LOOP wave plays before it comes back to the
    // first) and the seed of those draws (a new one when its depth leaves 0, or the LOOP wave is chosen)
    P_RDEC, P_RDSD, P_L1SL, P_L1LN, P_L1SD, P_L2SL, P_L2LN, P_L2SD,
    // v68 (projects v26): the sends to the CHORUS and the PHASER (the FX page's SEND, with DLY and REV)
    P_CHO, P_PHS,
    // v78 (projects v27): 35 more side places (S36 .. S70, after the others: a project saved before keeps its numbers;
    // sideParam) for WEST's whole panel, and the curve of the amplitude envelope (ECRV, the AMP page: LOG .. LIN .. EXP,
    // after Mutable Instruments' Streams; EXP, at its top, as it always was)
    P_S36, P_S37, P_S38, P_S39, P_S40, P_S41, P_S42, P_S43, P_S44, P_S45, P_S46, P_S47, P_S48, P_S49,
    P_S50, P_S51, P_S52, P_S53, P_S54, P_S55, P_S56, P_S57, P_S58, P_S59, P_S60, P_S61, P_S62, P_S63,
    P_S64, P_S65, P_S66, P_S67, P_S68, P_S69, P_S70,
    P_ECRV,
    // v81: DRONE (AMP): the track plays on its own while the transport runs, no trig needed; its trigs change it (a new
    // note, a new chord, their locks) instead of striking it again
    P_DRON,
    // v88: the trig's pitch drawn at each hit (RTUN, the TRIG row's MORE page, beside RDEC: centre none, to the right a
    // draw at each hit, to the left LOOP, a draw per step of the pattern that comes back with it) and the seed of LOOP's
    // draws (RTSD: a new one each time RTUN leaves its centre to the left)
    P_RTUN, P_RTSD,
    // v90 (projects v28): the modulators M1..M4 (the MOD page; they were LFO 1, LFO 2 and the two envelope followers):
    // each its TYPE, the settings its type has beyond those of the LFO (M1, M2: three) or of the follower (M3, M4: two),
    // AMT (all of its routes at once) and three more routes (a destination, a depth); see MOD_SLOT
    P_M1TY, P_M1X1, P_M1X2, P_M1X3, P_M1AM, P_M1D2, P_M1A2, P_M1D3, P_M1A3, P_M1D4, P_M1A4,
    P_M2TY, P_M2X1, P_M2X2, P_M2X3, P_M2AM, P_M2D2, P_M2A2, P_M2D3, P_M2A3, P_M2D4, P_M2A4,
    P_M3TY, P_M3X1, P_M3X2, P_M3AM, P_M3D2, P_M3A2, P_M3D3, P_M3A3, P_M3D4, P_M3A4,
    P_M4TY, P_M4X1, P_M4X2, P_M4AM, P_M4D2, P_M4A2, P_M4D3, P_M4A3, P_M4D4, P_M4A4,
    NUM_PARAMS
};
// (0.11.0, IMPAKT's) the side places: S1 .. S35, then S36 .. S70 (WEST's panel)
enum { NUM_SIDES_A = P_S35 - P_S1 + 1, NUM_SIDES_K = NUM_SIDES_A + (P_S70 - P_S36 + 1) };
inline int  sideParam (int q) { return q < NUM_SIDES_A ? P_S1 + q : P_S36 + (q - NUM_SIDES_A); }
enum { WTF_LIVE = 0, WTF_LOOMND = 1, WTF_LFO = 2, WTF_MODES = 3, WTF_LENS = 13, WTF_WAVES = 8, WTF_SYNCS = 14, WTF_TRIGS = 3 };
static const int WTF_LEN[WTF_LENS] = { 1, 2, 3, 4, 5, 6, 7, 8, 12, 16, 24, 32, 64 };
static const int WTF_SYNC[WTF_SYNCS] = { 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 128, 256 };

// ---- CHOIR's SPACE: the VERB machine's network (IMPAKT sk_fx.h, its VERB part; the memory sized for it alone)
enum {
    FX_MEM = 1 << 19,                // floats (2 MB): the VERB's lines at 48 kHz, unshrunk
    FX_VL = 8, FX_VG = 4, FX_VSH = 4, FX_CHUNK = 32
};
static_assert ((int) CHUNK == (int) FX_CHUNK, "the FX side runs on the engine's chunks");
struct FxState
{
    int    kind;
    float  sr;
    int    trig; float trigVel, trigNote;
    float  gate, gEnv, gPeak;
    int    gest; double gestLeft; float gestF;
    Rng    rng;
    int    vLmax, vLmask, vPre0, vPreMask, vAp0, vApMax, vApMask, vSh0, vShMask, vW, vPreW, vGq;
    float  vDSm[FX_VL], vASm[FX_VL], vLp[FX_VL], vHp[FX_VL], vLo[FX_VL], vGr[FX_VL][FX_VG];
    float  vShF[FX_VSH];
    float  vPh, vGPh, vShPh, vShMix, vPreSm, vFrz, vRev, vRvAge, vHpIn[2], vTlo[2], vRt, vSize;
    float  mem[FX_MEM];
};

// ---- a voice: the fields EPROM, HALO and CHOIR use (IMPAKT's Voice, reduced)
struct Voice
{
    int   active;
    int   machine;
    float vel;
    float note;          // semitone offset from NOTE
    float holdSec;       // gate hold
    u32   ns;            // samples since trigger
    float level;         // envelope level (for end-of-voice detection)
    float aenv; int astage; float aHoldLeft; float ecrv;
    float hrel;
    Rng   rng;
    HalfbandDown<80> os2;
    HaloState hs;
    ChoirState cs;
    AgeFx ag;
    EpromState ep;
    int   ti;
    int   quant;         // pitch quantiser on for this voice's track
    // (0.2.0) SY·RAW and the HEX kit (sk_kit.cpp): their oscillators' phases, the HEX ladder, their envelopes, the
    // AC coupling of SY·RAW's source
    float ph[8];
    float hx[12];
    float penv, menv, cenv, ienv;
    float acI1, acI2;
    // (0.11.0) WEST (sk_west.cpp, unchanged): its state; a key held (hold), let go (gateShut)
    int   hold, gateShut;
    int   padHeld, sus;             // (WEST: held by its key, or until the next trig: an endless pulser, a drone)
    WestState ws;
};

// ---- a track: the fields they use
struct Track
{
    float p[NUM_PARAMS];
    int   mute;
    Voice voice[2];
    int   cur;
    int   hProg, hWalk;
    HaloWide wide;
    int   ribOn;
    float ribSemis, ribExpr;
    u32   chordPc;
    int   chordRoot;
    int   cvOn;
    float cvMix, cvQuiet;
    int   wsNext;                   // (0.11.0) WEST: the step its sequence plays next
    float wsShake;                  // WEST: its spring knocked by a trig
};

// the scale quantiser (IMPAKT sk_vintage.cpp)
float qPitch (float st, float baseHz, u32 mask);
float qInterval (float st, int semi, float baseHz, u32 mask);

class Engine
{
public:
    float  sr = 48000.0f, bpm = 120.0f;
    int    running = 0;
    double now = 0.0, clockAnchor = 0.0, posAnchor = 0.0;    // samples rendered; the tempo's anchor (samples, 16ths)
    Track  tr[NUM_TRACKS];
    FxState fx[NUM_TRACKS];                                   // CHOIR's SPACE: the network of a track that sings
    float  wa[CHUNK], wb[CHUNK];
    // the scale quantiser: its notes (pitch classes, bit 0 = C), the track whose chord it follows (-1: none)
    u32    scaleMask = 0xFFFu;
    int    qsrc = -1;
    u32  quantMask() const;
    u32  harmMask (int ti) const;
    int  harmRoot (int ti) const;
    // (the screen's views of machines KOLLEKTIV does not carry: empty)
    void strumInfo (int, float*) const {}
    void mantraInfo (int, float*) const {}
    void howlInfo (int, float*) const {}

    // EPROM
    void epromTrigger (Voice& v, const float* P);
    void epromRender (Voice& v, const float* P, float tuneSt, int n, float* out);
    void epromInfo (int ti, float* out);
    // HALO
    int  haloChord (Voice& v, const float* P, float tuneRaw, u32 qm, float* notes, int* key, const int* cmp);
    void haloAssign (Voice& v, const float* P, const float* notes, int m, bool trig);
    void haloProg (Voice& v, const float* P);
    void haloTrigger (Voice& v, const float* P);
    void haloRender (Voice& v, const float* P, float tuneRaw, u32 qm, int n, float* out);
    void ageReset (Voice& v);
    void ageFx (Voice& v, const float* P, int n, float* out);
    void haloWide (Track& t, const float* P, const float* x, float* side, int n);
    void haloInfo (int ti, float* out) const;
    // CHOIR
    void choirTrigger (Voice& v, const float* P);
    void choirRender (Voice& v, const float* P, float tuneRaw, float tuneSt, u32 qm, int n, float* out);
    void choirSpace (Track& t, int ti, const float* P, float* out, float* side, int n);
    void choirInfo (int ti, float* out) const;
    // (0.2.0) SY·RAW (kv_impakt.cpp, from IMPAKT sk_engine.cpp) and the HEX kit (sk_kit.cpp, unchanged)
    float acA1 = 0.0f, acA2 = 0.0f, acA3 = 0.0f;
    void syrawRender (Voice& v, const float* P, float tuneSt, int n, float* out);
    void hexTrigger (Voice& v, const float* P);
    void hexRender (Voice& v, const float* P, float tuneRaw, u32 qm, int n, float* out);
    // (0.11.0) WEST (sk_west.cpp, unchanged): its voice, its spring on the track, the screen; a trig from a key (padHit),
    // a step's length in samples (KOLLEKTIV's tracks: one speed)
    int  padHit = 0;
    double samplesPerStep (const Track&) const { return (double) sr * 60.0 / (double) bpm / 4.0; }
    void westTrigger (Voice& v, const float* P);
    void westRender (Voice& v, const float* P, float tuneSt, int n, float* out);
    void westSpace (Track& t, int ti, const float* P, float* out, float* side, int n);
    void westInfo (int ti, float* out);
    // the VERB network
    void fxSetup (FxState& f, int m);
    void fxVerb (FxState& f, const float* P, const float* xL, const float* xR, const float* g, float* wL, float* wR, int n);
};

} // namespace sk

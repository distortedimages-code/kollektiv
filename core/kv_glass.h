// GLASS (0.15.0; 0.16.0: its strings modal, its bodies convolved): an homage to Philip Glass's sound and processes, on
// one track. Strings as Reason's Friktion makes them: a string's modes (up to 64, each its own damping: the highs die
// first), a bow whose friction against them is solved each sample (McIntyre, Schumacher and Woodhouse's curve), rosin,
// a player (a bow pushed and pulled, its speed and weight never quite still, a vibrato that comes in late and
// wanders, intonation a few cents off); the bridge into a wooden body: violin, viola, cello, a convolution with a
// response built of hundreds of modes (their measured low ones, a bridge hill, a dense irregular top, each
// microphone its own). Plucked (PIZZ); a felt piano (stiff strings, a thick felt hammer, a soundboard convolved); a
// combo organ. A small room (eight lines, moving a little), the microphone close.
// Its PROCESS plays what it is given as Glass would: the note's chord in the jam's scale, broken, in three against
// two, growing and shrinking (the additive process), oscillating, cycling; a progression of its own if asked; played
// by people (a little late, a little early, never twice the same).
#pragma once

namespace kv {

constexpr int GL_VOICES = 32, GL_DL = 2048, GL_DM = GL_DL - 1, GL_HELD = 8, GL_EXC = 1024, GL_NM = 176;

// a body's convolution: a head (32-sample blocks, FFT 64: taps 0-255, no latency), a tail (256-sample blocks, FFT
// 512: taps 256 on, ready a block ahead), two outputs (two microphones); its response built in the background
constexpr int CV_HB = 32, CV_HN = 64, CV_HK = 33, CV_HP = 8, CV_TB = 256, CV_TN = 512, CV_TK = 257, CV_TP = 31, CV_LEN = 8192;
struct GlConv
{
    int len = 0, tp = 0, ready = 0;
    float hHr[2][CV_HP][CV_HK], hHi[2][CV_HP][CV_HK];
    float hTr[2][CV_TP][CV_TK], hTi[2][CV_TP][CV_TK];
    float xHr[CV_HP][CV_HK], xHi[CV_HP][CV_HK]; int hPos = 0;
    float xTr[CV_TP][CV_TK], xTi[CV_TP][CV_TK]; int tPos = 0;
    float inH[CV_HN], inT[CV_TN]; int tFill = 0;
    float outT[2][CV_TB];
    // the response being built: its taps, where the building is (modes, then the spectra), what it is for
    float ir[2][CV_LEN];
    int bStage = 0, bMode = 0, bNModes = 0, bPart = 0, bLen = 0, stable = 0; unsigned bRnd = 1u;
    float want = -1.0f, building = -1.0f, sig = -1.0f;
    float lvl = 0.0f, xf = 0.0f; int quiet = 1 << 30;     // (xf: from dry to the body, the first time it is ready)
};

struct GlVoice
{
    int on = 0;                         // 0 free, 1 playing, 2 let go (ringing out)
    int type = 0, body = 0, key = -1, chord = 0;
    float midi = 60.0f, f0 = 261.6f, vel = 0.8f, gain = 1.0f;
    float hold = 0.0f, age = 0.0f, wait = 0.0f, lvl = 0.0f;
    unsigned rnd = 1u;
    // the string's modes: their coefficients (2 r cos w, r^2), their states (displacements), their shapes at the bow
    // and their slopes at the bridge, their frequencies (radians a sample) and dampings (for the vibrato, the release)
    int nm = 0;
    float c1[GL_NM], c2[GL_NM], y1[GL_NM], y2[GL_NM], phi[GL_NM], psi[GL_NM], w[GL_NM], sg[GL_NM], yp[GL_NM];
    float gk = 1.0f, pf = 1.0f, relK = 1.0f;
    // the bow: its speed (signed: pushed, pulled), its force, their targets, the player's wandering
    float vb = 0.0f, F = 0.0f, vbS = 0.0f, Fs = 0.0f, att = 0.01f, nz1 = 0.0f, nz2 = 0.0f, drift = 0.0f, wob = 0.0f, wobF = 0.0f;
    float bowLeft = 3.0f, chg = 0.0f;   // (the bow left before it must turn; a turn under way)
    float vibPh = 0.0f, vibRate = 5.5f, vibDepth = 0.0f, vibOn = 0.3f, vibW = 0.0f, cents = 0.0f, outK = 1.0f, beta = 0.1f;
    // the pluck, the hammer: what goes into the string(s)
    float exc[GL_EXC]; int excN = 0;
    // the piano: three strings (a delay loop each: its integer delay, fractional all-pass, stiffness all-passes, loss)
    float dA[3][GL_DL]; int dw = 0, ns = 2;
    int pI[3] = { 10, 10, 10 }; float pc[3] = {}, pfx[3] = {}, pfy[3] = {};
    int dsM = 0; float dsa = 0.0f, dsx[3][4] = {}, dsy[3][4] = {};
    float lpc = 0.2f, lp[3] = {}, pg = 0.999f, pgRel = 0.99f, thump = 0.0f, swish = 0.0f, mech = 0.0f, mlp = 0.0f;
    // the organ: its footages' phases, its tone
    float oph[5] = {}, olp = 0.0f, olp2 = 0.0f, oenv = 0.0f, click = 0.0f;
    // a voice taken while it still sounds: its 8 ms fade, then the note waiting for it
    float fade = 0.0f; int pend = 0;
    float pMidi = 60.0f, pVel = 0.8f, pDur = 0.0f, pWait = 0.0f, pGain = 1.0f, pDir = 1.0f; int pChord = 0, pBody = 0, pKey = -1;
};

struct GlHeld { int key, midi; float vel, left; };

struct Glass
{
    GlVoice v[GL_VOICES];
    GlConv body[4];
    GlHeld h[GL_HELD]; int nh = 0;
    double start = 0.0; int chordOn = 0;     // the chord's start (in 16ths), one sounding
    long lastA = -1, lastB = -1;             // the last ticks played (line A; line B: 3:2's lower line)
    int progI = -1, fig = -1, bassDue = 0;   // (the progression's place, the figure: their changes; OSCILLATE's bass to come)
    float tickPh = 0.0f, bowDir = 1.0f, phrase = 0.0f;
    // the room: early reflections, eight lines
    float er[4096]; int erW = 0;
    float fd[8][2048]; int fdW = 0; float fdLP[8] = {}, modPh = 0.0f, micLP[2] = {}, inLP = 0.0f;
    float lvl = 0.0f, bodyLvl[4] = {};
    unsigned rnd = 0x51f15e5u; int age = 0;
};

void glInit (Glass& g);
void glStart (Glass& g, const float* kp, int midi, int key, float vel, float holdSec, unsigned mask, double pos16, float sr);
void glRelease (Glass& g, int key);
void glAllOff (Glass& g);
void glRender (Glass& g, const float* kp, float* mid, float* side, int n, float sr, double pos16, float spb, unsigned mask);

} // namespace kv

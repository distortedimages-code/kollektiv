// GLASS (0.15.0): an homage to Philip Glass's sound and processes, on one track. Physically modelled strings in the
// spirit of Reason's Friktion: a string (a digital waveguide: the loop to the finger, the loop to the bridge) under a
// bow whose friction is solved each sample (McIntyre, Schumacher and Woodhouse's hyperbolic curve), rosin in it, a
// player's vibrato and intonation, the bridge into a wooden body (violin, viola, cello: their measured low modes, a
// dense irregular top); or the same string plucked (PIZZ); a felt piano (two strings a note, stiff: their partials
// stretched by all-passes, a hammer of thick felt that stays soft, the mechanism's noises, a soundboard); a combo organ
// (a Farfisa's footages, its tabs, its vibrato, its key click). A small room, the microphone close.
// Its PROCESS plays what it is given as Glass would: the note's chord in the jam's scale, broken, in three against
// two, growing and shrinking (the additive process), oscillating, cycling; and, if asked, a progression of its own.
#pragma once

namespace kv {

constexpr int GL_VOICES = 20, GL_DL = 2048, GL_DM = GL_DL - 1, GL_MODES = 28, GL_HELD = 8, GL_EXC = 1024;

// a body: its modes (two-pole resonators, a peak gain of one each, then their gains)
struct GlBody
{
    int n = 0; float sig = -1.0f;
    float b0[GL_MODES], a1[GL_MODES], a2[GL_MODES], g[GL_MODES], y1[GL_MODES], y2[GL_MODES];
    float x1 = 0.0f, x2 = 0.0f, direct = 0.0f, norm = 1.0f, lvl = 0.0f;
    int quiet = 0;                      // (samples since anything came in: past a second, it rests)
};

struct GlVoice
{
    int on = 0;                         // 0 free, 1 playing, 2 let go (ringing out)
    int type = 0, body = 0, key = -1, chord = 0;
    float midi = 60.0f, f0 = 261.6f, vel = 0.8f, pan = 0.0f, gain = 1.0f;
    float hold = 0.0f, age = 0.0f, wait = 0.0f, lvl = 0.0f, quiet = 0.0f;
    unsigned rnd = 1u;
    // the string's two loops (bowed, PIZZ: to the finger, to the bridge; the piano: its two strings)
    float dA[GL_DL], dB[GL_DL]; int w = 0;
    float P = 100.0f, beta = 0.1f; int DbI = 10;
    float apx = 0.0f, apy = 0.0f, lx1 = 0.0f, lx2 = 0.0f, g = 0.99f, b0 = 0.2f, gRel = 0.9f, elp = 0.0f, eDel = 0.0f;
    // the bow
    float vb = 0.0f, F = 0.0f, vbS = 0.0f, Fs = 0.0f, att = 0.01f, nz1 = 0.0f, nz2 = 0.0f, drift = 0.0f;
    float vibPh = 0.0f, vibRate = 5.5f, vibDepth = 0.0f, vibOn = 0.3f, cents = 0.0f, outK = 1.0f;
    // the pluck, the hammer: what goes into the string(s)
    float exc[GL_EXC]; int excN = 0;
    // the piano: each string's integer delay, its fractional all-pass, its stiffness (M all-passes), its loss
    int pI[2] = { 10, 10 }; float pc[2] = { 0.0f, 0.0f }, pfx[2] = { 0.0f, 0.0f }, pfy[2] = { 0.0f, 0.0f };
    int dsM = 0; float dsa = 0.0f, dsx[2][4] = {}, dsy[2][4] = {};
    float lpc = 0.2f, lp[2] = { 0.0f, 0.0f }, pg = 0.999f, pgRel = 0.99f, thump = 0.0f, swish = 0.0f, mech = 0.0f, mlp = 0.0f;
    // the organ: its footages' phases, its tone
    float oph[5] = {}, olp = 0.0f, olp2 = 0.0f, oenv = 0.0f, click = 0.0f;
    // a voice taken while it still sounds: its 3 ms fade, then the note waiting for it
    float fade = 0.0f; int pend = 0;
    float pMidi = 60.0f, pVel = 0.8f, pDur = 0.0f, pWait = 0.0f, pPan = 0.0f, pGain = 1.0f; int pChord = 0, pBody = 0, pKey = -1;
};

struct GlHeld { int key, midi; float vel, left; };

struct Glass
{
    GlVoice v[GL_VOICES];
    GlBody body[4];
    GlHeld h[GL_HELD]; int nh = 0;
    double start = 0.0; int chordOn = 0;     // the chord's start (in 16ths), one sounding
    long lastA = -1, lastB = -1;             // the last ticks played (line A; line B: 3:2's lower line)
    int progI = -1, fig = -1, bassDue = 0;   // (the progression's place, the figure: their changes; OSCILLATE's bass to come)
    float tickPh = 0.0f;                     // (for the screen: the figure's place)
    // the room: early reflections, a short diffuse tail
    float er[4096]; int erW = 0;
    float fd[4][1280]; int fdW = 0; float fdLP[4] = {}, roomLP = 0.0f, micLP[2] = {};
    float lvl = 0.0f, bodyLvl[4] = {};
    unsigned rnd = 0x51f15e5u; int age = 0;
};

void glInit (Glass& g);
void glStart (Glass& g, const float* kp, int midi, int key, float vel, float holdSec, unsigned mask, double pos16, float sr);
void glRelease (Glass& g, int key);
void glAllOff (Glass& g);
void glRender (Glass& g, const float* kp, float* mid, float* side, int n, float sr, double pos16, float spb, unsigned mask);

} // namespace kv

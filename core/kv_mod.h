// KOLLEKTIV — MOD: each track's four modulators (kv_mod.cpp), after IMPAKT's (v90)
#pragma once

namespace kv {

enum { MOD_N = 4, MOD_SLOTS = 8, MOD_ROUTES = 4, MOD_KEYS = 16 };     // (a modulator's keys: its 8 settings, TYPE 8, AMT 9)
enum { MT_WAVE = 0, MT_RAND, MT_ENV, MT_FOLLOW, MT_COUNT };
enum { MK_TYPE = 8, MK_AMT = 9 };
// where a route lands: a space (1 IMPAKT's settings, 2 a machine's knobs, 3 the strip, 4 the FX, 5 the project's,
// 6 a modulator's own) and a key, as space * 1024 + key; 0: nowhere
enum { MS_IP = 1, MS_KP, MS_ST, MS_FX, MS_G, MS_MD };
struct ModRoute { int dest = 0; float depth = 0.0f; int uni = 0; };

struct ModState
{
    double ph = 0.0;                    // WAVE: its phase (cycles); RANDOM: its clock (draws)
    float val = 0.0f, out = 0.0f;       // its value now (before and after SLEW / SMOOTH)
    int lastHits = -1;
    float env = 0.0f, lp = 0.0f, fast = 0.0f, ad = 0.0f; int stage = 0, held = 0;   // ENV, FOLLOW
    float pkVal = 0.0f;                 // (the screen's: its highest since the last report)
};

// what the modulators hear and know, a chunk at a time: where the song is (16ths), a 16th in samples, the rate, the
// chunk's length, the tracks' sound of the last chunk (and the master's: [8]), their notes so far (hits), their last
// velocity, their gates
struct ModCtx { double pos16; float spb, sr; int n, t; const float* audio[9]; const int* hits; const float* vel; const int* gate; };

// a modulator's value this chunk (its settings as modulated: s[0..7]); uni: it is natively 0..1 (else -1..1)
float modTick (ModState& st, int type, const float* s, const ModCtx& c, int& uni);

} // namespace kv

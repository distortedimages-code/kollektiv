// KOLLEKTIV — 909·OVR: an overvolted 1983-style drum machine (kv_909.cpp)
#pragma once
#include "Oversampler.h"

namespace kv {

enum { V9_VOICES = 12, V9_PADS = 16, V9_KP = 48 };
// the voices (each instrument its own: a new hit retriggers it), the pads that play them
enum { V9_BD = 0, V9_SD, V9_LT, V9_MT, V9_HT, V9_RIM, V9_CP, V9_CH, V9_OH, V9_CY, V9_RD, V9_ZAP };

struct V9Voice
{
    int on = 0, var = 0; float t = 0.0f;           // playing, its variant (KICK LONG, SNARE TIGHT, PEDAL, BELL), its time (s)
    float amp = 1.0f, acc = 0.0f;                 // the hit's level (DYNAMICS), its accent
    float ph[6] = { 0, 0, 0, 0, 0, 0 };           // its oscillators' phases
    float y = 0.0f, env = 0.0f, choke = 1.0f;     // its last output (the feedback's), its level now, a choke's fade
    float s[8] = { 0, 0, 0, 0, 0, 0, 0, 0 };      // its filters' states
    unsigned rng = 1u;
};
struct V909
{
    V9Voice v[V9_VOICES];
    float bus = 0.0f, fast = 0.0f, slow = 0.0f;   // the mix's last sample (the feedback's), PUNCH's followers
    dsp::Oversampler os;                          // SATURATE, 4x
    float lvl[V9_VOICES];                         // (the screen's: each voice's level)
};

void v9Init (V909& d);
void v9Start (V909& d, const float* kp, int pad, float vel);
void v9Render (V909& d, const float* kp, float* out, int n, float sr);

} // namespace kv

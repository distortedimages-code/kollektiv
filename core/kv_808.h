// KOLLEKTIV — 808·OVR (kv_808.cpp) and SDS·8 (kv_sds.cpp): two more drum machines on sixteen pads
#pragma once
#include "Oversampler.h"

namespace kv {

// ---- 808·OVR: eleven voices (the original's channels: a switch shares TOM / CONGA, RIM / CLAVES, CLAP / MARACAS)
enum { V8_VOICES = 11, V8_PADS = 16 };
enum { V8_BD = 0, V8_SD, V8_LT, V8_MT, V8_HT, V8_RS, V8_CP, V8_CH, V8_OH, V8_CY, V8_CB };
struct V8Voice
{
    int on = 0, var = 0; float t = 0.0f, amp = 1.0f, acc = 0.0f;
    float ph[6] = { 0, 0, 0, 0, 0, 0 };
    float y = 0.0f, choke = 1.0f;
    float s[8] = { 0, 0, 0, 0, 0, 0, 0, 0 };
    unsigned rng = 1u;
};
struct V808
{
    V8Voice v[V8_VOICES];
    float bus = 0.0f, fast = 0.0f, slow = 0.0f;
    dsp::Oversampler os;
    float lvl[V8_VOICES];
};
void v8Init (V808& d);
void v8Start (V808& d, const float* kp, int pad, float vel);
void v8Render (V808& d, const float* kp, float* out, int n, float sr);

// ---- SDS·8: Simmons' five channels (MIFM1's SDS voice: a triangle core, BEND, noise through a four-pole ladder,
// CLICK, BALANCE, an OTA), the toms on three voices in turn, a PERC voice; the brain's gated room
enum { SD_VOICES = 6, SD_PADS = 16, SD_ROOM = 4096 };
struct SdVoice
{
    int on = 0, model = 0;
    float note = 0.0f, hit = 0.75f;     // its pitch (semitones over its channel's), the pad's strength
    float ph = 0.0f, rc = 0.0f, ph2 = 0.0f, rc2 = 0.0f;   // the triangle and its RC, the second skin's
    float et = 0.0f, en = 0.0f, ec = 0.0f; int at = 0, an = 0, ab = 0, hold = 0;
    float bend = 0.0f, s[4] = { 0, 0, 0, 0 }, pulse = 0.0f, jit = 0.0f, lvl = 1.0f;
    float dcx = 0.0f, dcy = 0.0f;
    // (0.13.0) the modulator (its phase, its envelope), the tone's last sample (SELF FM), the bent core's cycle, the
    // rail's noise, the noise's last sample (NOISE FM), the accent
    float mph = 0.0f, em = 0.0f, fb = 0.0f, cyc = 1.0f, rail = 0.0f, nzp = 0.0f, acc = 0.0f;
    unsigned rnd = 1u;
};
struct SDS8
{
    SdVoice v[SD_VOICES];
    int nextTom = 0;
    float drift = 0.0f, dtarget = 0.0f; int dcount = 0; unsigned rnd = 0x51D5u;
    // the room: four combs, two all-passes; its gate (open while the hits come), its length
    float comb[4][SD_ROOM], cl[4], ap[2][1024]; int cw[4], aw[2];
    float gate = 0.0f; int gateLeft = 0;
    float lvl[SD_VOICES];
    // (0.13.0) VOLT: the kit's last chunk (FB FM, FB AM), PUNCH's followers, SATURATE's oversampler
    float bus[64]; int busN = 0;
    float fast = 0.0f, slow = 0.0f;
    dsp::Oversampler os;
};
void sdInit (SDS8& d);
void sdStart (SDS8& d, const float* kp, int pad, float vel, unsigned scaleMask);
void sdRender (SDS8& d, const float* kp, float* mid, float* side, int n, float sr);

} // namespace kv

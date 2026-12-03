// KOLLEKTIV — FX: each track's insert chain, between its machine and its strip (kv_fx.cpp)
#pragma once

namespace kv {

enum { FX_N = 32 };
// a track's FX settings (0..1 each), four pages of eight
enum FxParam {
    FW_SRC = 0, FW_ALGO, FW_TIMB, FW_DRVA, FW_DRVB, FW_PITCH, FW_MIX, FW_HEAR,     // WARP
    FB_CLOCK = 8, FB_BITS, FB_MASK, FB_SHAPE, FB_BATT, FB_BAND, FB_MIX,           // BITS
    FG_CHANCE = 16, FG_SIZE, FG_BEND, FG_DROP, FG_MIX,                            // GLITCH
    FD_MODEL = 24, FD_DRIVE, FD_BIAS, FD_SAG, FD_TONE, FD_LOWS, FD_MIX, FD_LEVEL  // DIRT
};
enum { FW_SRCS = 12, FB_CLOCKS = 11, FB_MASKS = 12, FB_SHAPES = 6, FG_SIZES = 6, FD_MODELS = 9 };

// what the chain needs of the rest: the rate, a 16th in samples, where the song is (in 16ths, at the chunk's start),
// whether it plays, the tracks' machines as they sounded before their strips (WARP's modulators)
struct FxCtx { float sr, spb; double pos16; int playing; float* const* dry; };

struct TrackFx;
TrackFx* fxNew (float sr, int t);
void fxProcess (TrackFx* f, const float* P, float note, float* mid, float* side, int n, const FxCtx& c);
int  fxWarpTrack (const float* P);      // the track WARP takes as its modulator (-1: none, or its oscillator)
bool fxWarpEats (const float* P);       // and whether that track is heard only through WARP
void fxInfo (TrackFx* f, float* out);   // the screen's: 8 numbers (see kv_fx.cpp)

} // namespace kv

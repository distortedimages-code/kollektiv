// KOLLEKTIV — Warps' modulator (core/mi/warps, Emilie Gillet, MIT) behind a small C interface, at 44.1 kHz, as MIFM1
// plays it (firmware/mi/mi_warps.cc, MPL-2.0, Yoann): the tables made for 44.1 kHz, its cross-modulations at 6x
// through 72-tap converters (flat to 12 kHz), no vocoder.
//
// Its inputs are 16-bit words on the module: here a 1-LSB dither keeps its filters out of the subnormals in a silence,
// and the track goes in at -3 dB, softly limited (a loud track would otherwise clip the word).
//
// (c) Yoann — GPL-3.0 (KOLLEKTIV), the wrapper after MIFM1's (MPL-2.0); Warps MIT.
#include <new>
#include <cmath>
#include "warps/dsp/modulator.h"

namespace {

const unsigned kFrames = 32;             // a Process call (KOLLEKTIV's chunk)

struct KvWarps {
  warps::Modulator modulator;
  warps::ShortFrame in[kFrames], out[kFrames];
  unsigned dither;
};

inline short toShort (float x, unsigned* seed)
{
  *seed = *seed * 1664525u + 1013904223u;
  x = x / (1.0f + 0.25f * std::fabs (x));          // (a soft knee near the top: a hot track rounds, it never wraps)
  x = x * 0.7071f * 32767.0f + ((*seed >> 31) ? 0.5f : -0.5f);
  if (x > 32767.0f) x = 32767.0f;
  if (x < -32767.0f) x = -32767.0f;
  return static_cast<short> (x + (x >= 0.0f ? 0.5f : -0.5f));
}

}  // namespace

extern "C" {

unsigned kvw_size (void) { return sizeof (KvWarps); }

void kvw_init (void* mem, float sr)
{
  KvWarps* w = new (mem) KvWarps();
  w->modulator.Init (sr);
  warps::Parameters* p = w->modulator.mutable_parameters();
  p->channel_drive[0] = 0.6f;
  p->channel_drive[1] = 0.6f;
  p->modulation_algorithm = 0.0f;
  p->modulation_parameter = 0.5f;
  p->frequency_shift_pot = 0.5f;
  p->frequency_shift_cv = 0.0f;
  p->phase_shift = 0.0f;
  p->note = 48.0f;
  p->carrier_shape = 0;
  w->modulator.set_easter_egg (false);
  w->modulator.set_eco (false);
  w->dither = 0x2545F491u;
}

// algorithm: 0..1 over the six cross-modulations (the module's 0..0.625); osc: 0 the carrier is `car`, 1..3 Warps' own
// oscillator (sine, triangle, saw) at `note`, `car` then its phase modulation
void kvw_set (void* v, float algorithm, float timbre, float level1, float level2, int osc, float note)
{
  KvWarps* w = static_cast<KvWarps*> (v);
  warps::Parameters* p = w->modulator.mutable_parameters();
  p->modulation_algorithm = (algorithm < 0.0f ? 0.0f : algorithm > 1.0f ? 1.0f : algorithm) * 0.625f;
  p->modulation_parameter = timbre < 0.0f ? 0.0f : timbre > 1.0f ? 1.0f : timbre;
  p->channel_drive[0] = level1;
  p->channel_drive[1] = level2;
  p->carrier_shape = osc < 0 ? 0 : osc > 3 ? 3 : osc;
  p->note = note < 0.0f ? 0.0f : note > 127.0f ? 127.0f : note;
}

void kvw_render (void* v, const float* car, const float* mod, float* out, unsigned n)
{
  KvWarps* w = static_cast<KvWarps*> (v);
  for (unsigned at = 0; at < n; at += kFrames)
  {
    const unsigned len = n - at < kFrames ? n - at : kFrames;
    for (unsigned i = 0; i < len; ++i)
    {
      w->in[i].l = toShort (car[at + i], &w->dither);
      w->in[i].r = toShort (mod[at + i], &w->dither);
    }
    w->modulator.Process (w->in, w->out, len);
    for (unsigned i = 0; i < len; ++i) out[at + i] = static_cast<float> (w->out[i].l) * (1.4142f / 32768.0f);
  }
}

}  // extern "C"

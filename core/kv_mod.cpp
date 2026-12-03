// KOLLEKTIV — MOD: each track's four modulators, after IMPAKT's (v90). Each one of a TYPE:
//
//   WAVE    an LFO reading IMPAKT's palette of 64 waves (sk_lfo_tables: classic shapes, more shapes, steps, gates,
//           grooves, accents, glitch, organic; the rhythmic ones 16-step patterns, so at 1 BAR each step lands on a
//           16th). RATE on the tempo (1/16 to 16 bars a cycle) or free (0.02 to 40 Hz); PHASE; SLEW; MODE: FREE
//           (its place from the song's: every player hears it the same), RETRIG (from each of the track's notes), ONE
//           (once from a note, then it holds)
//   RANDOM  a draw at each step of its RATE (or each note): LEN draws that come round again, VARI the chance a draw
//           changes as they come round, SMOOTH the glide between them; from a SEED, the same on every player
//   ENV     an envelope the notes fire (the track's own or another's): ATTACK, DECAY, SUSTAIN (while the note is
//           held), RELEASE, CURVE, VEL (how much the velocity weighs)
//   FOLLOW  an envelope follower (the Analog Heat's): what a track sounds (or the master), its GAIN, its TILT (the
//           lows or the highs heard more), THRESHOLD (under it nothing, over it the rest of the way), ATTACK, RELEASE,
//           and MODE: FOLLOW, or TRIG (crossing the threshold fires an attack / release envelope)
//
// (c) Yoann — GPL-3.0. The waves are IMPAKT's (tools/gen_lfo_tables.py there).
#include "kv_mod.h"
#include "sk_math.h"
#include "sk_lfo_tables.h"

namespace kv {

using sk::clampf; using sk::absf; using sk::maxf; using sk::minf; using sk::idxOf; using sk::exp2f_; using sk::expf_; using sk::powf_;

namespace {
const int SYNC_LEN[13] = { 1, 2, 3, 4, 6, 8, 12, 16, 32, 48, 64, 128, 256 };      // a cycle, in 16ths
const int RAND_LEN[9] = { 0, 2, 3, 4, 6, 8, 12, 16, 32 };                          // 0: FREE (never round again)
inline unsigned hash32 (unsigned x) { x ^= x >> 16; x *= 0x7FEB352Du; x ^= x >> 15; x *= 0x846CA68Bu; x ^= x >> 16; return x; }
inline float h01 (unsigned a, unsigned b, unsigned c) { return (float) (hash32 (a * 0x9E3779B9u ^ hash32 (b * 0x85EBCA6Bu ^ hash32 (c + 0x27d4eb2du))) >> 8) * (1.0f / 16777216.0f); }
inline float dbg (float db) { return exp2f_ (db * 0.16609640f); }
inline float coef (float sec, int n, float sr) { return 1.0f - expf_ (-(float) n / maxf (sec * sr, 1.0f)); }
}

float modTick (ModState& st, int type, const float* s, const ModCtx& c, int& uni)
{
    const int self = c.t;
    float v = 0.0f;
    uni = 0;
    switch (type)
    {
        default:
        case MT_WAVE:
        {
            const int mode = idxOf (s[5], 3), w = idxOf (s[1], sk::WLFO_WAVES);
            const bool sync = s[3] < 0.5f;
            const bool hit = c.hits[self] != st.lastHits;
            double ph;
            if (sync)
            {
                const double len = (double) SYNC_LEN[idxOf (s[0], 13)];
                if (mode == 0) ph = c.pos16 / len;
                else { if (hit) st.ph = c.pos16; ph = (c.pos16 - st.ph) / len; }
            }
            else
            {
                const float hz = 0.02f * powf_ (2000.0f, s[0]);
                if (hit && mode) st.ph = 0.0;
                st.ph += (double) (hz * (float) c.n / c.sr);
                ph = st.ph;
            }
            if (mode == 2 && ph >= 1.0) ph = 0.99999;
            double x = ph + (double) s[2];
            x -= (double) (long long) x; if (x < 0.0) x += 1.0;
            const float fi = (float) x * (float) sk::WLFO_LEN;
            const int i0 = (int) fi & (sk::WLFO_LEN - 1), i1 = (i0 + 1) & (sk::WLFO_LEN - 1);
            const float a = (float) sk::WLFO_TABLE[w][i0], b = (float) sk::WLFO_TABLE[w][i1];
            v = ((sk::WLFO_FLAGS[w] & sk::WLFO_STEP) ? a : a + (b - a) * (fi - (float) (int) fi)) * (1.0f / 127.0f);
            uni = (sk::WLFO_FLAGS[w] & sk::WLFO_UNI) ? 1 : 0;
            const float sl = s[4];
            st.out = sl < 0.005f ? v : st.out + (v - st.out) * coef (0.001f + 0.6f * sl * sl, c.n, c.sr);
            v = st.out;
            break;
        }
        case MT_RAND:
        {
            const bool sync = s[6] < 0.5, onNote = s[5] >= 0.5f;
            const bool hit = c.hits[self] != st.lastHits;
            long long k;
            float frac = 0.0f;
            if (onNote) { if (hit) st.ph += 1.0; k = (long long) st.ph; }
            else if (sync)
            {
                const double len = (double) SYNC_LEN[idxOf (s[0], 13)], d = c.pos16 / len;
                k = (long long) d; if (d < 0.0) k = 0; frac = (float) (d - (double) k);
            }
            else { st.ph += (double) (0.02f * powf_ (2000.0f, s[0]) * (float) c.n / c.sr); k = (long long) st.ph; frac = (float) (st.ph - (double) k); }
            (void) frac;
            const int L = RAND_LEN[idxOf (s[1], 9)];
            const unsigned seed = (unsigned) (s[4] * 999.0f) + 1u;
            float r;
            if (! L) r = h01 (seed, (unsigned) k, 1u);
            else
            {
                const unsigned pos = (unsigned) (k % L), pass = (unsigned) (k / L);
                r = h01 (seed, pos, 2u);
                if (h01 (seed, pos * 131u + pass, 3u) < s[2]) r = h01 (seed, pos * 977u + pass, 4u);
            }
            st.val = r * 2.0f - 1.0f;
            const float sm = s[3];
            st.out = sm < 0.005f ? st.val : st.out + (st.val - st.out) * coef (0.002f + 0.8f * sm * sm, c.n, c.sr);
            v = st.out;
            break;
        }
        case MT_ENV:
        {
            const int src = idxOf (s[5], 9), tr = src == 0 ? self : src - 1;
            if (c.hits[tr] != st.lastHits) { st.stage = 1; st.held = 1; st.ad = 1.0f - s[6] + s[6] * c.vel[tr]; }
            st.lastHits = c.hits[tr];
            const float atk = 0.0005f * powf_ (4000.0f, s[0]), dec = 0.005f * powf_ (1600.0f, s[1]), sus = s[2], rel = 0.005f * powf_ (1600.0f, s[3]);
            if (st.stage == 1) { st.env += (float) c.n / maxf (atk * c.sr, 1.0f); if (st.env >= 1.0f) { st.env = 1.0f; st.stage = 2; } }
            else if (st.stage == 2) { st.env = sus + (st.env - sus) * (1.0f - coef (dec, c.n, c.sr)); if (! c.gate[tr]) st.stage = 3; }
            else if (st.stage == 3) { st.env *= 1.0f - coef (rel, c.n, c.sr); if (st.env < 1e-4f) { st.env = 0.0f; st.stage = 0; } }
            const float e = clampf (st.env, 0.0f, 1.0f);
            v = powf_ (maxf (e, 1e-9f), exp2f_ ((s[4] - 0.5f) * 4.0f)) * st.ad;
            if (e <= 0.0f) v = 0.0f;
            uni = 1;
            st.pkVal = maxf (st.pkVal, v);
            return v;                   // (its lastHits kept: its trigger's own track)
        }
        case MT_FOLLOW:
        {
            const int src = idxOf (s[0], 10);
            const float* x = c.audio[src == 0 ? self : src - 1];
            const float g = dbg (-12.0f + 48.0f * s[1]), tilt = (s[2] - 0.5f) * 2.0f;
            const float tc = 1.0f - expf_ (-6.2831853f * 650.0f / c.sr);
            const float ca = 1.0f - expf_ (-1.0f / maxf (0.0001f * powf_ (3000.0f, s[4]) * c.sr, 1.0f));
            const float cr = 1.0f - expf_ (-1.0f / maxf (0.005f * powf_ (600.0f, s[5]) * c.sr, 1.0f));
            const float thr = s[3] < 0.005f ? 0.0f : dbg (-60.0f + 60.0f * s[3]);
            const bool trig = s[6] >= 0.5f;
            if (x) for (int i = 0; i < c.n; ++i)
            {
                st.lp += tc * (x[i] - st.lp);
                const float y = st.lp * (1.0f - tilt) + (x[i] - st.lp) * (1.0f + tilt);
                const float a = absf (y) * g;
                st.env += (a > st.env ? ca : cr) * (a - st.env);
                if (trig && thr > 0.0f)
                {
                    if (! st.held && st.env > thr) { st.held = 1; st.stage = 1; }
                    else if (st.held && st.env < 0.5f * thr) st.held = 0;
                }
            }
            if (absf (st.lp) < 1e-20f) st.lp = 0.0f;
            if (sk::isBad (st.env) || sk::isBad (st.lp)) st.env = st.lp = 0.0f;
            if (trig)
            {
                // the envelope the crossing fires: up in ATTACK, down in RELEASE
                const float atk = 0.0001f * powf_ (3000.0f, s[4]), rl = 0.005f * powf_ (600.0f, s[5]);
                if (st.stage == 1) { st.ad += (float) c.n / maxf (atk * c.sr, 1.0f); if (st.ad >= 1.0f) { st.ad = 1.0f; st.stage = 2; } }
                else if (st.stage == 2) { st.ad *= 1.0f - coef (rl, c.n, c.sr); if (st.ad < 1e-4f) { st.ad = 0.0f; st.stage = 0; } }
                v = st.ad;
            }
            else
            {
                st.stage = 0; st.ad = 0.0f;
                v = thr > 0.0f ? clampf ((st.env - thr) / maxf (1.0f - thr, 0.05f), 0.0f, 1.0f) : clampf (st.env, 0.0f, 1.0f);
            }
            uni = 1;
            st.pkVal = maxf (st.pkVal, v);
            st.lastHits = c.hits[self];
            return v;
        }
    }
    st.lastHits = c.hits[self];
    st.pkVal = v;
    return v;
}

} // namespace kv

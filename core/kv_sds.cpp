// KOLLEKTIV — SDS·8: Simmons' SDS 8 (1983), "a non-modular, all-analogue, five-channel kit" (E&MM, April 1984): a bass
// drum, a snare and three toms, each "compiled from a controlled blend of tone and noise" and played by the pads'
// strength. Its voice is MIFM1's SDS (firmware/mi/mi_sds.cc, MPL-2.0, Yoann), measured there against a Simmons' hits:
//
//   - TONE: a triangle core, its rise a little shorter than its fall (the warmth an ideal triangle lacks), through a
//     passive RC low pass; free running (each hit takes it where it is), a few cents of drift; PITCH its channel's
//   - BEND: the pitch from the strike on, down (the head relaxing) or up, toward its depth on an exponential slower than
//     the decay (2.4 times: the pitch still falling when the sound dies), deeper the harder the hit
//   - NOISE: white, through a four-pole resonant low pass (the SDS-V's SSM2044, its resonance held under oscillation),
//     opened by the hit and closing with its envelope, FILTER its cutoff; N.DECAY its decay against the tone's
//   - CLICK: that filter's noise through a VCA of a few ms, the trigger's pulse into the filter with it
//   - BALANCE: tone to noise; the output an OTA's soft saturation (the BRAIN's DRIVE), a little biased
//
// Sixteen pads on six voices: KICK, SNARE, the three toms (HI MID LOW, SPREAD apart, on three voices in turn so a fill
// rings), KICK HARD, RIM (the snare all tone and click, short), PERC (MIFM1's fourth kit), and eight toms in a run from
// low to high, in the project's scale. The BRAIN: DYNAMICS (how much the pads' strength moves the sound: 0, every hit
// the same), DRIVE, 2ND SKIN (the head's second mode, 1.59 times the first, ringing shorter: KOLLEKTIV's), and the
// eighties' gated ROOM (four combs, two all-passes, open while the hits come and shut GATE after the last).
//
// (c) Yoann — GPL-3.0; the voice after MIFM1's (MPL-2.0, Yoann).
#include "kv_808.h"
#include "sk_math.h"
#include <cmath>
#include <cstring>

namespace kv {

using sk::clampf; using sk::absf; using sk::maxf; using sk::minf; using sk::exp2f_; using sk::expf_; using sk::powf_;

namespace {
// a channel's knobs (kp: KICK 0..7, SNARE 8..15, TOMS 16..23): PITCH, BEND, DECAY, FILTER, N.DECAY, BALANCE, CLICK, LEVEL
enum { C_PITCH = 0, C_BEND, C_DEC, C_FILT, C_NDEC, C_BAL, C_CLICK, C_LVL };
enum { B_DYN = 24, B_DRIVE, B_SKIN, B_ROOM, B_SIZE, B_GATE, B_SPREAD, B_VOL };
enum { MD_KICK = 0, MD_SNARE, MD_TOM, MD_PERC };
struct Kit { float f0, rise, rc, sweep, reso, click_ms; };
const Kit KITS[4] = { { 105.0f, 0.40f, 420.0f, 2.0f, 1.0f, 4.0f }, { 205.0f, 0.44f, 620.0f, 0.0f, 0.6f, 6.0f },
                      { 190.0f, 0.43f, 520.0f, 2.5f, 1.4f, 9.0f }, { 330.0f, 0.45f, 900.0f, 1.0f, 2.8f, 3.0f } };
inline float sat (float x) { if (x > 3.0f) return 1.0f; if (x < -3.0f) return -1.0f; const float x2 = x * x; return x * (27.0f + x2) / (27.0f + 9.0f * x2); }
inline unsigned xs (unsigned& s) { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return s; }
inline float bip (unsigned& s) { return (float) (int) xs (s) * (1.0f / 2147483648.0f); }
inline float filterHz (float u) { return 60.0f * exp2f_ (u * 7.9f); }
inline float decayS (float u) { return 0.02f * exp2f_ (u * 7.6f); }
inline float ndecayX (float u) { return exp2f_ ((u - 0.5f) * 4.0f); }
inline float bendSt (float u) { const float b = 2.0f * u - 1.0f; return 48.0f * b * (0.3f + 0.7f * absf (b)); }
// the toms' run: semitones from the toms' pitch, then pulled into the scale
const float RUN[8] = { -12.0f, -10.0f, -8.0f, -7.0f, -5.0f, -3.0f, 0.0f, 2.0f };
const int COMB[4] = { 1116, 1188, 1277, 1356 }, AP[2] = { 556, 441 };
}

void sdInit (SDS8& d)
{
    for (int i = 0; i < SD_VOICES; ++i) { d.v[i] = SdVoice(); d.v[i].rnd = 0x9E3779B9u * (unsigned) (i + 1); d.lvl[i] = 0.0f; }
    d.nextTom = 0; d.drift = d.dtarget = 0.0f; d.dcount = 0;
    std::memset (d.comb, 0, sizeof (d.comb)); std::memset (d.ap, 0, sizeof (d.ap));
    for (int i = 0; i < 4; ++i) { d.cl[i] = 0.0f; d.cw[i] = 0; }
    d.aw[0] = d.aw[1] = 0; d.gate = 0.0f; d.gateLeft = 0;
}

void sdStart (SDS8& d, const float* kp, int pad, float vel, unsigned mask)
{
    pad = ((pad % SD_PADS) + SD_PADS) % SD_PADS;
    int vi, model; float st = 0.0f, hitAdd = 0.0f;
    const float spread = 2.0f + 10.0f * kp[B_SPREAD];
    if (pad == 0 || pad == 5) { vi = 0; model = MD_KICK; if (pad == 5) hitAdd = 0.3f; }
    else if (pad == 1 || pad == 6) { vi = 1; model = MD_SNARE; }
    else if (pad == 7) { vi = 5; model = MD_PERC; }
    else
    {
        vi = 2 + d.nextTom; d.nextTom = (d.nextTom + 1) % 3; model = MD_TOM;
        if (pad == 2) st = spread; else if (pad == 4) st = -spread;
        else if (pad >= 8)
        {
            // the run, pulled into the scale (the toms' own pitch: their PITCH over 190 Hz)
            const float base = (kp[16 + C_PITCH] - 0.5f) * 48.0f;
            const float hz = KITS[MD_TOM].f0 * exp2f_ ((base + RUN[pad - 8]) / 12.0f);
            float midi = 69.0f + 12.0f * std::log2 (hz / 440.0f);
            int m0 = (int) std::lround (midi);
            if (mask && mask != 0xFFFu) for (int k = 0; k < 7; ++k) { if ((mask >> (((m0 - k) % 12 + 12) % 12)) & 1u) { m0 -= k; break; } if ((mask >> (((m0 + k) % 12 + 12) % 12)) & 1u) { m0 += k; break; } }
            st = RUN[pad - 8] + ((float) m0 - midi);
        }
    }
    SdVoice& v = d.v[vi];
    const float dyn = kp[B_DYN];
    v.model = model; v.note = st;
    v.hit = clampf (0.75f + dyn * (clampf (vel, 0.0f, 1.0f) - 0.75f) * 1.6f + hitAdd, 0.05f, 1.0f);
    v.hold = (int) (KITS[model].click_ms * 0.001f * 44100.0f * (1.0f + 0.1f * bip (v.rnd)));
    if (pad == 6) v.hold = (int) (0.003f * 44100.0f);
    if (! v.on) { v.ph = 0.1f * bip (v.rnd); if (v.ph < 0.0f) v.ph += 1.0f; v.rc = 0.0f; v.ph2 = v.ph; v.rc2 = 0.0f; }
    v.at = v.an = v.ab = 1;
    v.jit = 0.04f * bip (v.rnd); v.lvl = 1.0f + 0.035f * bip (v.rnd);
    v.pulse = 1.0f; v.on = 1 + (pad == 6 ? 1 : 0);       // (2: the rim: the snare all tone, short)
    d.gateLeft = (int) ((0.05f + 0.6f * kp[B_GATE] * kp[B_GATE]) * 44100.0f);
}

void sdRender (SDS8& d, const float* kp, float* mid, float* side, int n, float sr)
{
    if (--d.dcount <= 0) { d.dcount = 128; d.dtarget = 0.05f * bip (d.rnd); }
    d.drift += (d.dtarget - d.drift) * 0.02f;
    const float drv = kp[B_DRIVE], skin = kp[B_SKIN];
    const float dg = 0.5f * exp2f_ (drv * 3.6f), bias = 0.15f, sb = sat (bias), norm = 0.8f / (sat (dg * 0.8f + bias) - sb);
    float buf[64];
    for (int i = 0; i < n; ++i) buf[i] = 0.0f;
    for (int vi = 0; vi < SD_VOICES; ++vi)
    {
        SdVoice& v = d.v[vi];
        if (! v.on) { d.lvl[vi] *= 0.85f; continue; }
        const Kit& kit = KITS[v.model];
        const float* c = kp + (v.model == MD_KICK ? 0 : v.model == MD_SNARE ? 8 : 16);
        const bool rim = v.on == 2;
        const float h = v.hit, strike = (0.18f + 0.82f * powf_ (h, 1.2f)) * (1.0f / 0.7614f) * v.lvl;
        const float tdec = decayS (c[C_DEC]) * (rim ? 0.25f : 1.0f), ndec = tdec * ndecayX (c[C_NDEC]);
        const float kt = expf_ (-5.0f / (tdec * sr)), kn = expf_ (-5.0f / (ndec * sr));
        const float kc = expf_ (-1.0f / (0.0007f * sr)), kat = 1.0f - expf_ (-1.0f / (0.00025f * sr));
        const float kb = expf_ (-1.0f / (2.4f * 0.2f * tdec * sr) * 8.0f);
        const float depth = bendSt (c[C_BEND]) * (0.4f + 0.8f * h);
        const float bal = rim ? 0.15f : c[C_BAL], gt = std::cos (bal * 1.5707963f), gn0 = std::sin (bal * 1.5707963f);
        const float clk = rim ? 0.9f : c[C_CLICK], gc = 2.4f * clk * clk * (0.3f + 0.933f * h);
        const float fc0 = filterHz (c[C_FILT]) * exp2f_ (2.2f * (h - 0.75f));
        const float gn = gn0 * 3.0f * powf_ (fc0 * 0.001f, -0.3f);
        const float kq = kit.reso, comp = 1.0f + 0.6f * kq;
        const float pitchSt = (c[C_PITCH] - 0.5f) * 48.0f;   // (PERC: on the toms' knobs, its own kit's pitch)
        const float fNote = kit.f0 * exp2f_ ((pitchSt + v.note) / 12.0f);
        const float rcg = 1.0f - expf_ (-6.2831853f * kit.rc / sr);
        const float rise = kit.rise, ir = 1.0f / rise, ifall = 1.0f / (1.0f - rise);
        const float lv = c[C_LVL] * c[C_LVL] * 1.3f;
        float dt = 0.0f, G = 0.0f, beta = 0.0f, pk = 0.0f;
        for (int i = 0; i < n; ++i)
        {
            if ((i & 7) == 0)
            {
                v.bend *= kb;
                const float st = -depth * (1.0f - v.bend) + v.jit + d.drift;
                dt = clampf (fNote * exp2f_ (st * (1.0f / 12.0f)) / sr, 0.0f, 0.18f);
                const float fc = clampf (fc0 * exp2f_ (kit.sweep * v.en), 20.0f, 16000.0f);
                const float g = sk::tanpi (fc / sr);
                G = g / (1.0f + g); beta = 1.0f / (1.0f + g);
            }
            // the tone, its RC; the second skin (the head's second mode, 1.59 times)
            const float p = v.ph, tri = p < rise ? -1.0f + 2.0f * p * ir : 1.0f - 2.0f * (p - rise) * ifall;
            v.ph += dt; v.ph -= v.ph >= 1.0f ? 1.0f : 0.0f;
            v.rc += (tri - v.rc) * rcg;
            float tone = v.rc;
            if (skin > 0.004f)
            {
                const float p2 = v.ph2, t2 = p2 < 0.5f ? -1.0f + 4.0f * p2 : 3.0f - 4.0f * p2;
                v.ph2 += minf (dt * 1.59f, 0.3f); v.ph2 -= v.ph2 >= 1.0f ? 1.0f : 0.0f;
                v.rc2 += (t2 - v.rc2) * rcg;
                tone += skin * 0.7f * v.rc2 * v.et;          // (inside the tone's envelope: et again, so its decay twice as fast)
            }
            // the noise (and the pulse) through the ladder: its feedback solved, saturated at its input
            const float x = bip (v.rnd) + 2.5f * v.pulse;
            v.pulse *= 0.93f;
            const float S = G * G * G * beta * v.s[0] + G * G * beta * v.s[1] + G * beta * v.s[2] + beta * v.s[3];
            const float G4 = G * G * G * G, y4 = (G4 * x + S) / (1.0f + kq * G4);
            float u = sat (x - kq * y4);
            for (int j = 0; j < 4; ++j) { const float w = (u - v.s[j]) * G, y = w + v.s[j]; v.s[j] = y + w; u = y; }
            const float nz = u * comp;
            if (v.at) { v.et += (1.05f - v.et) * kat; if (v.et >= 1.0f) { v.et = 1.0f; v.at = 0; } } else v.et *= kt;
            if (v.an) { v.en += (1.05f - v.en) * kat; if (v.en >= 1.0f) { v.en = 1.0f; v.an = 0; } } else v.en *= kn;
            if (v.ab) { v.bend += (1.05f - v.bend) * kat; if (v.bend >= 1.0f) { v.bend = 1.0f; v.ab = 0; } }
            if (v.hold > 0) { --v.hold; v.ec += (1.0f - v.ec) * 0.5f; } else v.ec *= kc;
            const float mix = strike * (gt * v.et * tone + gn * v.en * nz + gc * v.ec * nz);
            float y = (sat (dg * mix + bias) - sb) * norm;
            const float z = y - v.dcx + 0.9986f * v.dcy; v.dcx = y; v.dcy = z;           // (the coupling capacitor)
            y = z * lv;
            buf[i] += y;
            pk = maxf (pk, absf (y));
        }
        for (int j = 0; j < 4; ++j) if (absf (v.s[j]) < 1e-20f) v.s[j] = 0.0f;
        if (sk::isBad (v.s[0]) || sk::isBad (v.dcy)) { for (float& q : v.s) q = 0.0f; v.dcx = v.dcy = 0.0f; }
        d.lvl[vi] = maxf (pk, d.lvl[vi] * 0.85f);
        if (! v.at && ! v.an && ! v.ab && v.hold <= 0 && v.et < 1e-5f && v.en < 1e-5f && v.ec < 1e-5f) v.on = 0;
    }
    // the gated room: four combs (their lengths SIZE), two all-passes; the gate open while the hits come
    const float room = kp[B_ROOM], vol = kp[B_VOL] * kp[B_VOL] * 1.1f;
    const float sz = 0.35f + 0.65f * kp[B_SIZE], fb = 0.78f + 0.16f * kp[B_SIZE], damp = 0.35f;
    const float gOpen = 1.0f - expf_ (-1.0f / (0.002f * sr)), gShut = 1.0f - expf_ (-1.0f / (0.012f * sr));
    for (int i = 0; i < n; ++i)
    {
        float wet = 0.0f, wside = 0.0f;
        if (room > 0.004f)
        {
            const float in = buf[i] * 0.3f;
            for (int c = 0; c < 4; ++c)
            {
                const int len = (int) ((float) COMB[c] * sz);
                int r = d.cw[c] - len; if (r < 0) r += SD_ROOM;
                const float o = d.comb[c][r];
                d.cl[c] = o * (1.0f - damp) + d.cl[c] * damp;
                d.comb[c][d.cw[c]] = in + d.cl[c] * fb;
                d.cw[c] = (d.cw[c] + 1) & (SD_ROOM - 1);
                wet += o; wside += (c & 1) ? -o : o;
            }
            for (int a = 0; a < 2; ++a)
            {
                const int len = AP[a];
                const float b = d.ap[a][d.aw[a]];
                const float y = -wet + b;
                d.ap[a][d.aw[a]] = wet + b * 0.5f;
                d.aw[a] = (d.aw[a] + 1) % len;
                wet = y;
            }
            const float gT = d.gateLeft > 0 ? 1.0f : 0.0f;
            d.gate += (gT - d.gate) * (gT > d.gate ? gOpen : gShut);
            if (d.gateLeft > 0) --d.gateLeft;
            wet *= d.gate * room * 0.9f; wside *= d.gate * room * 0.35f;
        }
        mid[i] = (buf[i] + wet) * vol;
        side[i] = wside * vol;
    }
    for (int c = 0; c < 4; ++c) if (absf (d.cl[c]) < 1e-20f) d.cl[c] = 0.0f;
}

} // namespace kv

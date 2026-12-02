// IMPAKT — EPROM (v91): an analogue VCO clocking an 8-bit ROM of waves. Own implementation, a tribute to the CPU-less
// wavetable oscillators of the modular world: no processor between the oscillator and the waves, a fast analogue
// core whose every cycle moves an address counter one step through a ROM, the byte there straight into a converter.
//
//  THE ROM   512 waves of 256 bytes (8-bit, unsigned), 128 KB: the size of a 1-megabit EPROM. Three digits, A B C
//            (0 .. 7 each), address it as a cube: A the family, B and C the wave in it. Made here (sk_eprom.cpp):
//            BASIC (shapes, B; what is done to them, C), PULSE (64 widths: C, then B, steps a faux PWM), HARM (a
//            recipe, B; how many partials, C), VOX (a vowel, B; the singer's size, C), RAND (a seed, B; how smooth, C),
//            LOGIC (an 8-bit operation on the address, B; its constant, C), FM (a ratio, B; the index, C), PERC (a hit
//            in one cycle, B; its shape, C: played slowly, a rhythm).
//  THE VCO   runs at the note times the steps of a cycle (256 by default: 16.7 kHz for C2), so the converter's steps
//            stay locked to the note: what a 8-bit stair adds lands on the note's own harmonics. Modelled: a slow
//            wander and a jitter of its period, its tracking falling flat at the top of its range (DRFT), exponential
//            or linear FM from a sine at a ratio of the note (LIN stalls at zero, as a core that cannot run backwards;
//            v92: TZ runs through zero, the counter going backwards while the modulator pulls it below, so the pitch
//            stays the note's however deep), hard sync (the counter sent back to 0 by the note while the VCO runs at
//            SYNC times it), sweeps.
//  THE SCAN  (v92) the address moved while the note sounds: along C, B or A (each wrapping on its own), through a
//            family (B C as one 6-bit number, C carrying into B) or the whole ROM (A B C as 9 bits); by a decay, a ramp,
//            a triangle, a saw or random places, on its own time or the tempo's, from each hit or running on; the
//            address lines jumping from a wave to the next as the chip's do, or a crossfade between the two (MRPH).
//  OUTPUT    the stair itself, rendered exactly (each step's area over each quarter sample, at four times the rate,
//            then two halfbands down), STEP (the counter's length: 256 .. 8 steps a cycle), BITS (8 .. 1: the low data lines held low),
//            DAC (the converter's ladder mismatched), a bit tap (one data line alone, a pulse wave: TAP, TMIX), SUB
//            (a square an octave down, from the counter's overflow), TONE (the converter's RC filter), the VCA (DEC).
//
//  MAIN      A B C (the digits), SYNC (OFF, x1 .. x8), FM, SIDE (MAIN / VCO / ROM / SCAN)
//  VCO       FMR (the modulator's ratio), FMT (EXP / LIN / TZ), SWEP (an envelope on SYNC: + up to 12), STIM, PENV (a
//            pitch envelope, +-48 semitones), PTIM, DRFT
//  ROM       STEP, BITS, TAP (OFF, D7 .. D0), TMIX, SUB, DAC, TONE
//  SCAN      PATH (C, B, A, BC, ABC), SPAN (how far, either way: up to the path's length), MODE (POS: SPAN a place, for
//            the modulators to move; ENV, RAMP, TRI, SAW, RND), TIME (5 ms .. 10 s, or 1/16 .. 16 bars), LOCK (FREE /
//            TEMPO), TRIG (HIT / RUN), MRPH (JUMP .. a full crossfade)
#pragma once
#include "sk_math.h"
#include "sk_os.h"

namespace sk {

enum { EP_WAVES = 512, EP_LEN = 256, EP_STEPS = 6, EP_BITS = 8, EP_TAPS = 9, EP_FMRS = 12, EP_FMTS = 3, EP_INFO = 272,
       EP_PATHS = 5, EP_MODES = 6 };
enum { EP_POS = 0, EP_ENV, EP_RAMP, EP_TRI, EP_SAW, EP_RND };

// the ROM (made once): 512 waves of 256 bytes
struct EpromRom { unsigned char w[EP_WAVES][EP_LEN]; };

// a voice: the note's phase (the sync's master), the counter's (cycles of the wave), the modulator's; the sub's flip-
// flop; the sync sweep and pitch envelopes; the wander (now, where it goes, the jitter, its clock); the converter's RC, the
// DC block; what the converter makes of each byte (BITS, DAC, TAP: lut) and what it was made from; the two tables this
// chunk reads (v92: the wave the scan is on and the next along its path, each its N values and their running sums) and
// which waves they are; the scan (its phase, its decay, where it was, the seed of its random places, its first chunk);
// for the screen: the clock, SYNC, the note, the wave heard most, the scan's offset and share
struct EpromState
{
    double pm, ps, pf;
    float  sub;
    float  swe, pe;
    float  wd, wdT, jt; int wdN;
    float  lp, dcx, dcy;
    HalfbandDown<16> os4;             // (4x down to 2x; the voice's own halfband takes 2x down to the rate)
    float  lut[256];
    int    lk, kd, kt, n;
    float  t[2][EP_LEN], c[2][EP_LEN + 1];
    int    tw[2];
    double sph; float sce, sprev; u32 sseed; int sfirst;
    float  clk, sync, f0;
    int    cc; float soff, smix;
};

void epromFactory();
const EpromRom& epromRom();
// the family names (A), and the names of B and C in a family (for the screen)
const char* epromFamily (int a);

} // namespace sk

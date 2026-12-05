# KOLLEKTIV

**Make music together, one riff at a time.**

Start a jam, send the link, take turns. Whoever opens it picks a nickname and adds their part, and every **SEND** lands on a shared timeline. Any version is one tap away: go back to an earlier riff, build on it, send it again.

▶ **Play: https://distortedimages-code.github.io/kollektiv/**

Built for the phone first: one big grid that does everything. The home page starts a jam or joins one (its link or its code); a jam you join greets you with its latest riff to play and a move to make: add a beat, add a melody, drop a sample, or tweak what's there (✕ and it stops asking in that jam).

- **MACH**: pick a machine for each of the eight tracks, then one of its sounds. Among them **909·OVR** (0.10.0): an overvolted 909 on sixteen pads (two kicks, two snares, clap, rim, three toms, closed / pedal / open hats, crash, ride and its bell, a zap), synthesised (its cymbals through a 6-bit DAC), each voice with its own FM and AM from its own output and its drive, and a VOLT page: VOLTAGE (every transistor pushed, its bias shifted), FB FM and FB AM (the whole kit fed back into its oscillators and its amplitudes), DYNAMICS, ACCENT, PUNCH, SATURATE (4x).
  **808·OVR** (0.12.0), the same treatment for the 1980 machine (kick with its boom, snare, clap, rim, hats, cymbal, cowbell, three toms and three congas, claves, maracas) with its own VOLT page; and **SDS·8**, Simmons' five-channel kit (MIFM1's SDS voice: a triangle core, BEND, noise through a four-pole ladder, CLICK, BALANCE), sixteen pads (three toms that ring over each other, a run of eight toms in the scale), and a BRAIN page: DYNAMICS, DRIVE, a 2ND SKIN, the eighties' gated ROOM. Since 0.13.0 it can be pushed like the other two: an FM page (a sine modulator per channel at a RATIO, its own decay, SELF FM, NOISE FM into the pitch, FILTER FM into the noise ladder) and a VOLT page (VOLTAGE 9 to 18 V, FB FM, FB AM, NOISE INJ, BENT for a misfiring core, ACCENT, PUNCH, SATURATE); at rest both leave the classic sound untouched. (The HEX kit is gone from the list; an old jam's HEX tracks still play.)
  **GLASS** (0.15.0; 0.16.0: rebuilt to sound organic), an homage to Philip Glass: strings modelled as Reason's Friktion does, a string's modes (up to 176, the highs dying first) against a bow whose friction is solved sample by sample, with rosin and a player (the bow pushed and pulled, turning on long notes, its speed and weight never quite still, a vibrato that comes in late and wanders, intonation a few cents off), into wooden bodies for violin, viola and cello convolved with responses built of hundreds of resonances (their measured low modes, a bridge hill, a dense irregular top, each microphone its own); plucked (PIZZ), a felt piano (two or three stiff strings a note, a thick felt hammer that stays soft, the key's thump, the damper's swish, a convolved soundboard) or a combo organ, close-miked in a small room (early reflections, eight moving lines). Its PROCESS plays the note's chord in the jam's scale as his figures do: HOLD, BROKEN, 3:2 (triplets over the bass), ADDITIVE (1, 1-2, 1-2-3 … and back), OSCILLATE, CYCLE, ALBERTI, at 1/8 to 1/16T over one to three octaves, and can walk a progression of its own; played by people (a little late, never twice the same weight, the phrase swelling); a note written lasts a bar.
  And **WEST** (0.11.0): IMPAKT's west coast voice (EaseLFO's folder, low-pass gates and vactrols, its pulser, its five stages, BYOD's spring), played from eight macros that each move several of its sixty settings: FOLD, RING, RATIO (harmonic to metallic), BODY (a pluck to a bloom), BOUNCE (bursts that fall like a ball), STAGES (a melodic contour), CHAOS, SPACE (the spring); and a VOICE page for its choices (tune, symmetry, wave, folder, mod wave, glide, a second layer, a drone).
- **SEQ**: draw notes step by step (16, 32 or 64 steps). Tap a step to light it; drag sideways to paint along a row (to the right: lit, to the left: put out); drag a lit step up for a **ratchet** (×2, ×3, ×4, ×6 or ×8 in the step, down to go back to once); hold it to set its velocity, length and ratchet, and its p-locks.
  **P1…P16**, the patterns, Pocket Operator's way: each one holds every track's steps. Tap one: it plays when the one playing ends (at once when stopped). Tap several in a burst and they chain: 2, 2, 5 plays 2 twice then 5, and round again, a song. Hold a pattern to copy it, hold an empty one to paste it there; CLEAR PATTERN empties the open one.
  Or switch a track to **ALGO** and let rules write it, in the spirit of the Torso T-1: a Euclidean rhythm (steps, pulses, rotation, division), repeats that speed up or slow down and climb the scale, a phrase that walks a pool of notes, chords and strums, grooves, accents, probability and random mutations that come back every few cycles.
  **VARY** (above the step grid) plays your own notes with more groove, following rules borrowed from the grooves that work: each kit row gets a role (kick, snare/clap, hats, percussion) and melodic tracks are treated as a line. Snares get funk ghost notes and the odd flam, hats get dynamics and ratchets, the kick gets pushes and pickups, some notes only play one pass in four (like an Elektron trig condition); lines get acid accents, slides and octave jumps, approach notes and anticipations. A take is a four-pass phrase: theme, answer, theme, then a turnaround fill in 1/32 or 16th triplets. The fader doses it (0 is your sequence as written), the dice draws another take with the same bones, KEEP writes the take into the steps. FEEL: GRID (straight 16ths, the default), SWING (MPC-style 58 %) or SHUFFLE (triplet).
- **KEYS**: play the grid like an instrument, or the sixteen pads of a kit. **●** (next to play, or REC in KEYS) records what you play into the loop, quantised to 1/16 by default (Q: 1/16, 1/8 or OFF, which keeps your timing).
- **SOUND**: eight encoders a page (big pixels; a setting with two choices is a switch, one with three to eight a key that names its choice and moves on at each tap, its LEDs under it), for the machine and its track (filter, drive, octave, ducking, sends, and SPREAD: MIFM1's widener, the track's highs spread across the stereo field while its lows stay in the middle, untouched: summed to mono nothing cancels).
- **FX**: each track's own chain, four pages, each one able to be p-locked on a step:
  - **WARP**: Mutable Instruments' Warps (open source, as MIFM1 plays it): the track crossed with another track or with Warps' own oscillator at the track's note, its six cross-modulations (crossfade, fold, analog and digital ring, XOR, comparator) swept by ALGO. The other track can be heard only through it.
  - **BITS**: circuit bending after OTO Machines' Biscuit (MIFM1's): a clock in tune with the note, the bits, the 8-bit word's masks, rectify / divide / fold shapes, only the lows or the highs, and a dying BATTERY that sags, cuts out and crackles when the sound pulls too hard.
  - **GLITCH**: a circuit-bent buffer: at each 16th a chance the track stutters, its repeats bending down like a tape stopping or up, and accidents (backwards, holes). Drawn from the song's position, so everyone hears the same.
  - **DIRT**: eight dirty circuits (transistor, germanium fuzz, op-amp into diodes, triode, folder, octave rectifier, crossover notch, blown speaker), 8x oversampled with long halfband filters; BIAS, power-supply SAG, TONE, and LOWS, which keeps the bass under its frequency out of the circuit, deep and in phase.
- **MOD**: each track's four modulators, IMPAKT's way. A modulator is a WAVE (IMPAKT's 64 waves: classic shapes, steps, gates, grooves, accents, glitch, organic; on the tempo or free), RANDOM (a loop of draws that changes as it comes round), ENV (fired by the track's notes or another's) or FOLLOW (an envelope follower on any track or the master: gain, tilt, threshold, attack, release, follow or trigger). **MAP**, then turn any knob (SOUND, FX, MIX, another modulator): it takes a route, as deep as you turn it, BI (both ways) or UNI (one way). The knob shows it as a ring in the modulator's colour, with a dot where the modulation has it now.
- **The tracks** (the row of eight at the top): tap to pick one, drag one down to mute it (for the whole jam), up for **SOLO** (on your phone only, several at once).
- **MIX**: levels and mutes, plus the master section: sidechain ducking, a compressor, drive, a limiter, delay and reverb, all saved with the project.

Every note stays in the jam's key and scale. Change the scale and the whole jam moves with it.

**+ SAMPLE** on the screen imports a sound from the phone (WAV, AIFF, MP3, M4A, up to 20 s) and asks what to make of it: SAMPLER, SLICER or GRANULAR. A tempo in its name ("… 93bpm") is read and used.

## The machines

| | |
|---|---|
| **EPROM** | An analogue oscillator clocking an 8-bit ROM of 512 waves: stairs, bit taps, sync, scans. |
| **HALO** | Chord pads that build themselves in the scale, with progressions that move on each note. |
| **CHOIR** | A sung voice, from one singer up to four, with harmony parts and its own vast space. |
| **TAURUS** | A thick monophonic bass with two beating saws, a transistor ladder and a falling contour. |
| **MUTANT** | Three operators in a loop that tips into chaos, a wavefolder, and a mutation on every note. |
| **REPLIK8** | Your samples, three ways. **SAMPLER** plays one on the keys, and **SYNC** fits a loop to the tempo by pitch or by KOLLEKTIV's own stretch that keeps its hits. **SLICER** cuts one at its transients or on a grid onto the pads, lays the slices on the steps, and lets you move, add or remove a cut. **GRANULAR** freezes or stretches its spectrum to forever, after Paulstretch, as a wide pad on the keys. Plus two factory kits, a tunable aliasing character and six analog filter models. |
| **SY·RAW** | A raw virtual-analog voice: saw to pulse, detune, hard sync, a swarm of saws, a sub, through an MS-20 filter with its own envelope. |
| **HEX·BD · HEX·SD · HEX·TM** | The hexagonal-pad analog kit of the early eighties: a softened triangle, transistor noise through a four-pole, a click and a bend, tuned into the scale. |
| **JUNO** | Six voices after the 1984 polysynth: DCO saw and pulse with PWM, sub and noise, a four-position high-pass, a resonant four-pole that can whistle, ADSR, and the BBD chorus (I, II, I+II). |

EPROM, HALO, CHOIR, SY·RAW and the HEX kit come from [IMPAKT](https://github.com/distortedimages-code/IMPAKT), TAURUS from [MIFM1](https://github.com/distortedimages-code/MIFM1), and the sampler from [REPLIK8](https://github.com/distortedimages-code/REPLIKANT). The engine is C++ compiled to WebAssembly (`core/`). The page is plain JavaScript (`web/src/`). The jams live in Supabase.

## Building

```sh
tools/build_wasm.sh     # core/ → web/kollektiv.wasm (clang, wasm32-wasi, the wasi-sdk 25 sysroot)
tools/build_web.sh      # web/src/ → web/kollektiv.js and web/worklet.js (esbuild)
node tools/render_test.mjs   # renders every machine offline: levels, NaNs, CPU
node tools/render_new.mjs    # the same for SY·RAW, the HEX kit and JUNO
```

`tools/make_presets.mjs` and `tools/make_kits.mjs` regenerate the factory sounds and kits from an IMPAKT checkout.

## Licence

GPL-3.0 (see `LICENSE`). The MIFM1 and fm1-base files in `core/mifm1/` are MPL-2.0.

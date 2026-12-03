# Mutable Instruments' Warps (and the stmlib it needs)

Emilie Gillet's Warps modulator, MIT licence (`LICENSE-eurorack`, `LICENSE-stmlib`), as MIFM1 vendored and patched
it (distortedimages-code/MIFM1, `firmware/third_party`, its `PATCHES.md`): the tables that depend on the rate made
for 44.1 kHz, its cross-modulations' 6x converters at 72 taps (flat to 12 kHz), no vocoder, the ECO pair (3x).
KOLLEKTIV plays it per track in the FX tab (WARP), through `core/kv_warps.cpp`. Mutable Instruments is a registered
trademark: it names the module's author only.

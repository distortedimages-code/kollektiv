#!/bin/sh
# Builds core/ into web/kollektiv.wasm with clang (wasm32-wasi) and the wasi-sdk sysroot (libc, libc++), no Emscripten.
#   WASI_SYSROOT   the wasi-sysroot folder (wasi-sdk 25)
#   WASI_RT        libclang_rt.builtins-wasm32.a (wasi-sdk 25)
set -e
cd "$(dirname "$0")/.."
S=${WASI_SYSROOT:-/home/claude/toolchain/wasi-sysroot}
RT=${WASI_RT:-/home/claude/toolchain/rt/libclang_rt.builtins-wasm32.a}
OUT=build/wasm
rm -rf "$OUT"; mkdir -p "$OUT"
CXXF="--target=wasm32-wasi --sysroot=$S -O3 -fno-exceptions -fno-rtti -msimd128 -mnontrapping-fptoint -msign-ext -mbulk-memory -ffast-math -fno-finite-math-only -std=c++17 -Icore -Icore/impakt -Icore/replik8 -Icore/mifm1 -Icore/mi -DTEST -Wno-unknown-pragmas"
for f in core/kv_engine.cpp core/impakt/sk_eprom.cpp core/impakt/sk_halo.cpp core/impakt/sk_choir.cpp core/impakt/kv_impakt.cpp core/impakt/sk_kit.cpp \
         core/impakt/sk_master.cpp core/impakt/sk_west.cpp core/impakt/sk_spring.cpp \
         core/replik8/Polyphase.cpp core/replik8/Oversampler.cpp core/replik8/VAFilter.cpp core/replik8/Cube.cpp core/replik8/Limiter.cpp \
         core/mifm1/mi_taurus.cc \
         core/kv_fx.cpp core/kv_mod.cpp core/kv_909.cpp core/kv_808.cpp core/kv_sds.cpp core/kv_glass.cpp core/impakt/sk_lfo_tables.cpp core/kv_warps.cpp core/mi/warps/dsp/modulator.cc core/mi/warps/dsp/oscillator.cc core/mi/warps/resources.cc \
         core/mi/stmlib/dsp/units.cc core/mi/stmlib/utils/random.cc; do
    o="$OUT/$(basename "$f").o"
    clang++ $CXXF -c "$f" -o "$o"
done
clang++ --target=wasm32-wasi --sysroot=$S -nostartfiles -nodefaultlibs -Wl,--no-entry -Wl,--strip-all -Wl,--lto-O3 -O3 \
    -Wl,-z,stack-size=1048576 -Wl,--initial-memory=67108864 -Wl,--max-memory=268435456 \
    "$OUT"/*.o -lc++ -lc++abi -lc "$RT" -o web/kollektiv.wasm
ls -l web/kollektiv.wasm

#!/bin/sh
set -eu
cd "$(dirname "$0")"

if [ -x .toolchain/blood/bin/blood ]; then
    blood=./.toolchain/blood/bin/blood
    export BLOOD_TOOLCHAIN=local
elif command -v blood >/dev/null 2>&1; then
    blood=blood
else
    printf '%s\n' 'Install Blood 0.0.28 and add it to PATH. See README.md.' >&2
    exit 1
fi

if [ "${1:-}" = "--desktop" ]; then
    if [ "$(uname -s)" != Darwin ]; then
        printf '%s\n' 'The desktop launcher targets macOS.' >&2
        exit 1
    fi
    contents='.toolchain/desktop/Fractal Atlas.app/Contents'
    mkdir -p "$contents/MacOS" "$contents/Resources"
    cp desktop/Info.plist "$contents/Info.plist"
    cp desktop/fractals.metal "$contents/Resources/fractals.metal"
    "$blood" build fractal_desktop.main -o "$contents/MacOS/fractal-atlas"
    exec open "${contents%/Contents}"
fi

if [ -z "${BLOOD_WASM_LD:-}" ] && [ -x .toolchain/wasi-sdk/bin/wasm-ld ]; then
    export BLOOD_WASM_LD="$PWD/.toolchain/wasi-sdk/bin/wasm-ld"
fi
if [ -z "${BLOOD_WASM_LD:-}" ] && ! command -v wasm-ld >/dev/null 2>&1; then
    printf '%s\n' 'Add wasm-ld to PATH or set BLOOD_WASM_LD. See README.md.' >&2
    exit 1
fi

"$blood" build bloody_fractals --target wasm32-unknown --emit cdylib -o web/fractals.wasm

if [ "${1:-}" = "--build-only" ]; then
    exit 0
fi

port=${1:-8000}
printf 'Fractal Atlas is available at http://127.0.0.1:%s/\n' "$port"
exec python3 -m http.server "$port" --bind 127.0.0.1 --directory web

# Fractal Atlas

Explore the Mandelbrot Set, Julia Set, and Burning Ship in a native macOS app or a browser. Both use [Blood](https://github.com/anomalyco/blood) for their shared presets, palettes, and SIMD renderer.

## Packages

- [core](.) contains the standalone Blood renderer and can build to native code or WebAssembly.
- [desktop](../desktop) contains the native app. The root Makefile prepares a local Blood workspace under `desktop/.build/` so the app can use the shared renderer.
- [web](../web) contains the browser app and its Blood HTTP server. Its build target compiles the server and the core WebAssembly module without loading the desktop packages.

Run the Make commands below from the repository root.

## macOS app

```sh
make desktop
```

The launcher builds and opens `desktop/.build/Fractal Atlas.app`. Use `make desktop-build` to build without opening it. The desktop package needs Blood 0.0.28 and the Xcode Command Line Tools. Its first build fetches the pinned Blood libraries.

The controls and event loop use Blood's native UI toolkit. Metal draws each view at display resolution and uses two floats per orbit component for deep zooms. The viewport uses Blood's SIMD renderer when Metal is unavailable. PNG export uses the same renderer with 64-bit coordinates.

## Browser app

```sh
make server
```

Open [http://127.0.0.1:8000/](http://127.0.0.1:8000/). The [Blood server](../web/server.blood) binds to loopback and serves the browser assets. Use `make server PORT=8080` for a different port or `make web-build` to build without starting the server.

The browser viewport uses WebGL2. The Blood worker renders its thumbnails and handles the viewport when WebGL2 is unavailable or a zoom needs more precision.

Make uses the compiler and linker in `core/.toolchain/` when present. On a fresh checkout, install [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28) and put `blood` on your PATH. The browser build also needs Clang and `wasm-ld`. You can point `BLOOD_WASM_LD` at a linker from the [WASI SDK](https://github.com/WebAssembly/wasi-sdk/releases). The build produces `web/fractals.wasm` and `web/.build/fractal-server`. The first server build fetches the pinned Blood HTTP dependencies.

## Explore

- Select a fractal from the collection. Drag to pan and scroll to zoom around the pointer.
- In the browser, focus the canvas to pan with the arrow keys, zoom with **+** and **−**, or reset with **0**.
- Adjust iterations to change how long the renderer follows each point's orbit. Export the current view as a PNG.

## Blood source

- [main.blood](main.blood) uses refined types for image dimensions and iteration limits. The renderer evaluates neighboring pixels in pairs with Blood's `simd<f64, 2>` vectors and continues in scalar code when one pixel escapes.
- [catalog.blood](catalog.blood) uses `@derive(std.Json)` to generate the preset catalog the browser reads. `make catalog` prints the same catalog.
- [main_tests.blood](main_tests.blood) uses `std.Tape` to generate points for a Mandelbrot symmetry property test. A command-line test uses `provide` to supply arguments and capture standard output.

Run `make check test lint` to verify the renderer, desktop app, and HTTP server.

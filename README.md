# Fractal Atlas

Explore the Mandelbrot Set, Julia Set, and Burning Ship in a native macOS app or a browser. Both use [Blood](https://github.com/anomalyco/blood) for their shared presets, palettes, and SIMD renderer.

## macOS app

```sh
./start.sh --desktop
```

The launcher builds and opens a local `Fractal Atlas.app`. It needs Blood 0.0.28 and the Xcode Command Line Tools. The first build fetches the workspace's pinned Blood libraries.

The controls and event loop use Blood's native UI toolkit. Metal draws each view at display resolution and uses two floats per orbit component for deep zooms. The viewport uses Blood's SIMD renderer when Metal is unavailable. PNG export uses the same renderer with 64-bit coordinates.

## Browser app

```sh
./start.sh
```

Open [http://127.0.0.1:8000/](http://127.0.0.1:8000/). Pass a different port with `./start.sh 8080`, or compile without starting the server with `./start.sh --build-only`.

The browser viewport uses WebGL2. The Blood worker renders its thumbnails and handles the viewport when WebGL2 is unavailable or a zoom needs more precision.

The script uses the compiler and linker in `.toolchain/` when present. On a fresh checkout, install [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28), put `blood`, Clang, and `wasm-ld` on your PATH, and install Python 3. You can also point `BLOOD_WASM_LD` at a linker from the [WASI SDK](https://github.com/WebAssembly/wasi-sdk/releases). The build produces `web/fractals.wasm`.

## Explore

- Select a fractal from the collection. Drag to pan and scroll to zoom around the pointer.
- In the browser, focus the canvas to pan with the arrow keys, zoom with **+** and **−**, or reset with **0**.
- Adjust iterations to change how long the renderer follows each point's orbit. Export the current view as a PNG.

## Blood source

- [main.blood](main.blood) uses refined types for image dimensions and iteration limits. The renderer evaluates neighboring pixels in pairs with Blood's `simd<f64, 2>` vectors and continues in scalar code when one pixel escapes.
- [catalog.blood](catalog.blood) uses `@derive(std.Json)` to generate the preset catalog the browser reads. From the terminal, `blood run bloody_fractals.main -- --catalog` prints the same catalog.
- [main_tests.blood](main_tests.blood) uses `std.Tape` to generate points for a Mandelbrot symmetry property test. A command-line test uses `provide` to supply arguments and capture standard output.

With `blood` on your PATH, run `blood check`, `blood test`, and `blood lint`.

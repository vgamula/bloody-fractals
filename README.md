# Fractal Atlas

A small browser app for exploring the Mandelbrot Set, Julia Set, and Burning Ship. The viewport renders on the GPU with WebGL2. [Blood](https://github.com/anomalyco/blood) defines the presets and palettes and renders thumbnails in a WebAssembly worker. The worker also renders the viewport when WebGL2 is unavailable or a zoom needs more precision.

## Run locally

```sh
./start.sh
```

Open [http://127.0.0.1:8000/](http://127.0.0.1:8000/). Pass a different port with `./start.sh 8080`, or compile without starting the server with `./start.sh --build-only`.

The script uses the compiler and linker in `.toolchain/` when present. On a fresh checkout, install [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28), put `blood`, Clang, and `wasm-ld` on your PATH, and install Python 3. You can also point `BLOOD_WASM_LD` at a linker from the [WASI SDK](https://github.com/WebAssembly/wasi-sdk/releases). The build produces `web/fractals.wasm`.

## Explore

- Select a fractal from the collection. Drag to pan and scroll to zoom around the pointer.
- Focus the canvas to pan with the arrow keys, zoom with **+** and **−**, or reset with **0**.
- Adjust iterations to change how long the renderer follows each point's orbit. Export the current view as a PNG.

## Blood source

- [main.blood](main.blood) uses refined types for image dimensions and iteration limits. The renderer evaluates neighboring pixels in pairs with Blood's `simd<f64, 2>` vectors and continues in scalar code when one pixel escapes.
- [catalog.blood](catalog.blood) uses `@derive(std.Json)` to generate the preset catalog the browser reads. From the terminal, `blood run -- --catalog` prints the same catalog.
- [main_tests.blood](main_tests.blood) uses `std.Tape` to generate points for a Mandelbrot symmetry property test. A command-line test uses `provide` to supply arguments and capture standard output.

With `blood` on your PATH, run `blood check`, `blood test`, and `blood lint`.

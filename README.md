# Fractal Atlas

A GPU-accelerated fractal explorer built with [Blood](https://github.com/anomalyco/blood). Explore the Mandelbrot Set, Julia Set, and Burning Ship in a browser or on macOS. Pan, zoom, change palettes, and export your view as a PNG.

## Run locally

Run either command from the repository root.

```sh
make server   # Start the browser app
make desktop  # Build and open the macOS app
```

For the browser app, open [localhost:8000](http://127.0.0.1:8000/). Run `make help` for more targets.

See the [setup guide](core/README.md) for Blood 0.0.28 installation, build requirements, and package details.

## Blood showcase

Fractal Atlas uses Blood for the shared renderer, native macOS UI and PNG export, and local HTTP server. Run `make catalog` to see the same presets and palettes that the browser reads from WebAssembly.

### Shared renderer and catalog

- **Refined types.** `Dimension` accepts 1–2,048 pixels and `Iterations` accepts 1–1,024 steps. The renderer uses `.check()` and matches on `Option` at the boundary, then passes validated values to the drawing loop. It also checks the RGBA buffer size, camera coordinates, and scale. [Renderer](core/main.blood)
- **Typed models and pattern matching.** `Fractal` and `Palette` identify presets. `Complex` and `View` describe coordinates and framing. The `Orbit` enum carries either `.WithinLimit` or `.Escaped(f64)`, so even a negative smoothed escape value remains an escape. The renderer matches on that outcome to select a color. [Catalog](core/catalog.blood) · [Renderer](core/main.blood)
- **SIMD.** `simd<f64, 2>` advances the orbits of two adjacent pixels in parallel. Once one lane escapes, scalar code finishes the other orbit. An odd-width row also uses scalar code for its last pixel. Both paths use the same escape-time and palette logic. [Renderer](core/main.blood)
- **Ownership and collections.** The renderer borrows a caller-owned `mut [u8]` slice, uses fixed-size `[u32; 11]` palette ramps, and marks the per-pixel paint function with `@inline(always)`. The catalog builds growable `Vec<T>` collections and uses `move` to transfer ownership into the serializable structs. The desktop event handler takes ownership of a message and its command buffer. [Renderer](core/main.blood) · [Catalog](core/catalog.blood) · [Desktop app](desktop/main.blood)
- **Derives.** `@derive(Copy, Eq)` makes selections and frame requests copyable and comparable. `@derive(std.Json)` generates the catalog serialization used by the CLI and WebAssembly export. [Catalog](core/catalog.blood) · [Frame requests](desktop/metal.blood)

### Native UI, HTTP, and effects

- **Native UI.** Blood's `ui` package builds the desktop controls and routes pointer events. A typed `Msg` enum carries events such as palette changes, drags, and wheel zoom. Handlers match on messages and mutate the explorer state. The frame loop accepts eligible GPU results, skips results from a reversed zoom, and avoids presenting an unchanged texture while a render is pending. [Desktop app](desktop/main.blood) · [Frame selection](desktop/metal.blood)
- **Services and error handling.** `needs` declares services a function or layer uses, `provide` selects implementations, and `fails` lists recoverable errors. The CLI needs arguments and stdout, the desktop needs windowing and filesystem services, and the asset layer needs a filesystem. The programs use `?` to propagate errors, `catch` to report export failures, and `defer` to close the window, GPU handle, listener, and signal watcher. [CLI](core/main.blood) · [Desktop app](desktop/main.blood) · [HTTP server](web/server.blood)
- **First-party libraries.** The desktop uses `ui.desktop` for the native Save dialog and `image` to encode a PNG from the 64-bit Blood renderer. The web package implements `http.App` as a parameterized `Assets(root)` layer. Blood's HTTP library provides explicit routes, static-file responses, content types, HEAD handling, and signal-driven shutdown on the loopback server. [Desktop export](desktop/main.blood) · [HTTP server](web/server.blood)

### Target and package boundaries

- **WebAssembly exports.** `@export` exposes `render_rgba` and `write_catalog_json`. The JavaScript worker allocates scratch memory in Wasm, calls Blood, copies the result, and frees the allocation. This path supplies browser thumbnails and takes over the viewport when WebGL2 is unavailable or deeper zooms need higher precision. The browser GPU path uses a GLSL shader and reads Blood's palettes. [Exports](core/main.blood) · [Catalog JSON](core/catalog.blood) · [Worker](web/render-worker.js) · [WebGL2 shader](web/gpu-renderer.js)
- **Native FFI.** The desktop declares an `extern service MetalKernel` with typed arguments, including a palette slice and a mutable texture-handle output. The Objective-C bridge submits Metal work, and the Metal shaders use single-float or two-float coordinates according to the view. Blood owns the camera and frame-selection policy and can fall back to the shared SIMD renderer. [Blood FFI](desktop/metal.blood) · [Objective-C bridge](desktop/metal.m) · [Metal shaders](desktop/fractals.metal)
- **Packages and capabilities.** The same core package builds for native code and WebAssembly. Make stages a workspace for the desktop's local core dependency, and the HTTP package builds separately. The package manifests and desktop workspace template pin the compiler and declare FFI symbols, callback access, and dependency capabilities. The desktop and server lockfiles pin their library versions. [Core manifest](core/package.blood) · [Desktop manifest](desktop/package.blood) · [Web manifest](web/package.blood) · [Build targets](Makefile)

## Automated tests

`make check test lint` runs the type checker, all 12 tests, and the linter across the core, desktop, and web packages.

| Package | Test | What it verifies |
| --- | --- | --- |
| Core | Mandelbrot interior and exterior points | The origin and period-two bulb stay inside the limit, and an exterior point escapes. |
| Core | Negative smoothed escape time | A distant Julia point is still tagged as escaped when the smoothed time is negative. |
| Core | Distinct Burning Ship orbit | Burning Ship and Mandelbrot produce different outcomes or escape times at the same point. |
| Core | Mandelbrot symmetry | Generated points mirrored across the real axis have matching orbit results. |
| Core | SIMD and scalar parity | Generated pairs of neighboring points produce the same results in both render paths for all three fractals. |
| Core | Odd-width render | The scalar tail writes the last pixel in each row of a two-row frame. |
| Core | CLI catalog | Captured `--catalog` output decodes as JSON and preserves preset order, valid palette references, and every color stop. |
| Desktop | Pointer-anchored zoom | Scrolling changes zoom while preserving the complex coordinate under the pointer. |
| Desktop | Reversed zoom | A frame from a superseded zoom is skipped, the requested frame is accepted, and the tested 1,000,000× view is eligible for Metal. |
| Desktop | Input routing | The native scene routes pointer down, move, up, and wheel events to pan and zoom the camera. |
| Web | Page and Wasm response types | GET returns HTML and `application/wasm`, and HEAD succeeds for the Wasm asset. |
| Web | Asset allowlist and methods | An unlisted file returns 404 even when it exists, and POST to the index returns 405. |

The two property tests generate inputs with `std.Tape`. With Blood on your PATH, run `cd core && blood test --seeds 0:128` from the repository root for 128 cases per property. The CLI test supplies `std.sys.Env.Test` and captures stdout using `std.sys.Stdio.Capture`. The desktop input test uses `ui.FakeShell`, and the HTTP tests use `std.sys.MemFs` and call the app in process. [Core tests](core/main_tests.blood) · [Desktop tests](desktop/main_tests.blood) · [HTTP tests](web/server_tests.blood)

## Browser and hardware checks

These development checks and benchmarks were run separately from the automated suite.

- **Browser and live server.** Local Chrome runs verified all three presets, dragging, pointer-anchored wheel zoom, rapid zoom reversals, palette and detail changes, and full-resolution PNG export. The WebGL2 viewport drew repeated drag frames without asking the Wasm worker to render them. A simulated WebGL context loss switched the viewport to Blood, and deep zoom also exercised that path. The live Blood server delivered the page and a Wasm response that Chrome compiled with `WebAssembly.compileStreaming`.
- **Pixel comparisons.** During SIMD development, selected Wasm images matched the scalar renderer byte for byte, including odd-width and deep-zoom cases. Native Metal readback verified the composited viewport at overview and deep zoom. The tested Metal frames also matched byte for byte before and after the frame-pacing optimization.
- **Render timing.** Separate benchmarks timed the Wasm scalar and SIMD paths, WebGL2 draws, and Metal compute at fixed resolutions. In the Wasm benchmark, a deep Mandelbrot frame went from 243 ms to 142 ms with SIMD. Chrome GPU draws took 0.7–1.5 ms across the three presets at 1,560 × 732 on this Mac.
- **Native display cadence.** A development benchmark drove repeatable drag and scroll gestures through the native event path, then counted newly presented Metal drawables. On the Apple M5 Pro's built-in 120 Hz display, the fractal viewport was 2,032 × 1,140 pixels. The measurements below are for the tested Mandelbrot views.

| View | Iteration limit | Drag | Scroll |
| --- | ---: | ---: | ---: |
| Overview | 192 | 115 FPS | 115 FPS |
| 100,000× zoom | 192 | 108 FPS | 107 FPS |
| 100,000× zoom | 768 | 53 FPS | 48 FPS |

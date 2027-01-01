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
The [Blood showcase](core/BLOOD.md) maps language features to the code, lists what all 12 tests cover, and records the browser and GPU checks.

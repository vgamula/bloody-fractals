.DEFAULT_GOAL := build

PORT ?= 8000
PYTHON ?= python3

.PHONY: build run clean

build:
	$(MAKE) -C ../core wasm
	cmp -s ../core/.build/fractals.wasm fractals.wasm || cp ../core/.build/fractals.wasm fractals.wasm

run: build
	$(PYTHON) -m http.server "$(PORT)" --bind 127.0.0.1

clean:
	rm -f fractals.wasm

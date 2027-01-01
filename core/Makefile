.DEFAULT_GOAL := build
include toolchain.mk

SOURCES := main.blood catalog.blood package.blood

.PHONY: build wasm catalog check test lint clean
.DELETE_ON_ERROR:

build: .build/bloody-fractals

wasm: .build/fractals.wasm

catalog:
	"$(BLOOD)" run -- --catalog

check:
	"$(BLOOD)" check

test:
	"$(BLOOD)" test

lint:
	"$(BLOOD)" lint

.build:
	mkdir -p "$@"

.build/bloody-fractals: $(SOURCES) | .build
	"$(BLOOD)" build bloody_fractals.main -o "$@"

.build/fractals.wasm: $(SOURCES) | .build
	"$(BLOOD)" build bloody_fractals --target wasm32-unknown --emit cdylib -o "$@"

clean:
	rm -rf .build

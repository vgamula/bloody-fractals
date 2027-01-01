.DEFAULT_GOAL := build
include ../core/toolchain.mk

BUILD_DIR := $(abspath .build)
WORKSPACE := $(BUILD_DIR)/workspace
APP := $(BUILD_DIR)/Fractal Atlas.app
CONTENTS := $(APP)/Contents

.PHONY: build run check test lint clean prepare

build: prepare
	@case "$$(uname -s)" in Darwin) ;; *) echo "The desktop app requires macOS." >&2; exit 1;; esac
	mkdir -p "$(CONTENTS)/MacOS" "$(CONTENTS)/Resources"
	cp Info.plist "$(CONTENTS)/Info.plist"
	cp fractals.metal "$(CONTENTS)/Resources/fractals.metal"
	cd "$(WORKSPACE)" && "$(BLOOD)" build fractal_desktop.main -o "$(CONTENTS)/MacOS/fractal-atlas"

run: build
	open "$(APP)"

check: prepare
	cd "$(WORKSPACE)" && "$(BLOOD)" check

test: prepare
	cd "$(WORKSPACE)" && "$(BLOOD)" test

lint: prepare
	cd "$(WORKSPACE)" && "$(BLOOD)" lint

# Blood 0.0.28 needs a workspace for local package dependencies. Assemble it only for the desktop build.
prepare:
	mkdir -p "$(WORKSPACE)/core" "$(WORKSPACE)/desktop"
	rsync -rc --delete --exclude='/package.blood' --include='/*.blood' --exclude='*' ../core/ "$(WORKSPACE)/core/"
	rsync -rc --delete --include='/*.blood' --include='/metal.m' --exclude='*' ./ "$(WORKSPACE)/desktop/"
	sed '/^[[:space:]]*toolchain:/d' ../core/package.blood > "$(WORKSPACE)/core/package.blood"
	cp -p workspace.blood.in "$(WORKSPACE)/workspace.blood"
	cp -p package.lock "$(WORKSPACE)/package.lock"

clean:
	rm -rf .build

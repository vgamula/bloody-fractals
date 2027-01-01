.DEFAULT_GOAL := help
.DELETE_ON_ERROR:

PORT ?= 8000

LOCAL_BLOOD := $(abspath core/.toolchain/blood/bin/blood)
LOCAL_WASM_LD := $(abspath core/.toolchain/wasi-sdk/bin/wasm-ld)
BLOOD ?= $(if $(wildcard $(LOCAL_BLOOD)),$(LOCAL_BLOOD),blood)

ifeq ($(BLOOD),$(LOCAL_BLOOD))
BLOOD_TOOLCHAIN ?= local
export BLOOD_TOOLCHAIN
endif
ifneq ($(wildcard $(LOCAL_WASM_LD)),)
BLOOD_WASM_LD ?= $(LOCAL_WASM_LD)
export BLOOD_WASM_LD
endif

CORE_SOURCES := core/main.blood core/catalog.blood core/package.blood
SERVER_SOURCES := web/server.blood web/package.blood web/package.lock
DESKTOP_WORKSPACE := $(abspath desktop/.build/workspace)
APP := $(abspath desktop/.build)/Fractal Atlas.app
CONTENTS := $(APP)/Contents

.PHONY: help server web web-build desktop desktop-build wasm core-build catalog check test lint clean desktop-workspace

help:
	@printf '%s\n' \
		'make server               Start the browser app on localhost (PORT=8000)' \
		'make desktop              Build and open the macOS app' \
		'make web-build            Build the browser app' \
		'make desktop-build        Build the macOS app' \
		'make wasm                 Compile the renderer to WebAssembly' \
		'make core-build           Build the native renderer package' \
		'make catalog              Print the fractal presets' \
		'make check test lint      Verify the Blood packages' \
		'make clean                Remove generated build output'

web: server

server: web-build
	cd web && exec .build/fractal-server "$(PORT)"

web-build: wasm web/.build/fractal-server

web/.build/fractal-server: $(SERVER_SOURCES) | web/.build
	cd web && "$(BLOOD)" build fractal_web.main -o .build/fractal-server
	touch "$@"

web/.build:
	mkdir -p "$@"

wasm: web/fractals.wasm

web/fractals.wasm: core/.build/fractals.wasm
	cp "$<" "$@"

core/.build/fractals.wasm: $(CORE_SOURCES) | core/.build
	cd core && "$(BLOOD)" build bloody_fractals --target wasm32-unknown --emit cdylib -o .build/fractals.wasm
	touch "$@"

core-build: core/.build/bloody-fractals

core/.build/bloody-fractals: $(CORE_SOURCES) | core/.build
	cd core && "$(BLOOD)" build bloody_fractals.main -o .build/bloody-fractals
	touch "$@"

core/.build:
	mkdir -p "$@"

catalog:
	cd core && "$(BLOOD)" run -- --catalog

desktop: desktop-build
	open "$(APP)"

desktop-build: desktop-workspace
	@case "$$(uname -s)" in Darwin) ;; *) echo "The desktop app requires macOS." >&2; exit 1;; esac
	mkdir -p "$(CONTENTS)/MacOS" "$(CONTENTS)/Resources"
	cp desktop/Info.plist "$(CONTENTS)/Info.plist"
	cp desktop/fractals.metal "$(CONTENTS)/Resources/fractals.metal"
	cd "$(DESKTOP_WORKSPACE)" && "$(BLOOD)" build fractal_desktop.main -o "$(CONTENTS)/MacOS/fractal-atlas"

check test lint: desktop-workspace
	cd "$(DESKTOP_WORKSPACE)" && "$(BLOOD)" $@
	cd web && "$(BLOOD)" $@

# Blood 0.0.28 uses a workspace to resolve the desktop app's local renderer dependency.
desktop-workspace:
	mkdir -p "$(DESKTOP_WORKSPACE)/core" "$(DESKTOP_WORKSPACE)/desktop"
	rsync -rc --delete --exclude='/package.blood' --include='/*.blood' --exclude='*' core/ "$(DESKTOP_WORKSPACE)/core/"
	rsync -rc --delete --include='/*.blood' --include='/metal.m' --exclude='*' desktop/ "$(DESKTOP_WORKSPACE)/desktop/"
	sed '/^[[:space:]]*toolchain:/d' core/package.blood > "$(DESKTOP_WORKSPACE)/core/package.blood"
	cp -p desktop/workspace.blood.in "$(DESKTOP_WORKSPACE)/workspace.blood"
	cp -p desktop/package.lock "$(DESKTOP_WORKSPACE)/package.lock"

clean:
	rm -rf core/.build desktop/.build web/.build
	rm -f web/fractals.wasm

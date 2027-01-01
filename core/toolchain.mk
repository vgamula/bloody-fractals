ATLAS_CORE := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
LOCAL_BLOOD := $(ATLAS_CORE)/.toolchain/blood/bin/blood
LOCAL_WASM_LD := $(ATLAS_CORE)/.toolchain/wasi-sdk/bin/wasm-ld

BLOOD ?= $(if $(wildcard $(LOCAL_BLOOD)),$(LOCAL_BLOOD),blood)

ifeq ($(BLOOD),$(LOCAL_BLOOD))
BLOOD_TOOLCHAIN ?= local
export BLOOD_TOOLCHAIN
endif

ifneq ($(wildcard $(LOCAL_WASM_LD)),)
BLOOD_WASM_LD ?= $(LOCAL_WASM_LD)
export BLOOD_WASM_LD
endif

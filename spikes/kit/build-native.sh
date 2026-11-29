#!/usr/bin/env bash
# Costruisce il modulo nativo per Node (stesse feature e stesso profilo della build giudicata)
# in build/native: serve a scrivere gli esiti attesi (make-expected.mjs).
set -eu
cd "$(dirname "$0")"
export CARGO_TARGET_DIR=${CARGO_TARGET_DIR:-$HOME/.cache/cargo-targets/topictoast-spike-kit}
mkdir -p build/native
node napi-config.mjs build/native/napi.json 1024 true
node node_modules/.bin/napi build --release --platform --no-js --output-dir build/native \
  --config-path build/native/napi.json
ls build/native/*.node

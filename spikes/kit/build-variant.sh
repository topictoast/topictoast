#!/usr/bin/env bash
# Costruisce una variante wasm32-wasip1 del validatore in build/<nome> (caricatore asincrono) e,
# con "sync", anche build/<nome>-sync (caricatore a istanza sincrona, stesso .wasm).
# Uso: ./build-variant.sh <nome> <opt-level: s|3|z> <base|jq|cron|full> <default|8m|1m> [sync]
#   default = lo stack di napi-build (64.000.000 byte); 8m e 1m aggiungono un -zstack-size dopo.
# Profilo: release, lto fat, codegen-units 1, strip (Cargo.toml); --remap-path-prefix per home,
# registro di Cargo, repository (e checkout principale) e cartella target. Niente wasm-opt.
set -eu
cd "$(dirname "$0")"
name=$1 opt=$2 feat=$3 stack=$4 sync=${5:-}
export CARGO_TARGET_DIR=${CARGO_TARGET_DIR:-$HOME/.cache/cargo-targets/topictoast-spike-kit}
wt=$(cd ../.. && pwd -P)
main=${wt%%/.claude/worktrees/*}
cargo_home=${CARGO_HOME:-$HOME/.cargo}
# Con prefissi che si sovrappongono vale l'ultimo: dal più generale al più specifico.
export RUSTFLAGS="--remap-path-prefix=$HOME=/h --remap-path-prefix=$main=/r --remap-path-prefix=$wt=/r --remap-path-prefix=$cargo_home/registry/src=/c --remap-path-prefix=$HOME/.rustup=/u --remap-path-prefix=$CARGO_TARGET_DIR=/t"
export CARGO_PROFILE_RELEASE_OPT_LEVEL=$opt
unset KIT_STACK_SIZE
case $stack in
  default) ;;
  8m) export KIT_STACK_SIZE=8388608 ;;
  1m) export KIT_STACK_SIZE=1048576 ;;
  *) echo "stack sconosciuto: $stack" >&2; exit 2 ;;
esac
case $feat in
  base) fflags="--no-default-features" ;;
  jq) fflags="--no-default-features --features jq" ;;
  cron) fflags="--no-default-features --features cron" ;;
  full) fflags="" ;;
  *) echo "feature sconosciute: $feat" >&2; exit 2 ;;
esac

napi() { # <cartella> <pagine> <async>
  mkdir -p "build/$1"
  node napi-config.mjs "build/$1/napi.json" "$2" "$3"
  # shellcheck disable=SC2086
  node node_modules/.bin/napi build --release --target wasm32-wasip1 --output-dir "build/$1" \
    --config-path "build/$1/napi.json" $fflags >"build/$1/napi-build.log" 2>&1 || { tail -30 "build/$1/napi-build.log"; exit 1; }
}

napi "$name" 1024 true
wasm="build/$name/validator.wasm32-wasip1.wasm"
sha_before=$(sha256sum "$wasm" | cut -d' ' -f1)
pages=$(node wasm-layout.mjs "$wasm" --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).memory.min))')
# La memoria iniziale segue il minimo dichiarato dal .wasm: si rigenera il caricatore.
napi "$name" "$pages" true
[ "$(sha256sum "$wasm" | cut -d' ' -f1)" = "$sha_before" ] || { echo "il .wasm è cambiato tra le due passate" >&2; exit 1; }
dirs=$name
if [ "$sync" = sync ]; then
  napi "$name-sync" "$pages" false
  dirs="$name $name-sync"
fi
for d in $dirs; do
  # Il caricatore generato non espone la memoria: nella copia dello spike si aggiunge un export (M4).
  echo "export const __kitMemory = __wasmMemory" >>"build/$d/validator.wasip1-browser.js"
  node wasm-layout.mjs "build/$d/validator.wasm32-wasip1.wasm" >"build/$d/layout.txt"
  {
    echo "nome: $d"
    echo "opt_level: $opt"
    echo "feature: $feat"
    echo "stack_richiesto: $stack (KIT_STACK_SIZE=${KIT_STACK_SIZE:-non impostata})"
    echo "memoria_iniziale_nel_caricatore_pagine: $(grep -o 'initial: [0-9]*' "build/$d/validator.wasip1-browser.js" | head -1 | cut -d' ' -f2)"
    echo "caricatore: $(grep -c instantiateNapiModuleSync "build/$d/validator.wasip1-browser.js" | sed 's/^0$/asincrono/;s/^[1-9].*$/istanza sincrona/')"
    echo "rustc: $(rustc --version)"
    echo "rustflags: $RUSTFLAGS"
  } >"build/$d/build-info.txt"
  rm -f "build/$d/validator.wasm32-wasip1.debug.wasm"
done
echo "$name: opt=$opt feature=$feat stack=$stack pagine_iniziali=$pages sha256=$sha_before"

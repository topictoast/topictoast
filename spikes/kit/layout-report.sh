#!/usr/bin/env bash
# Scrive risultati/[smoke-]wasm-layout-laptop.txt: per ogni variante compilata il valore iniziale
# del puntatore dello stack (primo global), minimo e massimo dichiarati della memoria importata,
# la memoria iniziale scritta nel caricatore, lo sha256 e i pesi. Solo lettura dei file di build/.
# Uso: ./layout-report.sh [smoke]
set -eu
cd "$(dirname "$0")"
out=risultati/${1:+smoke-}wasm-layout-laptop.txt
{
  echo "layout wasm delle varianti (PIANO sezione 1, punto 6); letto con wasm-layout.mjs"
  echo "utc: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "prova_di_fumo: ${1:-no}"
  echo "nota: stack del .wasm = valore iniziale del primo global definito (puntatore dello stack, i32.const); memoria = import env.memory"
  for d in 64m 8m 1m w-s-base w-s-jq w-s-cron w-s-full w-o3-full w-z-full; do
    [ -f "build/$d/layout.txt" ] || continue
    echo
    echo "== variante $d =="
    cat "build/$d/build-info.txt"
    cat "build/$d/layout.txt"
    echo "gzip9_wasm_byte: $(gzip -9 -c "build/$d/validator.wasm32-wasip1.wasm" | wc -c)"
  done
} >"$out"
echo "$out"

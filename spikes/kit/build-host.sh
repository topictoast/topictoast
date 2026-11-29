#!/usr/bin/env bash
# Costruisce l'app ospite per una variante già compilata (build-variant.sh).
# Uso: ./build-host.sh <cartella-build> [plain] [maps]
#   <cartella-build>  nome sotto build/ (es. 64m, 64m-sync, w-s-base)
#   plain             invece di Vite sulla pagina, un bundle ESM preconfezionato (dipendenze
#                     dentro) caricato da una pagina senza bundler: dist/<nome>-plain
#   maps              Vite con le mappe dei sorgenti accese: dist/<nome>-maps (K5, solo riportato)
# Vite gira con le impostazioni predefinite (nessun vite.config.js per la pagina ospite).
set -eu
cd "$(dirname "$0")"
b=$1 mode=${2:-vite}
cp "build/$b/validator.wasip1-browser.js" "build/$b/validator.wasm32-wasip1.wasm" pkg/
vite=node_modules/.bin/vite
case $mode in
  vite)
    "$vite" build host --outDir "../dist/$b" --emptyOutDir
    ;;
  maps)
    "$vite" build host --outDir "../dist/$b-maps" --emptyOutDir --sourcemap
    ;;
  plain)
    "$vite" build --config vite.plain.config.js --outDir "dist/$b-plain" --emptyOutDir
    cp host/harness.js host/main-plain.js "dist/$b-plain/"
    cp host/plain.html "dist/$b-plain/index.html"
    # Il bundle non deve contenere il wasm in linea: connect-src lo vieterebbe.
    if grep -a -q "data:application/wasm" "dist/$b-plain/validator.bundle.js"; then
      echo "ATTENZIONE: wasm in linea nel bundle" >&2
    fi
    ;;
  *) echo "modo sconosciuto: $mode" >&2; exit 2 ;;
esac

#!/usr/bin/env bash
# Congela i binari delle corse misurate: scrive risultati/kit-binari.txt con lo sha256 di ogni
# file JS e .wasm di ogni cartella di dist/ (formato di `sha256sum`, righe di commento con #).
# run-row.sh, senza «smoke», rifiuta la corsa se un file servito non compare qui con lo stesso
# sha256. Va eseguito una volta, dopo ./build-all.sh, prima della prima corsa misurata.
set -eu
cd "$(dirname "$0")"
{
  echo "# binari congelati per le corse misurate dello spike S-4 (sha256sum, percorsi relativi a spikes/kit)"
  echo "# utc: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "# rustc: $(rustc --version)"
  echo "# vite: $(node_modules/.bin/vite --version)"
  find dist -type f \( -name '*.js' -o -name '*.wasm' \) ! -path 'dist/*-maps/*' | sort | xargs sha256sum
} >risultati/kit-binari.txt
echo "risultati/kit-binari.txt: $(grep -c -v '^#' risultati/kit-binari.txt) file"

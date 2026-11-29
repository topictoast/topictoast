#!/usr/bin/env bash
# Le prove di fumo di un browser: una corsa per riga (K1+K2, K3, K4, M2, M3+M4) e le nove
# varianti di K6. Tutti i file si chiamano smoke-kit-... e non sono corse misurate.
# Uso: ./smoke-browser.sh <browser>
set -u
cd "$(dirname "$0")"
br=${1:?browser}
rows="k1k2 k3 k4 m2 m3m4"
for l in async sync plain; do for s in 64m 8m 1m; do rows="$rows k6-$l-$s"; done; done
for r in $rows; do
  ./run-row.sh "$r" "$br" 1 smoke | grep -E "^risultati|riepilogo_(k[1-6]|m2|m3_|k4_testo)" | cut -c1-260
done

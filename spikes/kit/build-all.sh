#!/usr/bin/env bash
# Tutte le build dello spike S-4: nativo, le tre varianti di stack (build giudicata = 64m),
# le build di peso (base, +jq, +cron, completa; opt-level 3 e z solo riportate) e le app ospite.
# Uso: ./build-all.sh [stack|peso|ospiti]   (senza argomento: tutto, in più chiamate se serve)
set -eu
cd "$(dirname "$0")"
part=${1:-tutto}
if [ "$part" = tutto ] || [ "$part" = stack ]; then
  ./build-native.sh >/dev/null
  node make-expected.mjs >/dev/null
  ./build-variant.sh 64m s full default sync
  ./build-variant.sh 8m s full 8m sync
  ./build-variant.sh 1m s full 1m sync
fi
if [ "$part" = tutto ] || [ "$part" = peso ]; then
  ./build-variant.sh w-s-base s base default
  ./build-variant.sh w-s-jq s jq default
  ./build-variant.sh w-s-cron s cron default
  ./build-variant.sh w-s-full s full default
  ./build-variant.sh w-o3-full 3 full default
  ./build-variant.sh w-z-full z full default
fi
if [ "$part" = tutto ] || [ "$part" = ospiti ]; then
  rm -rf dist
  for b in 64m 8m 1m; do
    ./build-host.sh "$b" >/dev/null 2>&1
    ./build-host.sh "$b-sync" >/dev/null 2>&1
    ./build-host.sh "$b" plain >/dev/null 2>&1
  done
  ./build-host.sh 64m maps >/dev/null 2>&1
  # La build giudicata va ricostruita per ultima con la sua selezione di file in pkg/.
  for w in w-s-base w-s-jq w-s-cron w-s-full w-o3-full w-z-full; do ./build-host.sh "$w" >/dev/null 2>&1; done
  ./build-host.sh 64m >/dev/null 2>&1
  ls dist
fi

#!/usr/bin/env bash
# K5: il nome nel bundle dell'ospite. Conta, con `grep -a -i -c`, «topictoast», il nome utente
# del portatile e «/home/» in ogni file di dist/64m (build di Vite con le impostazioni
# predefinite, senza mappe dei sorgenti) e nei nomi dei file; poi lo stesso su dist/64m-maps
# (mappe dei sorgenti accese: solo riportato). Una riga per file; il totale a fine sezione.
# Uso: ./k5.sh [smoke]   -> risultati/[smoke-]kit-k5-laptop.txt
set -eu
cd "$(dirname "$0")"
out=risultati/${1:+smoke-}kit-k5-laptop.txt
user=$(id -un)
count() { # <file-o-testo-su-stdin: file> <schema>
  grep -a -i -c -- "$2" "$1" || true
}
section() { # <cartella>
  local d=$1 tot_t=0 tot_u=0 tot_h=0 t u h
  echo "cartella: $d"
  echo "file (conteggio righe con corrispondenza, grep -a -i -c): topictoast | $user | /home/"
  while IFS= read -r f; do
    t=$(count "$f" topictoast); u=$(count "$f" "$user"); h=$(count "$f" /home/)
    echo "  $f: $t | $u | $h"
    tot_t=$((tot_t + t)); tot_u=$((tot_u + u)); tot_h=$((tot_h + h))
  done < <(find "$d" -type f | sort)
  # I nomi dei file e delle cartelle: un conteggio per schema.
  nt=$(find "$d" | grep -a -i -c topictoast || true); nu=$(find "$d" | grep -a -i -c -- "$user" || true); nh=$(find "$d" | grep -a -i -c /home/ || true)
  echo "  nomi dei file e delle cartelle: $nt | $nu | $nh"
  echo "totale_nei_file: topictoast=$tot_t $user=$tot_u /home/=$tot_h"
  echo "totale_nei_nomi: topictoast=$nt $user=$nu /home/=$nh"
  echo "totale_generale: topictoast=$((tot_t + nt)) $user=$((tot_u + nu)) /home/=$((tot_h + nh))"
}
{
  echo "K5: nome nel bundle dell'ospite (regole: risultati/kit-regola.txt)"
  echo "utc: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "prova_di_fumo: ${1:-no}"
  echo "nome_utente_cercato: $user"
  echo "vite: $(node_modules/.bin/vite --version)"
  echo "sha256_wasm: $(sha256sum dist/64m/assets/*.wasm | cut -d' ' -f1)"
  echo
  echo "== impostazioni predefinite (senza mappe dei sorgenti): vale la soglia, 0 occorrenze =="
  section dist/64m
  echo
  echo "== con le mappe dei sorgenti accese (solo riportato, nessuna soglia) =="
  section dist/64m-maps
  echo
  echo "== dove stanno le occorrenze (primi 5 contesti per file, con le mappe) =="
  for f in dist/64m-maps/assets/*.map; do
    grep -a -i -o -E ".{0,40}(topictoast|$user|/home/).{0,40}" "$f" | head -5 | sed "s|^|  $f: |"
  done
} >"$out"
echo "$out"
grep -E "^totale_generale|^== " "$out"

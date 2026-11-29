#!/usr/bin/env bash
# Una corsa di una riga dello spike S-4 in un browser (PIANO sezione 3, regole in
# risultati/kit-regola.txt). Scrive risultati/[smoke-]kit-<riga>-<browser>-<corsa>-laptop.txt.
# Uso: ./run-row.sh <riga> <browser> <corsa> [smoke]
#   riga     k1k2 | k3 | k4 | m2 | m3m4 | k6-<async|sync|plain>-<64m|8m|1m> | m1-<variante-di-peso>
#   browser  chromium | chrome | firefox | webkit
#   smoke    il file si chiama smoke-kit-...; una corsa non valida prosegue e lo dice nel file.
#            Senza «smoke», una corsa non valida si ferma (exit 3): «non vale, si ripete».
# Salva ogni PID all'avvio e ferma solo quelli (gruppi di processo creati qui); niente pkill.
set -u
cd "$(dirname "$0")"
row=${1:?riga} br=${2:?browser} run=${3:?corsa} smoke=${4:-}
case $row in
  k1k2|m3m4|k4|k3|m2) dist=dist/64m ;;
  k6-async-*) dist=dist/${row#k6-async-} ;;
  k6-sync-*) dist=dist/${row#k6-sync-}-sync ;;
  k6-plain-*) dist=dist/${row#k6-plain-}-plain ;;
  m1-*) dist=dist/${row#m1-} ;;
  *) echo "riga sconosciuta: $row" >&2; exit 2 ;;
esac
[ -d "$dist" ] || { echo "manca $dist (build-host.sh)" >&2; exit 2; }
case $row in k3) csp=engine ;; k4) csp=nowasm ;; *) csp=base ;; esac
launches=1
[ "$row" = m2 ] && launches=10
prefix=""
[ "$smoke" = smoke ] && prefix="smoke-"
out="risultati/${prefix}kit-$row-$br-$run-laptop.txt"

case $br in
  chromium) bin=/usr/bin/chromium ;;
  chrome) bin=/usr/bin/google-chrome-stable ;;
  firefox) bin=/usr/bin/firefox ;;
  webkit) bin=/usr/lib/webkitgtk-6.0/MiniBrowser ;;
  *) echo "browser sconosciuto: $br" >&2; exit 2 ;;
esac
ver=$($bin --version 2>/dev/null | head -1)
[ "$br" = webkit ] && ver="WebKitGTK $(pkg-config --modversion webkitgtk-6.0 2>/dev/null || echo '?') (MiniBrowser, parente di Safari; non è Safari)"

work=$(mktemp -d "${TMPDIR:-/tmp}/kit-run.XXXXXX")
spid="" bpid="" xpid=""
stop_group() { # ferma un gruppo di processo creato da questo script, per PID salvato
  [ -n "$1" ] || return 0
  kill -TERM -- "-$1" 2>/dev/null
  for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 -- "-$1" 2>/dev/null || return 0; sleep 0.2; done
  kill -KILL -- "-$1" 2>/dev/null
}
cleanup() { stop_group "$bpid"; stop_group "$xpid"; stop_group "$spid"; wait 2>/dev/null; rm -rf "$work"; }
trap cleanup EXIT

# ---- Validità della corsa (regole di lettura) --------------------------------------------------
load=$(cut -d' ' -f1 /proc/loadavg)
# Contano solo i processi dello spike (modifica di Marco del 2026-11-29, kit-regola.txt): quelli con
# la cartella di lavoro dentro lo spike. Gli altri si registrano per PID e nome; decide il carico.
spike_dir=$(pwd -P)
all_pids=$( (pgrep -x 'rustc|cargo|napi|vite'; pgrep -f 'node.*(napi|vite)') 2>/dev/null | sort -u)
busy_pids=""; other_pids=""
for p in $all_pids; do
  case "$(readlink "/proc/$p/cwd" 2>/dev/null)" in
    "$spike_dir"*) busy_pids="$busy_pids $p" ;;
    *) other_pids="$other_pids $p" ;;
  esac
done
busy=""
[ -z "${busy_pids# }" ] || busy=$(ps -o pid=,comm= -p "$(echo $busy_pids | tr " " ",")" 2>/dev/null | sed 's/^ *//' | tr '\n' ';')
other=""
[ -z "${other_pids# }" ] || other=$(ps -o pid=,comm= -p "$(echo $other_pids | tr " " ",")" 2>/dev/null | sed 's/^ *//' | tr '\n' ';')
gov=$(sort -u /sys/devices/system/cpu/cpu*/cpufreq/scaling_governor 2>/dev/null | tr '\n' ' ')
power=""
for ps in /sys/class/power_supply/*; do
  [ -e "$ps/online" ] && power="$power $(basename "$ps"):type=$(cat "$ps/type" 2>/dev/null):online=$(cat "$ps/online")"
done
shas=$(find "$dist" -type f \( -name '*.js' -o -name '*.wasm' \) | sort | xargs sha256sum)
reasons=""
awk -v l="$load" 'BEGIN{exit !(l < 2.0)}' || reasons="$reasons carico>=2.0;"
[ -z "$busy" ] || reasons="$reasons processi_vietati_in_corsa;"
if [ -z "$power" ]; then power_txt="n/d (nessuna voce con «online» in /sys/class/power_supply: l'alimentazione non si può verificare qui)"
else
  power_txt=$power
  case $power in *"type=Mains:online=1"*|*"type=Mains online=1"*) ;; *) echo "$power" | grep -q "online=1" || reasons="$reasons alimentatore_non_online;" ;; esac
fi
# kit-binari.txt (scritto da freeze-binari.sh, formato di sha256sum): ogni file JS e .wasm servito
# deve comparire nel file con lo stesso sha256. KIT_BINARI cambia il percorso (solo per le prove).
binari=${KIT_BINARI:-risultati/kit-binari.txt}
if [ -f "$binari" ]; then
  bin_txt="confrontato con $binari"
  while read -r h f; do
    grep -q "^$h " "$binari" || reasons="$reasons sha256_non_in_kit-binari($f);"
  done <<<"$shas"
else
  bin_txt="$binari assente (corsa di prova: nessun confronto)"
fi
valid=si
[ -z "$reasons" ] || valid="no ($reasons)"

mkdir -p risultati
smoke_txt=no
[ -n "$smoke" ] && smoke_txt=si
{
  echo "riga: $row"
  echo "browser: $br"
  echo "versione_browser: $ver"
  echo "corsa: $run"
  echo "prova_di_fumo: $smoke_txt"
  echo "utc: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "dist_servita: $dist"
  echo "lanci_nella_corsa: $launches"
  echo "== validita della corsa =="
  echo "alimentazione_rete: $power_txt"
  echo "carico_medio_1min: $load (soglia < 2.0)"
  echo "processi_rustc_cargo_napi_vite_dello_spike: ${busy:-nessuno}"
  echo "altri_processi_rustc_cargo_napi_vite (registrati, non vietati): ${other:-nessuno}"
  echo "governatore_cpu: ${gov:-n/d}"
  echo "cinque_processi_piu_pesanti_cpu:"
  ps -eo pid,pcpu,comm --sort=-pcpu | head -6 | sed 's/^/  /'
  echo "sha256_js_wasm_serviti:"
  echo "$shas" | sed 's/^/  /'
  echo "kit-binari: $bin_txt"
  echo "corsa_valida: $valid"
} >"$out"
if [ "$valid" != si ] && [ -z "$smoke" ]; then
  mv "$out" "$out.non-valida"
  echo "corsa non valida (scritta in $out.non-valida): $valid" >&2
  exit 3
fi

# ---- Una o più prove (M2: 10 lanci, ognuno un processo nuovo con un profilo nuovo) --------------
for i in $(seq "$launches"); do
  rm -f "$work/ports" "$work/disp"
  echo "" >>"$out"
  echo "##### lancio $i di $launches #####" >>"$out"
  setsid node server.mjs --dist "$dist" --csp "$csp" --out "$out" --portfile "$work/ports" & spid=$!
  for _ in $(seq 50); do [ -s "$work/ports" ] && break; sleep 0.1; done
  [ -s "$work/ports" ] || { echo "il server non è partito" >>"$out"; stop_group "$spid"; spid=""; continue; }
  port=$(node -p "JSON.parse(require('fs').readFileSync('$work/ports','utf8')).port")
  eport=$(node -p "JSON.parse(require('fs').readFileSync('$work/ports','utf8')).enginePort")
  case $row in
    k3) q="?engine=$eport" ;;
    m3m4) q="?m3=1" ;;
    m2|m1-*) q="?m2=1" ;;
    *) q="" ;;
  esac
  url="http://127.0.0.1:$port/$q"
  prof="$work/profile-$i"
  mkdir -p "$prof"
  case $br in
    chromium|chrome)
      setsid "$bin" --headless=new --user-data-dir="$prof" --no-first-run --disable-gpu "$url" >/dev/null 2>&1 & bpid=$! ;;
    firefox)
      setsid "$bin" --headless --no-remote --profile "$prof" "$url" >/dev/null 2>&1 & bpid=$! ;;
    webkit)
      # Niente modalità headless: gira in un Xvfb privato su un display libero scelto da Xvfb.
      setsid Xvfb -displayfd 3 -nolisten tcp -screen 0 1280x800x24 3>"$work/disp" >/dev/null 2>&1 & xpid=$!
      for _ in $(seq 50); do [ -s "$work/disp" ] && break; sleep 0.1; done
      mkdir -p "$prof/data" "$prof/cache" "$prof/config"
      DISPLAY=":$(tr -d '[:space:]' <"$work/disp")" XDG_DATA_HOME="$prof/data" XDG_CACHE_HOME="$prof/cache" XDG_CONFIG_HOME="$prof/config" \
        setsid "$bin" "$url" >/dev/null 2>&1 & bpid=$! ;;
  esac
  # Il server esce da solo dopo il POST /result; tetto di 60 s.
  deadline=$((SECONDS + 60))
  while kill -0 "$spid" 2>/dev/null && [ $SECONDS -lt $deadline ]; do sleep 0.1; done
  if kill -0 "$spid" 2>/dev/null; then echo "esito: NESSUN risultato in 60 s (lancio $i)" >>"$out"; fi
  stop_group "$bpid"; bpid=""
  stop_group "$xpid"; xpid=""
  stop_group "$spid"; spid=""
  wait 2>/dev/null
  # Niente deve restare: processi con il profilo di questo lancio.
  left=$(pgrep -f "$prof" 2>/dev/null | tr '\n' ' ')
  if [ -n "$left" ]; then
    echo "avviso: processi rimasti con il profilo $prof (fermati per PID): $left" >>"$out"
    # shellcheck disable=SC2086
    kill -KILL $left 2>/dev/null
  fi
done

node summary.mjs "$out" >>"$out"
echo "$out"
grep -E '^(corsa_valida|riepilogo_)' "$out" | head -20

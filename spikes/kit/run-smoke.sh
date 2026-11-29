#!/usr/bin/env bash
# Prova di fumo S-4: per ogni browser e caso CSP avvia il server, apre la pagina
# senza finestre e aspetta il file del risultato (max 60 s). Uccide solo i PID salvati.
# Uso: ./run-smoke.sh "<browser> ..." "<caso> ..."   (predefiniti: tutti i browser, casi A e B)
set -u
cd "$(dirname "$0")"
BROWSERS=${1:-"chromium chrome firefox webkit"}
CASES=${2:-"A B"}
WORK=$(mktemp -d "${TMPDIR:-/tmp}/kit-smoke.XXXXXX")

for caso in $CASES; do
  for br in $BROWSERS; do
    out="risultati/smoke-$caso-$br-laptop.txt"
    rm -f "$out" "$WORK/port"
    case $br in
      chromium) bin=/usr/bin/chromium ;;
      chrome) bin=/usr/bin/google-chrome-stable ;;
      firefox) bin=/usr/bin/firefox ;;
      webkit) bin=/usr/lib/webkitgtk-6.0/MiniBrowser ;;
    esac
    ver=$($bin --version 2>/dev/null | head -1)
    [ "$br" = webkit ] && ver="WebKitGTK $(pkg-config --modversion webkitgtk-6.0 2>/dev/null || echo '?') (MiniBrowser)"

    node server.mjs "$caso" "$br" "$ver" "$WORK/port" & spid=$!
    for _ in $(seq 50); do [ -s "$WORK/port" ] && break; sleep 0.1; done
    url="http://127.0.0.1:$(cat "$WORK/port")/"
    prof="$WORK/profile-$caso-$br"; mkdir -p "$prof"

    case $br in
      chromium|chrome)
        "$bin" --headless=new --user-data-dir="$prof" --no-first-run --disable-gpu "$url" >/dev/null 2>&1 & bpid=$! ;;
      firefox)
        "$bin" --headless --no-remote --profile "$prof" "$url" >/dev/null 2>&1 & bpid=$! ;;
      webkit)
        # Niente modalita headless: gira in un Xvfb privato (mai sul desktop).
        Xvfb :97 -screen 0 1280x800x24 >/dev/null 2>&1 & xpid=$!
        sleep 1
        DISPLAY=:97 "$bin" "$url" >/dev/null 2>&1 & bpid=$! ;;
    esac

    for _ in $(seq 600); do [ -s "$out" ] && break; sleep 0.1; done
    [ -s "$out" ] && echo "$caso $br: risultato scritto" || echo "$caso $br: NESSUN risultato in 60 s"
    kill "$bpid" 2>/dev/null; kill "$spid" 2>/dev/null; [ -n "${xpid:-}" ] && kill "$xpid" 2>/dev/null
    wait 2>/dev/null; unset xpid
  done
done
rm -rf "$WORK"

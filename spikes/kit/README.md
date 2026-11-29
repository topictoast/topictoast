# Spike S-4: kit nel browser (codice da buttare)

Fuori dai workspace del prodotto e dal gate. Piano e soglie: `PIANO.md`. Regole di lettura:
`risultati/kit-regola.txt`. Risultati grezzi: `risultati/`. Le corse con prefisso `smoke-` provano
solo l'attrezzatura e non contano come misure.

## Ordine di lavoro

1. `./build-all.sh` (nativo, varianti di stack, build di peso, app ospite; si può chiamare per
   parti: `stack`, `peso`, `ospiti`). Il nativo scrive anche `risultati/kit-atteso/` (K2).
2. `node corpus/generate.mjs` rigenera il corpus (il risultato è committato).
3. `./run-row.sh <riga> <browser> <corsa> [smoke]` una corsa; `./smoke-browser.sh <browser>` le
   prove di fumo di un browser. Righe: `k1k2 k3 k4 m2 m3m4 k6-<async|sync|plain>-<64m|8m|1m>
   m1-<w-s-base|w-s-jq|w-s-cron|w-s-full|w-o3-full|w-z-full>`.
4. Prima della prima corsa misurata: `./freeze-binari.sh` (scrive `risultati/kit-binari.txt`, sha256sum di ogni JS e .wasm di dist/; senza «smoke» `run-row.sh` rifiuta una corsa con sha256 diversi).
5. `./k5.sh`, `node weight.mjs`, `./layout-report.sh`, `node deps.mjs` (aggiungere `smoke` per le prove).

## Pezzi

- `src/`: prototipo del validatore (crate `kitvalidator`, feature `jq` e `cron`, tutte e due di
  default). `build.rs` aggiunge un secondo `-zstack-size` dopo quello di napi-build quando
  `KIT_STACK_SIZE` è impostata (con `RUSTFLAGS` l'argomento viene prima e perde: provato).
- `build-variant.sh`: una variante wasm (profilo, feature, stack). Dopo la prima compilazione
  legge il minimo di memoria dichiarato nel `.wasm` (`wasm-layout.mjs`) e rigenera il caricatore
  con `threadlessInitialMemory` uguale a quel minimo.
- **Memoria per M4**: il caricatore generato da napi-rs non la espone (`__wasmMemory` è una `const`
  del modulo). `build-variant.sh` aggiunge in fondo a `validator.wasip1-browser.js` la riga
  `export const __kitMemory = __wasmMemory`; la pagina legge `mod.__kitMemory.buffer.byteLength`.
- `pkg/`: il pacchetto locale `@topictoast/validator` (mai pubblicato); `build-host.sh` ci copia
  caricatore e `.wasm` della variante scelta. `host/`: app ospite con Vite (impostazioni predefinite,
  nessun file di configurazione) e pagina senza bundler (`vite.plain.config.js` prepara solo il bundle).
- `server.mjs`: CSP come intestazione vera, mai COOP/COEP, seconda porta come «motore» (K3).
- `run-row.sh`: campi di validità in testa al file grezzo, un browser nuovo con profilo nuovo per
  lancio (M2: 10 lanci), WebKitGTK in un Xvfb privato (`-displayfd`), arresto per PID salvati.
- `summary.mjs`: righe `riepilogo_...` in fondo al file grezzo, secondo le regole di lettura.

# Spike S-4, il kit nel browser: risultati

Piano e soglie: `PIANO.md`. Regole di lettura: `risultati/kit-regola.txt`, scritte prima di ogni
corsa misurata, con la modifica datata del 2026-11-29 (soglia di peso alzata da Marco dopo la prova
di fumo; processi dello spike; alimentazione «n/d»). Binari congelati: `risultati/kit-binari.txt`
(48 file, sha256), prima della prima corsa misurata.

Come leggere i numeri:

- tutte le corse misurate sono sulla macchina di sviluppo (16 core, Linux), senza finestre
  (`--headless`; WebKitGTK in un display Xvfb privato), con server e «motore» su `127.0.0.1`: la
  rete non c'è;
- tre motori di browser, non quattro: Chromium 158 e Chrome 158 sono la stessa build di Blink.
  WebKitGTK 2.54.3 (MiniBrowser) è un parente di Safari, **non** Safari;
- **Safari macOS, Safari iOS e Chrome Android: non misurati** (nessun dispositivo, decisione di
  Marco);
- 3 corse per riga e per browser, tutte valide: **174 corse nei browser** (60 delle righe K1-K4, M2, M3 e M4, 108 delle varianti K6, 6 caricamenti per il peso) più 3 file a tavolino (K5, M1 e la sua riproducibilità), in `risultati/kit-*`, nessuna
  corsa ripetuta. Il carico medio è stato controllato prima di ogni corsa;
- il validatore è un **prototipo**: jaq e croner sono candidati dello spike, non scelte del
  prodotto. Il caricatore misurato ha una riga in più rispetto a quello generato da napi-rs
  (`export const __kitMemory = __wasmMemory`, per leggere la memoria in M4).

Etichette: «misurata» (c'è un file grezzo), «osservata senza file grezzo», «ipotesi», «fuori dalle
regole» (misurata, ma fuori dalle regole di lettura).

## Esito per riga

| Riga | Esito | Numeri | File grezzi |
| --- | --- | --- | --- |
| K1, caricamento senza COOP/COEP | superata, 3 su 3 in ogni browser | `crossOriginIsolated` falso, 0 `Worker` e 0 `SharedArrayBuffer` costruiti, 39 esiti su 39 | `kit-k1k2-<browser>-<n>` |
| K2, esiti identici al nativo | superata, 3 su 3 in ogni browser | 0 differenze su 39 documenti, compresi quelli al limite di profondità e appena oltre | `kit-k1k2-…`, `kit-atteso/` |
| K3, CSP restrittiva | superata, 3 su 3 in ogni browser | validatore pronto, fetch verso il «motore» su un'altra origine con 200, 0 violazioni non ammesse | `kit-k3-…` |
| K4, CSP senza `'wasm-unsafe-eval'` | superata, 3 su 3 in ogni browser | `CompileError` come promessa rifiutata, catturata; la pagina resta viva | `kit-k4-…` |
| K5, nome nel bundle dell'ospite | superata | 0 occorrenze di «topictoast», del nome utente e di `/home/` in JS, `.wasm` e nomi dei file di Vite; con le mappe dei sorgenti accese 1 occorrenza, nel codice dell'ospite | `kit-k5-laptop.txt` |
| K6, varianti | tutte e 9 caricano e superano K2, 3 su 3 in ogni browser | caricamento asincrono con Vite, istanza sincrona, bundle ESM senza bundler; stack 64.000.000 byte, 8 MiB, 1 MiB | `kit-k6-…` |
| M1, peso gzip | **667.744 byte**: fallisce la soglia iniziale di 600 KB, supera quella di 800 KB fissata da Marco dopo la prova di fumo | `.wasm` 607.435, caricatore 57.506, pagina 2.396 (vedi sotto) | `kit-m1-laptop.txt`, `kit-m1-riproducibile-laptop.txt` |
| M2, avvio a freddo | superata, 3 su 3 in ogni browser | mediane: Chromium 30,1-30,7 ms, Chrome 27,0-28,1, Firefox 42,0-49,5, WebKitGTK 32,5-33,0; minimo e massimo dei 30 avvii: Chromium 28,7-34,6, Chrome 25,7-31,4, Firefox 32,0-110,0, WebKitGTK 30,0-37,0 | `kit-m2-…` |
| M3, latenza | riportata | documento piccolo: circa 0,4 ms (100 validazioni); 500 task: mediana 64-69,5 ms, p99 67-73,7 | `kit-m3m4-…` |
| M4, memoria lineare | riportata | dopo il primo esito: 64.552.960 byte con lo stack di napi-build, 8.978.432 con 8 MiB, 1.638.400 con 1 MiB; dopo il corpus +1,7 MB | `kit-m3m4-…`, `kit-k6-…` |

## Peso, nel dettaglio (misurata)

Build giudicata: release, `opt-level = "s"`, `lto = "fat"`, `codegen-units = 1`, `strip`, senza
`wasm-opt`. Somma gzip `-9` dei file che la pagina dell'ospite chiede.

| Build | Somma (byte) |
| --- | --- |
| base (formato, `dag`, schemi) | 148.337 |
| + jq | 656.421 |
| + cron | 160.480 |
| completo, giudicata | 667.744 |
| completo, `opt-level = 3` | 760.624 |
| completo, `opt-level = "z"` | 604.287 |

- jaq con tutte le funzioni predefinite pesa circa 508 KB dei 668: quasi tutto il validatore.
- **Misurata:** il `.wasm` completo contiene il database dei fusi orari (349 intestazioni `TZif`,
  0 nella build base), portato da jiff tramite le funzioni di data di jaq. Quanto pesi da solo non
  è isolato.
- **Fuori dalle regole, senza file grezzo:** con le sole funzioni di base di jaq (senza date,
  regex, matematica, formati e log, tolte insieme) il totale è circa 396 KB.
- Riproducibilità: tre build pulite della cartella wasm del target danno lo stesso sha256 del
  `.wasm`; il chunk JS non è stato ricostruito tre volte.

## Errori con `'wasm-unsafe-eval'` negato (misurata, K4)

- Chromium e Chrome: «WebAssembly.instantiate(): Compiling or instantiating WebAssembly module
  violates the following Content Security policy directive because 'unsafe-eval' is not an
  allowed source of script…».
- Firefox: «call to WebAssembly.instantiate() blocked by CSP».
- WebKitGTK: «Refused to create a WebAssembly object because 'unsafe-eval' or 'wasm-unsafe-eval'
  is not an allowed source of script…».

Tutti `CompileError`, tutti catturabili: il kit può riconoscerli per tipo, non per testo.

## Profondità e stack

- **Misurata (K2, K6):** al limite (JSON 128 livelli, task 32, jq 64 parentesi) il validatore
  accetta, appena oltre risponde con il codice di limite, uguale al nativo, con tutte e tre le
  varianti di stack.
- **Fuori dalle regole** (`risultati/fuori-regole-jq-profondita-laptop.txt`, Node 26, V8): il
  controllo del prototipo conta solo parentesi e interpolazioni. Annidamenti senza parentesi
  (`if … then … end`, catene di `|`, `try`, `-`, `and`):
  - a 1.000 livelli passano sul nativo e con gli stack da 64 MB e 8 MiB; con 1 MiB gli `if`
    annidati vanno in crash (`RuntimeError: memory access out of bounds`);
  - a 10.000 livelli il **nativo manda in crash Node** (`SIGSEGV`) e il wasm lancia
    `RangeError: Maximum call stack size exceeded` (lo stack nativo del motore JS) o va in crash.
  Il controllo di profondità del prototipo quindi non basta: serve un limite che copra ogni
  costrutto di jq, controllato prima di jaq. Senza, la regola di FR-4 «mai un crash» non regge, e
  una scelta dello stack da 1 MiB non è sicura.

## Altri rilievi

- **CSP, violazione innocua (misurata, K3):** con `'wasm-unsafe-eval'` ogni browser segnala una
  violazione di `script-src` per `eval`, dal rilevamento di `new Function` in `@emnapi/runtime`,
  catturato. Un ospite che raccoglie le violazioni la riceve a ogni caricamento.
- **Nome nel `.wasm` (misurata nella prova di fumo):** senza `--remap-path-prefix` il `.wasm`
  contiene i percorsi della home; con la build giudicata 0 occorrenze (K5).
- **Stack di napi-build:** `-zstack-size` passato con `RUSTFLAGS` perde contro quello di
  napi-build 2.6.0; vince un `-zstack-size` aggiunto da `build.rs` dopo (misurata sul `.wasm`,
  `risultati/wasm-layout-laptop.txt`).
- **Latenza del documento da 500 task (ipotesi):** il prototipo rilegge le definizioni standard di
  jaq per ogni espressione; non è stato ottimizzato.
- **Dipendenze (misurata, `risultati/dipendenze.txt`):** 86 crate e 158 pacchetti npm, 0 avvisi
  OSV. Una licenza fuori elenco: `argparse` 3.0.4 (PSF-2.0), dipendenza di sviluppo di
  `@napi-rs/cli`, ammessa solo come tale. `lightningcss` (MPL-2.0, da Vite) non modificato. Sei
  crate indiretti con meno di due settimane portati alla versione precedente prima del
  congelamento.

## Per l'ADR

Dopo questi risultati Marco ha scelto di non mettere il validatore nel browser nella v1: il kit valida
tramite il motore ([ADR della validazione tramite il motore](../../docs/decisions/2026-11-29-kit-validation-api.md),
che sostituisce quella del validatore nel browser). I punti qui sotto descrivono le scelte prese sul
wasm prima di quella decisione; le misure restano la base se il wasm si riapre.

1. Il bersaglio `wasm32-wasip1` senza thread regge su tre motori di browser, senza COOP/COEP e con
   la CSP di AD-19; Safari e i telefoni restano un rischio non misurato.
2. Caricamento predefinito: asincrono con il bundler dell'ospite; il bundle ESM preconfezionato
   funziona per chi non ha un bundler.
3. Stack: insieme a un limite di profondità jq completo. Marco ha scelto lo stack di napi-build
   (ADR, punto 6).
4. `'wasm-unsafe-eval'` negato: Marco ha scelto la validazione tramite una risorsa nuova
   dell'API (ADR, punto 4).
5. Peso: l'elenco chiuso delle funzioni jq del prodotto decide quasi tutto il peso.

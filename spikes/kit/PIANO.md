# Spike S-4, il kit nel browser: piano

Fonte dei criteri: spine, sezione «S-4 — Kit nel browser», e le regole AD-11 (un solo validatore
Rust, esposto a JS con napi-rs) e AD-19 (kit nelle pagine dell'ospite). L'ADR finale è
`docs/decisions/YYYY-MM-DD-kit-browser.md` e aggiorna AD-11 e AD-19.

Stato: **soglie di peso e di avvio decise da Marco il 2026-11-29** (la spine le assegna a lui: né
il PRD né la UX le fissano). Le regole di lettura vanno in `risultati/kit-regola.txt` e si
committano prima della prima corsa misurata; dopo una corsa le soglie non cambiano.

Decisioni di Marco (memlog dell'architettura, voci 200-204, 2026-11-29):

- il dialetto SQL delle pipeline stream vive in un crate puro a parte, usato dal ruolo delle
  pipeline e da quello della validazione a secco, mai dal validatore del browser: chiude la
  domanda aperta della spine sul luogo dell'implementazione unica del dialetto;

- nessun dispositivo Apple né Android: Safari macOS, Safari iOS e Chrome Android restano
  **non misurati**, mai superati; il MiniBrowser di WebKitGTK è il parente di Safari ed è
  etichettato come tale in ogni file grezzo;
- le corse girano sul portatile, con un controllo del carico prima di ogni corsa;
- download da npm approvato: @napi-rs/cli 3.10.12, @napi-rs/wasm-runtime 1.2.7, @emnapi/core,
  @emnapi/runtime ed emnapi 2.0.0-beta.3, vite 8.3.8, senza script di installazione.

## 0. Prova di fattibilità (fatta il 2026-11-29, non misurata)

File grezzi in `risultati/smoke-<caso>-<browser>-laptop.txt`, codice nel commit della prova.

Etichette come nel resto degli spike: «misurata» (c'è un file grezzo), «osservata senza file
grezzo», «ipotesi».

- **Misurata.** Un modulo minimo (serde_json, una funzione) compilato con napi-rs per `wasm32-wasip1`
  senza thread carica e risponde in Chromium 158, Chrome 158, Firefox 160 e WebKitGTK 2.54.3, da una
  pagina senza COOP/COEP (`crossOriginIsolated` falso) e con la CSP
  `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'` come intestazione
  vera. Stesso esito nei quattro browser.
- **Osservata senza file grezzo.** Stesso esito del modulo nativo in Node (controllo dell'agente).
- **Misurata.** Senza `'wasm-unsafe-eval'` tutti e quattro rifiutano con un `CompileError` che la
  pagina cattura; il testo cambia per browser.
- **Misurata.** Con `'wasm-unsafe-eval'` ogni browser segnala comunque una violazione di
  `script-src` per `eval`: è il rilevamento di `new Function` in `@emnapi/runtime`
  (`dist/emnapi.js:10`), catturato, con ripiego senza `eval`. Un ospite che raccoglie le violazioni
  della CSP la vede a ogni caricamento. WebKitGTK segnala anche `img-src` per `/favicon.ico`,
  richiesta dal MiniBrowser stesso.
- **Osservata senza file grezzo.** Il caricatore generato non crea worker e non usa URL `blob:`.
  `SharedArrayBuffer` compare nel codice di `@emnapi/core` impacchettato, nei percorsi dei thread,
  ma non è stato eseguito: nessun errore senza isolamento. K1 lo misura (sotto).
- **Osservata senza file grezzo.** Il caricatore importa `@napi-rs/wasm-runtime` ed
  `@emnapi/runtime` con nomi nudi: serve un bundler o un bundle preconfezionato.
- **Misurata sul `.wasm` della build.** napi-build 2.6.0 passa `-zstack-size=64000000`
  (`src/wasi.rs:409`): lo stack parte da 64.000.000 byte e la memoria importata dichiara un minimo
  di 978 pagine (circa 61 MiB) e un massimo di 65.536 (4 GiB). La prova ha caricato con 1.024
  pagine iniziali.
- **Misurata.** Il `.wasm` contiene 5 volte il percorso della home dello sviluppatore (posizioni dei
  panic delle dipendenze). Nel prodotto il percorso del repository porterebbe anche «topictoast»
  nel `.wasm` (ipotesi).
- **Misurata.** Peso della prova (non è il validatore): `.wasm` 75.004 byte gzip, colla JS
  impacchettata da Vite 57.532 byte gzip (15.812 prima del bundler).

## 1. Scelte a tavolino

Ogni scelta riporta l'alternativa scartata; l'ADR la ripete con i numeri misurati.

1. **Versioni.** Quelle della spine: napi 3.16.1, napi-derive 3.7.0, napi-build 2.6.0,
   @napi-rs/cli 3.10.12, @napi-rs/wasm-runtime 1.2.7, emnapi 2.0.0-beta.3. Non si sale a napi-build
   2.7.0 (2026-11-23): ha meno di due settimane. Dopo il primo file delle dipendenze si controllano
   su OSV tutte le dipendenze transitive, Cargo e npm; una con un avviso si porta subito alla versione
   corretta, citando l'avviso.
2. **Prototipo del validatore, con un insieme di dipendenze fissato qui.** Il validatore del
   prodotto non esiste: il peso misurato vale per questo insieme, e per il prodotto resta
   un'ipotesi. Il prototipo copre quello che AD-11 assegna al browser:
   - **formato**: un modello ridotto del sottoinsieme OWS con `serde` derivato (do, set, switch,
     fork, for, try, call, `dag`), letto da JSON con serde_json 1.0.154;
   - **`dag`**: riferimenti a task inesistenti e cicli;
   - **schemi**: il sottoinsieme chiuso di JSON Schema di AD-10, scritto a mano, con le parole
     chiave vietate rifiutate per nome;
   - **jq**: ogni espressione compilata con jaq (jaq-core 3.1.2, jaq-std 3.0.4 con tutte le
     funzioni predefinite, cioè `std`, `format`, `log`, `math`, `regex`, `time`, e jaq-json 2.0.3;
     licenza MIT), con le funzioni vietate da FR-17 rifiutate. Tutte le funzioni predefinite sono il
     caso peggiore: l'elenco chiuso del prodotto non è ancora deciso e potrà solo togliere;
   - **cron**: croner 4.0.3 senza le funzioni predefinite, con `jiff` e senza `chrono` (che ha un
     avviso di manutenzione);
   - **limiti di profondità**, controllati prima di passare il testo a serde_json o a jaq: JSON fino
     a 128 livelli (il limite predefinito di serde_json), task annidati fino a 32, espressioni jq
     annidate fino a 64. Oltre, un errore con un codice, mai un crash;
   - **niente SQL**: il dialetto delle pipeline stream non entra nel crate compilato per il browser
     (AD-11).
   jaq e croner sono **candidati dello spike**, non scelte del prodotto: l'interprete jq lo decide
   la spec della prima storia che usa jq. Scartato: misurare solo la prova minima, che non dice
   niente sul peso di jq.
   Licenze: ogni dipendenza transitiva, Cargo e npm, deve stare nell'elenco della sezione Stack
   della spine; il controllo si fa sul primo file delle dipendenze, prima delle corse.
3. **La build che si giudica.** Profilo release con `opt-level = "s"`, `lto = "fat"`,
   `codegen-units = 1`, `strip = true`, senza `wasm-opt` (non installato). Le build con
   `opt-level = 3` e `"z"` si riportano accanto, senza soglia.
4. **Esito.** `validate(documento, contesto) -> JSON` con l'elenco degli errori, ognuno con codice e
   puntatore JSON. Il contesto (manifest, segreti, funzioni) è un JSON fisso del corpus.
5. **Pulizia del `.wasm` per FR-44.** Profilo release con `strip`, `--remap-path-prefix` per la
   home, il registro di Cargo e il repository, nome del binario senza «topictoast». Scartato: un
   controllo solo sui file JS, che non vede le stringhe nel `.wasm`.
6. **Stack e memoria iniziale.** Tre varianti: lo stack di napi-build (64.000.000 byte), 8 MiB e
   1 MiB, con un `-zstack-size` aggiunto dopo quello di napi-build; si verifica nel `.wasm` quale
   vale (puntatore dello stack iniziale e minimo dichiarato). La memoria iniziale segue lo stack.
   Una variante vale solo se supera K2 anche sugli input al limite di profondità e appena oltre. Un
   trap del wasm (stack esaurito, `unreachable`) conta come esito diverso dal nativo: la variante
   fallisce K2. Scartato: tenere 61 MiB senza provarlo, che pesa sui telefoni (ipotesi, non
   misurabile qui).
7. **Caricamento.** Tre varianti: `asyncInit: true` con il bundler dell'ospite (Vite), istanza
   sincrona, bundle ESM preconfezionato caricato senza bundler.
8. **Memoria nel browser.** Dimensione della memoria lineare del wasm (`buffer.byteLength`) dopo
   l'avvio e dopo il corpus: è l'unica misura che funziona in tutti i browser senza isolamento
   cross-origin.

## 2. Che cosa si costruisce (codice da buttare, fuori dai workspace e dal gate)

- Crate `spikes/kit`, toolchain 1.99.1 fissata, build nativa per Node e `wasm32-wasip1`.
- Pacchetto locale `@topictoast/validator` (solo nella cartella dello spike, mai pubblicato) e
  un'app ospite minima con Vite che lo importa come farebbe un integratore.
- Server con i soli moduli di Node: pagina, JS e `.wasm` con la CSP come intestazione vera, mai
  COOP/COEP; una seconda porta fa da motore per provare `connect-src` verso un'altra origine.
- Corpus committato prima delle corse: documenti validi e non validi, uno per classe di errore
  (formato, riferimento inesistente, ciclo, parola chiave di schema vietata, jq con errore di
  sintassi, funzione jq vietata, cron non valido), più gli input al limite e appena oltre ogni
  limite di profondità (JSON 128 e 129 livelli, task 32 e 33, jq 64 e 65, jq con 10.000 parentesi),
  un documento da 500 task con 200 espressioni jq, testo Unicode. Gli esiti attesi sono quelli del
  modulo nativo in Node, committati prima delle corse.
- La pagina, prima di importare il caricatore, registra `typeof SharedArrayBuffer` e conta le
  costruzioni di `Worker` e di `SharedArrayBuffer` con un involucro sui due costruttori.
- Script che avvia ogni browser senza finestre con un profilo nuovo, salva i PID e li chiude per
  PID; WebKitGTK in un display Xvfb privato.

## 3. Prove e soglie

Browser: Chromium 158, Chrome 158, Firefox 160, WebKitGTK 2.54.3 (parente di Safari). Ogni riga si
ripete in 3 corse per browser.

| Id | Che cosa | Soglia | Fonte |
| --- | --- | --- | --- |
| K1 | Caricamento senza COOP/COEP | `crossOriginIsolated` falso, 0 `Worker` e 0 `SharedArrayBuffer` costruiti, validatore pronto, corpus eseguito: 3 corse su 3 per browser | spine, AD-11 |
| K2 | Esiti identici al nativo | 0 differenze sul JSON esatto, documento per documento, in ogni browser; un trap conta come differenza | FR-39 |
| K3 | CSP restrittiva: `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' <motore>` | carica, valida e raggiunge il motore; nessuna aggiunta (`'unsafe-eval'`, `blob:`, `worker-src`). Violazioni ammesse, per direttiva e sorgente: `script-src` `eval` da `@emnapi/runtime` (rilevamento di `new Function`) e `img-src` per `/favicon.ico` chiesto dal browser; ogni altra fa fallire la riga | AD-19 |
| K4 | CSP senza `'wasm-unsafe-eval'` | l'errore arriva come promessa rifiutata che il kit cattura, la pagina resta viva; testo esatto per browser nel file grezzo | spine |
| K5 | Nome nel bundle dell'ospite | 0 occorrenze, senza distinguere maiuscole, di «topictoast», del nome utente e di `/home/` in JS, CSS, `.wasm` e nomi dei file prodotti da Vite con le impostazioni predefinite (senza mappe dei sorgenti). Con le mappe dei sorgenti accese si riportano le occorrenze, senza soglia | FR-44 |
| K6 | Varianti di caricamento e di stack | quali caricano in ogni browser e passano K2; riportate, nessuna soglia | spine |
| M1 | Peso gzip `-9` dei file che la build di Vite dell'ospite serve per il validatore (chunk JS e `.wasm`), sulla build giudicata e con il prototipo completo; base, + jq, + cron riportati accanto | **≤ 800 KB** (Marco, modificata il 2026-11-29 dopo la prova di fumo) | spine |
| M2 | Avvio a freddo: dall'import del caricatore al primo esito di una validazione (documento piccolo), server locale, cache disattivata; ogni campione è un processo del browser nuovo con un profilo nuovo, 10 per corsa | **mediana ≤ 100 ms** in ogni corsa e browser (Marco) | spine |
| M3 | Latenza di una validazione, documento piccolo e da 500 task, dopo 10 di riscaldamento | riportata: mediana e p99 su 100 validazioni, con la risoluzione del timer del browser | spine |
| M4 | Memoria lineare dopo l'avvio e dopo il corpus | riportata, per variante di stack | spine |

**Soglie decise da Marco il 2026-11-29** (memlog dell'architettura, voci 203 e 205). La proposta era
400 KB e 150 ms:

- **M1, peso: ≤ 800 KB gzip** (prima 600 KB; Marco l'ha alzata dopo la prova di fumo, che dava
  667.335 byte con la build giudicata) per i chunk JS più il `.wasm` del prototipo completo, sulla build
  giudicata. Il validatore si scarica alla prima validazione nell'editor e poi resta in cache: su una
  rete mobile da circa 1 MB/s sono circa 0,8 s (ipotesi sulla rete).
- **M2, avvio: mediana ≤ 100 ms sul portatile** in ogni corsa e in ogni browser. Un telefono è
  più lento del portatile di 3-5 volte: è un'ipotesi, non misurabile qui, e Safari resta non
  misurato. Con quel fattore 100 ms diventano 0,3-0,5 s.

## 4. Ordine e arresto

1. Prototipo e corpus; esiti nativi committati.
2. K5 e M1 a tavolino (non dipendono dal browser): se M1 non passa, la corsa si ferma e si porta a
   Marco prima di continuare.
3. K1, K2, K3, K4 per browser; poi K6, M2, M3, M4.
4. Un browser che fallisce K1 ferma le altre righe di quel browser, non degli altri.

## 5. Regole delle corse

- Un solo binario e un solo `.wasm` per tutte le corse, sha256 nel file grezzo.
- Prima di ogni corsa: portatile alimentato dalla rete, carico medio di 1 minuto sotto 2,0 su 16
  core, nessuna compilazione in corso; si registrano anche il governatore della CPU e i cinque
  processi più pesanti. Altrimenti la corsa non vale e si ripete.
- Ogni file grezzo registra versione del browser, intestazioni inviate, `crossOriginIsolated`,
  sha256 del `.wasm`, ora UTC.
- Ogni causa porta un'etichetta: «misurata», «ipotesi», «osservata senza file grezzo» o «fuori
  dalle regole».

## 6. Fuori dallo spike

- Safari macOS, Safari iOS e Chrome Android: non misurati (nessun dispositivo).
- Il comportamento del kit quando `'wasm-unsafe-eval'` è negato: lo sceglie l'ADR (errore con un
  codice di C-7 o validazione tramite l'API), con i testi d'errore misurati in K4.
- Componenti React, editor, design system: solo il validatore e il suo caricamento.
- La scelta dell'interprete jq del prodotto e il suo elenco chiuso di funzioni.

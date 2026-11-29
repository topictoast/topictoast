# ADR: il validatore del kit nel browser (spike S-4)

- Data: 2026-11-29
- Stato: proposta
- Registra: l'esito di S-4; aggiorna AD-11 e AD-19 della
  [spine](../architecture/architecture-topictoast-2026-11-20/ARCHITECTURE-SPINE.md) (Update a parte,
  id stabili); chiude le domande aperte della spine sulle soglie di peso e di avvio del kit e sul
  luogo del dialetto SQL
- Fonti: spine, sezione «S-4 — Kit nel browser»; `spikes/kit/PIANO.md`, `spikes/kit/risultati.md`,
  le regole di lettura `spikes/kit/risultati/kit-regola.txt` (con la modifica del 2026-11-29) e i
  file grezzi in `spikes/kit/risultati/`;
  [memlog](../architecture/architecture-topictoast-2026-11-20/.memlog.md), voci 200-206

## Contesto

AD-11 vuole un solo validatore, in Rust nel dominio, esposto a JS con napi-rs: nativo per Node e
`wasm32-wasip1` senza thread per il browser, «da confermare nello spike del kit». AD-19 vuole che il
kit giri nelle pagine dell'ospite con una CSP che permetta `'wasm-unsafe-eval'`, il fetch del
`.wasm` e `connect-src` verso il motore. S-4 doveva dire se questo regge senza isolamento
cross-origin su Chromium, Firefox e Safari, anche su telefono, e misurare peso, avvio, latenza e
memoria.

Come leggere i numeri: le corse misurate sono sulla macchina di sviluppo di Marco (Linux, 16 core),
senza finestre, con server e motore finto su `127.0.0.1`. Tre motori di browser: Chromium 158 e
Chrome 158 (la stessa build di Blink), Firefox 160, WebKitGTK 2.54.3 (MiniBrowser), che è un
parente di Safari e non Safari. **Safari macOS, Safari iOS e Chrome Android non sono misurati:**
Marco non ha i dispositivi. Il validatore è un prototipo con un insieme di dipendenze fissato nel
piano: formato del documento con `serde`, `dag`, il sottoinsieme di JSON Schema di AD-10, jq con
jaq 3.x (tutte le funzioni predefinite, il caso peggiore), cron con croner 4.0.3; niente SQL. 3 corse
per riga e per browser, 179 file grezzi, tutte valide.

Soglie di Marco: peso ≤ 800 KB gzip e avvio a freddo con mediana ≤ 100 ms. La soglia di peso era
600 KB: Marco l'ha alzata il 2026-11-29 dopo aver visto la prova di fumo (667.335 byte), prima di
ogni corsa misurata.

## Decisione

1. **Bersaglio confermato.** Il validatore arriva al browser come modulo napi-rs `wasm32-wasip1`
   senza thread, con le versioni della spine (napi 3.16.1, napi-derive 3.7.0, napi-build 2.6.0,
   @napi-rs/cli 3.10.12, @napi-rs/wasm-runtime 1.2.7, emnapi 2.0.0-beta.3). Carica e dà esiti
   identici al nativo sui tre motori misurati, con `crossOriginIsolated` falso, senza costruire
   `Worker` né `SharedArrayBuffer`.
2. **Caricamento.** Il predefinito è l'istanza asincrona (`napi.wasm.browser.asyncInit`) importata
   dal bundler dell'ospite: il caricatore usa nomi di pacchetto nudi. `packages/validator`
   pubblica anche un bundle ESM preconfezionato, con le dipendenze dentro, per chi non ha un
   bundler. Tutte e tre le varianti misurate (asincrona, sincrona, preconfezionata) funzionano.
3. **CSP dell'ospite.** Bastano `script-src 'self' 'wasm-unsafe-eval'` e `connect-src` verso il
   motore: niente `'unsafe-eval'`, niente `blob:`, niente `worker-src`. Una violazione di
   `script-src` per `eval` arriva comunque a ogni caricamento, dal rilevamento di `new Function` in
   `@emnapi/runtime`, catturato: la documentazione per l'integratore la nomina come attesa.
4. **`'wasm-unsafe-eval'` negato.** Ogni browser rifiuta con un `CompileError` catturabile, con un
   testo diverso per browser. Il nucleo JS lo riconosce per tipo, mai per testo, e
   **[DA DECIDERE CON MARCO]** (vedi «Punti aperti»).
5. **Limiti di profondità prima del parser.** Il validatore controlla la profondità prima di
   passare il testo a `serde_json` o all'interprete jq e, oltre il limite, risponde con un codice
   di errore, mai con un crash. Il limite jq copre **ogni costrutto annidabile** (parentesi,
   interpolazioni, `if`, `try`, catene di `|`, operatori), non solo le parentesi: il prototipo
   contava solo le parentesi, e a 10.000 livelli senza parentesi il nativo manda in crash Node
   (fuori dalle regole, misurata). I valori del prototipo (JSON 128, task 32, jq 64) sono un punto
   di partenza; li fissa la spec della prima storia del validatore.
6. **Stack del wasm.** **[DA DECIDERE CON MARCO]**: lo stack fisso di napi-build 2.6.0
   (64.000.000 byte, 64,5 MB di memoria lineare dopo il primo esito) si può ridurre con un
   `-zstack-size` aggiunto da `build.rs` dopo quello di napi-build (`RUSTFLAGS` perde).
7. **Nessun nome nel bundle (FR-44).** La build del `.wasm` usa `--remap-path-prefix` per la home,
   il registro di Cargo e il repository, e `strip`; il nome del binario napi-rs non contiene
   «topictoast». Con queste regole la build di Vite dell'ospite non contiene «topictoast» né
   percorsi della macchina. Con le mappe dei sorgenti accese il nome del pacchetto compare nel
   codice dell'ospite stesso (il suo `import`): è fuori da FR-44, e la documentazione lo dice.
8. **Peso.** Il prototipo completo pesa 667.744 byte gzip; jaq con tutte le funzioni ne fa circa
   508.000, compreso il database dei fusi orari portato dalle funzioni di data. L'elenco chiuso
   delle funzioni jq del prodotto (spec della prima storia che usa jq) si sceglie anche sul peso,
   con la soglia di 800 KB. Il profilo di build del validatore wasm è quello giudicato:
   `opt-level = "s"`, `lto = "fat"`, `codegen-units = 1`, `strip`.
9. **Il dialetto SQL resta fuori dal browser.** Il dialetto chiuso delle pipeline stream e il
   controllo sull'albero vivono in un crate puro a parte, usato dal ruolo delle pipeline e da
   quello della validazione a secco, mai dal validatore del browser (Marco, 2026-11-29).

## Esito dei criteri di S-4

| Criterio della spine | Esito | Dove |
| --- | --- | --- |
| Gira sui browser elencati senza COOP/COEP | superato su Chromium, Chrome, Firefox, WebKitGTK; **non misurato** su Safari macOS, Safari iOS, Chrome Android | K1, `kit-k1k2-…` |
| Regge una CSP restrittiva con `connect-src` verso il motore e `'wasm-unsafe-eval'` | superato, con una violazione innocua nota | K3 |
| Comportamento con `'wasm-unsafe-eval'` negato | errore catturabile ovunque; comportamento del kit al punto 4 | K4 |
| Esiti identici al nativo (FR-39) | superato: 0 differenze su 39 documenti in ogni corsa | K2 |
| Bundle dell'ospite senza «topictoast» (FR-44) | superato | K5 |
| Peso gzip con jq | 667.744 byte: oltre i 600 KB iniziali, sotto gli 800 KB di Marco | M1 |
| Avvio | mediane 27-50 ms, sotto i 100 ms di Marco | M2 |
| Latenza | circa 0,4 ms per il documento piccolo; 64-70 ms di mediana per 500 task | M3 |
| Memoria iniziale con lo stack fisso | 64,5 MB; 9,0 MB con 8 MiB; 1,6 MB con 1 MiB | M4 |

## Cambi prima delle corse

Tutti scritti nella modifica datata delle regole, prima della prima corsa misurata: soglia di peso
da 600 a 800 KB (Marco, dopo la prova di fumo); contano solo i processi dello spike per la validità
delle corse (Marco); alimentazione «n/d» su una macchina senza batteria; sei crate indiretti con meno
di due settimane portati alla versione precedente.

## Bilancio di funzionalità, costi e facilità di manutenzione

- **Funzionalità.** Una sola implementazione del validatore per motore, SDK, editor e nucleo JS,
  con esiti identici misurati; nessun requisito di isolamento cross-origin per l'ospite; avvio di
  poche decine di millisecondi su un computer.
- **Costi.** Circa 650 KB gzip scaricati alla prima validazione, quasi tutti per jq; una dipendenza
  pre-release (emnapi 2.0.0-beta.3); una CSP che l'ospite deve aprire a `'wasm-unsafe-eval'`; una
  violazione CSP innocua a ogni caricamento.
- **Manutenzione.** Nessun `wasm-bindgen` e nessun secondo validatore in TypeScript; lo stack si
  regola in `build.rs` finché napi-build lo tiene fisso; i limiti di profondità vanno tenuti
  completi a ogni costrutto nuovo di jq.

## Alternative scartate

- **Bersaglio con i thread (`wasm32-wasip1-threads`):** chiede `SharedArrayBuffer`, quindi
  COOP/COEP all'ospite. Scartato da AD-11; lo spike conferma che senza thread non serve.
- **Validatore in TypeScript per il browser:** due implementazioni ed esiti che divergono, contro
  FR-39.
- **Validazione solo tramite l'API:** un giro di rete per ogni modifica nell'editor e nessuna
  validazione senza connessione; resta al più un ripiego (punto 4).
- **Soglia di peso ferma a 600 KB:** avrebbe registrato il peso come fallito; Marco ha scelto di
  alzarla dopo la prova di fumo.

## Punti aperti e limiti

- **Punto 4, `'wasm-unsafe-eval'` negato, da decidere:** (a) il nucleo JS segnala un codice di C-7
  («validatore non disponibile») e la validazione avviene solo all'invio (FR-4), senza API nuova;
  (b) il nucleo JS ripiega su una risorsa di validazione a secco dei documenti dei workflow, che
  oggi non esiste: aggiunge una risorsa all'API e un giro di rete per validazione.
- **Punto 6, stack, da decidere:** 64.000.000 byte di napi-build (64,5 MB di memoria), 8 MiB
  (9,0 MB) o 1 MiB (1,6 MB). Con 1 MiB, 1.000 `if` annidati vanno in crash (fuori dalle regole);
  con 8 MiB e 64 MB no. Ogni scelta vale solo con il limite jq completo del punto 5.
- **Browser non misurati:** Safari macOS, Safari iOS e Chrome Android. Il caso più stretto è iOS
  con la memoria iniziale di 64,5 MB (ipotesi). Si misurano su dispositivi veri prima della prima
  storia del kit che arriva all'utente.
- **Computer contro telefono:** avvio e latenza sono misurati su un computer da 16 core; su un
  telefono saranno più lenti (ipotesi, non misurabile qui).
- **Prototipo:** jaq e croner sono candidati, non scelte del prodotto; il caricatore misurato ha
  una riga aggiunta per leggere la memoria; la latenza del documento da 500 task viene in parte
  dalle definizioni di jaq rilette per ogni espressione (ipotesi).
- **Peso senza le funzioni di data:** circa 396 KB con le sole funzioni di base di jaq (fuori dalle
  regole, senza file grezzo; tolte insieme date, regex, matematica, formati e log).
- **Riproducibilità:** verificata sul `.wasm` (tre build pulite, stesso sha256), non sul chunk JS.

## Conseguenze

- Update della spine: AD-11 (bersaglio confermato, caricamento, limiti di profondità, stack, nome
  nel bundle) e AD-19 (CSP, violazione attesa, `'wasm-unsafe-eval'` negato); dialetto SQL in un crate
  puro a parte (AD-13, albero dei crate, CLAUDE.md); S-4 chiuso, con i mancati; domande aperte chiuse
  (soglie del kit, luogo del dialetto) e nuove (browser non misurati, elenco delle funzioni jq e
  peso, ed eventualmente lo stack).
- La spec della prima storia del validatore fissa i limiti di profondità completi; quella della
  prima storia che usa jq sceglie interprete ed elenco chiuso delle funzioni, anche sul peso.
- La documentazione per l'integratore elenca la CSP necessaria e la violazione attesa.

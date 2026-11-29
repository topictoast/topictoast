# Revisione avversaria dell'Update S-4

**Verdetto:** l'Update regge sulle misure di S-4 ma lascia tre buchi in cui due unità, ciascuna fedele alla lettera, costruiscono cose incompatibili: la validazione a secco non ha un proprietario di contesto e di processo (AD-6 contro AD-11/AD-12), i limiti di profondità non hanno un proprietario unico dei valori né un tetto per bersaglio, e `CompileError` come segnale unico di «wasm vietato» scambia un `.wasm` rotto per una CSP. Nessuna decisione di Marco (voci 200-212) viene rimessa in discussione; sono conseguenze.

Fonti lette: diff di AD-11, AD-12, AD-13 (bullet dialetto), AD-15, AD-16, AD-19, tabella delle unità, diagramma, albero, S-4, Open Questions; ADR `2026-11-29-kit-browser.md`; `spikes/kit/risultati.md`; AD-6, AD-10, C-7; FR-4, FR-39, FR-44.

## Riepilogo

| # | Gravità | Tema |
|---|---|---|
| 1 | critica | Il contesto della validazione: il nucleo non riceve il manifest (FR-4), ma AD-11 lo serve al nucleo; wasm e API a secco divergono per costruzione |
| 2 | alta | Chi valida la risorsa a secco sotto AD-6: la regola dice «il motore non interpreta mai», ma nessuna riga lega la risorsa al ruolo «validazione» né alla sua quota |
| 3 | alta | Limiti di profondità: nessun proprietario dei valori, tre bersagli (nativo, wasm, API) con stack diversi, SDK in Node senza tetto |
| 4 | alta | `CompileError` ≠ CSP: un `.wasm` corrotto o troncato diventa silenziosamente «wasm vietato» e sposta il carico sull'API |
| 5 | media | Frequenza della risorsa a secco: «a ogni modifica o dopo una pausa» è lasciato alla spec, ma tocca quota e ruolo a richiesta di AD-6 |
| 6 | media | Stack da 64,5 MB per istanza: più kit nella stessa pagina e telefoni; la regola non dice che l'istanza è unica |
| 7 | media | `crates/stream-sql`: chi possiede l'elenco chiuso dei tipi di colonna, condiviso con le dichiarazioni degli stream del dominio |
| 8 | media | FR-44: il nome `@topictoast/validator` compare nelle mappe dei sorgenti dell'ospite; il «controllo automatico sul bundle» di FR-44 non ha una definizione di bundle |
| 9 | bassa | Violazione CSP attesa: i rapporti `report-uri` dell'ospite si riempiono; nessuno la sopprime e il kit non la intercetta |
| 10 | bassa | Browser non misurati e limiti di peso: l'elenco chiuso di jq non ha proprietario della soglia dopo la scelta |

---

## 1. (critica) Il contesto di validazione: tre costruzioni, tre esiti

**Citazione.** AD-11: «Il contesto della validazione (manifest, segreti per connessione, limiti, stream disponibili) è un tipo del dominio servito da una risorsa dell'API limitata al tenant della credenziale». FR-4: «un documento di un tenant che invoca una funzione non disponibile viene rifiutato all'invio come se la funzione non esistesse, senza dettagli del suo manifest (il nucleo JS non lo riceve)». FR-39: «se il contesto cambia tra le due, vale l'esito del motore». AD-12: la risorsa a secco dà «gli stessi esiti dell'invio (FR-4)».

**Le due unità.** (a) Storia del contesto: serve al nucleo JS un tipo di contesto con manifest e segreti per connessione, come scrive AD-11. (b) Storia della risorsa a secco: la risorsa gira nel ruolo di validazione del motore, con il contesto completo preso dal repository, come l'invio.

**Perché entrambe obbediscono.** AD-11 dice che il contesto è servito al client; FR-4 dice che il manifest non va al nucleo. La spine non dice quale vince. Il wasm del browser valida con ciò che ha ricevuto; l'API a secco valida con tutto.

**Il guasto.** Un tenant ha una funzione `invoice.send` che il suo manifest non rende disponibile. Nel browser con wasm il nucleo, che per FR-4 non ha il manifest, non può rifiutarla con lo stesso testo e lo stesso `path` dell'API (nessun dettaglio del manifest, «come se non esistesse»); oppure, se il contesto lo riceve, la sua mera esistenza e forma passano al browser del tenant, contro FR-4. Con wasm vietato la stessa bozza dà un altro codice. Gli esiti «identici» misurati da S-4 (39 documenti, 0 differenze) valgono sul contesto che lo spike ha costruito uguale per nativo e wasm: non provano la parità tra wasm con contesto ridotto e API con contesto pieno.

**Correzione minima (una frase di regola in AD-11).** «Il contesto servito al nucleo è una proiezione del contesto completo: contiene solo ciò che il tenant può già leggere (nomi delle funzioni disponibili, nomi dei segreti, limiti); per tutto il resto il validatore del browser non emette l'errore e il nucleo lo lascia alla risposta del motore all'invio o alla risorsa a secco. Un test di parità prende lo stesso documento e lo stesso contesto proiettato su nativo, wasm e risorsa a secco e confronta gli errori, `code`, `params` e `path` compresi.» Proprietario: architettura; scadenza: prima della spec della storia del contesto di validazione.

## 2. (alta) La risorsa a secco e AD-6: nessuna riga la lega al ruolo

**Citazione.** AD-6: «il processo del motore ... non interpreta mai contenuto scritto dai tenant (documenti, manifest, schemi, jq ...)»; «le funzioni che interpretano contenuto dei tenant (validatore, jq, lettura dei manifest) si chiamano solo tramite un permesso che esiste solo in modalità ausiliario»; «un ausiliario per tenant e per ruolo: validazione, jq, ...». AD-12: la risorsa a secco «valida senza salvare, limitata al tenant della credenziale, con lo stesso validatore».

**Le due unità.** (a) Storia dell'API: aggiunge la rotta `POST …/validate` e, per ripetere il contratto di AD-12 («stesso validatore»), chiama il validatore del dominio. (b) Storia dei processi ausiliari: tiene il ruolo «validazione» per l'invio.

**Perché entrambe obbediscono.** AD-12 non nomina il ruolo; AD-6 lo nomina per «validazione» in generale. Una rotta che chiama la funzione del dominio dalla modalità motore viola il permesso di AD-6, ma il test di AD-6 prova solo che il motore «non le chiama mai»: un compilatore che consente la chiamata o un secondo percorso (rotta a secco → ausiliario con un messaggio nuovo) sono entrambi compatibili con le due frasi.

**Il guasto.** La rotta a secco è la prima chiamata di contenuto del tenant che arriva da un browser, non da un amministratore: un tenant ostile mira a un ruolo diverso da quello dell'invio (che richiede una credenziale con scrittura) e, se la rotta passa da un ruolo condiviso, esaurisce CPU e memoria della coda del ruolo «validazione» e ritarda gli invii dello stesso tenant. Se invece nessuno la sposta nel ruolo, il validatore gira nel processo del motore e rompe AD-6.

**Correzione minima.** In AD-12, dopo «a secco»: «la risorsa passa dal ruolo «validazione» del tenant (AD-6), con lo stesso messaggio dell'invio e senza scrivere; richiede la stessa credenziale di lettura del workflow, non di scrittura; ha una quota propria di richieste e di byte per tenant e per credenziale, distinta da quella dell'invio, con codice C-7 e `Retry-After`». Aggiungere al test di AD-6 un caso per la rotta.

## 3. (alta) Limiti di profondità: valori, bersagli e SDK in Node

**Citazione.** AD-11: «oltre il limite risponde con un codice di C-7, mai con un crash, sul nativo e nel wasm. I valori li fissa la spec della prima storia del validatore (S-4 ha provato JSON 128, task 32, jq 64)». AD-6: «I corpi delle richieste dell'API hanno tetti di dimensione, profondità e decompressione, applicati prima dell'analisi». ADR: «a 10.000 livelli anche lo stack da 64 MB finisce lo stack nativo del motore JS».

**Le due unità.** (a) La storia del validatore fissa JSON 128, task 32, jq 64 nel dominio. (b) La storia dell'API fissa i tetti di profondità del corpo (AD-6), per esempio 64 per un suo parser, prima dell'analisi.

**Perché entrambe obbediscono.** Due proprietari di «profondità»: il corpo HTTP (AD-6, motore) e il validatore (AD-11, dominio). Nessuna regola dice che il tetto del corpo è ≥ del limite del validatore né quale codice vince.

**Guasti concreti.**
1. Un documento con JSON a 100 livelli passa il validatore nel browser (128) e viene rifiutato dal corpo HTTP (64) con un codice diverso: l'editor mostra «valido» e l'invio fallisce, contro FR-39.
2. Il limite jq di 64 è stato misurato con i 64,5 MB del wasm. Il nativo in Node gira sullo stack del thread chiamante: 8 MB sul principale in Linux, ma 4 MB in un `Worker`, circa 1 MB nei thread del pool con musl (Alpine, immagine comune per i server degli integratori). Con 1 MiB lo spike ha misurato crash a 1.000 `if` annidati; la proporzione non è misurata per 64 livelli di tutti i costrutti insieme (parentesi, interpolazione, `try`, `|`). Un crash del nativo non è un errore C-7: è il processo del server dell'integratore che cade, perché `crates/sdk`/`packages/sdk` valida in-process (AD-11 «nativo per Node»).
3. «Task 32» e «JSON 128» si possono sommare: ogni task annidato è altri livelli di JSON; la regola non dice se i 128 sono contati sul documento intero o per valore.
4. La profondità di esecuzione (ricorsione di funzioni jq, M-29) non è la profondità di parsing: i limiti di AD-11 coprono solo il parsing.

**Correzione minima.** Una frase in AD-11: «I tre valori stanno in una sola costante del dominio, esportata a `crates/protocol` per i tetti del corpo (AD-6): il tetto di profondità del corpo è il massimo tra i tre, mai inferiore. I profondità si contano sul documento intero. Un test dei limiti gira sul nativo con stack ridotto a 512 KiB in un thread (simula musl e `Worker`) e nel wasm, con lo stesso documento al limite e a limite + 1, e richiede lo stesso codice.» Proprietario: architettura; scadenza: spec della prima storia del validatore. Open Questions: «quale stack minimo del chiamante garantisce il nativo di `packages/validator`» (da dichiarare all'integratore o da eseguire in un thread con stack fisso).

## 4. (alta) `CompileError` letto come «wasm vietato»

**Citazione.** AD-11: «Con `'wasm-unsafe-eval'` negato il caricamento fallisce con un `CompileError`, che il nucleo JS riconosce per tipo e mai per testo; da lì valida tramite la risorsa di validazione a secco». ADR: «Ogni browser rifiuta con un `CompileError` catturabile».

**Le due unità.** (a) Nucleo JS: `catch (e) { if (e instanceof WebAssembly.CompileError) useApi() }`, come scrive la regola. (b) Pipeline di build/CDN dell'ospite: serve il `.wasm` con un tipo MIME sbagliato, tronca la risposta o ne altera i byte (proxy che comprime o riscrive).

**Perché entrambe obbediscono.** La regola nomina il tipo, non la causa. `WebAssembly.compile` lancia `CompileError` anche per un modulo corrotto o troncato (magic number errato, sezione incompleta); `instantiateStreaming` con MIME errato lancia `TypeError`, un errore di rete lancia `TypeError`/`NetworkError`; il `CompileError` di spike K4 è provato solo per la CSP.

**Il guasto.** Una release con un `.wasm` troncato dalla CDN: ogni utente di quell'ospite cade nel ripiego API, la rotta a secco (punto 2) riceve a ogni modifica il carico che doveva essere locale, e nessuno si accorge che il kit è rotto, perché «valida lo stesso». Peggio: lo stato «wasm vietato» è stabile dentro la sessione e non si riprova.

**Correzione minima.** In AD-11: «Il ripiego scatta solo se, dopo `CompileError`, un controllo successivo conferma la causa: il nucleo scarica il `.wasm` (già in cache dopo il fetch), ne verifica i primi 8 byte (`\0asm` + versione) e l'impronta pubblicata con il pacchetto; se è corrotto o l'impronta non coincide, emette l'errore C-7 `validator.load_failed` e non passa all'API; se il modulo è sano, la causa è la CSP e il ripiego è corretto. Ogni caricamento fallito per rete o MIME (`TypeError`) è `validator.load_failed`, mai ripiego.» Test: un `.wasm` troncato e uno con MIME errato nello stesso scenario Playwright di K4.

## 5. (media) Frequenza della risorsa a secco: l'incognita tocca AD-6

**Citazione.** AD-12: «Nome, forma e limite di frequenza li fissa la spec della storia del nucleo JS che valida». Open Questions: «cadenza delle chiamate dall'editor».

**Le due unità.** Storia del nucleo JS (cadenza: a ogni tasto, con debounce di 300 ms) e storia della quota per tenant (limite di richieste al secondo di AD-6, FR-52).

**Il guasto.** Il nucleo emette 3 richieste al secondo per utente di un editor aperto; con 20 utenti dello stesso tenant sono 60 richieste al secondo nello stesso ruolo «validazione», che ha un solo processo per tenant. Lo stesso tetto del tenant è del ruolo dell'invio. Nessuna delle due storie viola una regola.

**Correzione minima.** Una riga in Open Questions già esistente, con proprietario e scadenza: «il limite della risorsa a secco è per credenziale e per tenant, e il nucleo lo rispetta leggendo `Retry-After` e raddoppiando il debounce; il limite sta in `crates/protocol` insieme al codice». Scadenza: la spec della storia 6.1.

## 6. (media) 64,5 MB per istanza: più istanze, telefoni

**Citazione.** AD-11: «Stack del wasm: quello fisso di napi-build (64.000.000 byte, 64,5 MB di memoria lineare dopo il primo esito; Marco)». ADR: «Il caso più stretto è iOS ... (ipotesi)».

**Le due unità.** Un ospite che incorpora due kit React indipendenti nella stessa pagina (due editor, o un editor più un widget) e il caricamento di `packages/validator`, che non dice se l'istanza è condivisa.

**Perché entrambe obbediscono.** Il caricamento «istanza asincrona importata dal bundler dell'ospite» dà un modulo ESM, che il bundler condivide solo se la versione è la stessa; due copie del pacchetto (due versioni, un'app micro-frontend) sono due istanze e 129 MB. La regola non dice «un solo modulo per pagina».

**Il guasto.** Su un telefono con 3 GB e molte schede, due istanze portano il processo di pagina oltre il limite e il sistema chiude la scheda, senza codice di errore: il kit sembra «crashare» e la causa è la decisione di Marco più la duplicazione.

**Correzione minima.** In AD-11: «`packages/core` crea l'istanza una sola volta per pagina e la tiene su un singleton globale (`globalThis[Symbol.for(…)]`), condiviso tra copie del pacchetto; la memoria non si rilascia finché la pagina vive e l'istanza non si ricrea a ogni apertura dell'editor.» Non rimette in discussione i 64,5 MB: ne limita il moltiplicatore. Aggiungere alla riga di Open Questions sui dispositivi non misurati «due istanze nella stessa pagina» come caso da provare.

## 7. (media) `crates/stream-sql`: chi possiede l'elenco chiuso dei tipi di colonna

**Citazione.** AD-13: «Tipi dichiarabili delle colonne: testo, intero a 64 bit, decimale esatto (mai `f64`), booleano, istante in UTC. L'elenco chiuso (clausole, funzioni, aggregati, tipi) ... in `crates/stream-sql`». AD-16: `crates/stream-sql` non dipende da nessun crate del workspace; il dominio dipende solo da `crates/ows`; `crates/protocol` non dipende da nessuno. AD-12/AD-13: gli stream hanno colonne tipizzate «dichiarate» (ingresso FR-18).

**Le due unità.** (a) Storia degli stream (dominio, `crates/protocol`): definisce `enum ColumnType { Text, Int64, Decimal, Bool, Timestamp }` per le dichiarazioni degli stream e per l'API. (b) Storia del dialetto (`crates/stream-sql`): definisce il proprio `enum` degli stessi tipi per il controllo di `CAST` e per il tipo delle colonne.

**Perché entrambe obbediscono.** Il dialetto non può dipendere dal dominio, il dominio non deve conoscere il SQL: due elenchi, ciascuno «chiuso».

**Il guasto.** Il decimale. Il dominio dichiara `Decimal{precision, scale}` con le sue regole (precisione massima 38?), il dialetto accetta `DECIMAL(p,s)` con un'altra; il motore deve convertire a mano tra i due e il test del confine non esiste. Un tenant dichiara una colonna `Decimal(40,2)` che il dominio accetta, e la pipeline la rifiuta in pubblicazione con un codice C-7 diverso da quello che il dominio avrebbe dato per il tipo. Peggio: un tipo aggiunto in un elenco e non nell'altro passa la validazione dell'API e fallisce a caricamento in un processo già avviato.

**Correzione minima.** Una frase in AD-13: «L'elenco dei tipi dichiarabili è un solo `enum` e vive in `crates/protocol` (puro, condiviso da dominio e dialetto)... » solo se `stream-sql` può dipendere da `protocol`; poiché AD-16 vieta le dipendenze tra i tre, la frase giusta è: «L'elenco chiuso dei tipi sta in `crates/stream-sql`; il dominio non lo importa: le dichiarazioni delle colonne nel dominio sono stringhe validate dal motore chiamando `crates/stream-sql` in modalità ausiliario, mai in modalità motore». Oppure, se Marco preferisce tipi condivisi, una riga in Open Questions: «crate minimo `crates/types` per i tipi di colonna», con il proprietario architettura e scadenza la prima storia degli stream. La scelta tra le due non è mia, ma la lacuna c'è.

## 8. (media) FR-44: il nome del pacchetto nelle mappe dei sorgenti

**Citazione.** ADR punto 7: «Con le mappe dei sorgenti accese il nome del pacchetto compare nel codice dell'ospite stesso (il suo `import`): è fuori da FR-44, e la documentazione lo dice». FR-44: «Nessun componente mostra il nome o il logo di topictoast senza un'opzione esplicita; un controllo automatico sul bundle lo verifica».

**Le due unità.** (a) Storia del kit React: il controllo automatico cerca «topictoast» nei file serviti, escluse le mappe dei sorgenti (come lo spike K5). (b) Un integratore pubblica le mappe dei sorgenti in produzione, per `Sentry` o per il debug; tutte le sue pagine ora contengono `@topictoast/validator` e i percorsi `node_modules/@topictoast/...`.

**Perché entrambe obbediscono.** FR-44 è sui componenti che «mostrano» il nome; la deroga è registrata nell'ADR, non in FR-44 né nella spine.

**Il guasto.** Il marchio dell'integratore (white label) è smascherato da chiunque apra gli strumenti di sviluppo: se l'integratore ha promesso ai suoi tenant che il prodotto è suo, FR-44 è violato nello spirito. La deroga vive solo nell'ADR; il test automatico non la conosce e un domani qualcuno lo allarga alle mappe.

**Correzione minima.** In AD-11, accanto al nome del binario: «Il nome di pubblicazione dei pacchetti può contenere «topictoast»; l'integratore che deve nasconderlo lo rimappa con l'alias del bundler (`resolve.alias`) o con `output.sourcemap: false`; la documentazione dà la riga di configurazione per Vite, webpack e esbuild, e il controllo di FR-44 esclude le mappe dei sorgenti per scelta scritta». Open Questions: se un nome di pacchetto neutro (`@toast-kit/…`) vale la pena. Non rimette in discussione la scelta, ne scrive l'eccezione.

## 9. (bassa) La violazione CSP attesa

**Citazione.** AD-19: «A ogni caricamento arriva una violazione di `script-src` per `eval`, innocua ... la documentazione per l'integratore la nomina come attesa».

**Le due unità.** Kit (genera la violazione da `new Function` in `@emnapi/runtime`) e ospite (ha `report-uri`/`report-to` che alimenta un SIEM).

**Il guasto.** Ogni caricamento invia un rapporto, con l'URL della pagina dell'utente: rumore nel SIEM dell'integratore, e soprattutto un rapporto con dati dei suoi utenti verso un suo raccoglitore, innocuo ma da dichiarare. Peggio: l'integratore, vedendo la violazione, aggiunge `'unsafe-eval'` per «spegnerla», contro AD-19 («e nient'altro»).

**Correzione minima.** Una riga nella documentazione dell'integratore e in Open Questions: «verificare se `@emnapi/runtime` si può costruire senza il ramo `new Function` (opzione di build) o se il kit può dichiarare la violazione con un `securitypolicyviolation` ascoltato e filtrato; altrimenti la documentazione dà l'esatto `blockedURI`/`sample` da escludere dal SIEM e ripete che `'unsafe-eval'` non serve». Proprietario: architettura; scadenza: prima della prima storia che arriva all'utente.

## 10. (bassa) Soglia di peso e funzioni jq: nessun proprietario del controllo

**Citazione.** AD-11: «peso gzip servito all'ospite ≤ 800 KB (Marco) ... l'elenco chiuso delle funzioni jq si sceglie anche sul peso». Open Questions: riga «Elenco chiuso delle funzioni jq e peso».

**Le due unità.** Storia jq (sceglie l'elenco con le funzioni di data, 668 KB) e storia di un'estensione futura dei task (aggiunge una dipendenza al validatore: 790 KB).

**Il guasto.** Ciascuna resta sotto 800 KB; la somma sfora al terzo merge perché nessun controllo del gate misura il peso del `.wasm` e della colla: la soglia di Marco è scritta ma non è un test.

**Correzione minima.** In AD-11: «il gate misura il peso gzip del `.wasm` più la colla del bundle di riferimento e fallisce oltre 800 KB; alzare la soglia richiede un ADR». Proprietario: architettura; scadenza: la storia che crea `packages/validator`.

---

## Cosa regge

- Il crate `crates/stream-sql` fuori dal validatore del browser è coerente con AD-15/AD-16 e `purity.rs`; l'unico problema è il punto 7.
- La CSP minima (senza `blob:` né `worker-src`) è provata da K3 su quattro motori.
- Il nome del binario e `--remap-path-prefix` chiudono il canale più probabile di FR-44 sul codice servito.

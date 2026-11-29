# Revisione rubrica dell'Update S-4 della spine

Verdetto: l'Update porta nella spine quasi tutte le decisioni dell'ADR con numeri coerenti, ma lascia cinque punti dove due storie possono divergere (chi esegue la validazione a secco dei documenti, il comportamento del nucleo JS sugli altri errori di caricamento, la soglia di avvio assente dalle Rule, nessun controllo citato per le Rule nuove, nome ambiguo «validazione a secco») e una sovrastima («confermato da S-4»). Nessun id citato manca, nessuna riga rimossa è ancora citata. Da correggere prima di accettare.

Fonti confrontate: diff della spine contro `main`, `docs/decisions/2026-11-29-kit-browser.md`, `spikes/kit/risultati.md`, memlog 200-212.

## Numeri, riferimenti, copertura delle decisioni dell'ADR

- Numeri verificati e coerenti con ADR e risultati: 667.744 byte gzip, 800 KB, mediane 27-50 ms (risultati: 27,0-49,5), 64,5 MB, 39 documenti, 3 corse su 3, Chromium/Chrome 158, Firefox 160, WebKitGTK 2.54.3, jaq circa 508 KB dei 668, limiti 128/32/64, `opt-level = "s"`, `lto = "fat"`, `codegen-units = 1`.
- Decisioni dell'ADR (punti 1-9) tutte presenti: AD-11 (bersaglio, caricamento, CSP, wasm vietato, profondità, stack, build, peso), AD-12 (risorsa), AD-19 (CSP), AD-13/AD-15/AD-16/tabella/albero/diagramma (crate), S-4, Open Questions.
- Riferimenti: le due righe rimosse («Soglie di peso e di avvio del kit», «Dove vive l'implementazione unica del dialetto») non sono più citate da nessuna parte (verificato con grep); AD-13 ora dice «in `crates/stream-sql`» al posto del rimando alle Open Questions. M-29 citato dalla riga nuova esiste.

## Rilievi

### 1. (alta) La risorsa di validazione a secco dei documenti non dice quale processo la esegue

Citazione AD-12: «Una risorsa di validazione a secco dei documenti dei workflow valida senza salvare, limitata al tenant della credenziale, con lo stesso validatore e gli stessi esiti dell'invio (FR-4)».

Perché conta: AD-6 mette il contenuto dei tenant (validazione, jq) in processi ausiliari confinati, «la chiave sta nel motore». Un documento del tenant contiene espressioni jq e schemi; la risorsa nuova è raggiungibile a ogni tasto dell'editor. Due storie (nucleo JS e validazione server) possono eseguirla una nel processo del motore, l'altra nel ruolo «validazione». Il rischio è reale: la validazione jq nel processo con la chiave principale rompe AD-6, e il crash di profondità (rilievo 5 sotto) lì abbatte il motore.

Fix: in AD-12 aggiungere «la risorsa passa dal ruolo ausiliario di validazione del tenant (AD-6), mai dal processo del motore», oppure scrivere in AD-6 che l'invio e la validazione a secco usano lo stesso ruolo.

### 2. (alta) Il nucleo JS riconosce solo `CompileError`: gli altri esiti del caricamento sono liberi

Citazione AD-11: «Con `'wasm-unsafe-eval'` negato il caricamento fallisce con un `CompileError`, che il nucleo JS riconosce per tipo e mai per testo; da lì valida tramite la risorsa di validazione a secco».

Perché conta: restano non decisi il fetch del `.wasm` che fallisce (rete, CSP `connect-src`), `RangeError` per la memoria da 64,5 MB (il caso iOS che la riga di Open Questions chiama «il più stretto»), `LinkError`. Il ripiego scelto da Marco è «wasm vietato», non «wasm non caricabile»: due storie possono fare una il ripiego, l'altra l'errore, con esiti diversi per l'integratore. In più il ripiego iOS, se la memoria non regge, non scatta con la regola scritta.

Fix: scrivere la regola come «qualunque errore di istanziazione o di compilazione del modulo» (con `CompileError` e `RangeError` espliciti), oppure aprire una riga di Open Questions con proprietario e scadenza (con la riga di Safari/iOS, che ha già la scadenza giusta).

### 3. (alta) Il «confermato da S-4» di AD-11 supera la misura

Citazione AD-11: «`wasm32-wasip1` senza thread (confermato da S-4)». Citazione S-4: «Safari macOS, Safari iOS e Chrome Android non misurati». Memlog 200: «le righe di Safari ... restano "non misurate", mai superate».

Perché conta: la Rule è letta da chi scrive le storie del kit come «Safari incluso». Il bersaglio è confermato su Blink, Gecko, WebKitGTK, parente di Safari. Il criterio di S-4 («Chromium, Firefox e Safari, anche su telefono») è mancato e la riga di Open Questions lo dice, ma la Rule no.

Fix: «(confermato da S-4 su Chromium, Firefox e WebKitGTK; Safari e telefoni non misurati: Open Questions)».

### 4. (alta) La soglia di avvio di Marco non è in nessuna Rule; il peso non ha misura né controllo

Citazione AD-11 (build): «Peso gzip servito all'ospite ≤ 800 KB (Marco)». Memlog 203: «avvio a freddo mediana ≤ 100 ms sul portatile dall'import al primo esito, 10 avvii con browser e profilo nuovi».

Perché conta: la riga «Soglie di peso e di avvio del kit» è stata rimossa come chiusa, ma nella Rule è atterrata solo la soglia di peso. La soglia di avvio (100 ms) sta solo nella sezione S-4 come esito di una misura; una storia successiva non è obbligata a rispettarla né a ripeterla. Per il peso la Rule non dice come si misura («chunk JS più `.wasm` serviti dalla build di Vite dell'ospite», memlog 203, ADR: somma gzip `-9` dei file che la pagina chiede, 2.396 byte di pagina compresi) né quale controllo la fa rispettare. La riga di Open Questions su «elenco chiuso delle funzioni jq» dà un obiettivo ma non un gate.

Fix: in AD-11 aggiungere «avvio a freddo, mediana ≤ 100 ms dall'import al primo esito» accanto al peso, la definizione di misura del peso (somma gzip dei file serviti dalla build di Vite), e un controllo citato (script del gate o test di dimensione) o una riga di Open Questions per il controllo, con scadenza la prima storia del validatore wasm.

### 5. (media) Nessuna Rule nuova di AD-11/AD-12/AD-19 ha un controllo citato; i valori di profondità non hanno riga di Open Questions

Citazione AD-11: «oltre il limite risponde con un codice di C-7, mai con un crash, sul nativo e nel wasm. I valori li fissa la spec della prima storia del validatore».

Perché conta: la regola previene il crash che S-4 ha misurato (`SIGSEGV` di Node a 10.000 livelli), ma non dice con quale test: una lista ostile di documenti (come la regressione prevista per il SQL in AD-13) è il controllo naturale. Esiste già la riga «controllo citato (test, gate o lint) per le Rule di AD-1, ..., AD-12, ..., AD-19»: non include AD-11 e copre già AD-12 e AD-19. I valori («JSON 128, task 32, jq 64») non hanno riga propria: M-29 copre solo i limiti jq di ricorsione e dati, e solo «spec della prima storia che usa jq». Inoltre la clausola dell'ADR «lo stack da 64 MB vale solo con il limite jq completo» non è nella Rule dello stack.

Fix: aggiungere nella Rule «un test con documenti ostili (annidamento senza parentesi, 10.000 livelli) passa sul nativo e nel wasm con un codice, mai un crash»; aggiungere AD-11 all'elenco dei controlli citati; scrivere nella frase dello stack «vale solo con il limite jq completo»; una riga di Open Questions per i valori di profondità o un rimando esplicito a M-29.

### 6. (media) «Validazione a secco» ora nomina due cose diverse

Citazione AD-11: «Il SQL delle pipeline stream lo valida solo un processo ausiliario del motore, tramite una validazione a secco dell'API» (la validazione a secco del SQL, AD-6/AD-13) e subito dopo, nella stessa Rule: «tramite la risorsa di validazione a secco dei documenti dei workflow (AD-12)». Anche la tabella delle unità e le Open Questions usano «ruolo della validazione a secco» (SQL) e «risorsa di validazione a secco» (documenti).

Perché conta: la riga di Open Questions «Ruolo della validazione a secco del SQL» e quella nuova «Risorsa di validazione a secco dei documenti dei workflow» si leggono come lo stesso oggetto; una storia può cercare in AD-6 il ruolo sbagliato. Il glossario non ha nessuna delle due voci (grep su `docs/glossary.md`: nessun risultato), contro la costituzione VIII («un nuovo concetto si aggiunge prima di usarlo»); il memlog 210 dice che il glossario ha la voce «dialetto SQL delle pipeline stream = stream SQL», ma non c'è.

Fix: nome distinto per la risorsa («validazione senza salvataggio», o «validazione dei documenti» in AD-12) e glossario aggiornato con `stream-sql`, il dialetto e la risorsa.

### 7. (media) Il ruolo «validazione a secco del SQL» usa il crate; resta aperto il collegamento con la risorsa di validazione dei documenti per i task SQL

Citazione AD-11: «Il validatore del browser copre il documento del workflow ... Il SQL delle pipeline stream lo valida solo un processo ausiliario». AD-12 nuovo: la risorsa dei documenti dà «gli stessi esiti dell'invio».

Perché conta: se un documento contiene un riferimento a una pipeline (SQL), l'invio (validazione server) include o no il SQL? «Stessi esiti dell'invio» e «il SQL non entra nel browser» non dicono se la risorsa a secco dei documenti include il SQL. Due storie possono divergere sull'elenco degli esiti.

Fix: una frase in AD-12: «la risorsa non valida il SQL delle pipeline (resta del ruolo del SQL, AD-13)», se è così; se invece lo valida, dirlo e citare `crates/stream-sql`.

### 8. (media) Il file del ripiego dipende dalla credenziale del tenant e ha il limite di frequenza solo in Open Questions

Citazione AD-12: «Nome, forma e limite di frequenza li fissa la spec della storia del nucleo JS che valida».

Perché conta: la riga di Open Questions esiste, con proprietario e scadenza: è accettabile. Però l'ADR e la spine non dicono che il limite di frequenza è un requisito (la costituzione e C-7 hanno `Retry-After`); senza, la storia può consegnare una risorsa senza limite. La riga dice «limite di frequenza» come campo da fissare, non come obbligo.

Fix: scrivere in AD-12 «la risorsa ha un limite di frequenza per tenant, con `Retry-After` (C-7)»; la spec fissa solo il valore.

### 9. (bassa) Il controllo di profondità del prototipo descritto in modo diverso dai risultati

Citazione S-4: «il controllo di profondità jq del prototipo contava solo le parentesi». Risultati: «il controllo del prototipo conta solo parentesi e interpolazioni». ADR punto 5: «contava solo le parentesi» e il nuovo elenco include le interpolazioni come costrutto da aggiungere.

Perché conta: un lettore che sceglie i costrutti da contare parte da un elenco che ripete le interpolazioni come mancanti. Piccolo, ma è una divergenza tra spine, ADR e dato grezzo.

Fix: «solo parentesi e interpolazioni» in S-4 (e correggere l'ADR se si vuole coerenza; l'ADR è accettata e non si riscrive: la spine segue i risultati).

### 10. (bassa) Il `__kitMemory` e l'elenco delle scorciatoie sono in S-4, non in una Rule

Citazione S-4: «Scorciatoie dello spike da non portare nel prodotto: la riga aggiunta al caricatore generato ... jaq e croner, candidati e non scelte ...».

Perché conta: la spine ha «jaq e croner candidati» ma lo Stack non li elenca e M-29 non nomina jaq; va bene (non scelti). Solo: «croner» (cron) non ha riga di Open Questions né M-: la scelta del parser cron per il prodotto non è assegnata. FR-4 e AD-11 chiedono la validazione del cron in Rust; chi sceglie la libreria e quando?

Fix: una riga di Open Questions («libreria del cron del validatore: croner è un candidato dello spike, non una scelta»; architettura; spec della prima storia che valida cron) o estendere M-29.

### 11. (bassa) Aggiornamenti conseguenti dell'ADR non fatti o non tracciati

L'ADR (Conseguenze) elenca «albero dei crate, CLAUDE.md» e «PRD: FR-39 aggiunge il ripiego sull'API»; il diff non tocca CLAUDE.md (la tabella «Repo layout» elenca i crate senza `stream-sql`), né PRD né epiche (storia 6.1). Il memlog 209 dice «segue» e va bene come ordine, ma non c'è una riga di Open Questions o un'attività tracciata nella spine: la spine cita FR-39 con il ripiego (AD-11 Binds) mentre il PRD no.

Fix: aggiornare CLAUDE.md (una parola) e il glossario nello stesso PR, e PRD/epiche nel PR successivo con un rimando nel memlog.

### 12. (bassa) Forma

AD-12: la frase nuova interrompe il periodo e lascia una riga più lunga di 100 colonne («... la fissa la spec della storia del nucleo JS che valida. Il protocollo dei worker è separato, con i tipi in»). Rifare l'a capo.

## Cosa passa

- Il crate `crates/stream-sql`: unità, AD-13, AD-15, AD-16, diagramma, albero dei sorgenti concordano tra loro e con il memlog 210; dipendenze (solo `crates/engine`) e `purity.rs` coerenti.
- AD-19: la CSP «e nient'altro» e la violazione attesa corrispondono ad ADR punto 3 e a K3.
- Le Open Questions nuove hanno proprietario e scadenza (Safari/telefoni: Marco, prima della prima storia che arriva all'utente; funzioni jq: architettura, spec jq; risorsa: architettura, spec nucleo JS) e i numeri citati sono quelli dei risultati.

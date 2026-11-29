# Revisione 2 (rubrica) dell'Update S-4: il kit valida tramite il motore

Branch `docs/kit-adr`, commit `a4e6972`. Spine rivista: `ARCHITECTURE-SPINE.md` (parti cambiate: AD-8, AD-11, AD-12, AD-15, AD-16, AD-19, AD-20, tabella degli strati, diagrammi, albero dei sorgenti, Stack, S-4, Deferred, Open Questions). Controlli collaterali: PRD FR-39 e FR-40, `epics.md` storia 6.1 e riga S-4, `spikes/kit/risultati.md`, ADR `2026-11-29-kit-validation-api.md`.

**Verdetto: da correggere prima dell'accettazione.** Le decisioni dell'ADR sono arrivate tutte e i numeri tornano con `risultati.md`. Restano però frasi che presuppongono ancora un validatore nel browser (nella spine e nelle epiche), un buco sull'editor che compone un `switch` e un controllo di CSP non verificato contro la libreria dell'editor di codice.

## Cosa è a posto

- Numeri: 667.744 byte gzip, avvio 27-50 ms (mediane 27,0-49,5), 64,5 MB (64.552.960 byte), 39 documenti, 3 corse su 3, 174 corse nei browser più 3 file a tavolino: tutti uguali a `risultati.md`. Versioni `@napi-rs/wasm-runtime` 1.2.7 ed emnapi 2.0.0-beta.3 uguali all'ADR sostituita.
- Le sei decisioni dell'ADR sono presenti: niente validatore nel browser (AD-11), nativo per Node (AD-11, AD-15), annotazioni del motore (AD-8, AD-11, AD-12, AD-20), CSP con il solo `connect-src` (AD-19), limiti di profondità con una costante (AD-11), wasm rinviato (Deferred, S-4).
- Ricerca dei residui del wasm nella spine: nello Stack non resta nessuna riga wasm-only; `'wasm-unsafe-eval'` compare solo come divieto (AD-19) o come cronaca (S-4, Deferred); emnapi e 800 KB compaiono solo in cronaca.
- Il tetto di 128/32/64 e la stima di 39 MB per tenant attivo sono dichiarati come misure o stime dell'ADR, non inventati.

## Rilievi

### 1. [alta] Storia 12.1 delle epiche: «validazione nel browser con lo stesso validatore»

Citazione (`epics.md`, storia 12.1, riga «Rispetta»): «AD-11 (validazione nel browser con lo stesso validatore)».
Perché conta: è l'unica storia dell'editor e dice il contrario della decisione di Marco; chi scrive la spec la legge e porta un validatore nel browser. Anche AR-36 (riga 468) dice «la dashboard non istanzia mai il validatore wasm (lo carica pigro `packages/core`)» e la storia della dashboard (riga 2072) dice «non istanzia il validatore wasm (AD-15)»: parlano di un validatore che non esiste più.
Fix: 12.1 diventa «AD-11 (validazione tramite il motore, risorsa a secco; annotazioni per il gruppo `switch`)»; AR-36 e la storia della dashboard perdono «wasm» e «lo carica pigro». Aggiungere ad AR-36 che `packages/core` non contiene nessun validatore.

### 2. [alta] L'editor che compone un `switch` o una chiamata non ha una regola: le annotazioni coprono solo la lettura

Citazione (AD-8): «La forma esatta del `do` che vale come gruppo `switch` la riconosce una funzione del dominio, che arriva all'editor come annotazione del motore nella lettura del documento»; (AD-11) «mai riscritte in TypeScript».
Perché conta: l'editor non solo legge, **scrive** il `do` annidato con lo `switch` quando l'utente trascina il nodo, e valida il nome di una chiamata mentre lo digita (AD-20: `[a-z][a-z0-9_]*`, 64 caratteri, nomi riservati). La regola vieta di riscrivere il riconoscimento, ma non dice chi costruisce la forma né come l'editor riconosce un gruppo in una bozza non ancora salvata (la lettura del motore non la conosce). Il rischio di due implementazioni resta, e le epiche già lo ammettono: «moduli dei costrutti generati dal dominio o scritti a mano con un test di parità (AR-91)». Due storie dell'editor possono scegliere in modo diverso. L'Open Question «forma delle annotazioni» (riga 1108) chiede solo la forma delle annotazioni, non questo caso.
Fix: in AD-8 e AD-11 aggiungere che la forma del gruppo `switch` e la lettura del nome di una chiamata nelle bozze passano sempre dal motore (la risorsa a secco restituisce anche le annotazioni), oppure ammettere in modo esplicito un modulo TS generato dal dominio con il test di parità. Se non si decide ora, estendere la riga 1108 a «chi costruisce il gruppo `switch` nelle bozze» con proprietario e scadenza (spec della prima storia dell'editor).

### 3. [media] Frasi «anche nel browser» rimaste nelle regole

Citazioni:
- AD-8 (riga 294): «`$secrets` e `$authorization` ... sono vietati nei documenti (errore C-7 con costrutto e percorso, anche nel browser)».
- AD-20 (riga 685): «Il validatore rifiuta, senza aprire connessioni e anche nel browser (AD-11), `use.catalogs`...».
- AD-13 (riga 422): «mai nel dominio né nel validatore del browser».
- AD-16 (righe 521-522): «il SQL non entra nel validatore del browser, AD-11».
- M-29 (riga 1031): «ogni altra rifiutata dallo stesso validatore anche nel browser».
Perché conta: una regola deve essere falsificabile; «il validatore del browser» non esiste, e un revisore non sa che cosa controllare. In AD-8 e AD-20 la frase suggerisce che il browser rifiuti da solo, il che contraddice AD-11.
Fix: AD-8 «anche in un documento arrivato dal nucleo JS»; AD-20 togliere «e anche nel browser» (la risorsa a secco dà lo stesso errore); AD-13 e AD-16 «mai nel dominio né nel collegamento napi-rs»; M-29 togliere «anche nel browser».

### 4. [media] Open Question con ripiego wasm per Node, contraddice la decisione

Citazione (riga 1086): «piattaforme del validatore nativo per Node ... Proposta: nativo per le piattaforme dichiarate, wasm come ripiego in Node».
Perché conta: AD-11, AD-15 e l'ADR dicono «niente build `wasm32-wasip1`» e «nessun bersaglio per il browser nella v1»; il ripiego in Node è una build wasm che nessuna regola ammette e che porterebbe emnapi (uscito dallo Stack). La proposta lascia aperta una porta che la decisione di Marco ha chiuso, e non c'è un'ADR che la riapra.
Fix: togliere il ripiego («nativo per le piattaforme dichiarate; le altre usano il motore»), o dichiararlo un'eccezione in Deferred con motivo e condizione di ripresa.

### 5. [media] AD-19 vieta `blob:` e `worker-src` ma nessuno ha verificato l'editor di codice

Citazione (AD-19): «il kit non chiede `'wasm-unsafe-eval'`, `'unsafe-eval'`, `blob:` né `worker-src`»; epiche UX-DR-32: «libreria T-58» per l'editor di SQL, JSON e jq.
Perché conta: la regola impone un vincolo alla libreria dell'editor di codice (molte usano Web Worker da `blob:` per il controllo della sintassi) che non è stata provata né in S-4 (lo spike ha misurato solo il validatore) né in un'Open Question. Se la libreria scelta da T-58 ha bisogno di un worker, o la regola cade o la libreria cambia dopo che le storie sono già scritte.
Fix: aggiungere una riga alle Open Questions («T-58 e la CSP di AD-19: la libreria dell'editor di codice non usa `blob:`, `worker-src` né `unsafe-eval`», proprietario architettura/UX, scadenza prima della prima storia del code-editor) e citare il controllo nel gate (test Playwright con quella CSP).

### 6. [media] `packages/validator` ancora nella riga del kit della mappa delle capacità

Citazione (Capability → Architecture Map, riga «Kit frontend: FR-39…FR-44»): «`packages/ui`, `packages/core`, `packages/react`, `packages/validator`». Il diagramma di AD-16 è corretto (solo `packages/sdk` dipende da `packages/validator`).
Perché conta: AD-16 dice «La validazione in Node passa solo da `packages/validator`; nel browser solo dal motore». La mappa dice il contrario: il kit vive in `validator`.
Fix: togliere `packages/validator` da quella riga e metterlo sulla riga «SDK: FR-35…FR-38».

### 7. [media] Il limite di profondità dei corpi sta solo in AD-11, non in AD-6

Citazione (AD-11): «il tetto di profondità dei corpi dell'API (AD-6) non è mai più basso del limite del validatore»; AD-6 (righe 198-199) dice solo «tetti di dimensione, profondità e decompressione, applicati prima dell'analisi».
Perché conta: la regola vincola AD-6 ma sta in un'altra regola; chi implementa il tetto dei corpi (AD-6) può non leggere AD-11. Il test che la fa rispettare (confronto delle due costanti) non è nominato.
Fix: ripetere in AD-6 una riga «tetto di profondità ≥ costante del validatore (AD-11)» e indicare il test (uguaglianza o disuguaglianza delle due costanti, in `crates/domain` o `crates/engine`).

### 8. [bassa] Il contesto di validazione è descritto come servito al client, ma il client non lo usa più

Citazione (AD-11): «Il contesto della validazione (manifest, segreti per connessione, limiti, stream disponibili) è un tipo del dominio servito da una risorsa dell'API limitata al tenant della credenziale».
Perché conta: nel progetto con wasm questa risorsa serviva al validatore nel browser. Ora il contesto lo costruisce il motore da solo; lo serve ancora a `packages/validator` (SDK TS in Node), ma la frase non nomina il consumatore e lascia credere che il nucleo JS lo scarichi. Quali credenziali (ruolo utente finale, operatore, worker) possono chiamare la risorsa a secco, e se esporre elenco di segreti e stream è accettabile per un utente finale del kit, non è scritto (AD-12 dice solo «limitata al tenant della credenziale»).
Fix: scrivere che il contesto serve solo all'SDK TS e quali ruoli di C-11 possono chiamare la risorsa a secco; aggiungere il caso alla riga 1108 delle Open Questions.

### 9. [bassa] Costo di rete e memoria dichiarato in Open Questions ma senza criterio di accettazione

Citazione (riga 1108): «giro di rete misurato, memoria e riavvio a freddo del ruolo «validazione» con l'editor aperto».
Perché conta: AD-12 e la storia 6.1 non fissano una soglia sotto cui la scelta resta valida. La riga di ripresa del wasm (Deferred) dice «se il giro di rete pesa sull'editor», senza dire quanto. Due revisori giudicheranno diversamente.
Fix: dare una soglia nella riga (per esempio p95 del giro ≤ 300 ms su rete tipica, da confermare con Marco) o scrivere che la soglia la fissa la spec 6.1.

### 10. [bassa] Il gate di `wasm32-wasip1` protegge una cosa rinviata

Citazione (AD-11): «il dominio resta compilabile per `wasm32-wasip1` (controllo nel gate), così il rinvio resta aperto».
Perché conta: costa una build per ogni push per una funzione che oggi non serve (ponytail: YAGNI). È coerente con l'ADR (il wasm è rinviato, non scartato), ma l'ADR non chiede in modo esplicito il mantenimento del gate: è un'aggiunta della spine.
Fix: o citare nell'ADR che Marco ha scelto di tenere il gate, o scrivere nel Deferred «tenuto con un costo di una build per push; si toglie se il wasm non si riapre entro la v1».

## Coerenza con PRD ed epiche

- FR-39: coerente con AD-11/AD-12 («Senza connessione al motore non si valida»).
- FR-40: «Un grafo non valido mostra l'errore sul task che lo causa prima del salvataggio» e la UX «valida al clic su Salva» sono compatibili solo se la cadenza (Open Question riga 1108) è decisa: oggi l'esito «prima del salvataggio» richiede una chiamata di rete prima del clic. Chiarire in FR-40 che «prima del salvataggio» significa «al clic su Salva, prima di creare la versione».
- Storia 6.1: coerente con AD-11, AD-12, AD-19; la prova copre CSP, limite di frequenza e profondità. Manca solo il caso «motore irraggiungibile»: la funzione «valida» deve dare un errore C-7 chiaro (FR-39: «Senza connessione ... non si valida»).
- Riga S-4 delle epiche: coerente con la spine.
- Storia 12.1: incoerente (rilievo 1).

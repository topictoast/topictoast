---
name: 'topictoast'
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: 'hexagonal (porte e adattatori, costituzione III); log del bus come fonte di verità, database come proiezione'
scope: 'topictoast v1 intero: motore, bus, persistenza, worker e SDK, sandbox dei nodi, pipeline stream, kit frontend, dashboard'
status: final
created: '2026-11-20'
updated: '2026-12-01'
binds:
  - 'FR-1…FR-5, FR-56 (definizione dei workflow)'
  - 'FR-6…FR-11, FR-59 (esecuzione, log dei task)'
  - 'FR-12…FR-14, FR-55 (worker)'
  - 'FR-15…FR-17, FR-54 (nodi personalizzati e sandbox)'
  - 'FR-18…FR-25 (pipeline stream)'
  - 'FR-26…FR-31 (separazione tra tenant)'
  - 'FR-32…FR-34 (cassaforte dei segreti)'
  - 'FR-35…FR-38 (SDK)'
  - 'FR-39…FR-44, FR-57, FR-58 (kit frontend)'
  - 'FR-45…FR-49 (dashboard)'
  - 'FR-50…FR-53 (installazione e funzionamento)'
  - 'NFR-1…NFR-16, SM-2 (requisiti trasversali)'
sources:
  - '_bmad-output/planning-artifacts/prds/prd-topictoast-2026-11-19/prd.md'
  - '_bmad-output/planning-artifacts/prds/prd-topictoast-2026-11-19/addendum.md'
  - '_bmad-output/planning-artifacts/ux-designs/ux-topictoast-2026-11-19/DESIGN.md'
  - '_bmad-output/planning-artifacts/ux-designs/ux-topictoast-2026-11-19/EXPERIENCE.md'
  - '_bmad-output/planning-artifacts/briefs/brief-topictoast-2026-11-18/'
  - '.specify/memory/constitution.md'
companions:
  - 'docs/architecture/architecture-topictoast-2026-11-20/conventions.md'
  - 'docs/decisions/ (ADR degli spike e delle decisioni portanti)'
---

# Architecture Spine — topictoast

## Design Paradigm

**Hexagonal** (porte e adattatori, costituzione III) con una sola composition root. Il log del
bus è la fonte di verità; il database è una proiezione (AD-2).

| Strato | Dove | Contiene |
| --- | --- | --- |
| Modello OWS | `crates/ows` | tipi del sottoinsieme OWS 1.1 supportato + task `dag`, lettura e scrittura del documento, forma canonica. Puro; nessuna dipendenza dal resto del workspace (AD-15) |
| Dominio | `crates/domain` | modello OWS da `crates/ows`, validatore, linguaggio degli schemi, stati e regola di propagazione, porte. Puro: niente I/O né runtime async |
| Tipi dell'API | `crates/protocol` | tipi dell'API pubblica e del protocollo dei worker, sorgente dello schema OpenAPI. Puro, senza I/O; nessuna dipendenza dal resto del workspace; lo usano motore e SDK Rust (AD-15) |
| Dialetto SQL | `crates/stream-sql` | dialetto chiuso del SQL delle pipeline stream e controllo sull'albero. Puro, senza I/O; nessuna dipendenza dal resto del workspace; lo usa solo `crates/engine` (ruolo delle pipeline e ruolo della validazione a secco), mai dominio, collegamento napi-rs o client (AD-13, AD-16) |
| Adattatori | `crates/adapters` | bus, repository (SQLite e Postgres), archivio dei payload (disco e RustFS), cassaforte, collegamento dei worker, modulo del client HTTP del motore |
| Composition root | `crates/engine` | binario del motore: API, proiettore, processi ausiliari come sottocomandi; unico punto che sceglie gli adattatori (AD-16) |
| Processi ausiliari | sottocomandi del binario di `crates/engine`; uno per tenant e per ruolo (AD-6, ADR della sandbox) | contenuto dei tenant: validazione, jq, `call http`, sandbox leggera, pipeline stream con un processo per tenant, validazione a secco del SQL delle pipeline (AD-6, AD-13) |
| Client Rust | `crates/sdk`, `crates/cli`, `crates/napi`, `crates/bench` | SDK, CLI sull'SDK, collegamento napi-rs del validatore, benchmark (FR-53) |
| Client JS | `packages/ui`, `packages/validator`, `packages/core`, `packages/react`, `packages/sdk` | design system condiviso, output di napi-rs, nucleo JS e client dell'API, componenti React del kit, SDK TS |
| Dashboard | `dashboard/` | interfaccia dell'operatore su `packages/ui` e sul client dell'API di `packages/core` (skill `dashboard-react`) |

Nomi dei crate e dei pacchetti fissati: regole, `purity.rs` e gate li citano.

## Invariants & Rules

### AD-1 — Unità di runtime della v1 [ADOPTED]

- **Binds:** FR-12, FR-16, FR-50, FR-54, NFR-1, NFR-15; motore, bus, database, processi ausiliari, worker.
- **Prevents:** unità che aggiungono servizi da installare o processi non gestiti dal motore.
- **Rule:** un motore Rust a nodo singolo, senza HA del centro nella v1, che riparte da solo entro
  30 s (NFR-15). Il bus è Apache Iggy, un servizio separato a nodo singolo (ADR del bus). Database:
  SQLite incorporato oppure Postgres, a scelta dell'integratore. Ogni altro processo di topictoast
  (sandbox leggera, processi ausiliari, pool microVM opzionale dove c'è KVM) lo avvia e lo ferma il
  motore. I worker sono processi dell'integratore sempre attivi, anche remoti, che registrano
  funzioni con manifest e si collegano solo al motore, su gRPC con TLS (AD-12): mai al bus.
  L'installazione predefinita non chiede Kubernetes, KVM né root e ascolta solo su localhost. I
  worker scalano in orizzontale; motore e bus in verticale fino a NFR-3.

### AD-2 — Verità sul log del bus, database come proiezione [ADOPTED]

- **Binds:** FR-8, FR-9, FR-10, FR-32, FR-41, FR-48, FR-51, NFR-2, NFR-4, NFR-6, NFR-15, SM-2; motore, proiettore, API e dashboard che leggono il database, sentinella del bus.
- **Prevents:** due verità; unità che scrivono lo stato nel database in modo sincrono; lavoro accettato perso per ritardo della proiezione o per un evento saltato; due motori sugli stessi bus e database; due scrittori che si bloccano sul file di SQLite; una consegna partita prima della decisione durevole che la causa; un annullamento confermato prima di essere durevole; due eventi terminali validi sulla stessa esecuzione; contenuto dei tenant in chiaro sul bus.
- **Rule:** «accettato» (FR-9) = scrittura durevole sul log del bus prima della risposta. Il
  database è una proiezione dello stato, scritta a gruppi da un solo scrittore (il proiettore);
  nessun'altra unità scrive lo stato proiettato. La proiezione è idempotente: la posizione applicata
  si salva nella stessa transazione del gruppo, e ogni riga si scrive per chiave dell'entità
  (esecuzione, attività, tentativo), così anche il riversamento dopo un aggiornamento del bus, con
  posizioni nuove, non duplica nulla. La ripresa (NFR-15)
  parte dall'ultima posizione del bus applicata nel database e rilegge il bus da lì. Sul bus gli
  eventi di stato li scrive solo il motore: i messaggi dei worker sono richieste che il motore
  giudica. Un solo motore per installazione: all'avvio prende un lock esclusivo prima di scrivere
  su bus o database, e un secondo motore esce con un codice. Il proiettore scrive solo quando ha
  qualcosa da applicare (SM-2).
  - **Ritardo.** L'obiettivo è la proiezione indietro al massimo di 1 s. Il database è lento quando
    le transazioni del proiettore riescono in ritardo, fermo quando falliscono. Con il database
    lento il motore continua ad accettare e oltre 1 s avvisa l'operatore (FR-48); le letture dopo
    una scrittura seguono AD-18. Con il database fermo o il disco pieno il motore smette di
    accettare lavoro nuovo e lo rifiuta con un codice (C-7) e un avviso all'operatore: il lavoro
    accettato non si perde mai. Con il disco dei dati del bus pieno il bus si ferma (fail-stop) e
    il motore rifiuta con il codice del bus giù. Un evento che il proiettore non riesce ad
    applicare è un guasto, non un dato: il proiettore si ferma su quella posizione, senza saltarla,
    e il motore rifiuta il lavoro nuovo come sopra. I codici di rifiuto (database fermo, disco
    pieno, bus giù, generazione sbagliata) stanno nel catalogo di C-7 con nomi a punti; i nomi
    `E_*` dell'ADR sono del prototipo.
  - **Scritture del motore nel database.** Segreti e chiavi avvolte dei tenant non passano dal bus
    (C-12): li scrive il motore tramite l'adattatore del repository, prima della risposta, e
    puntano solo a righe che il motore stesso scrive, mai a righe della proiezione (un test sullo
    schema fallisce se una chiave esterna di una tabella del motore punta a una tabella della
    proiezione). Con SQLite c'è una sola corsia di scrittura per processo: proiettore e scritture
    del motore passano dallo stesso mutex.
  - **Un solo punto di decisione per esecuzione.** Comandi, timer ed esiti dei worker di
    un'esecuzione passano da un solo punto del motore, che controlla lo stato e scrive l'evento in
    serie. Il primo evento terminale sul log (conclusa, fallita, annullata, scaduta) vince e i
    successivi si rifiutano; la proiezione deriva lo stato dall'ordine del log, mai dall'ora.
  - **Consegna.** Una consegna, l'avvio di un ausiliario o un evento partono solo dopo il gruppo
    durevole che li causa (`Ready`, o il timer che ha rimesso in coda l'attività). L'evento della
    scadenza del tentativo si scrive subito dopo l'invio, senza attenderlo, nella coda di scrittura
    dell'esecuzione: le code sono FIFO per esecuzione, quindi la scadenza precede l'esito. Un crash
    prima che la scadenza sia durevole fa riconsegnare l'attività con lo stesso `attemptId`
    (C-2): è un doppione contato, mai una perdita.
  - **Timer.** Scadenze dei tentativi, attese tra i tentativi, `wait` e scadenza dell'esecuzione
    sono eventi sul log, al più uno per attività più quello dell'esecuzione. Il motore li arma in
    memoria quando scrive l'evento che li causa; la tabella della proiezione serve solo alla
    ripresa, che li ricostruisce dalle righe più il bus riletto. La scadenza dell'esecuzione
    (FR-8) parte dall'accettazione.
  - **Annullamento (FR-10).** Il comando diventa un evento durevole; solo dopo il motore risponde,
    scarta i passi in attesa, manda lo `Stop` ai worker (AD-12) e annulla i timer. Un esito che
    arriva dopo si rifiuta. Dopo un crash del motore tra l'evento e lo `Stop` lo stop è al meglio:
    il worker può finire il tentativo, e il suo esito si rifiuta.
  - **Forma sul bus.** Per ogni tenant un topic di stato e uno dei log (`state-` e `log-` più
    l'identificativo interno, AD-5), una partizione ciascuno, con la durabilità per messaggio di
    Iggy (`Persisted`); lo spegnimento improvviso dell'host è argomentato, non misurato. Solo la
    credenziale del motore scrive sui topic di stato. Ogni evento di stato porta un'intestazione in
    chiaro con un elenco chiuso di campi: tipo dell'evento, identificativo dell'esecuzione, indice
    del passo, numero del tentativo, scadenza. Mai nomi scelti da un tenant o dall'integratore; un
    test fallisce se compare un altro campo. È l'unica eccezione alla cifratura di C-13. Un
    processo senza chiavi può seguirla in sola lettura (sentinella, ADR del bus).
  - **Generazione e aggiornamento del bus (FR-51).** La generazione del bus sta in un topic proprio
    e nella posizione applicata; un motore con una generazione diversa da quella del bus non parte,
    con un codice. Aggiornare il bus = drain fino alla proiezione allineata, bus nuovo e vuoto,
    riversamento dal database, generazione nuova; pausa entro 30 s.
  - **Conservazione.** Il bus non elimina mai posizioni dei topic di stato non ancora applicate
    dal proiettore: la soglia è la sua posizione, salvata prima di chiedere la cancellazione dei
    segmenti, e nessun altro consumatore la sposta (non provato con il sentinella). I topic degli
    stream seguono la conservazione di FR-18 e il proiettore non li legge.

### AD-3 — Input e output dei task fuori dal database [ADOPTED]

- **Binds:** FR-11, FR-31, NFR-4, SM-2; proiettore, motore (uscite a monte), dashboard, conservazione.
- **Prevents:** JSON nel database; payload scomposti in tabelle ad albero; payload condivisi tra tenant; uscite a monte perse quando il bus scarta le posizioni applicate durante un'esecuzione lunga.
- **Rule:** input e output dei task viaggiano sul bus. Il proiettore scrive ogni payload
  nell'archivio dei payload (AD-17) quando lo applica, non solo per lo storico, indirizzato
  dall'impronta; il database tiene solo un riferimento tipizzato (impronta, dimensione). Le uscite
  a monte si leggono dall'archivio, e finché un payload non è proiettato il motore lo serve dalla
  propria memoria; quindi il bus può scartare le posizioni già applicate anche mentre
  un'esecuzione lunga è viva. L'indirizzo comprende l'identificativo interno del tenant
  (AD-5); nessuna deduplicazione tra tenant. I payload nell'archivio sono cifrati con la chiave
  del tenant (AD-7).

### AD-4 — Costituzione V alla lettera: tutto ciò che il sistema interpreta è tipizzato [ADOPTED]

- **Binds:** FR-5, FR-40, FR-55, FR-56; ogni adattatore di persistenza; documenti OWS, schemi dei manifest, posizioni dei nodi (T-46).
- **Prevents:** JSON opaco nel database.
- **Rule:** documenti OWS, schemi dei manifest e posizioni dei nodi si scompongono in tabelle e
  tabelle figlie tipizzate. Il documento salvato si rigenera dalle tabelle in forma canonica: la
  forma originale non si conserva (FR-40 resta soddisfatto). La forma canonica conserva l'ordine
  dei task in ogni contenitore, `dag` compreso. Ogni cambio della spec OWS accettata è una
  migrazione. Il linguaggio degli schemi (AD-10) si mappa su tabelle di campi.

### AD-5 — Isolamento tra tenant nell'unico adattatore del repository [ADOPTED]

- **Binds:** FR-26, FR-28, FR-29, FR-31, NFR-8; ogni adattatore di persistenza, bus, archivio dei payload, API, eventi in tempo reale, dashboard.
- **Prevents:** query che saltano il filtro del tenant; nomi presi dal JWT in percorsi, nomi di topic o chiavi.
- **Rule:** ogni tenant ha un identificativo interno UUIDv7. Il campo `tenant` del JWT (C-15) è
  un nome esterno che il motore traduce in quell'identificativo; `default` è riservato al tenant
  predefinito. Né i nomi né i valori del JWT finiscono mai in percorsi, nomi di topic o chiavi:
  lì va solo l'identificativo interno. L'integratore è un proprietario con un identificativo
  interno riservato e una propria chiave (AD-7), e segue lo stesso filtro. Ogni accesso al
  database passa da un solo adattatore del repository, che aggiunge sempre il filtro del tenant;
  un test con due tenant copre ogni suo metodo, con SQLite e con Postgres. Con Postgres, in più,
  RLS con un utente dell'applicazione non superuser e senza `BYPASSRLS`, come seconda barriera;
  con SQLite l'adattatore è l'unica (costituzione V, PATCH 1.0.1). Tenant e permessi di una
  richiesta vengono solo dalla credenziale verificata: C-15, sessione dell'operatore o credenziale
  di worker (C-11), ognuna con il proprio ambito. Il tenant predefinito esiste dal primo avvio e
  segue lo stesso percorso. Ogni chiave d'idempotenza, di versione o d'indirizzo comprende
  l'identificativo interno del tenant, e nessun supporto deduplica tra tenant: il test a due
  tenant usa la stessa chiave d'idempotenza e lo stesso modulo. Lo stesso filtro, con il test a
  due tenant, vale per gli eventi in tempo reale (AD-18). Il nome esterno di un tenant eliminato
  torna libero solo quando l'eliminazione è completa (FR-31) ed è passata la durata massima dei
  token in vigore al momento dell'eliminazione, registrata con il tenant (C-15); il tenant nuovo
  prende un identificativo interno nuovo e nessun dato del vecchio (Marco, 2026-11-29). Ogni legame
  con un tenant (ambito delle credenziali di worker, sessioni, stream in tempo reale, cursori,
  chiavi d'idempotenza) usa l'identificativo interno, mai il nome; eliminare un tenant chiude le
  sue connessioni e lo toglie dagli ambiti delle credenziali di worker.

### AD-6 — La chiave sta nel motore, il contenuto dei tenant nei processi ausiliari [ADOPTED]

- **Binds:** FR-13, FR-15, FR-16, FR-17, FR-25, FR-34, FR-50, FR-54, NFR-1, NFR-7, NFR-8, NFR-12, AMB-11; motore, API, processi ausiliari, validatore, sandbox, pipeline stream, `call http`.
- **Prevents:** contenuto ostile che raggiunge la chiave della cassaforte o gli altri tenant; un ausiliario che legge dati dei tenant prima di essere confinato; codice nativo non prodotto da topictoast eseguito come se lo fosse; una sandbox che passa da un tenant a un altro.
- **Rule:** il processo del motore custodisce la chiave principale della cassaforte e non
  interpreta mai contenuto scritto dai tenant (documenti, manifest, schemi, jq, `call http`, SQL
  delle pipeline stream). Lo interpretano processi ausiliari (AD-16) che non ricevono mai la
  chiave principale, con limiti di CPU, memoria e tempo; il motore riceve strutture tipizzate e
  passa all'ausiliario solo il segreto della singola chiamata. Unica eccezione: il processo delle
  pipeline stream di un tenant riceve la chiave di quel tenant (AD-13). Nessuna istanza di un
  ausiliario o di una sandbox contiene mai dati di due tenant, né insieme né in sequenza (FR-16).
  Le funzioni che interpretano contenuto dei tenant (validatore, jq, lettura dei manifest) si
  chiamano solo tramite un permesso che esiste solo in modalità ausiliario; un test prova che la
  modalità motore non le chiama mai. Le risposte degli ausiliari sono input esterno (costituzione
  IV): messaggi tipizzati con tetti di dimensione e profondità, validati dal motore. I corpi delle
  richieste dell'API hanno tetti di dimensione, profondità e decompressione, applicati prima
  dell'analisi; il tetto di profondità non è mai più basso del limite del validatore (AD-11), e
  un test confronta le due costanti. `call http`: nessun archivio di cookie né pool di connessioni condiviso tra
  tenant; `Authorization` non passa mai su un redirect verso un'altra origine.
  - **Processi e ciclo di vita.** Un ausiliario per tenant e per ruolo: validazione, jq, `call http`,
    sandbox leggera, sandbox forte (lato host di Firecracker e del vsock), compilazione dei
    moduli, pipeline stream, validazione a secco del SQL delle pipeline stream (con DataFusion,
    senza accesso al bus; ADR delle pipeline stream). Un solo supervisore nel motore per ogni coppia (tenant, ruolo), con
    due cicli di vita. I ruoli «a richiesta» (tutti tranne le pipeline stream) partono alla prima
    richiesta e si fermano per inattività (FR-50): l'arresto lo decide solo il motore, che smette
    di mandare richieste prima di fermare il processo. Il ruolo delle pipeline stream parte quando
    il tenant ha una pipeline attiva e si ferma, dopo un checkpoint finale, quando si ferma
    l'ultima o quando il tenant si elimina (AD-13); la validazione a secco del SQL ha un ruolo «a
    richiesta» proprio, mai il processo delle pipeline. Obiettivo del riavvio a freddo: p50 ≤ 100 ms e p99 ≤ 250 ms,
    confinamento compreso (misurato per il ruolo delle pipeline stream con DataFusion: p99 ≤ 38,3 ms).
  - **IPC.** Il motore avvia l'ausiliario con l'ambiente vuoto e gli passa sull'IPC la
    configurazione risolta e la versione dell'IPC; con una versione diversa l'ausiliario esce.
    L'IPC è una coppia di socket creata con chiusura all'esecuzione, e ogni figlio riceve solo la
    propria estremità; l'ausiliario esce quando il socket si chiude o il motore muore, azzerando
    chiavi e segreti. Una richiesta già scritta a un ausiliario che si ferma o muore non si
    ripete su un processo nuovo: il suo esito è sconosciuto e passa dai tentativi del task (C-2).
  - **Confinamento, prima del primo byte del tenant e in quest'ordine:** chiusura dei descrittori
    ereditati e limiti (core 0, numero di file, `PR_SET_NO_NEW_PRIVS`); dove serve, il namespace
    utente, con la mappa degli utenti scritta dall'ausiliario stesso; per la sandbox leggera,
    motore di wasm e suo runtime avviati prima dei filtri; limite della dimensione dei file;
    Landlock su tutti i thread; `PR_SET_DUMPABLE` a 0; seccomp su tutti i thread con una lista per
    ruolo e la terminazione del processo. Dove Landlock manca: validazione, validazione a secco del
    SQL, jq, compilazione e sandbox leggera restano confinate con seccomp senza apertura di file né socket; `call http` e
    pipeline stream usano anche il namespace utente; se nemmeno quello c'è, l'ausiliario non parte,
    con un errore nel registro del motore, un avviso all'operatore e le funzioni rifiutate con un
    codice (C-7). Il filtro della rete in uscita (M-30) è obbligatorio in ogni modalità: il
    confinamento non lo sostituisce. La sandbox leggera non apre socket: la rete di un nodo passa
    dal ruolo `call http` dello stesso tenant.
  - **Chiave principale.** Motore e ausiliari non sono ispezionabili (`PR_SET_DUMPABLE` a 0) e non
    scrivono core dump: è questo che protegge la chiave, perché una variabile d'ambiente tolta
    resta leggibile nell'ambiente iniziale del processo. Nessuna opzione, variabile o
    sottocomando li riattiva; la diagnosi passa dai codici e dal registro. Chiavi e segreti stanno
    in tipi che si azzerano al rilascio, con `Debug` mascherato. La memoria degli ausiliari per
    NFR-1 si legge da `/proc/<pid>/statm`.
  - **Moduli e codice nativo.** Il tenant carica un modulo wasm core (FR-15), che sta
    nell'archivio dei payload, cifrato per tenant. Lo valida e lo compila solo il ruolo di
    compilazione, con un tetto di memoria e di tempo; il codice nativo lo scrive solo quel ruolo, in
    una cartella per tenant dove le sandbox non scrivono, e l'impronta di riferimento la tiene il
    motore, fuori da quella cartella. Il codice nativo è derivato e a perdere: mai condiviso tra
    tenant, con la build del motore nella sua chiave; al caricamento se ne verifica l'impronta, e
    uno che non torna si scarta e si ricompila, mai si esegue.
  - **Sandbox forte (FR-54).** microVM Firecracker con lo stesso modulo e lo stesso motore di wasm
    della leggera; l'host le parla solo su vsock, dal ruolo «sandbox forte». L'immagine del guest
    (kernel e disco) la distribuisce topictoast, con un kernel senza `/dev/mem` né `/proc/kcore`.
    Una microVM è monouso o riservata a un tenant, e i moduli del tenant stanno nella sua microVM
    o nel suo snapshot prima della prima attività. Su un host senza KVM i nodi di un tenant con la
    sandbox forte attivata si rifiutano con un codice; gli altri tenant usano la leggera.
  - **Eliminazione del tenant.** Le cartelle per tenant del codice nativo e delle microVM (snapshot
    e dischi) entrano nell'eliminazione e nel test della sentinella di C-13.

### AD-7 — Cassaforte a busta e dati dei tenant cifrati per tenant [ADOPTED]

- **Binds:** FR-31, FR-32, FR-33, FR-34, NFR-8; motore, bus, database, archivio dei payload, checkpoint delle pipeline stream, nodi caricati, sandbox riservate.
- **Prevents:** segreti in chiaro sul bus; dati di un tenant eliminato ancora leggibili su un supporto; eventi indecifrabili scambiati per eliminati; una chiave principale nuova generata al posto di una mancante; il limite dei nonce di AES-GCM raggiunto su una chiave del tenant; formati di cifratura diversi tra unità.
- **Rule:** chiave principale dell'installazione → una chiave per tenant, cifrata dalla principale
  → segreti in AES-256-GCM (C-12). L'integratore ha una propria chiave, come un tenant (AD-5). I
  segreti si risolvono alla consegna e non entrano mai nei messaggi del bus. Input, output ed
  eventi dei tenant sono cifrati con la chiave del tenant su bus, file e checkpoint. Ogni oggetto
  cifrato porta una busta versionata con l'id della chiave; per ogni oggetto o segmento si deriva
  dalla chiave del tenant, con HKDF, la chiave che lo cifra in AES-256-GCM, e la chiave del tenant
  ruota tramite l'id. Il formato è uno solo, nel dominio, e lo usano motore, proiettore, processo
  delle pipeline stream e archivio dei payload; costo misurato in S-1 (ADR del bus). La chiave principale si
  genera solo con il deposito delle chiavi vuoto; il motore ne conserva l'impronta e, se la chiave
  presente non corrisponde, rifiuta di partire con un codice. Cartelle dei dati 0700 e file 0600; il motore non parte, con un codice, se la
  chiave principale o la cartella dei dati sono leggibili da altri utenti. Eliminare un tenant
  (C-13), in quest'ordine: fermare pipeline stream, esecuzioni, pianificazioni, sandbox riservate
  e stream SSE del tenant, e rifiutarne le richieste → scrivere sul bus l'evento lapide del
  tenant → cancellarne la chiave → cancellarne le righe del database tramite l'adattatore del
  repository e i nodi caricati → pulizia asincrona di bus e archivio dei payload. La rilettura
  del bus salta solo gli eventi dei tenant con lapide; un evento che non si decifra senza lapide è
  un guasto che ferma proiettore e ripresa (AD-2), mai un'eliminazione. Cancellazione senza
  residui nel database: con SQLite `secure_delete` attivo e checkpoint del WAL (`TRUNCATE`) dopo
  l'eliminazione; con Postgres VACUUM delle tabelle toccate, con il residuo che resta documentato.
  Il test del valore sentinella di FR-31 copre database (file compresi), bus, archivio dei
  payload, checkpoint e nodi.

### AD-8 — Il DAG è il task `dag` di prima classe [ADOPTED]

- **Binds:** FR-1, FR-2, FR-3, FR-40; dominio, motore, nucleo JS, editor (nodo `switch` compreso), SDK, schema pubblicato.
- **Prevents:** forme di dipendenza diverse tra editor, SDK e motore.
- **Rule:** `dag` è un contenitore distinto da `do`; le dipendenze stanno nella chiave nativa
  `dependsOn`. Schema di topictoast = il sottoinsieme di FR-1 dello schema ufficiale OWS 1.1 + il
  tipo `dag`; un costrutto fuori dal sottoinsieme è un errore con costrutto e percorso (C-7). Un
  documento senza `dag` resta OWS puro; uno con `dag` è rifiutato dai validatori ufficiali con
  errore esplicito. Dentro `dag` sono vietati `then`, `exit`, `end` e `switch` (restano in un `do`
  annidato); le condizioni usano l'`if` del task. Lo `switch` dell'editor è un gruppo che diventa
  un `do` annidato con lo `switch` di OWS e i suoi rami: nel `dag` conta come un solo nodo, e un
  task che riunisce i rami dipende dal gruppo. La forma esatta del `do` che vale come gruppo
  `switch` la riconosce una funzione del dominio, che arriva all'editor come annotazione del
  motore nella lettura del documento (AD-11) e all'SDK TypeScript da `packages/validator`; ogni altro `do`
  resta un `do`. `$secrets` e `$authorization` di OWS sono vietati nei documenti (errore C-7 con
  costrutto e percorso, anche nella validazione a secco del nucleo JS). I valori dei segreti entrano solo al confine della
  chiamata (consegna al worker, header di `call http`), mai in input, contesto o output. Join dei
  dati, `$context` concorrente e sintassi del fan-out dinamico: Update della spine prima della
  prima storia `dag` (Open Questions).

### AD-9 — Regola di propagazione nel `dag` [ADOPTED]

- **Binds:** FR-2, FR-3, PRD §11 n.8; motore, validatore, editor, stati della dashboard.
- **Prevents:** task in attesa senza fine; regole diverse tra motore ed editor.
- **Rule:** una dipendenza fallita (dopo i retry) o saltata rende il task saltato, con il motivo,
  e così i suoi discendenti. I rami indipendenti arrivano in fondo. L'esecuzione è fallita se
  almeno un task è fallito. Nessuna eccezione per singolo task nella v1. La regola vive solo nel
  dominio.

### AD-10 — Linguaggio degli schemi: sottoinsieme chiuso di JSON Schema 2020-12 [ADOPTED]

- **Binds:** FR-37, FR-39, FR-55, FR-56, PRD §11 n.16; validatore, manifest, schema di input dei workflow, SDK, editor.
- **Prevents:** regole di schema diverse tra motore, nucleo JS ed editor.
- **Rule:** ammessi solo `type`, `properties`, `required`, `items`, `enum`, `default`,
  `description`, minimi e massimi, lunghezze. Vietati ogni `$ref`, `oneOf`, `anyOf`, `allOf`,
  `if`/`then`; ogni altra parola chiave è rifiutata con errore chiaro. È un sottoinsieme chiuso di `input.schema` di OWS con
  `format: json`: JSON Schema completo, altri formati e `resource` esterne, che OWS accetta, sono
  rifiutati. È derivabile dai tipi TS e Rust. Dettagli in C-10. Una sola implementazione, nel
  validatore del dominio.

### AD-11 — Un solo validatore Rust, esposto a JS con napi-rs [ADOPTED]

- **Binds:** FR-4, FR-17, FR-19, FR-39, FR-40; dominio, `crates/napi`, `packages/validator`, nucleo JS, API.
- **Prevents:** esiti di validazione diversi tra editor e motore; contesti di validazione costruiti in due modi; un documento del tenant che manda in crash il validatore; una seconda implementazione delle funzioni del dominio nel kit.
- **Rule:** la validazione ha una sola implementazione, in Rust nel dominio. Arriva a JS solo
  tramite napi-rs, nativo per Node (`packages/validator`, usato dall'SDK TypeScript). **Nel browser
  non gira nessun validatore nella v1** (Marco, 2026-11-29, dopo S-4): il nucleo JS valida tramite
  il motore, all'invio (FR-4) e con la risorsa di validazione a secco dei documenti dei workflow
  (AD-12), con gli stessi esiti per costruzione. Il validatore copre il documento del workflow:
  formato, `dag`, schemi (AD-10), espressioni jq con la stessa implementazione Rust di jq, cron. Il
  SQL delle pipeline stream lo valida solo un processo ausiliario del motore, tramite una
  validazione a secco dell'API. Il contesto della validazione (manifest, segreti per connessione,
  limiti, stream disponibili) è un tipo del dominio servito da una risorsa dell'API limitata al
  tenant della credenziale; lo usa il nativo per Node, che valida solo con il contesto servito alla
  credenziale del chiamante, e un test di parità confronta nativo e motore sugli stessi documenti.
  Le funzioni disponibili a un tenant sono una sola proiezione, usata dalla palette dell'editor e
  dalla validazione. Le funzioni del dominio che l'editor usa fuori dalla validazione (riconoscere
  il gruppo `switch` di AD-8, leggere il nome di una chiamata di AD-20) arrivano annotate dal
  motore, mai riscritte in TypeScript: i tipi delle annotazioni stanno in `crates/protocol`, sono
  campi aggiuntivi (il kit ignora quelli che non conosce) e arrivano con la lettura del documento,
  con la validazione a secco e con l'esito dell'invio. In una bozza non salvata vale il modello del
  grafo dell'editor; la forma che l'editor scrive per un gruppo `switch` o una chiamata la prova un
  test di andata e ritorno contro il motore (l'editor la scrive, il motore la riconosce). Come
  l'editor costruisce quella forma senza una seconda implementazione: Open Questions. Il validatore
  nel browser (`wasm32-wasip1`, misurato da S-4) è tra le cose rinviate; il dominio non deve più
  compilare per `wasm32-wasip1` e il gate non lo controlla (Marco, 2026-11-29).
  - **Limiti di profondità prima del parser.** Il validatore controlla la profondità del JSON
    (contata sul documento intero), dei task annidati e di ogni costrutto annidabile di jq
    (parentesi, interpolazioni, `if`, `try`, catene di `|`, operatori) prima di passare il testo a
    `serde_json` o all'interprete jq; oltre il limite risponde con un codice di C-7, mai con un
    crash, nel motore e nel nativo per Node. I valori stanno in una sola costante del dominio; il
    tetto di profondità dei corpi dell'API (AD-6) non è mai più basso del limite del validatore. Un
    test gira sul nativo in un thread con lo stack ridotto, al limite e appena oltre, e chiede lo
    stesso codice del motore. I valori li fissa la spec della prima storia del validatore (S-4 ha
    provato JSON 128, task 32, jq 64).
  - **Nome nei pacchetti (FR-44).** Il nome di pubblicazione dei pacchetti npm può contenere
    «topictoast»: il controllo di FR-44 sul bundle dell'ospite esclude per scelta le mappe dei
    sorgenti, e la documentazione dà la riga per rimappare il nome nel bundler.

### AD-12 — API pubblica del motore: HTTP con JSON, OpenAPI dai tipi Rust, SSE [ADOPTED]

- **Binds:** FR-4, FR-35…FR-39, FR-41, FR-45…FR-49; motore, nucleo JS, dashboard, SDK TS e Rust, CLI, scenari di contratto.
- **Prevents:** client che parlano dialetti diversi.
- **Rule:** una sola API per nucleo JS del kit, dashboard, SDK e CLI: risorse HTTP con JSON,
  nella forma di C-16, C-17 e C-18. Lo schema OpenAPI si genera dai tipi Rust di
  `crates/protocol` (AD-15); un solo generatore ricava dallo schema i tipi TS del nucleo JS (una
  volta, in `packages/core`) e dell'SDK TS, e lo fissa la prima storia che lo usa. La dashboard
  non ha un bersaglio proprio: usa quei tipi tramite il client dell'API di `packages/core`
  (AD-15). Tempo reale (FR-41) con SSE (C-8, AD-18). Gli eventi degli stream si inviano in
  blocchi. Errori secondo C-7. Una risorsa di validazione a secco dei documenti dei workflow
  valida senza salvare, limitata al tenant della credenziale, con lo stesso validatore e gli
  stessi esiti dell'invio (FR-4); passa dal ruolo «validazione» del tenant come l'invio (AD-6),
  mai dal processo del motore, e ha un limite di frequenza proprio per tenant e per credenziale,
  distinto da quello dell'invio, con un codice di C-7 e `Retry-After`. Non valida il SQL delle
  pipeline stream, che ha la propria validazione a secco (AD-13): il nucleo JS espone le due. È la
  via con cui il nucleo JS valida senza inviare (FR-39, AD-11). Un documento dell'integratore si
  valida nel suo ruolo e con il suo contesto (AD-5). Nome, forma e valori del limite li fissa la
  spec della storia del nucleo JS che valida. La lettura di un documento, la validazione a secco e
  l'esito dell'invio portano le annotazioni del dominio che servono all'editor (gruppo `switch`,
  nome delle chiamate; AD-11). Il protocollo dei worker è separato, con i tipi in
  `crates/protocol`: gRPC con TLS dal worker al motore, mai dal worker al bus (ADR del bus). Il
  worker verifica sempre il certificato del motore (C-14); la credenziale del worker (C-11)
  viaggia nel saluto e il motore la controlla a ogni sessione: non è legata alla connessione TLS,
  perché il worker non ha un certificato proprio. La revoca di una credenziale (C-11) chiude le sue sessioni aperte, e da lì i loro
  esiti si rifiutano. Il motore manda consegne, conferme durevoli degli esiti e lo `Stop` di un
  tentativo (annullamento o scadenza, AD-2); il worker manda esiti, battiti e righe di log
  (AD-17). La versione di `tonic` la fissa la prima storia del collegamento (S-1 ha misurato
  0.14.9).

### AD-13 — Pipeline stream su DataFusion, un processo ausiliario per tenant [ADOPTED]

- **Binds:** FR-18…FR-25, NFR-1, NFR-5, NFR-6, C-4, C-12, C-18; processo ausiliario delle pipeline stream, ruolo della validazione a secco del SQL, bus, checkpoint.
- **Prevents:** un secondo motore SQL; SQL dei tenant interpretato nel processo della chiave principale; chiavi o eventi di due tenant nello stesso processo; un evento accettato perso o contato due volte dopo un crash; finestre che una rielaborazione dello stesso log, nello stesso ordine, chiude in un punto diverso; due proprietari dello stato di una pipeline; una validazione a secco che fa cadere le pipeline in corsa.
- **Rule:** il SQL delle pipeline stream gira su DataFusion; stato, finestre, watermark e
  checkpoint li costruisce topictoast sopra i suoi accumulatori: DataFusion pianifica la query una
  volta e valuta filtro, proiezione, chiavi e argomenti degli aggregati su ogni lotto, topictoast
  tiene lo stato per (finestra, gruppo) e alla chiusura valuta il valore finale, `HAVING` e la
  proiezione. Nessun altro motore di stream (DBSP escluso; Arroyo è solo un esempio del modello,
  mai un candidato). Le pipeline stream di un tenant girano in un processo ausiliario dedicato a
  quel tenant, attivo solo se il tenant ha pipeline attive (AD-6). Il motore gli passa solo la
  chiave di quel tenant, mai la chiave principale. Gli eventi stream di ogni tenant stanno su topic
  propri del tenant, nominati con il suo identificativo interno (AD-5); il processo legge
  direttamente solo quelli, con una credenziale del bus per tenant che ha il solo permesso di
  lettura su quei topic (mai `read_stream`, che apre gli altri tenant). I permessi di Iggy sono per
  numero di topic: creazione ed eliminazione del tenant o di uno stream li aggiornano (ADR del bus).
  Il processo parla con il motore solo sull'IPC di AD-6 (avvii, righe verso stream di
  destinazione, segnalazioni), mai su una porta del motore (AD-18). Dettaglio e numeri: ADR delle
  pipeline stream (2026-11-28).
  - **Ingresso (FR-18).** Blocchi di al più 1.000 eventi o 1 MiB, con le colonne tipizzate dichiarate
    dallo stream e validate al confine; un blocco oltre il tetto è rifiutato con un codice (C-7) e
    il motore non divide mai un blocco. Il motore mette l'istante di arrivo nel blocco (un evento
    senza tempo dell'evento prende quello, scritto all'ingresso, mai alla lettura), lo scrive in
    Arrow IPC senza compressione, lo cifra con la chiave del tenant (C-12) e lo appende al topic
    dello stream nel gruppo di accettazione del bus (una connessione, 4 gruppi in volo da al più
    1.024 messaggi, ADR del bus). Risponde 200 solo dopo la scrittura durevole del gruppo.
  - **Identità e deduplicazione (M-35).** L'identità di un evento è la posizione del suo blocco
    (AD-18) più l'indice nel blocco. Ogni blocco porta la sua `Idempotency-Key` (C-18), con ambito
    lo stream del tenant. Un solo proprietario della deduplicazione dei blocchi, il processo: il
    motore non tiene una tabella delle chiavi dei blocchi, risponde 200 anche a un blocco ripetuto,
    che finisce di nuovo nel log; il processo lo scarta. L'insieme delle chiavi viste sta nel
    checkpoint e tiene solo le chiavi entro la conservazione dello stream. Nessun identificativo per
    evento: la deduplicazione per evento si scrive in SQL (`DISTINCT`, FR-20).
  - **Dialetto chiuso (M-33, T-56).** Una sola `SELECT` su uno stream del tenant, o `UNION ALL` di
    `SELECT` con le stesse colonne; `WHERE`, `GROUP BY`, `HAVING`, `DISTINCT`, `CASE`, `CAST` verso i
    tipi dichiarabili; finestre `tumble` e `hop` nel `GROUP BY`; un elenco chiuso di funzioni e
    aggregati. Rifiutati DDL, DML e ogni istruzione, join, sottoquery, CTE, `ORDER BY`, `LIMIT`,
    `OVER`, funzioni di tabella, funzioni fuori elenco e dell'utente; testo ≤ 16 KiB, letterale
    ≤ 1 KiB, profondità ≤ 64. Ritardo tollerato e intervallo dei checkpoint sono campi della
    pipeline, fuori dal SQL. Lo stream di un altro tenant dà lo stesso errore di uno inesistente; un
    errore di sintassi ha riga e colonna (C-7). Tipi dichiarabili delle colonne: testo, intero a 64
    bit, decimale esatto (mai `f64`), booleano, istante in UTC. L'elenco chiuso (clausole, funzioni,
    aggregati, tipi) e il controllo sull'albero sono una sola implementazione pura, in
    `crates/stream-sql` (Marco, 2026-11-29), mai nel dominio né nel collegamento napi-rs, usata
    dal ruolo della validazione a secco alla pubblicazione e dal processo delle pipeline al
    caricamento.
  - **Quattro barriere, in quest'ordine:** controllo sull'albero sintattico contro il dialetto,
    prima della pianificazione, **obbligatorio**; `SQLOptions` senza DDL, DML né istruzioni;
    contesto senza nulla registrato (solo gli stream del tenant, nessun archivio di oggetti né
    funzione di tabella, versamento su disco spento); memoria (quota di stato per pipeline, pool di
    DataFusion, `RLIMIT_DATA` del processo). Senza il controllo sull'albero le altre tre non fermano
    tutte le query ostili di risorse: la lista ostile dello spike è un test di regressione del
    controllo, e ogni funzione o clausola nuova del dialetto passa da lì.
  - **Tempo (FR-21, M-34).** Watermark = il tempo dell'evento più alto visto. Una finestra si chiude
    quando il watermark supera la sua fine più il ritardo tollerato (predefinito 10 s). Un evento la
    cui finestra è chiusa, o oltre 60 s nel futuro rispetto al suo arrivo, si scarta e si conta; i
    futuri non spostano il watermark. Su uno stream letto da almeno una pipeline attiva che in un
    secondo non ha ricevuto blocchi il motore scrive un segnale durevole con l'istante di arrivo; su
    uno stream senza pipeline attive non scrive nulla. Quando un segnale con arrivo `S`
    arriva almeno 30 s dopo l'arrivo `A` dell'ultimo blocco, il watermark diventa il massimo tra il
    watermark attuale e il watermark all'ultimo blocco più `S − A`: il tempo entra nel log, così una
    rielaborazione dallo stesso log, nello stesso ordine, chiude le stesse finestre. Il tempo vale
    con il tempo dell'evento vicino all'arrivo; l'ultima finestra si chiude circa ritardo + quiete
    dopo la sua fine (misurato al più 39,9 s con i predefiniti), senza garanzia.
  - **Checkpoint (FR-22, AD-17).** Uno per pipeline e versione (lo spike ne scriveva uno per
    processo), ogni 10 s, tra due lotti: posizione letta, watermark, chiavi dei blocchi viste
    (quelle entro la conservazione breve di FR-18, nell'ordine dei minuti), stato delle finestre
    aperte, righe in attesa di consegna; mai lo stato di
    sospensione delle pipeline. Cifrato con la chiave del tenant e scritto tramite la porta
    dell'archivio dei payload, nello spazio con nome; con l'adattatore su disco: file temporaneo,
    `fdatasync`, rinomina e `fsync` della cartella. Al riavvio il processo carica l'ultimo e rilegge
    dal bus dalla posizione salvata.
  - **Destinazioni (FR-24, C-4).** Ogni riga di una finestra chiusa diventa un avvio con la chiave
    C-4 (pipeline, versione, fine della finestra, chiave del gruppo); le righe rifatte dopo un
    riavvio hanno la stessa chiave e il motore le assorbe. Il processo consegna le righe sull'IPC a
    gruppi di al più 1.000; il motore decide ogni riga sul percorso di avvio normale (idempotenza
    C-4, quote di FR-30, concorrenza di FR-13), scrive gli avvii accettati nel suo gruppo di
    accettazione e risponde riga per riga (accettata, già vista, rifiutata con il motivo). Le righe
    rifiutate per quota restano nel processo e si riprovano; una riga rifiutata per un altro motivo
    è il suo esito (FR-24: un rifiuto registrato con il motivo) e non si riprova; un gruppo non è
    mai tutto o niente. Verso una destinazione stream la chiave C-4 della riga fa da
    `Idempotency-Key` del blocco, così la deduplicazione dei blocchi del processo che legge quello
    stream assorbe le righe rifatte dopo un riavvio (più righe per blocco: Open Questions).
  - **Ciclo di vita e isolamento (FR-23, FR-25).** Lo stato di una pipeline (attiva, sospesa con il
    codice, versione) è stato del motore, scritto solo da lui come evento di stato (AD-2): il
    processo non si sospende da solo, segnala sull'IPC la pipeline e il codice e il motore la
    sospende; all'avvio il motore gli passa le pipeline attive con la loro versione. Ripresa esatta
    dopo una sospensione; oltre la conservazione la ripresa fallisce con un codice e la posizione
    resta, senza perdite silenziose; una nuova versione della query parte con lo stato vuoto. Quota
    di stato per pipeline (predefinita 64 MiB) e budget di CPU per micro-lotto (proposta 30 ms, da
    riprovare: Open Questions): la pipeline che li supera si sospende con un codice del catalogo
    (C-7), le altre del processo continuano.
  - **Confinamento del ruolo.** L'ordine di AD-6, con `RLIMIT_NOFILE` 512, DataFusion e client del
    bus avviati e scaldati prima dei filtri, Landlock con la sola porta del bus (e la sola cartella
    dei checkpoint del tenant quando li scrive su disco), e una lista seccomp riscoperta su
    DataFusion e sul client del bus a ogni loro aggiornamento.
  - **Validazione a secco.** La fa un ruolo ausiliario proprio, uno per tenant, a richiesta, con
    DataFusion, mai il processo delle pipeline: una validazione non fa cadere le pipeline in corsa.
    Riceve dal motore sull'IPC solo le colonne degli stream del suo tenant; nessun accesso al bus,
    Landlock senza cartelle né porte, `RLIMIT_DATA` sul processo (nello spike 1 GiB, sul processo delle pipeline che faceva anche la validazione); oltre
    il limite il processo cade e il motore risponde con un codice.

### AD-14 — Confine degli scenari BDD su due livelli [ADOPTED]

- **Binds:** costituzione II; `features/`, ogni storia.
- **Prevents:** scenari scritti a confini diversi da storia a storia.
- **Rule:** entrambi i livelli con cucumber-rs. (1) Scenari di contratto: API pubblica del motore
  più un worker di prova in Rust sul protocollo dei worker. (2) Scenari dell'SDK Rust, che guidano
  il sistema come un integratore Rust. Entrambi i livelli girano con bus e database reali via
  testcontainers e servizi esterni simulati, e avviano come processo il binario del motore già
  costruito, mai il motore dentro il test; il percorso del binario per gli ausiliari è
  configurabile (AD-16). Kit e dashboard restano a Playwright BDD.

### AD-15 — Layout del repository [ADOPTED]

- **Binds:** tutte le unità; `crates/`, `packages/`, `dashboard/`, `spikes/`.
- **Prevents:** codice con regole diverse nello stesso posto; spike che entrano nel gate; due design system; tipi dell'API ridichiarati a mano nell'SDK Rust.
- **Rule:** `crates/` = workspace Cargo (modello OWS, dominio, tipi dell'API, motore, adattatori,
  SDK Rust, CLI, collegamento napi-rs, benchmark). `crates/ows` è un crate a parte con il nostro
  modello del sottoinsieme OWS 1.1 più il task `dag`: puro, senza dipendenze dal resto del
  workspace, scritto da noi; l'SDK Rust ufficiale di OWS è solo un riferimento, mai una dipendenza
  né un fork. `crates/protocol` ha i tipi dell'API pubblica e del protocollo dei worker: puro,
  senza I/O né dipendenze dal resto del workspace; lo usano il motore e l'SDK Rust, ed è la
  sorgente dello schema OpenAPI (AD-12). `crates/stream-sql` ha il dialetto chiuso del SQL delle
  pipeline stream e il controllo sull'albero (AD-13): puro, senza dipendenze dal resto del
  workspace. `packages/` = workspace npm: `ui` (design system: token e componenti
  condivisi), `core` (nucleo JS e client dell'API), `react` (componenti del kit), `sdk` (SDK TS),
  `validator` (output nativo di napi-rs per Node, usato dall'SDK TS; nessun bersaglio per il
  browser nella v1, AD-11). `packages/ui` lo usano sia `packages/react` sia `dashboard/`. La
  dashboard dipende da `packages/ui` e dal client dell'API di `packages/core`, che valida tramite
  il motore. `dashboard/` invariata. `spikes/<nome>/` fuori dai workspace e
  dal gate. Le regole di `dashboard-react` non valgono per il kit, che vive in pagine altrui: la
  skill del kit si scrive prima della prima storia del kit.

### AD-16 — Direzione delle dipendenze [ADOPTED]

- **Binds:** tutti i crate e i pacchetti.
- **Prevents:** dominio che importa I/O; client che importano il motore; un secondo validatore; una seconda composition root.
- **Rule:** le frecce piene sono le dipendenze di build ammesse oggi; le tratteggiate sono
  protocolli tra processi. `crates/ows`, `crates/protocol` e `crates/stream-sql` non dipendono da
  nessun crate del workspace; `crates/domain` dipende solo da `crates/ows`; nessuno dei quattro
  dipende da I/O, runtime async, client HTTP o driver di database (test `purity.rs`). Da
  `crates/stream-sql` dipende solo `crates/engine`: dominio, `crates/napi` e client mai (il SQL non
  entra nel collegamento napi-rs, AD-11). Solo `crates/engine` sceglie
  e collega gli adattatori. I processi ausiliari sono modalità (sottocomandi) dello stesso binario
  costruito da `crates/engine`: nessuna seconda composition root. Il client HTTP vive in un solo
  modulo per artefatto (costituzione IV): per il motore in `crates/adapters`, da cui passano
  `call http` e RustFS; per l'SDK Rust in `crates/sdk`, che CLI e benchmark usano. Nessun
  client (Rust o JS) dipende da `crates/engine` o `crates/adapters`: usa solo l'API del motore e il
  protocollo dei worker, che va al motore (AD-12). I processi ausiliari non ricevono
  mai la chiave principale; quello delle pipeline stream riceve solo la chiave del suo tenant
  (AD-6, AD-13). La validazione in Node passa solo da `packages/validator`; nel browser solo dal
  motore (AD-11). La dashboard
  usa solo `packages/ui` e il client dell'API di `packages/core` (AD-15).

```mermaid
flowchart TB
  ows["crates/ows (puro)"]
  domain["crates/domain (puro)"]
  protocol["crates/protocol (puro): tipi dell'API e del protocollo dei worker, sorgente dell'OpenAPI"]
  streamsql["crates/stream-sql (puro): dialetto SQL delle pipeline stream"]
  adapters["crates/adapters"]
  engine["crates/engine: unica composition root, un solo binario"]
  helpers["processi ausiliari: sottocomandi del binario del motore"]
  sdk["crates/sdk"]
  cli["crates/cli"]
  napi["crates/napi"]
  bench["crates/bench"]
  pvalidator["packages/validator"]
  pcore["packages/core"]
  pui["packages/ui"]
  preact["packages/react"]
  psdk["packages/sdk"]
  dash["dashboard"]
  wlink["collegamento dei worker: gRPC con TLS verso il motore (AD-12)"]

  domain --> ows
  adapters --> domain
  engine --> adapters
  engine --> domain
  engine --> protocol
  engine --> streamsql
  sdk --> domain
  sdk --> protocol
  cli --> sdk
  napi --> domain
  bench --> sdk
  pvalidator -->|"build napi-rs"| napi
  psdk -->|"segnaposto dei log"| pvalidator
  preact --> pcore
  preact --> pui
  dash --> pui
  dash -->|"solo il client dell'API"| pcore

  pcore -.->|"HTTP JSON e SSE"| engine
  dash -.->|"HTTP JSON e SSE"| engine
  sdk -.->|"HTTP JSON"| engine
  psdk -.->|"HTTP JSON"| engine
  sdk -.->|"protocollo dei worker"| wlink
  psdk -.->|"protocollo dei worker"| wlink
  engine -.->|"avvio e IPC, stesso binario"| helpers
```

### AD-17 — Archivio dei payload su disco o RustFS, storico per l'analisi in Parquet [ADOPTED]

- **Binds:** FR-11, FR-22, FR-27, FR-31, FR-50, FR-59, PRD §11 n.4; proiettore, motore (uscite a monte), processo delle pipeline stream, adattatori.
- **Prevents:** archivi diversi per payload, checkpoint e storico; un secondo motore SQL per l'analisi; un terzo servizio obbligatorio.
- **Rule:** payload dei task (AD-3), checkpoint delle pipeline stream ed esportazioni dello storico
  passano da una sola porta, l'archivio dei payload. La porta ha fin dalla prima storia due spazi
  sotto l'identificativo interno del tenant (AD-5): uno immutabile indirizzato dall'impronta, dove
  il proiettore scrive ogni payload quando lo applica (AD-3), e uno con nome sovrascrivibile
  (checkpoint, esportazioni, log dei task). Log dei task (FR-59):
  - Le righe viaggiano come i risultati del tentativo: stesso collegamento, stessa cifratura per
    tenant (C-13), stesso controllo di sessione (C-2). Una riga di un tentativo concluso o non più
    corrente è rifiutata.
  - Un solo scrittore per tentativo: il motore (ADR del bus). Dà a ogni riga un numero progressivo
    nel tentativo, applica il tetto di FR-59 e salva le righe a pezzi nello spazio con nome, con
    nome fisso tenant/esecuzione/tentativo/numero del pezzo. Il pezzo si crea solo se assente: su
    disco con un file temporaneo creato in esclusiva, `fdatasync` e un collegamento fisso sul nome;
    su RustFS con `If-None-Match: *`. Riscriverlo con lo stesso contenuto, come nella
    riapplicazione del proiettore (AD-2), non cambia nulla, e un pezzo non si sovrascrive mai. Il
    riferimento al pezzo va sul topic dei log del tenant, non nel database. Un pezzo finale chiude
    il log del tentativo.
  - La lettura ordina per numero, mai per l'ordine dell'archivio. Il tempo reale (AD-18) manda una
    riga quando il suo pezzo è scritto, con il suo numero; il client riprende chiedendo all'API le
    righe dopo l'ultimo numero visto, senza buchi né doppioni. Un pezzo resta aperto al più 500 ms
    (in S-1 una riga è leggibile entro 557 ms al p99).
  - I pezzi seguono conservazione ed eliminazione dell'esecuzione e del tenant (FR-31, C-13) e
    contano nello spazio del tenant (FR-30).
  - Il segnaposto dei segreti è una sola funzione pura del dominio, usata da SDK Rust, host della
    sandbox e motore; l'SDK TypeScript la prende da `packages/validator` (AD-11). L'origine la
    applica prima di inviare la riga; il motore la riapplica dove la riga passa da lui, anche ai
    messaggi d'errore dei tentativi. Non riconosce valori codificati o spezzati. Forma del
    segnaposto e cosa registra il motore quando trova un segreto sfuggito: spec della consegna dei
    segreti e dei log.

  Adattatore predefinito: file su disco locale. Adattatore
  facoltativo: RustFS (S3). I servizi obbligatori restano due (FR-50). Quando il PRD definisce la funzione di analisi dello storico, e non
  prima, lo storico chiuso si esporta in Parquet nell'archivio, cifrato per tenant con la busta di
  C-12 e C-13 (AD-7), e si interroga con DataFusion (AD-13); nessuna esportazione in chiaro, nemmeno provvisoria. I Parquet seguono la conservazione e le cancellazioni di FR-31 e FR-27. DuckDB non
  entra finché non serve qualcosa che DataFusion non copre. La funzione di analisi dello storico
  entra quando il PRD la definisce.

### AD-18 — Tempo reale e letture dopo una scrittura [ADOPTED]

- **Binds:** FR-5, FR-6, FR-26, FR-41, NFR-8; motore, API, nucleo JS, dashboard, SDK.
- **Prevents:** eventi letti da una proiezione in ritardo; «Esecuzione non trovata» subito dopo «Esegui»; filtri di tenant e ruolo diversi tra risorse ed eventi; controlli fatti su uno stato vecchio.
- **Rule:** il motore emette gli eventi SSE subito dopo la scrittura durevole sul bus, mai leggendo
  la proiezione. La posizione del bus è la generazione del bus (cambia a ogni aggiornamento del
  bus), il topic, la partizione e l'offset; con un topic e una partizione per tenant (AD-2)
  l'offset dice al più il volume del tenant stesso. Per i client è un token opaco, che solo il
  dominio confronta, e solo dentro la stessa generazione: un `Last-Event-ID` di un'altra
  generazione vale come fuori dalla conservazione, e il token di una scrittura di una generazione
  più vecchia vale come già raggiunto (l'aggiornamento parte con la proiezione allineata, AD-2).
  L'id dell'evento SSE è quel token. Una risposta con un'istantanea porta il token della sua
  posizione (campo `position`, C-16), e lo stream SSE riprende da lì (`Last-Event-ID`); un
  `Last-Event-ID` fuori dalla conservazione riceve un errore C-7 che chiede di ricaricare
  l'istantanea. Un client può passare
  il token restituito dalla sua scrittura: l'API aspetta fino a 1 s che la proiezione lo
  raggiunga, quindi nessun 404 subito dopo «Esegui»; scaduta l'attesa, la risposta è 503 con un
  codice C-7 e `Retry-After`, mai 404. L'1 s di FR-41 si misura da un capo all'altro, dalla
  scrittura durevole all'evento consegnato. Gli eventi si filtrano per tenant e ruolo della
  credenziale in un solo punto, con la regola di AD-5 estesa agli eventi, compreso il nascondere
  campi per ruolo (per esempio gli identificativi dei worker); risposte ed eventi usano lo stesso
  tipo di vista per ruolo. I controlli di idempotenza (FR-6), di C-3, di C-4 e di `If-Match`
  (C-5) li fa il motore su tutto lo stato accettato: la proiezione fino alla posizione applicata
  più il bus riletto da lì, mai la sola rilettura. Le righe e gli avvii scritti dal processo
  delle pipeline stream passano dall'IPC del motore con un id deterministico (C-4).

### AD-19 — Kit nelle pagine dell'ospite [ADOPTED]

- **Binds:** FR-26, FR-27, FR-39, FR-41, FR-44, NFR-8; nucleo JS, motore (CORS, TLS, SSE), configurazione dell'installazione, pagina ospite.
- **Prevents:** token nell'URL o in un cookie; stream aperti oltre la scadenza della credenziale; un kit che la pagina ospite non può raggiungere o caricare.
- **Rule:** il kit raggiunge il motore direttamente, con CORS limitato alle origini che
  l'integratore configura, oppure tramite un proxy dell'ospite. La lista CORS rifiuta `*`, `null`
  e le corrispondenze per suffisso; le risorse dell'operatore non accettano le origini del kit e
  non mandano mai `Access-Control-Allow-Credentials`. Il JS del kit arriva dal pacchetto
  installato dall'ospite, servito dalla sua origine, mai scaricato dal motore.
  Un'installazione di produzione
  fissa in modo esplicito indirizzo d'ascolto e TLS (C-14); il predefinito resta solo localhost
  (AD-1). Nel nucleo JS l'SSE passa da `fetch` con l'header `Authorization`, mai con un token
  nell'URL o in un cookie. Il motore chiude uno stream quando la sua credenziale scade. La CSP
  della pagina ospite deve permettere `connect-src` verso il motore; per la validazione il kit non
  chiede altro, niente `'wasm-unsafe-eval'` né `'unsafe-eval'`, perché nel browser non gira nessun
  validatore (AD-11). Le direttive che servono alle librerie del kit (per esempio l'editor di
  codice, T-58: worker o `blob:`) le fissa la storia che adotta la libreria, con un flusso
  Playwright sotto quella CSP; la documentazione per l'integratore le elenca tutte.

### AD-20 — Funzioni e nodi dal catalogo predefinito di OWS [ADOPTED]

- **Binds:** FR-1, FR-15, FR-18, FR-29, FR-40, FR-55, PRD §11 n.7; validatore del dominio, motore (risoluzione), editor, nucleo JS, SDK TypeScript e Rust, host della sandbox.
- **Prevents:** forme di chiamata diverse tra editor, SDK e motore; un nodo del tenant che prende il posto di una funzione o di ciò che esegue un workflow dell'integratore; documenti che caricano risorse esterne durante la validazione.
- **Rule:**
  - Una funzione di un worker si chiama `call: <nome>:latest@default`; un nodo personalizzato
    `call: node.<nome>:latest@default`. È il catalogo predefinito di OWS 1.1, implicito: il
    documento non lo dichiara. `with` porta solo l'input della chiamata.
  - Nomi di funzioni e nodi: ASCII, `[a-z][a-z0-9_]*`, al massimo 64 caratteri; non possono
    essere un nome riservato di OWS (`http`, `grpc`, `openapi`, `asyncapi`, `a2a`, `mcp`) né
    `node`. Una sola funzione del dominio legge la chiamata; l'editor ne riceve l'esito come
    annotazione del motore nella lettura del documento (AD-11, AD-12), con gli stessi casi di
    prova.
  - Nella v1 la versione è sempre `latest`, una convenzione di topictoast: OWS la definisce solo
    per `run.workflow`. Un'altra versione è rifiutata con un errore C-7. Ogni esecuzione risolve
    all'avvio ogni chiamata in un riferimento fisso, l'impronta del manifest per una funzione o
    l'impronta del nodo (C-5) per un nodo, e lo conserva con l'esecuzione: tentativi e ripresa
    usano quello (FR-15). Per un nodo `latest` è l'ultima versione accettata dal motore. Quale
    manifest vale con due worker discordi resta a M-08; cosa succede ai workflow salvati e alle
    attività in coda quando un manifest cambia, a M-09.
  - Il validatore rifiuta, senza aprire connessioni (AD-11), `use.catalogs`
    (compreso `default`), `use.functions` (fuori dal sottoinsieme di FR-1), una chiamata verso un
    URL e ogni `schema.resource` (FR-55). OWS li ammette: è una deviazione voluta, coerente con
    FR-1 (topictoast non è un runtime OWS conforme).
  - I nomi di un documento si risolvono nel contesto del proprietario di quel documento, e il
    validatore li controlla sul contesto di validazione (AD-11); i segreti invece sono quelli di
    chi avvia l'esecuzione (FR-29). Un documento dell'integratore vede le funzioni dei worker e
    mai i nodi dei tenant: `node.` vi è sempre un errore. Un documento di un tenant vede le
    funzioni a lui disponibili e i propri nodi. Un sotto-workflow risolve i propri nomi nel
    contesto del suo proprietario. Un nome che non esiste e un nome non disponibile danno lo
    stesso errore C-7, e la ricerca dei nomi entra nel test a due tenant di AD-5.
  - Una chiamata a funzione o nodo non nomina segreti: i segreti di un task sono quelli delle
    connessioni del suo manifest (FR-55), risolte all'avvio (FR-29). La forma della connessione e
    dei segreti di un task senza manifest (`call http`, che FR-29 vuole dichiarata nel documento)
    ha un solo proprietario, il validatore del dominio, e la fissa la spec della storia delle
    connessioni (M-37). Vincoli: niente `$secrets` (AD-8), valori solo al confine della chiamata,
    e una chiave API in un header deve essere esprimibile (le politiche di autenticazione di OWS
    coprono solo basic, bearer, digest, oauth2 e oidc).
  - Un workflow scrive su uno stream tramite una funzione o un nodo che usa l'SDK o l'host della
    sandbox (FR-18), con il tenant ricavato dal tentativo (C-2) e sulla stessa strada dei
    risultati del tentativo (AD-17); mai direttamente dal documento (`emit` è fuori dal
    sottoinsieme di FR-1).

### S-1 — Bus

- **Chiuso il 2026-11-26:** [ADR del bus](../../decisions/2026-11-26-bus.md), accettata da Marco,
  con le misure in `spikes/bus/`. Bus Apache Iggy (AD-1); worker dal motore su gRPC con TLS (AD-12);
  consegna dopo il gruppo durevole che la causa, timer durevoli, annullamento, database lento e
  corsia unica di scrittura con SQLite (AD-2); uscite a monte (AD-3); log dei task (AD-17);
  posizione del bus (AD-18). I worker diretti sui topic del bus escono a tavolino; iroh esce sui
  numeri e resta una direzione futura sotto gRPC per i worker dietro NAT.
- **Criteri mancati, registrati nell'ADR:** accettazione p99 oltre 25 ms (34 ms con la consegna
  scelta, 29-38 ms anche senza timer in una serie); avvio p99 oltre 25 ms con un tenant vicino a
  500 att./s che scrive righe (FR-59) e in una serie anche da solo; RAM a riposo con il bus oltre gli 80 MB (il PRD,
  dal 2026-11-26, conta in NFR-1 solo i processi di topictoast: 40,3 MB misurati). Quello che resta aperto è nelle Open Questions.

### S-2 — Sandbox

- **Chiuso il 2026-11-26:** [ADR della sandbox](../../decisions/2026-11-26-sandbox.md), accettata da
  Marco, con le misure in `spikes/sandbox/`. Modulo wasm core; sandbox leggera su wasmtime; sandbox
  forte su Firecracker con l'immagine del guest di topictoast; un ausiliario confinato per tenant
  e per ruolo, con arresto per inattività (AD-6). arm64 a tavolino, non misurato.
- **Criteri mancati, registrati nell'ADR:** con l'1 % di riavvii a freddo il p99 di avvio peggiora
  di 3,1 ms contro i 2 ammessi; un tenant attivo costa circa 39 MB, quindi con più tenant attivi
  la memoria supera NFR-1 (regge a riposo, con gli ausiliari fermi); di NFR-12 è misurata solo la
  quota della sandbox, non il percorso del motore. Quello che resta aperto è nelle Open Questions.

### S-3 — Pipeline stream

- **Chiuso il 2026-11-28:** [ADR delle pipeline stream](../../decisions/2026-11-28-stream-pipelines.md),
  accettata da Marco, con le misure in `spikes/stream/`. DataFusion 55.2.0 con stato, finestre,
  watermark e checkpoint di topictoast; ingresso a blocchi nel gruppo di accettazione del bus;
  dialetto chiuso sull'albero e quattro barriere; segnali durevoli per gli stream fermi; avvii a
  gruppi con la chiave C-4; validazione a secco in un ruolo proprio (AD-13, AD-6). Sul caso di UJ-3
  (assunzione finché non arriva un caso reale): 105.000 eventi/s per 10 minuti in 3 corse su 3,
  risultati esatti contro un oracolo anche con kill del processo e del motore, isolamento tra
  tenant.
- **Criteri mancati, registrati nell'ADR:** senza il controllo sull'albero le altre barriere non
  fermano tre query ostili di risorse (costante enorme, tabella unita con sé stessa, `repeat`
  enorme che fa cadere il processo del tenant); il budget di CPU per micro-lotto non è mai
  scattato nelle corse misurate. Quello che resta aperto è nelle Open Questions.
- **Dove la spine va oltre l'ADR** (Marco, 2026-11-28, dopo la revisione; regole non misurate nello spike, da
  provare nelle storie): avvii decisi riga per riga sul percorso normale con esito per riga; processo
  verso il motore solo sull'IPC; sospensione decisa dal motore; decimale esatto; 200 anche a un
  blocco ripetuto; blocco oltre il tetto rifiutato e mai diviso; deduplicazione dei blocchi solo
  nel processo.
- **Scorciatoie dello spike da non portare nel prodotto:** HTTP senza TLS tra motore e processo (nel
  prodotto c'è l'IPC), decimali come `f64`, corpo degli avvii in JSON in chiaro, coda di consegna
  senza limite, insieme delle chiavi viste senza potatura, budget di CPU contato su tutto il
  processo, versioni delle pipeline nella memoria del motore, sospensione decisa dal processo.

### S-4 — Kit nel browser

- **Chiuso il 2026-11-29**, in due passi:
  - [ADR del validatore nel browser](../../decisions/2026-11-29-kit-browser.md), accettata da Marco e
    poi sostituita, con le misure in `spikes/kit/`. Un prototipo del validatore (formato, `dag`,
    schemi, jq con jaq, cron con croner; niente SQL) compilato con napi-rs per `wasm32-wasip1` senza
    thread: su Chromium 158, Chrome 158, Firefox 160 e WebKitGTK 2.54.3 carica senza COOP/COEP,
    regge una CSP con `'wasm-unsafe-eval'` e dà esiti identici al nativo su 39 documenti, in 3 corse
    su 3; peso 667.744 byte gzip, avvio a freddo con mediane di 27-50 ms, 64,5 MB di memoria lineare
    con lo stack di napi-build. Misure sulla macchina di sviluppo, senza finestre, su `127.0.0.1`;
    Safari macOS, Safari iOS e Chrome Android non misurati (nessun dispositivo).
  - [ADR della validazione tramite il motore](../../decisions/2026-11-29-kit-validation-api.md):
    Marco ha scelto di non mettere il validatore nel browser nella v1. Il kit valida tramite il
    motore (AD-11, AD-12, AD-19); il wasm è tra le cose rinviate, con queste misure pronte.
- **Rilievi che restano anche senza wasm:** fuori dalle regole, il controllo di profondità jq del
  prototipo contava solo parentesi e interpolazioni, e a 10.000 livelli senza parentesi il nativo
  manda in crash Node (da qui il limite completo di AD-11, che vale per il motore e per il nativo).
  Licenze: `argparse` 3.0.4 (PSF-2.0) arriva solo come dipendenza di sviluppo di `@napi-rs/cli`,
  quindi è ammessa. Quello che resta aperto è nelle Open Questions.
- **Dove la spine va oltre le ADR** (Marco, 2026-11-29, dopo la revisione dell'Update; regole non
  misurate nello spike, da provare nelle storie): una sola costante per i limiti di profondità, con
  il tetto dei corpi dell'API mai più basso e un test sul nativo con lo stack ridotto; risorsa a
  secco dei documenti nel ruolo «validazione» del tenant, con un limite di frequenza proprio; nome
  dei pacchetti npm con «topictoast» ammesso e mappe dei sorgenti fuori dal controllo di FR-44. Le
  altre cinque regole approvate dopo la revisione valevano solo per il wasm e sono decadute con la
  scelta di Marco (memlog, voce 217).
- **Dove la spine va oltre le ADR, dopo la seconda revisione** (Marco, 2026-11-29; regole non
  misurate, da provare nelle storie): tipi delle annotazioni in `crates/protocol`, campi aggiuntivi
  che il kit ignora se non li conosce, restituiti con la lettura, la validazione a secco e l'invio;
  nella bozza vale il modello del grafo dell'editor, con un test di andata e ritorno contro il
  motore; il nativo per Node valida solo con il contesto servito alla credenziale del chiamante,
  con un test di parità contro il motore; una sola proiezione delle funzioni disponibili per
  palette e validazione; un documento dell'integratore si valida nel suo ruolo; il tetto di
  profondità dei corpi ripetuto in AD-6 con il test sulle due costanti; le direttive CSP delle
  librerie del kit fissate dalla storia che le adotta, con un flusso Playwright.
- **Scorciatoie dello spike da non portare nel prodotto:** la riga aggiunta al caricatore generato
  per leggere la memoria (`__kitMemory`); jaq e croner, candidati e non scelte; le definizioni
  standard di jaq rilette per ogni espressione; il controllo di profondità jq sulle sole parentesi
  e interpolazioni.

## Consistency Conventions

Approvate in blocco il 2026-11-21, estensioni comprese; C-16, C-17 e C-18 vengono dal secondo
blocco di `review-decisions.md` (E-6); C-19 è del 2026-11-23. Testo completo in `conventions.md`.

| Concern | Convention |
| --- | --- |
| Nomi | Costituzione VIII e `docs/glossary.md`. |
| Identificativi e tempi | C-1: UUIDv7 per esecuzioni, task, attività, eventi delle esecuzioni, risorse dell'API (C-16) e identificativo interno dei tenant (AD-5) (l'id SSE è il token della posizione del bus, AD-18; l'id degli eventi degli stream lo fissa S-3, M-35); tempi UTC, RFC 3339 nell'API; durate ISO 8601. |
| Tentativi | C-2: ogni consegna porta `attemptId` (attività + numero del tentativo); il risultato di un tentativo non più corrente è rifiutato e registrato; risultato, battito e scritture di un tentativo si accettano solo dalla sessione del worker che lo ha ricevuto; per ogni `attemptId` vale il primo esito registrato. |
| Scadenze | C-3: chiave = pianificazione + versione + istante previsto UTC, controllata dal motore e da un vincolo di unicità nella proiezione; scadenze rifiutate registrate con il motivo. |
| Riga → avvio | C-4: chiave = pipeline + versione + fine della finestra + chiave del gruppo (senza finestra: posizione nello stream); è la chiave di idempotenza dell'avvio (FR-6). |
| Versioni | C-5: pubblicazione con `If-Match` (ETag della versione di base), rifiutata se superata; versione di un nodo compilato = impronta SHA-256 del contenuto. |
| Protocollo dei worker | C-6: versione dichiarata alla registrazione; in 0.y.z stessa minor, dopo la 1.0 stessa major; incompatibile = rifiuto con codice. |
| Errori | C-7: `application/problem+json` (RFC 9457) con `errors[]`; ogni errore ha `code` stabile in inglese a punti, `params`, `path` (JSON Pointer), `line` e `column` facoltativi e, se riguarda un task, il percorso dei nomi dei task; un solo catalogo di codici nel dominio (errori, motivi di attesa e di salto), esportato in TS tramite OpenAPI; stesso formato nel motore e nel kit. |
| Tempo reale | C-8: SSE secondo AD-18 e AD-19; un client che si ricollega riprende da `Last-Event-ID`, cioè dal token opaco della posizione del bus (generazione, topic, partizione, offset). |
| Metriche e log | C-9: OpenMetrics su `/metrics`, che fuori da localhost segue C-14; log JSON su stdout, una riga per evento; mai segreti, token, chiavi, cookie, nomi visualizzati né input e output delle attività (FR-52); lo stderr degli ausiliari non entra nei log così com'è: il motore registra solo il codice C-7 e gli identificativi. |
| Schemi | C-10: oggetti chiusi salvo `additionalProperties: true`; `integer` distinto da `number`; `null` diverso da assente, ammesso solo se il tipo lo include; predefiniti applicati dopo la validazione. |
| Credenziali dei worker | C-11: una per worker, revocabile una per una, distinta da quelle di tenant e integratore; le crea solo l'integratore (token `sdk` con il suo `role`), anche la prima, mostrata una volta dalla CLI, con la sola impronta nel motore; ambito di funzioni e tenant obbligatorio, senza «tutti», legato agli identificativi interni; al primo avvio non ne nasce nessuna. |
| Cassaforte | C-12: busta (principale → chiave per tenant → AES-256-GCM); ogni oggetto cifrato porta una busta versionata con l'id della chiave e si cifra in AES-256-GCM con una chiave derivata con HKDF dalla chiave del tenant per oggetto o segmento; la chiave del tenant ruota tramite l'id; un solo formato, nel dominio, per motore, proiettore, processo delle pipeline stream e archivio dei payload, con il costo misurato in S-1; segreti risolti alla consegna, mai nei messaggi del bus; chiave principale da file o variabile d'ambiente, generata solo con il deposito delle chiavi vuoto, con l'impronta conservata e l'avvio rifiutato se non corrisponde (AD-7), fuori dalle directory dati di topictoast e del bus; ruotarla cifra di nuovo le chiavi dei tenant senza conservare la vecchia busta (FR-34). |
| Eliminazione del tenant | C-13: input, output ed eventi cifrati con la chiave del tenant, nel formato di C-12, su bus, file e checkpoint, tranne l'intestazione in chiaro a elenco chiuso degli eventi di stato (AD-2); ordine: arresto (pipeline stream, esecuzioni, pianificazioni, sandbox riservate, stream SSE, richieste) → evento lapide sul bus → chiave cancellata → righe del database e nodi caricati → pulizia asincrona di bus e archivio dei payload; indecifrabile senza lapide = guasto, mai eliminazione; cancellazione senza residui nel database e test del sentinella su ogni supporto, file del database compresi, cartelle del codice nativo e delle microVM comprese (AD-7). |
| TLS e valori predefiniti | C-14: TLS (rustls) fuori da localhost, con i certificati dell'integratore o con un'autorità locale (10 anni, chiave privata 0600 controllata all'avvio) che firma certificati del motore di 90 giorni rinnovati da soli; il certificato dell'autorità lo mostra la pagina d'installazione, e SDK, CLI e worker se ne fidano come radice propria, mai di sistema; l'SDK verifica sempre il certificato, nessuna modalità senza autenticazione; nessuna chiave o credenziale predefinita; le credenziali per le persone (accesso dell'operatore, FR-45; chiave privata dei token `sdk`) nascono nella pagina d'installazione locale, con un ascolto proprio solo su loopback, mai dietro un proxy, che rifiuta `Forwarded` e un `Host` non di loopback, genera solo con una `POST` atomica e `no-store`, le mostra una volta al primo che le chiede e poi si spegne (rischio sulle macchine condivise accettato da Marco e documentato); una riga di log e la pagina d'accesso dicono quando è stata usata; il motore tiene solo impronte e chiavi pubbliche; chiave principale, credenziale del bus e chiave dell'autorità in file 0600; mai su stdout né nei log del motore (FR-45, FR-52); valori degli esempi rifiutati. |
| Credenziale firmata | C-15: JWT firmato con una chiave Ed25519 registrata nel motore: della piattaforma ospite (token `kit` e `sdk`) o generata al primo avvio (solo `sdk`, sostituibile dall'integratore, che ne cancella la voce); ogni chiave è una voce con `iss` unico, `kid` e gli `aud` che può firmare, controllati a ogni token; la CLI crea token `sdk` brevi dalla chiave privata in un file 0600 dell'integratore, mai data ai tenant; lo sviluppatore di un tenant che carica un nodo usa un token `sdk` con `tenant` e `role`, nessun account né chiave per tenant; algoritmi ammessi solo `EdDSA` e `Ed25519`, con chiave Ed25519 (RFC 9864); `iss` di ogni chiave configurato e verificato; `aud` = `kit` o `sdk`, verificato per risorsa (risorse del kit contro risorse dell'SDK); `exp` obbligatorio, con una durata massima imposta dal motore, configurabile, breve per impostazione predefinita; nessuna revoca nella v1; campi `tenant` (nome esterno che il motore traduce nell'identificativo interno di AD-5; `default` riservato al predefinito), `role`, `displayName` facoltativo, `selectedTenant`; il motore conosce solo le chiavi pubbliche. |
| Forma dell'API | C-16: campi JSON in camelCase; percorsi `/v1/…`; ogni risorsa identificata da un UUIDv7 (C-1); posizione del bus come token opaco (C-8, AD-18) nel campo `position` delle risposte e nell'header `Last-Event-ID`. |
| Liste dell'API | C-17: paginazione a cursore con `cursor` e `limit`; filtri come parametri di query. |
| Idempotenza dell'API | C-18: la chiave di idempotenza (FR-6) viaggia nell'header `Idempotency-Key`. |
| Configurazione | C-19: un file TOML facoltativo (`TOPICTOAST_CONFIG`); sono configurazione solo le variabili `TOPICTOAST_<SEZIONE>__<CHIAVE>`, che vincono sul file, e le altre `TOPICTOAST_*` sono dei client; chiavi snake_case in inglese; chiavi sconosciute rifiutate, predefiniti dopo la validazione (C-10) ed entro i massimi (NFR-14); chiavi segrete in un elenco chiuso, nel file solo come `<chiave>_file`; configurazione non valida = il motore non parte (C-7); agli ausiliari solo le chiavi del loro ruolo, mai segreti (AD-6); nessuna ricarica a caldo. |

## Stack

| Name | Version |
| --- | --- |
| Rust (toolchain stabile) | 1.99.1 |
| Open Workflow Specification (DSL e schema) | 1.1.0 |
| datafusion (`default-features = false`, solo `sql`, `datetime_expressions`, `string_expressions`, `unicode_expressions`, `recursive_protection`; i codec lz4 e zstd di arrow-ipc entrano comunque e non si usano; pubblicata il 2026-10-07, la 55.3.0 del 2026-11-17 era sotto la soglia delle due settimane e senza falle su OSV: si rivaluta con la prima storia delle pipeline; rischio seguito, controllo OSV del 2026-11-27: chrono 0.4.45, chrono-tz 0.10.4 e humantime 2.4.0 «non più mantenuti», RUSTSEC-2026-0543, -0555, -0542, senza falle né versione corretta, da rivalutare a ogni aggiornamento di DataFusion che li porta; ADR delle pipeline stream) | 55.2.0 |
| napi | 3.16.1 |
| napi-derive | 3.7.0 |
| napi-build | 2.6.0 |
| @napi-rs/cli | 3.10.12 |
| rustls | 0.23.46 |
| cucumber | 0.23.0 |
| sqlx (driver SQL per SQLite e Postgres, feature `sqlite` con SQLite incluso, mai `sqlite-unbundled`; eccezione di sicurezza, RUSTSEC-2026-0459) | 0.9.1 |
| SQLite (incluso tramite libsqlite3-sys 0.39.1, fissato nel lockfile) | 3.54 |
| testcontainers | 0.28.0 |
| wiremock | 0.6.5 |
| cargo-deny (avvisi e licenze nel pre-push, fissato dalla storia 1.1; eccezioni approvate da Marco il 2026-12-01: RUSTSEC-2026-0542 humantime via cucumber, RUSTSEC-2026-0440 astral-tokio-tar via testcontainers) | 0.21.0 |
| Apache Iggy server (bus, ADR del bus) | server-0.10.0 |
| iggy, crate client (ADR del bus) | 0.12.0 |
| wasmtime, wasmtime-wasi (sandbox leggera e motore di wasm nel guest; correzione di sicurezza RUSTSEC-2026-0566…0573 e 0587) | 50.0.3 |
| javy (compila TypeScript in un modulo wasm core; strumento, non dipendenza del motore; il plugin dinamico usa anche il crate `javy-plugin-api` 7.1.0 e wasi-sdk 24) | 9.1.0 |
| Firecracker (sandbox forte, solo con KVM) | v1.18.0 |
| landlock (confinamento degli ausiliari) | 0.4.7 |
| seccompiler (filtri seccomp degli ausiliari) | 0.5.0 |
| RustFS (adattatore facoltativo, AD-17) | 1.0.4 |
| PostgreSQL 18 (alternativa a SQLite, minima) | 18.7 |
| PostgreSQL 19 (alternativa a SQLite, minima; fissabile dal 2026-11-30) | 19.0 |
| react, react-dom | 19.3.1 |
| @xyflow/react (candidato, T-58) | 12.12.1 |
| react-router | 8.5.1 |
| @tanstack/react-query | 5.107.1 |
| @vanilla-extract/css | 1.21.3 |
| storybook | 10.6.6 |
| vitest | 5.1.0 |
| @testing-library/react | 16.3.3 |
| @playwright/test | 1.65.0 |
| playwright-bdd | 9.2.1 |
| @biomejs/biome | 2.6.6 |

Correzioni di sicurezza: una versione che corregge una vulnerabilità pubblicata (avviso RustSec o
GHSA, oppure CVE di un progetto senza quegli avvisi), anche in una dipendenza transitiva nei
lockfile, si fissa subito, citando l'avviso nel commit; per il resto vale la regola delle due
settimane.
wiremock: solo nei test, manutenzione ferma dal 2025-08. OWS 1.1.0 è del 2026-11-12: compie due
settimane il 2026-11-26, prima dello sprint 1.

Da non usare come dipendenza né come fork: SDK Rust ufficiale di OWS (alpha 1.0.0-alpha6.3, DSL 1.0,
senza validazione, fermo dal 2025-12-12); resta un riferimento per `crates/ows`, con attribuzione
nel NOTICE se se ne copia codice (Apache-2.0). Da non usare: jtd, denormalized,
sled, fred (fermi); elkjs (copyleft, EPL-2.0 OR GPL-3.0-or-later, escluso per scelta); ts-rs (i tipi TS
vengono solo da OpenAPI, AD-12).

Licenze delle dipendenze, Rust e npm, motore e kit: ammesse MIT, Apache-2.0 (anche WITH
LLVM-exception), BSD-2-Clause, BSD-3-Clause, ISC, Zlib, 0BSD, Unicode-3.0, CDLA-Permissive-2.0,
BSL-1.0, CC0-1.0, bzip2-1.0.6, BlueOak-1.0.0, e MPL-2.0 per pacchetti non modificati; CC-BY-4.0 e
PSF-2.0 solo nelle dipendenze di sviluppo, che non finiscono nel motore né nel kit distribuiti.
Escluse EPL, LGPL, GPL, AGPL, SSPL, BUSL e i pacchetti senza licenza. Eccezione (ADR della sandbox): il kernel Linux (GPL-2.0) dell'immagine del guest della sandbox forte, nel ramo che fissa la prima storia della sandbox forte, distribuito come artefatto separato e facoltativo con il suo sorgente, fuori dai lockfile, dal binario del motore e dal kit. Espressioni SPDX: con `OR`
basta una licenza ammessa, con `AND` servono tutte, con `WITH` solo un'eccezione elencata qui.
Perimetro: i lockfile Cargo e npm di `crates/`, `packages/` e `dashboard/`; `spikes/` è fuori.
Un'eccezione vale per un pacchetto e una versione, richiede un ADR e sta nella configurazione dello
strumento. Licenze e avvisi di sicurezza si controllano in automatico nel pre-push; lo strumento lo
fissa la prima storia che aggiunge una dipendenza.

## Structural Seed

### Vista dei contenitori

```mermaid
flowchart LR
  subgraph node1 ["Nodo singolo dell'integratore"]
    engine["Motore: API HTTP e SSE, cassaforte con la chiave principale"]
    projector["Proiettore: scrittore unico dello stato proiettato"]
    helpers["Processi ausiliari senza chiave, uno per tenant e per ruolo, confinati: validazione, validazione a secco del SQL, jq, call http, sandbox leggera"]
    streams["Processo delle pipeline stream, uno per tenant: DataFusion, solo la chiave del suo tenant"]
    bus["Bus Apache Iggy: log, fonte di verità"]
    db[("Database: SQLite incorporato o Postgres")]
    files[("Archivio dei payload: disco, o RustFS facoltativo")]
    microvm["Pool di microVM Firecracker opzionale, con KVM, immagine del guest di topictoast"]
  end
  workers["Worker dell'integratore: SDK TS o Rust"]
  kit["Kit nel browser dell'ospite: nucleo JS e React; valida tramite il motore"]
  dash["Dashboard dell'operatore"]
  sdkcli["SDK e CLI"]

  kit -->|"HTTP JSON e SSE, diretto con CORS o tramite proxy dell'ospite"| engine
  dash -->|"HTTP JSON e SSE"| engine
  sdkcli -->|"HTTP JSON"| engine
  workers -->|"gRPC con TLS (AD-12)"| engine
  engine -->|"scrittura durevole"| bus
  bus --> projector
  projector --> db
  projector --> files
  engine -->|"letture dell'API e scrittura dei segreti"| db
  engine -->|"uscite a monte"| files
  engine -->|"avvio con ambiente vuoto, IPC: dei segreti solo quello della chiamata"| helpers
  engine -->|"avvio e chiave del solo tenant"| streams
  streams -->|"IPC: righe e avvii con id deterministico"| engine
  helpers -->|"ruolo sandbox forte: avvio, vsock"| microvm
  streams -->|"lettura diretta dei soli topic del tenant"| bus
  streams -->|"checkpoint"| files
```

### Dispiegamento e ambienti

```mermaid
flowchart TB
  subgraph prod ["Produzione v1: un host Linux x86_64 o arm64"]
    svc1["topictoast: un binario per motore e processi ausiliari"]
    svc2["bus Apache Iggy"]
    sqlite[("SQLite incorporato")]
    payloads[("archivio dei payload: directory su disco")]
    kvm["pool microVM, solo con KVM"]
  end
  pg[("Postgres dell'integratore, in alternativa, su TLS")]
  rustfs[("RustFS facoltativo, in alternativa al disco")]
  remote["worker remoti, su TLS"]
  hostbrowser["browser: kit nella piattaforma ospite"]
  opbrowser["browser dell'operatore: dashboard"]

  hostbrowser -->|"TLS, CORS o proxy dell'ospite (AD-19)"| svc1
  opbrowser -->|"TLS fuori da localhost"| svc1
  remote -->|"gRPC con TLS (AD-12)"| svc1
  svc1 --> svc2
  svc1 --> sqlite
  svc1 -.->|"in alternativa"| pg
  svc1 --> payloads
  svc1 -.->|"in alternativa"| rustfs
  svc1 --> kvm

  subgraph dev ["Sviluppo locale"]
    compose["un solo docker compose, senza profili né politiche di riavvio"]
  end
  subgraph tests ["Test automatici"]
    tc["testcontainers: bus e database reali"]
    wm["wiremock: servizi esterni simulati"]
  end
```

Involucro operativo:

- **Topologia:** nodo singolo (AD-1). HA del centro e cluster del bus fuori dalla v1 (PRD §8.2).
- **Ambienti:** sviluppo locale con un solo `docker compose`; test automatici con testcontainers e
  wiremock; nessuna CI fino alla produzione (CLAUDE.md); produzione = l'host dell'integratore,
  con indirizzo d'ascolto e TLS fissati in modo esplicito (AD-19).
- **Piattaforme:** Linux x86_64 e arm64 (NFR-10, [ASSUMPTION] del PRD).
- **Aggiornamenti:** migrazione automatica dello stato (FR-51); l'aggiornamento del bus senza
  perdite segue la procedura dell'ADR del bus (drain, bus nuovo e vuoto, riversamento dal database,
  generazione nuova, pausa entro 30 s); ogni cambio della spec OWS è una migrazione (AD-4).
- **Backup e ripristino coerenti di database e bus:** fuori dalla v1, limite documentato (NFR-6).
- **Osservabilità e trasporto:** C-9, C-14.
- **Formato di distribuzione, supervisione del riavvio:** domande aperte (Open Questions).
  Configurazione: C-19.

### Albero dei sorgenti

```text
crates/              # workspace Cargo
  ows/               # modello puro del sottoinsieme OWS 1.1 + dag, forma canonica
  domain/            # dominio puro: validatore, schemi, stati, porte
  protocol/          # tipi puri dell'API e del protocollo dei worker, sorgente dell'OpenAPI
  stream-sql/        # dialetto chiuso puro del SQL delle pipeline stream, controllo sull'albero
  engine/            # composition root: API, proiettore; gli ausiliari sono suoi sottocomandi
  adapters/          # bus, repository, archivio dei payload, cassaforte, collegamento dei worker, client HTTP del motore
  sdk/               # SDK Rust, con il proprio modulo del client HTTP
  cli/               # CLI sull'SDK
  napi/              # collegamento napi-rs del validatore
  bench/             # benchmark di FR-53
packages/            # workspace npm
  ui/                # design system: token e componenti condivisi da kit e dashboard
  core/              # nucleo JS del kit e client dell'API
  react/             # componenti React del kit
  sdk/               # SDK TypeScript
  validator/         # output nativo di napi-rs per Node (SDK TS); niente wasm nella v1
dashboard/           # dashboard dell'operatore
spikes/<nome>/       # spike, fuori dai workspace (exclude nel Cargo.toml di radice) e dal gate
features/<area>/     # scenari BDD in italiano
docs/
  architecture/      # questa spine e la sua cartella di lavoro
  decisions/         # ADR degli spike e delle decisioni portanti
  user/              # documentazione per chi usa topictoast
  glossary.md        # glossario italiano → inglese degli identificatori
```

## Capability → Architecture Map

| Capability / Area | Lives in | Governed by |
| --- | --- | --- |
| Definizione dei workflow: FR-1…FR-5, FR-56 | `crates/ows` (modello), `crates/domain` (validatore); motore (versioni) | AD-4, AD-8, AD-9, AD-10, AD-11, AD-20, C-5 |
| Esecuzione: FR-6…FR-11, FR-59 | motore, bus, proiettore, archivio dei payload, SDK, host della sandbox | AD-2, AD-3, AD-9, AD-17, AD-18, C-2, C-3, C-4, C-9, C-12, ADR del bus |
| Worker: FR-12…FR-14, FR-55 | motore, adattatore del collegamento dei worker, SDK | AD-1, AD-10, AD-12, AD-20, C-6, C-11 |
| Nodi personalizzati e sandbox: FR-15…FR-17, FR-54 | processi ausiliari, pool microVM | AD-6, AD-16, AD-20, C-5, ADR della sandbox |
| Pipeline stream: FR-18…FR-25 | processo ausiliario per tenant con DataFusion, bus, archivio dei payload | AD-6, AD-7, AD-13, AD-17, C-4, S-3 |
| Separazione tra tenant: FR-26…FR-31 | adattatore del repository, API, eventi in tempo reale | AD-5, AD-7, AD-13, AD-18, C-13, C-15 |
| Cassaforte dei segreti: FR-32…FR-34 | motore (chiave), adattatore della cassaforte | AD-2, AD-6, AD-7, C-12 |
| SDK: FR-35…FR-38 | `crates/protocol`, `crates/sdk`, `crates/cli`, `crates/napi`, `packages/sdk`, `packages/validator` | AD-12, AD-14, AD-15, AD-16, C-16, C-17, C-18 |
| Kit frontend: FR-39…FR-44, FR-57, FR-58 | `packages/ui`, `packages/core`, `packages/react` | AD-4, AD-5, AD-11, AD-12, AD-15, AD-18, AD-19, C-3, C-5, C-7, C-8, C-15, S-4 |
| Dashboard: FR-45…FR-49 | `dashboard/`, `packages/ui`, client dell'API di `packages/core` | AD-5, AD-12, AD-15, AD-18, C-7, C-8, C-14, skill `dashboard-react` |
| Installazione e funzionamento: FR-50…FR-53 | motore, `crates/bench` | AD-1, AD-2, AD-16, AD-19, C-9, C-14 |
| Requisiti trasversali: NFR-1…NFR-16, SM-2 | benchmark (FR-53), spike | AD-1, AD-2, AD-6, S-1…S-4 |
| Contenuto mostrato come testo, accessibilità, schermi: NFR-7, NFR-9, NFR-16 | `packages/ui`, `packages/react`, `dashboard/` | AD-6 (input del motore), AD-15, skill `dashboard-react`, skill del kit |
| Licenza: NFR-11 | ogni dipendenza | Stack (licenze ammesse), ADR degli spike |

## Deferred

| Rinvio | Perché può aspettare | Si riprende |
| --- | --- | --- |
| Validatore nel browser (`wasm32-wasip1` con napi-rs; Marco, 2026-11-29) | la UX valida al salvataggio e il motore valida già all'invio e con la risorsa a secco dei documenti (AD-11, AD-12); S-4 ha misurato peso (667.744 byte gzip), avvio (27-50 ms), memoria (64,5 MB) ed esiti identici su tre motori, con `@napi-rs/wasm-runtime` 1.2.7 ed emnapi 2.0.0-beta.3 | se serve la validazione senza connessione o se il giro di rete pesa sull'editor; prima si misurano Safari e telefoni e si rimette nel gate la build del dominio per `wasm32-wasip1`, tolta da Marco il 2026-11-29 |
| CloudEvents come formato degli eventi (Marco, 2026-11-28) | nella v1 gli eventi entrano con le colonne tipizzate dello stream (AD-13) e i messaggi interni (bus, protocollo dei worker, IPC degli ausiliari) restano tipizzati e cifrati; `emit` e `listen`, che OWS definisce come CloudEvents, sono fuori dalla v1 | con `emit` e `listen`, o quando un produttore reale chiede CloudEvents all'ingresso degli stream |
| M-06 forma del campo di estensione del manifest | un solo validatore (AD-10, AD-11) | spec della storia del manifest (FR-55) |
| M-07 derivazione del manifest dai tipi TS e Rust | il formato d'arrivo è fissato (AD-10) | spec delle storie degli SDK (FR-37), con un test di parità che registra la stessa funzione dagli SDK TS e Rust e confronta i manifest |
| M-08 manifest senza worker o conteso (PRD §11 n.10) | lo decide una sola unità: la registrazione nel motore | spec della storia di registrazione (FR-12, FR-55) |
| M-09 effetti di un cambio di manifest o di schema di un sotto-workflow (PRD §11 n.11) | lo decide una sola unità: le versioni nel motore | spec delle storie delle versioni (FR-5, FR-15, FR-55) |
| Regola di compatibilità tra campi degli schemi (PRD §11 n.16, FR-40) | una sola implementazione, nel validatore del dominio (AD-10) | spec delle storie delle versioni (FR-5, FR-55) |
| M-10 controllo di input e output a ogni attività | costo misurato in S-1 come effetto netto: avvio p99 20,05 contro 19,55 ms a 1.000 att./s, 10.000 att./s tenute su bigsheep (ADR del bus), con un solo ausiliario per tutti i tenant: da rimisurare con un ausiliario per tenant e per ruolo (ADR della sandbox) | storia di FR-55 |
| M-19 due orologi per attività | dipende dalla spec di FR-8 | spec di FR-8 |
| M-23 quote e storico delle esecuzioni dell'integratore (PRD §11 n.19) | comportamento di prodotto dentro AD-5 | spec della storia delle quote (FR-30, FR-46) |
| M-29 interprete jq: meccanismo | AD-6 fissa dove gira. Vincoli: interprete in Rust puro; elenco chiuso e documentato delle funzioni ammesse (FR-17 vieta già `$ENV`, `env`, `input_filename`, `import`, `include`), ogni altra rifiutata dallo stesso validatore, all'invio e nella validazione a secco; limiti di profondità per ricorsione e dati | spec della prima storia che usa jq, validazione (FR-4) o esecuzione |
| M-30 filtro della rete in uscita: meccanismo | AD-6 fissa dove gira. Vincoli di FR-16: un solo filtro per sandbox e `call http`, che esclude gli indirizzi dell'installazione presi dalla configurazione (motore, bus, database, RustFS); variabili d'ambiente dei proxy ignorate; risoluzione dei nomi con il resolver controllato dal motore e controllo di ogni indirizzo risolto (IPv4, IPv6, IPv6 mappato su IPv4) a ogni connessione e a ogni redirect; la rete della microVM passa dallo stesso filtro | spec della prima storia di `call http` o della sandbox (FR-16, FR-17) |
| M-44 pagina d'accesso della dashboard, con il limite dei tentativi su Accesso (parte di T-63) | riguarda solo la dashboard | spec della storia di accesso (FR-45) |
| M-45, M-46, M-47, T-63 contratto pubblico del kit (scadenza della credenziale, contrasto e marchio, chiave di idempotenza dei lanci, codici e dizionario), cambio di tenant (come il kit chiede all'ospite una credenziale nuova), meccanismo di personalizzazione, nomi neutri di pacchetti, file ed eventi (FR-44), intervallo di `peerDependencies` di React e componenti solo client | riguarda solo il kit | sezione contratti del kit, prima della prima storia del kit; nomi neutri di `packages/ui` (pacchetto, variabili CSS, classi, file) e temi prima della prima storia che crea `packages/ui` |
| Conteggio dei workflow che usano un segreto (parte di T-63) | lo decide una sola unità: l'API dei segreti | spec della storia dei segreti (FR-32) |
| T-57 unità dei componenti (rem o em) | riguarda solo i componenti condivisi (`packages/ui`) | prima della prima storia del design system, del kit o della dashboard |
| T-59 isolamento CSS e colori forzati | riguarda solo i componenti condivisi (`packages/ui`) | prima della prima storia del design system, del kit o della dashboard |
| T-65 prestazioni con grafi grandi | dipende dal limite sul numero di task | quando si fissa quel limite (NFR-14) |
| T-67 segreti nelle righe di log: lato di prodotto chiuso da FR-59 (segnaposto del valore esatto, applicato all'origine e ricontrollato dal motore, C-12) | restano dettagli: forma del segnaposto, segreti molto corti, un valore spezzato su più righe | spec della consegna dei segreti e dei log (FR-33, FR-59) |
| Ordine tra eventi del motore e righe del codice nel log di un tentativo, e orologio che dà l'ora delle righe (FR-59) | lettura e tempo reale sono già legati al numero di riga (AD-17) | spec delle storie dei log dei task (FR-59) |
| Idempotenza delle scritture sugli stream da parte di un tentativo, tra tentativi successivi e dentro lo stesso tentativo (FR-18, C-2) | AD-20 fissa da dove si scrive e con quale tenant | spec della storia della scrittura sugli stream (FR-18) |
| T-68 dashboard con canale in tempo reale interrotto | il canale è fissato (C-8, AD-18) | spec della dashboard |
| Ricerca per valore tra gli elementi di un fan-out (A-5 della UX, oltre gli FR) | i payload stanno fuori dal database (AD-3): serve una scelta di prodotto | spec della storia del fan-out |
| AMB-1, AMB-5, AMB-6, AMB-9 (ambiguità del PRD) | comportamento di prodotto, non struttura | spec delle storie che le toccano |
| Versioni delle librerie non ancora scelte (runtime async, server HTTP, JWT, gRPC dei worker (tonic; S-1 ha misurato 0.14.9), interprete jq, generatore OpenAPI dai tipi Rust, generatore dei tipi TS da OpenAPI, TypeScript, Vite) | nessun codice di prodotto prima dello sprint 1 | fissate dalla prima storia che le usa, con la regola delle due settimane |
| Migrazioni dello schema e linea del dialetto nell'adattatore unico (generico sul database di sqlx, `Any` o SQL per dialetto) | il driver è fissato (sqlx) e AD-5 fissa un solo adattatore; vincoli: la credenziale che applica le migrazioni è del proprietario dello schema, distinta dall'utente dell'applicazione (costituzione V), una cartella di migrazioni per dialetto e un test di parità dello schema tra SQLite e Postgres; `AssertSqlSafe` di sqlx solo dentro l'adattatore e filtro del tenant sempre come parametro legato | spec della prima storia che crea lo schema (Epic 1), ripresa da quella di Postgres |
| Battito del motore sul bus, per distinguere nel sentinella il motore fermo dal motore che tace (oggi `engine-silent` scatta anche quando il lavoro aspetta legittimamente) | il sentinella è un prototipo; nessuna storia lo chiede | quando una storia porta il sentinella o il monitoraggio delle esecuzioni ferme |
| Durata massima di un gruppo del proiettore e priorità delle scritture del motore sul mutex di SQLite (in S-1 una scrittura del motore aspetta fino a 49 ms al p99) | il mutex è fissato (AD-2); il tetto si misura | spec della prima storia del proiettore (Epic 1) |
| RustFS: creazione solo se assente provata con due PUT in sequenza sulla 1.0.4; PUT concorrenti e la 1.0.5 non provati | RustFS è facoltativo (AD-17) | spec della storia dell'adattatore RustFS |
| HA del centro e cluster del bus, backup e ripristino coerenti, rotazione della chiave di firma, OAuth (dove vive il rinnovo dei token rispetto ad AD-6 e alla costituzione IV si decide con OAuth) | fuori dalla v1 (PRD §8.2) | dopo la v1 |
| Funzione di analisi dello storico ed esportazione in Parquet (AD-17), con la prova della cifratura per tenant dei Parquet (datafusion 55.2.0 ha `parquet_encryption`) | AD-17 fissa formato, motore e cifratura; nel PRD non c'è la funzione; scelta di Marco (memlog) | quando il PRD la definisce |

## Open Questions

| Domanda | Proprietario | Si chiude |
| --- | --- | --- |
| M-04 (PRD §11 n.12): dove la pianificazione del documento porta il proprio input dentro il formato | architettura | Update della spine prima della prima storia delle pianificazioni |
| Join dei dati, `$context` concorrente e sintassi del fan-out dinamico dentro `dag` (FR-3), con la politica d'errore del fan-out «il join riceve l'errore» rispetto ad AD-9 (l'elemento fallito conta come dipendenza fallita? rende fallita l'esecuzione?) | architettura; Marco se tocca AD-9 | Update della spine prima della prima storia `dag` |
| M-37: risoluzione e forma delle connessioni (sotto-workflow dell'integratore chiamato da un tenant, nomi di piattaforma, due connessioni della stessa piattaforma) e forma della connessione e dei segreti di un task senza manifest (`call http`) nel documento, con i vincoli di AD-20; C-12 e C-13 non lo coprono | spec (PRD §11 n.14) | spec della storia delle connessioni (FR-29, FR-33) |
| T-58: librerie di canvas, layout del DAG ed editor di codice. Candidate `@xyflow/react` (fissabile 12.12.1; valutare la 13.x, fissabile dal 2026-11-30), `@dagrejs/dagre`, CodeMirror 6; elkjs escluso per scelta (copyleft). Criteri: quelli di T-58 del triage, tastiera e lettori di schermo come vuole la UX (provati con NVDA e un telefono), direzione da sinistra a destra e dall'alto in basso, prestazioni con il massimo di task di NFR-14, CSP dell'ospite (AD-19), gate della skill sugli stili in linea | architettura | Update della spine o skill del kit, prima della prima storia del kit |
| Editor: le posizioni dei nodi fanno parte della versione (FR-5) e dell'export? A cosa si legano (percorso dei nomi dei task) e in che unità? I moduli dei costrutti (`call http`, `wait`, `switch`, fan-out…) si generano da una descrizione dei campi esportata dal dominio nel linguaggio di AD-10, o si scrivono a mano con un test di parità contro il validatore? | architettura | prima della prima storia dell'editor |
| Ambito della verità sul bus: quali risorse, oltre alle esecuzioni, passano dal bus (workflow, tenant, quote, pianificazioni, credenziali dei worker); dove si fanno, oltre a idempotenza, C-3, C-4 e `If-Match` (AD-18), gli altri controlli sullo stato più recente (quote di FR-30, concorrenza di FR-13, credenziali revocate di C-11, segreto presente all'avvio di FR-33, riferimenti all'eliminazione di FR-58, una pianificazione per workflow di FR-57); da dove l'API legge input e output di un'esecuzione viva (bus o archivio dei payload); quale stato operativo vive solo in memoria nel motore (vitalità dei worker, uso delle quote, metriche delle pipeline stream) e quale si proietta (fasi delle attività, motivi di attesa, ultimo uso dei segreti). S-1 ha misurato solo le esecuzioni; per i controlli di AD-18 ha solo argomentato che il motore tiene in memoria lo stato accettato non ancora proiettato. Proposta della revisione: i controlli leggono la proiezione più quella memoria, senza rileggere il bus nel percorso caldo, e controllo e scrittura per la stessa chiave stanno in una sezione serializzata | architettura | per i controlli delle esecuzioni, Update della spine prima della prima storia di «Esegui» (sprint 1); per ogni altra risorsa, prima della sua prima storia; costo dentro NFR-4 (S-1 non l'ha chiusa) |
| Postgres, non provato in S-1: proiettore sotto RLS (come scrive gruppi con righe di più tenant senza `BYPASSRLS`, quale politica di lettura ha l'operatore, FR-46, quante istruzioni costa per gruppo; da provare con `FORCE ROW LEVEL SECURITY` su ogni tabella dei tenant e il tenant impostato solo per la transazione), NFR-4 con la consegna scelta e i timer, codice dei timer, aggiornamento del bus, disco pieno del volume | architettura | spec della prima storia Postgres, misurato dentro NFR-4 (S-1 non l'ha chiusa) |
| Versione del formato di payload, checkpoint ed export che il motore nuovo deve rileggere dopo un aggiornamento (FR-51, PRD §6). I messaggi del bus non si rileggono tra versioni: l'aggiornamento parte da un bus nuovo e vuoto e riversa dal database (ADR del bus). Vale anche per le pipeline stream: gli eventi degli stream stanno solo sul bus, e le posizioni nei checkpoint e le chiavi C-4 delle pipeline senza finestra (posizione nello stream) contengono la generazione del bus; cosa succede agli eventi non ancora letti e alle chiavi dopo l'aggiornamento (S-3) | architettura | spec della prima storia di aggiornamento (FR-51) |
| Tetto della memoria del motore quando il database resta lento a lungo (si accetta e si avvisa, AD-2): oltre quale ritardo o memoria vale la regola del database fermo. Misurato solo un rallentamento di 25 s (+13 MB a 9,7 s di ritardo) | architettura | prima della prima storia del proiettore (Epic 1) |
| Latenza con tutti i pezzi insieme: accettazione p99 oltre 25 ms; avvio p99 di un tenant tra 19,7 e 25,6 ms in serie diverse e oltre 25 ms con un vicino rumoroso (FR-59); consegna scelta, scrittore unico, ausiliario, log e sentinella mai misurati insieme, scrittore unico a 10.000 att./s solo per 5 minuti (ADR del bus) | architettura; Marco per i limiti | benchmark di base (FR-53) sul motore completo, prima del rilascio della v1 |
| Cancellazione del tenant contro il proiettore unico (C-13 contro AD-2): con la chiave cancellata il proiettore non decifra gli eventi non ancora applicati e si ferma per tutti; C-13 non dice chi cancella le righe proiettate. Proposta della revisione: la lapide è un evento che il proiettore applica in ordine, cancellando lui le righe e scartando gli eventi del tenant; la chiave e il topic si cancellano dopo | Marco (C-13 è approvata) | prima della storia di eliminazione del tenant (FR-31) |
| Numerazione delle righe di log: l'ADR dei log la dà allo scrittore; lo spike l'ha data al worker (numero del pezzo = primo numero di riga, conferma cumulativa, rinvio delle righe non confermate) e l'ha provata con il crash del motore; righe arrivate dopo un annullamento o una scadenza | Marco (ADR dei log approvata) | spec della prima storia dei log dei task (FR-59) |
| Esito da una sessione diversa (C-2 dice: solo dalla sessione del worker che ha ricevuto il tentativo): lo spike accetta l'esito da qualunque sessione se porta la consegna corrente, o una consegna di prima della ripresa, e su questo poggiano 0 attività rifatte dopo un aggiornamento e 0 tentativi doppi dopo un crash | Marco (C-2 è approvata) | spec della prima storia del collegamento dei worker |
| Arresto per inattività degli ausiliari contro la latenza: con l'1 % di riavvii a freddo il p99 peggiora di 3,1 ms (soglia 2 ms); tempo di inattività tarato sul carico o un ausiliario caldo di scorta per i tenant più attivi | architettura | spec della prima storia dei processi ausiliari |
| Memoria con tenant attivi: circa 39 MB per tenant tra i ruoli simulati, quindi oltre NFR-1 con più tenant attivi; tetto di ausiliari attivi per installazione o revisione dei ruoli, misurati con il motore vero; il tetto è un solo parametro di installazione, da cui deriva il limite di processi dell'utente del motore | architettura; Marco per il tetto | spec della prima storia dei processi ausiliari |
| Sandbox forte: strati che chiedono root (jailer, cgroup, namespace di rete) non misurati; ramo del kernel del guest (lo spike ha usato il 6.1.155, oltre il suo supporto minimo; proposta: 6.18, supportato fino al 2028, con le misure da rifare); codice nativo compilato sull'host e caricato nel guest (regge su questa CPU, ipotesi altrove); i moduli nello snapshot contro più versioni vive dello stesso nodo e contro la consegna su vsock alla prima attività; se il livello forte li richiede in produzione; parte del pool per tenant e pulizia (riciclo misurato 24-31 ms); contenuto e licenze del disco del guest e del suo agente (lo spike ha usato glibc statica, LGPL; musl non provato) | architettura; Marco per root e licenze | spec della prima storia della sandbox forte (FR-54) |
| Javy statico o dinamico: il dinamico usa un plugin fornito da topictoast, quindi tocca il formato del modulo (FR-15), ed è la via candidata per l'avvio sotto i 10 ms nella sandbox forte con moduli grandi (non misurato) | architettura | spec della prima storia dei nodi in TypeScript |
| Stato della versione di un nodo contro la compilazione: una versione (C-5) esiste prima del suo codice nativo, e la compilazione può fallire o durare fino al tetto; proposta della revisione: stato tipizzato «in compilazione, pronta, rifiutata», solo le versioni pronte avviano un'esecuzione, la ricompilazione dopo un aggiornamento del motore fuori dal percorso del task | architettura | prima della prima storia dei nodi (FR-15) |
| Chi scrive il codice nativo: oggi il ruolo di compilazione, con l'impronta tenuta dal motore (ADR della sandbox); variante della revisione: il compilatore restituisce i byte sull'IPC e li scrive il motore, così il compilatore non attesta sé stesso. Come la sandbox leggera riceve un modulo pubblicato dopo il confinamento, quando nel ripiego non apre file (byte sull'IPC o descrittore passato) | architettura | prima della prima storia dei nodi (FR-15) |
| Rotte senza credenziali sulla porta locale del motore (`/metrics` su localhost, C-9; salute) contro un ausiliario di rete nel ripiego senza Landlock, che la raggiunge; quale versione di Landlock vale come «presente» (proposta: una funzione del dominio calcola le capacità dell'host all'avvio) | architettura; Marco se cambia C-9 | spec della prima storia del confinamento degli ausiliari |
| Sandbox forte attivata: dove sta l'attivazione per tenant (riga del tenant tramite l'API dell'integratore, o configurazione), in che punto si rifiuta senza KVM (pubblicazione del nodo, validazione o attività, senza consumare tentativi) e dove la dashboard legge l'avviso; tetto di riavvii per un ausiliario che il seccomp uccide di continuo | architettura | spec della prima storia della sandbox forte (FR-54) e dei processi ausiliari |
| Battiti e ripresa: un evento durevole a ogni battito (come nello spike) costa 100.000 eventi al secondo con 50.000 tentativi in volo, non misurato; finestra di 2 s dopo la ripresa prima di dichiarare scaduto un tentativo in volo (ipotesi, nessuna corsa senza) | architettura | spec della prima storia con i battiti dei tentativi (FR-14) |
| Altri JSON dei tenant: letterali dei documenti (`set`, `with`, corpo di `call http`), input delle esecuzioni e delle pianificazioni, errori conservati, righe emesse e trattenute delle pipeline stream (i moduli dei nodi stanno nell'archivio dei payload, AD-6). Proposta: archivio dei payload, riferimento tipizzato, cifratura per tenant, righe trattenute durevoli | architettura | prima della prima storia che salva uno qualunque di questi dati (FR-15, FR-24, FR-40, FR-57) |
| Fase operativa del motore (in ripresa dall'istante d'inizio, attivo, lavoro nuovo rifiutato con il motivo) come risorsa ed evento; l'API si apre prima di rileggere il bus? «Esegui» durante la ripresa (T-60) | architettura | prima della prima storia che la usa (API, kit o dashboard) |
| Granularità degli eventi delle esecuzioni (stato dei task e conteggi dei fan-out raggruppati per iscrizione, dettagli degli elementi solo su richiesta) e battito del server per distinguere «nessuna novità» da «canale fermo» | architettura | prima della prima storia del tempo reale (FR-41) |
| Chi serve i file della dashboard (proposta: il motore, sulla stessa origine dell'API), sessione dell'operatore (trasporto, scadenza, ruolo integratore) e protezione CSRF delle mutazioni, che la skill `dashboard-react` rimanda all'architettura | architettura | prima della storia d'accesso della dashboard (FR-45, M-44) |
| Salvataggio e pulizia dell'archivio dei payload insieme al database (AD-3, AD-17) | architettura | prima della storia che scrive il primo file |
| Formato di distribuzione e chi riavvia il motore dopo un crash (NFR-15), con un endpoint di salute e di prontezza per chi riavvia e per la fase operativa. Criterio: nessun componente da installare oltre topictoast, il bus e il database scelto | architettura | spec della prima storia di installazione (FR-50, NFR-13), per tutti e tre i punti; S-2 non ha studiato chi riavvia il motore. Con il disco pieno anche il bus si ferma (fail-stop, AD-2) e va riavviato |
| Distribuzione delle librerie client (npm, crates.io) e piattaforme del validatore nativo per Node (macOS e Windows degli sviluppatori; NFR-10 copre solo il server). Proposta: nativo per le piattaforme dichiarate; sulle altre l'SDK TS valida tramite il motore (niente build wasm, AD-11) | architettura | prima della prima storia dell'SDK o del kit |
| Livello BDD di SDK TS e CLI (proposta: un worker di prova in TS al livello di contratto, la CLI guidata da scenari cucumber-rs) | architettura | prima della prima storia dell'SDK TS o della CLI |
| Da valutare, rilievi dei revisori rimasti fuori da E-1…E-9 di `review-decisions.md`, identità e chiavi: tipo del dominio per il proprietario (integratore o tenant) e caso integratore contro tenant nel test di AD-5 (avversaria R15; l'identità è in AD-5); «versione» nella chiave di C-3 (avversaria R16); spazio e forma canonica della chiave di C-4, errore `idempotency.conflict` (avversaria R17); percorso del task con l'escape di RFC 6901 e istanza con gli indici, prima della prima storia di validazione (avversaria R18); precisione dei tempi al microsecondo (avversaria R24); impronta del nodo `sha256:` sui byte caricati (avversaria R33); indirizzo dei payload come HMAC o impronta del cifrato (rubrica, AD-3); elenco esatto delle parole chiave per minimi, massimi e lunghezze di AD-10 (rubrica) | architettura | prima della prima storia che li tocca |
| Da valutare, rilievi dei revisori rimasti fuori da E-1…E-9 di `review-decisions.md`, API e client: `If-Match` obbligatorio con 428 e `If-None-Match: *` (avversaria R25); canonicalizzazione esposta ai client, nessuna versione per un documento canonicamente uguale (avversaria R22); predefiniti applicati solo dal motore (avversaria R23); payload come byte invariati, impronta e limite di 1 MB sui byte ricevuti (avversaria R28); `cron` in UTC e prossima scadenza calcolata solo dal dominio (avversaria R29, rubrica); da cosa dipende `packages/sdk` (rubrica; i tipi dell'API stanno in `crates/protocol`, AD-15); autorizzazione per operazione in una tabella con un test per operazione (rubrica) | architettura | prima della prima storia che li tocca |
| Da valutare, rilievi dei revisori rimasti fuori da E-1…E-9 di `review-decisions.md`, sicurezza e processo: rinnovo delle chiavi dei tenant alla rotazione della principale e dati associati (AAD) (sicurezza M4; il formato con l'id della chiave è in C-12); eccezione solo con provenienza verificata, `npm ci --ignore-scripts`, `cargo audit` nel pre-push (sicurezza M13); nei log e nelle etichette solo identificativi opachi, `/metrics` fuori da localhost con credenziale dell'operatore (sicurezza M8); «localhost» = socket Unix o loopback su un ascolto loopback, deciso dall'indirizzo del socket e mai dalle intestazioni, con il costo del TLS tra i container di sviluppo e test (sicurezza M12); tipo di ambito del tenant per ogni metodo del repository, che serva anche a proiettore, ripresa e pianificatore (sicurezza B2); consegne con segreti a database fermo in attesa senza consumare tentativi (rubrica); controllo citato (test, gate o lint) per le Rule di AD-1, AD-3, AD-4, AD-8, AD-9, AD-10, AD-12, AD-15, AD-17, AD-19 (rubrica); campi di correlazione fissi nelle righe di log (rubrica) | architettura | prima della prima storia che li tocca |
| Dove vivono nello schema OpenAPI il catalogo dei codici di C-7 e il tipo del contesto di validazione di AD-11, che stanno nel dominio, visto che `crates/protocol` non dipende da nessun crate del workspace | architettura | prima della prima storia dell'API |
| Budget di CPU per micro-lotto delle pipeline stream (FR-25): mai scattato nelle corse misurate di S-3, perché la quota di stato ferma prima la pipeline che consuma CPU; visto in una sola prova. Da riprovare da solo, contando la CPU della pipeline e non quella di tutto il processo | architettura | prima della storia dell'isolamento delle pipeline stream (FR-25) |
| Quota di stato superabile: in S-3 una pipeline è arrivata a 82,8 MB contro 64 MiB prima di sospendersi. Controllo a ogni lotto o a fine micro-lotto, e margine dichiarato al tenant | architettura | prima della storia della quota di stato delle pipeline |
| Capacità di scrittura del motore su Iggy condivisa: tra i tenant (in S-3 il tenant B ha avuto 50.000 dei 100.000 eventi/s offerti mentre A teneva i suoi) e con le scritture di stato dei workflow sulla stessa connessione e sui suoi 4 gruppi in volo; divisione tra tenant e carico insieme non misurati | architettura | prima della prima storia dell'ingresso a blocchi (FR-18) |
| Destinazione stream (FR-24): come raggruppare le righe verso lo stream di destinazione; lo spike scrive un blocco per riga, la stessa forma che per gli avvii non reggeva | architettura | prima della storia della destinazione stream |
| RAM delle pipeline stream accanto a NFR-1: ogni tenant con pipeline attive aggiunge circa 64 MB (S-3), più il ruolo della validazione a secco quando valida (RAM e riavvio a freddo del ruolo con DataFusion non misurati, misurato solo il ruolo delle pipeline); va sommata alla memoria dei tenant attivi della riga di S-2 | architettura | con la riga della memoria con tenant attivi, misurata con il motore vero |
| Ordine nel log tra gruppi in volo (4 sulla stessa connessione): dipende dalle corsie del client di Iggy e non è provato; effetto sugli eventi vicini al ritardo tollerato | architettura | prima della prima storia dell'ingresso a blocchi (FR-18) |
| Checkpoint delle pipeline stream con RustFS (AD-17): il processo confinato ha Landlock sulla sola porta del bus e nessun client dell'archivio, quindi con RustFS non arriva alla porta. Proposta: con RustFS il checkpoint passa sull'IPC al motore, che lo scrive con la porta dell'archivio; su disco lo scrive il processo nella cartella del tenant, come misurato in S-3 | architettura | prima della storia dei checkpoint delle pipeline stream |
| Forma del corpo dell'API di ingresso a blocchi (FR-18: righe con le colonne dello stream in JSON, o altro), chi divide gli invii oltre il tetto (SDK, con una chiave per blocco), e dove vivono i tipi della busta del blocco (dati o segnale, istante di arrivo, chiave) e dei messaggi IPC tra motore e processo delle pipeline (`crates/protocol` o il dominio) | architettura | prima della storia dell'ingresso a blocchi (FR-18) |
| Nuova versione della query di una pipeline (FR-23): da quale posizione del topic parte (fine del topic alla pubblicazione, o la posizione della versione precedente) e cosa succede alle righe in attesa della versione vecchia | architettura | prima della storia del ciclo di vita delle pipeline stream |
| Righe in attesa di consegna sotto un rifiuto per quota prolungato: contano nella quota di stato e oltre sospendono la pipeline con un codice? E come si dimensiona `RLIMIT_DATA` del processo rispetto al numero di pipeline attive per tenant e alla loro quota | architettura | prima della storia della quota di stato delle pipeline |
| Watermark con più stream (`UNION ALL`) e pipeline senza finestra: watermark per stream e quello della pipeline come minimo tra i rami, o uno solo per pipeline; quando si emette una riga senza finestra | architettura | prima della storia delle finestre (FR-20, FR-21) |
| Durata delle chiavi C-4 degli avvii delle pipeline: la finestra di idempotenza del motore deve coprire almeno la conservazione dello stream più l'intervallo dei checkpoint, altrimenti una rielaborazione lunga rifà avvii già accettati | architettura | prima della storia delle destinazioni (FR-24) |
| Blocco ripetuto con la stessa `Idempotency-Key` e un corpo diverso: con la regola di AD-13 riceve 200 e il processo lo scarta, mentre FR-6 e C-18 chiedono un conflitto. Proposta: l'impronta del corpo entra nell'insieme delle chiavi viste e un conflitto si conta e si segnala al tenant e all'operatore con un codice; in alternativa una tabella breve delle chiavi nel motore | architettura | prima della storia dell'ingresso a blocchi (FR-18) |
| Ruolo della validazione a secco del SQL: valori dei limiti (`RLIMIT_NOFILE`, `RLIMIT_DATA`), lista seccomp propria, RAM e riavvio a freddo misurati; il limite dei file per ruolo va scritto accanto al 64 dell'ADR della sandbox, che vale per gli altri ruoli | architettura | prima della storia del ruolo della validazione a secco |
| Rotazione della chiave del tenant con il processo delle pipeline vivo: come il processo riceve la chiave nuova e cosa succede ai checkpoint cifrati con la vecchia | architettura | con la riga sulla rotazione delle chiavi dei tenant (sicurezza M4) |
| Browser supportati dal kit: Safari macOS, Safari iOS e Chrome Android non misurati da S-4 (nessun dispositivo). Senza wasm il rischio è solo il codice JS del kit (AD-11, AD-19): bastano i flussi Playwright su WebKit e su Chromium in versione mobile (Marco, 2026-11-29); una prova su un dispositivo vero si fa quando ce n'è uno, senza bloccare le storie | Marco | flussi Playwright dalla prima storia del kit |
| Risorsa di validazione a secco dei documenti dei workflow (AD-12): nome, forma, limite di frequenza, cadenza delle chiamate dall'editor (al salvataggio, o anche dopo una pausa), giro di rete misurato, memoria e riavvio a freddo del ruolo «validazione» con l'editor aperto; forma delle annotazioni del motore per l'editor (gruppo `switch`, nome delle chiamate); ordine delle risposte (impronta del documento a ogni richiesta, risposte vecchie scartate, una richiesta in volo per editor, un 429 non cancella gli errori già mostrati); precedenza dell'invio sulla validazione a secco nello stesso ruolo; comportamento dell'editor con il motore irraggiungibile (la bozza resta, nessun «valido»); quali credenziali la chiamano (kit con C-15, integratore); soglia di accettazione del giro di rete | architettura | spec della storia del nucleo JS che valida |
| Limiti di profondità del validatore (AD-11): valori della costante, conteggio sul documento intero, stack minimo del chiamante che il nativo di `packages/validator` garantisce in Node (thread principale, `Worker`, musl), o esecuzione in un thread con stack fisso | architettura | spec della prima storia del validatore |
| Elenco chiuso dei tipi di colonna degli stream (AD-13, AD-16): `crates/stream-sql` non dipende dal dominio né da `crates/protocol`, che dichiarano le colonne degli stream; o le dichiarazioni del dominio si validano chiamando `crates/stream-sql` in un ausiliario, o i tipi vanno in un crate puro condiviso. Il decimale esatto è il caso a rischio | architettura | prima storia degli stream |
| Libreria cron del validatore (AD-11): S-4 ha usato croner 4.0.3 con `jiff` e senza `chrono`, come candidato | architettura | spec della prima storia che valida `schedule` |
| Gruppo `switch` e chiamate nelle bozze dell'editor (AD-8, AD-11, AD-20, AR-91 delle epiche): l'editor scrive la forma prima che il motore la veda; o un modulo TS scritto a mano con i casi condivisi dei test del dominio e il test di andata e ritorno contro il motore, o un marcatore del gruppo dichiarato dal dominio nel documento, che il riconoscimento legge | architettura | prima della prima storia dell'editor |
| Validatore nativo dell'SDK TS e AD-6 (AD-11): il nativo interpreta contenuto nel processo dell'integratore, fuori dagli ausiliari; se `crates/napi` può chiamare le funzioni del dominio riservate alla modalità ausiliario, e con quale permesso | architettura | spec della prima storia dell'SDK TS che valida |
| Pagina d'installazione prima dell'uso e credenziali perse (C-14): cosa risponde l'API prima che la pagina sia usata; la pagina resta accesa ai riavvii finché nessuno la usa; come si recuperano credenziali perse o una risposta persa (un comando locale che richiede l'accesso ai file dell'installazione, rigenera e invalida le vecchie); primo avvio senza browser per i test di contratto (una `POST` sul loopback) | architettura | spec della storia del primo avvio |
| Sostituire la chiave generata con quella dell'integratore (C-15) senza fermare i client: periodo in cui valgono tutte e due, poi la voce generata si cancella | architettura | spec della storia del primo avvio |
| Primo avvio in un container (C-14, AD-1): loopback e rete condivisa tra container, controllo dei permessi 0600 con utenti diversi tra host e container | architettura | spec della storia del formato di distribuzione (AR-103) |
| Iggy in un container con seccomp disattivato: con il profilo predefinito di Docker il server esce (io_uring negato, misurato nella storia 1.1); in sviluppo e nei test seccomp è disattivato e `memlock` è senza limite solo per Iggy (Marco, 2026-11-30). Installazione vera: seccomp disattivato, profilo su misura con le chiamate di io_uring, o Iggy fuori dal container? | architettura; Marco | spec della storia del primo avvio (1.2) |
| Autorità locale alla scadenza dei 10 anni e cambio dell'autorità (C-14): come si distribuisce la nuova radice ai client senza fermarli | architettura | prima del primo rilascio pubblico |
| Cookie della sessione dell'operatore su localhost (FR-45): i cookie non sono separati per porta, un'altra app locale può leggerli o sovrascriverli | architettura | spec della storia dell'accesso alla dashboard |

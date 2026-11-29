# Revisione delle epiche dopo l'Update S-4

**Verdetto:** da correggere. Le storie 2.1 e 11.2 sono allineate (rilievi solo minori); la 6.1 e la 1.4 non portano le otto regole oltre l'ADR (AD-11, AD-12, AD-19) e nessuna storia serve il contesto proiettato né crea `packages/validator` con peso, regole di build e stack di napi-build. La 6.1 così com'è non è una storia sola per un agente di sviluppo.

Conteggio: 7 alta, 8 media, 4 bassa (19 rilievi). Nulla di quanto Marco ha deciso (memlog 200-215) viene rimesso in discussione.

Convenzione: «Testo attuale» è la riga di `_bmad-output/planning-artifacts/epics.md`; le righe in grassetto sono quelle da aggiungere nello stile delle epiche, salvo dove scritto «sostituisce».

---

## Alta

### 1. Storia 1.4: tetto di profondità dei corpi dell'API (AD-11, AD-6)

Testo attuale: «**Dato** un documento oltre i limiti di NFR-14 (dimensione, numero di task, profondità) / **Quando** viene inviato / **Allora** l'errore indica il limite e il valore, e il motore continua a servire le altre richieste». Manca il vincolo della Rule di AD-11: il tetto di profondità dei corpi (AD-6) non è mai più basso del limite del validatore, altrimenti il corpo è rifiutato prima che il validatore dia l'errore con codice.

Aggiungere in «Rispetta» di 1.4 la nota `AD-6 (tetto di profondità dei corpi non più basso del limite del validatore)` e dopo il criterio citato:

**Dato** il tetto di profondità dei corpi dell'API (AD-6) e il limite di profondità del validatore (costante unica del dominio, AD-11)
**Quando** si esegue il test sulle due costanti
**Allora** il tetto dei corpi non è mai più basso del limite del validatore
**E** un documento esattamente al limite di profondità del validatore arriva al validatore e un documento appena oltre riceve da lui l'errore con il codice di C-7, non un rifiuto generico del corpo

### 2. Storia 1.4: costante dei limiti di profondità e test a stack ridotto (AD-11)

1.4 è la prima storia che usa il validatore del dominio ed è lì che la spec fissa i valori (Open Question «Limiti di profondità del validatore»: «spec della prima storia del validatore»). Nessuna storia cita la costante unica né il test con lo stack ridotto; 2.1 ne tratta solo la parte jq.

Aggiungere a 1.4, dopo il criterio dei limiti di NFR-14:

**Dato** il validatore del dominio
**Quando** controlla un documento
**Allora** la profondità del JSON (contata sul documento intero), dei task annidati e di ogni costrutto annidabile di jq è controllata prima di `serde_json` e dell'interprete jq, con i valori in una sola costante del dominio
**E** oltre il limite risponde con un codice di C-7, mai con un crash

**Dato** un documento al limite di profondità e uno appena oltre
**Quando** il validatore nativo gira in un thread con lo stack ridotto
**Allora** il primo è accettato o rifiutato per altri motivi e il secondo dà il codice del limite, senza crash
**E** lo stesso test sul wasm (storia 6.1) chiede lo stesso codice

(Valori e conteggio nella spec, come dice la spine; stack minimo garantito dal nativo di `packages/validator` in Node, thread principale, `Worker`, musl: spec della storia che crea `packages/validator`, rilievo 7.)

### 3. Storia 6.1: nessun ripiego silenzioso, codice di C-7 all'ospite (AD-11)

Testo attuale: «**Allora** riconosce il `CompileError` per tipo, mai per testo, e valida tramite la risorsa di validazione a secco dell'API (AD-12), che non salva nulla ed è limitata al tenant della credenziale». Manca il codice di C-7 che l'ospite riceve («l'ospite riceve un codice di C-7 che dice che la validazione passa dall'API») e i casi che non sono la CSP (`.wasm` danneggiato, `TypeError` di rete o MIME, `RangeError` di memoria sui telefoni).

Aggiungere dopo quel criterio:

**E** il nucleo segnala all'ospite un codice di C-7 che dice che la validazione passa dall'API, mai un ripiego silenzioso

**Dato** un caricamento del `.wasm` che fallisce per un motivo diverso dalla CSP (file danneggiato o troncato, errore di rete o di tipo MIME, memoria iniziale rifiutata)
**Quando** il nucleo prova a caricare il validatore
**Allora** distingue il caso come fissato nella spec (evento `securitypolicyviolation`, controllo dei byte) e dà all'ospite un codice di C-7 che dice quale ripiego è avvenuto o che la validazione è indisponibile
**E** non tratta mai come CSP un errore che non lo è

### 4. Storia 6.1: la risorsa a secco dei documenti nel ruolo «validazione», con limite proprio, senza SQL (AD-12)

Testo attuale di «Rispetta»: «AD-12 (risorsa di validazione a secco dei documenti dei workflow)». Nessun criterio dice che passa dal ruolo «validazione» del tenant come l'invio (AD-6), che ha un limite di frequenza proprio con codice di C-7 e `Retry-After`, e che non valida mai il SQL (resta del ruolo di AD-13, storia 11.2).

Aggiungere:

**Dato** la risorsa di validazione a secco dei documenti dei workflow
**Quando** il tenant la chiama
**Allora** il documento è validato dal ruolo ausiliario «validazione» del tenant, come all'invio (AD-6), mai dal processo del motore, e non viene salvato nulla

**Dato** un tenant, o una credenziale, che chiama la risorsa a secco oltre il suo limite di frequenza
**Quando** arriva la chiamata successiva
**Allora** la risposta porta un codice di C-7 e `Retry-After`
**E** il limite è distinto da quello dell'invio, e le chiamate a secco esaurite non fanno rifiutare un invio

**Dato** un documento che contiene SQL di una pipeline stream
**Quando** è inviato alla risorsa a secco dei documenti
**Allora** il SQL non è validato (lo fa solo il ruolo della validazione a secco del SQL, storia 11.2)

### 5. Storia 6.1: contesto proiettato e parità a tre vie (AD-11)

Testo attuale: «**Quando** vengono validati dal motore e dal nucleo JS con lo stesso contesto di validazione (manifest e funzioni disponibili; i segreti entrano nel contesto con l'Epic 8) / **Allora** gli esiti sono identici, codici e percorsi compresi». Confronta solo motore e nucleo JS, senza la proiezione per tenant e senza il terzo ramo (risorsa a secco).

Sostituisce il primo criterio con:

**Dato** un insieme di documenti di prova e un contesto di validazione proiettato sul tenant della credenziale (solo le funzioni a lui disponibili con i loro manifest, i nomi dei segreti senza valori, i limiti, gli stream)
**Quando** vengono validati dal validatore nativo, dal wasm nel browser e dalla risorsa a secco dei documenti, sullo stesso documento e sullo stesso contesto
**Allora** gli esiti sono identici, `code` e `path` compresi (test di parità a tre vie)
**E** se il contesto cambia tra una validazione e l'altra, vale l'esito del motore

### 6. Contesto di validazione proiettato: nessuna storia lo serve al nucleo JS (AD-11, AR-112)

Cercando «contesto di validazione» nelle epiche, lo cita solo 6.1 («lo stesso contesto di validazione»); nessuna storia dice che una risorsa dell'API lo serve al nucleo JS, limitata al tenant, né che per un documento del tenant il contesto contiene solo ciò che il tenant vede. La storia 4.4 ha già «rifiutato come se la funzione non esistesse, senza dettagli del manifest», ma solo per l'invio. AR-112 (dove vive il tipo del contesto nello schema OpenAPI) è in Epic 1, che non lo usa.

Aggiungere alla storia 4.4 (o alla storia dell'API che la spec sceglie, rilievo 12) e citare `AD-11` in «Rispetta»:

**Dato** il tenant «acme» e una funzione dell'integratore non resa disponibile ad «acme»
**Quando** il nucleo JS legge il contesto di validazione dalla risorsa dell'API
**Allora** il contesto contiene solo le funzioni disponibili ad «acme» con i loro manifest, i nomi dei suoi segreti senza valori, i suoi limiti e i suoi stream
**E** la funzione non disponibile manca dal contesto

**Dato** un documento di «acme» che chiama una funzione non disponibile e uno che ne chiama una inesistente
**Quando** vengono validati dal motore (invio e risorsa a secco)
**Allora** i due errori hanno lo stesso codice e lo stesso percorso (FR-4), e il test a due tenant di AD-5 copre la ricerca dei nomi

### 7. Nessuna storia crea `packages/validator`: peso, regole di build, stack, versioni (AD-11)

La riga di AR-107 dice «controllo del peso nel gate dalla storia che crea `packages/validator` (Epic 5 o 6)», ma né 5.2 (che lo usa per «stessi errori di un documento inviato a mano», AD-11) né 6.1 lo dichiarano come storia che lo crea. Mancano: peso ≤ 800 KB (somma gzip `-9` dei file JS e `.wasm` serviti per validare) controllato dal gate; avvio ≤ 100 ms; opzioni di rilascio (`opt-level = "s"`, `lto = "fat"`, `codegen-units = 1`, `strip`, `--remap-path-prefix` per home, registro di Cargo e repository); nome del binario napi-rs senza «topictoast»; stack di napi-build (default 64.000.000 byte; napi-build 2.7.0 fissabile dal 2026-12-07 con `NAPI_WASI_STACK_SIZE` e stesso predefinito; emnapi stabile 1.x accettato) e rimisura come in S-4 a ogni cambio.

Assegnare la creazione a una storia (la 5.2, se il nativo per Node serve prima, oppure la prima storia della scissione di 6.1, rilievo 12) e aggiungere lì:

**Dato** `packages/validator` creato con il bersaglio nativo e `wasm32-wasip1`
**Quando** gira il gate (`npm run gate`)
**Allora** fallisce se la somma gzip `-9` dei file JS e `.wasm` che la build dell'ospite serve per validare supera 800 KB
**E** la misura è nell'uscita del gate

**Dato** la build di rilascio del `.wasm`
**Quando** si ispeziona
**Allora** usa `opt-level = "s"`, `lto = "fat"`, `codegen-units = 1`, `strip` e `--remap-path-prefix` per home, registro di Cargo e repository
**E** il nome del binario napi-rs non contiene «topictoast»

**Dato** una versione di napi-build o di emnapi diversa da quelle misurate in S-4
**Quando** si cambia nel lockfile
**Allora** peso, avvio e memoria iniziale (64,5 MB con lo stack predefinito) sono rimisurati come in S-4 prima del merge

---

## Media

### 8. Storia 6.1: limite di profondità, valori al limite e appena oltre

Testo attuale: «**Dato** un documento con un'espressione jq annidata oltre il limite con qualsiasi costrutto ..., oppure con JSON o task annidati oltre il limite / **Quando** viene validato nel browser, dall'SDK nativo per Node o tramite la risorsa a secco / **Allora** la risposta è il codice di limite, mai un crash». Manca «al limite e appena oltre» e che il codice sia lo stesso sul nativo con lo stack ridotto e nel wasm (Rule di AD-11).

Aggiungere:

**E** un documento esattamente al limite e uno appena oltre danno lo stesso esito (accettato o rifiutato per altro, e il codice del limite) sul nativo in un thread con lo stack ridotto, nel wasm e nella risorsa a secco, con la costante unica del dominio (storia 1.4)

### 9. Storia 6.1: una sola istanza del wasm per pagina

Nessun criterio. La Rule dice: `packages/core` crea l'istanza una sola volta per pagina e la condivide anche tra copie diverse del pacchetto (registro globale); la domanda aperta di Safari include «anche con due kit nella stessa pagina».

Aggiungere:

**Dato** una pagina ospite che carica due copie del pacchetto del kit
**Quando** entrambe validano un documento
**Allora** il validatore è caricato e istanziato una sola volta per pagina, condiviso tramite un registro globale, e la memoria iniziale (64,5 MB) non si raddoppia
**E** i due esiti sono identici

### 10. Storia 6.1: FR-44 (nomi dei pacchetti, mappe dei sorgenti) e documentazione della CSP

Testo attuale: «**Quando** si cerca «topictoast» in JS, CSS, `.wasm` e nomi dei file, senza mappe dei sorgenti / **Allora** non compare (FR-44), e nemmeno i percorsi della macchina di build» e «l'unica violazione segnalata è quella attesa di `@emnapi/runtime`, nominata nelle docs utente».

Manca: il nome di pubblicazione dei pacchetti npm può contenere «topictoast», il controllo di FR-44 esclude per scelta le mappe dei sorgenti dell'ospite e la documentazione dà la riga per rimappare il nome nel bundler; la violazione è «una o più» di `script-src` per `eval` e la documentazione dà i valori esatti da filtrare nei rapporti CSP e ripete che `'unsafe-eval'` non serve (AD-19).

Aggiungere (docs utente: «validare con il nucleo JS»):

**E** le docs utente danno la riga da aggiungere al bundler per rimappare il nome dei pacchetti npm che contengono «topictoast», e dicono che le mappe dei sorgenti dell'ospite sono escluse dal controllo di FR-44

**E** le docs utente nominano le violazioni attese (una o più, di `script-src` per `eval`, dai `new Function` di `@emnapi/runtime`), danno i valori esatti da filtrare nei rapporti CSP e ripetono che `'unsafe-eval'` non serve

### 11. Storia 6.1 ed Epic 6: prerequisito Safari e telefoni

Testo attuale di «Bloccata da» (Epic 6): «S-4; skill del kit (AD-15); contratto pubblico del kit (AR-117); AR-104 (npm e validatore nativo).» Il blocco di Safari macOS, Safari iOS e Chrome Android è solo nel paragrafo «Prima della storia 6.1» e nel testo del criterio, non tra i blocchi dell'epica. La domanda aperta della spine (proprietario Marco) chiede caricamento, CSP, esiti identici, avvio e memoria iniziale con lo stack di napi-build (64,5 MB), anche con due kit nella stessa pagina, su dispositivi veri.

Sostituisce la riga con: `**Bloccata da:** S-4; Safari macOS, Safari iOS e Chrome Android misurati su dispositivi veri (domanda aperta della spine: caricamento, CSP, esiti identici, avvio e memoria iniziale di 64,5 MB, anche con due kit nella stessa pagina); skill del kit (AD-15); contratto pubblico del kit (AR-117); AR-104 (npm e validatore nativo).`

E nel criterio del caricamento, dopo «(Safari e telefoni misurati prima di questa storia)»:

**E** su Safari macOS, Safari iOS e Chrome Android la misura dà caricamento, CSP, esiti identici al nativo, avvio ≤ 100 ms e memoria iniziale accettabile, anche con due kit nella stessa pagina; un fallimento di memoria (`RangeError`) dà il codice di C-7 del rilievo 3

### 12. Storia 6.1: è ancora una storia sola? Proposta di scissione (da decidere)

La 6.1 oggi contiene: una risorsa API del motore (ruolo «validazione», limite di frequenza con `Retry-After`, niente SQL, proiezione del contesto, parità di invio), la creazione di `packages/validator` (build wasm e nativo, peso nel gate, regole di build, stack), il caricamento nel nucleo JS (istanza unica, CSP, FR-44), il ripiego con codice di C-7 e il test di parità a tre vie, più il prerequisito di tre browser. Sono tre lavori in tre posti (motore e protocollo; pacchetto e gate; nucleo JS), con una prova per l'utente che le attraversa tutte: troppo per un agente di sviluppo in una storia.

Proposta (non è una decisione):

- **A, «Risorsa di validazione a secco dei documenti e contesto proiettato»**: Epic 4, dopo 4.4 (le funzioni rese disponibili esistono già). Porta i rilievi 4 e 6 e il test a due tenant. Prova: `curl` con il JWT di «acme» sulla risorsa; stesso esito dell'invio senza salvare; oltre il limite `Retry-After`. Conseguenza di numerazione: 4.5…4.9 diventano 4.6…4.10 (e le citazioni nei testi), le storie totali passano da 92 a 94 con B e C; in alternativa la storia entra in Epic 6 come 6.1 e il resto scala (6.1→6.2 …), che costringe l'API del motore ad aspettare l'epica del kit.
- **B, «Pacchetto `packages/validator` e validatore nel browser»**: Epic 6, prima storia (o Epic 5 se serve il nativo per Node prima). Porta i rilievi 2 (parte wasm), 7, 8, 9, 10, 11 e il caricamento. Prova: la pagina HTML semplice con CSP che consente il wasm.
- **C, «Validazione con ripiego sull'API nel nucleo JS»**: Epic 6, dopo B e A. Porta il rilievo 3, il test di parità a tre vie (5) e la cadenza delle chiamate; prova: la stessa pagina senza `'wasm-unsafe-eval'`.

Costo del rinvio: con tre storie la numerazione dell'Epic 6 va da 6.1…6.7 a 6.1…6.9 e le «Epiche da ricontrollare» della riga S-4 non cambiano, salvo aggiungere la 4.

### 13. «Prima della storia 6.1», riga di S-4 e «Dove si chiudono le Open Questions»

Testo attuale della riga S-4: «... soglie ≤ 800 KB gzip e avvio ≤ 100 ms; ripiego sull'API con il wasm vietato; limiti di profondità prima del parser; dialetto SQL in `crates/stream-sql`» con epiche da ricontrollare «2, 6, 11, 12». Manca che il ripiego è una risorsa a secco nuova nel ruolo «validazione» con limite proprio e il contesto proiettato (toccano le epiche 1, 4), e la costante unica (Epic 1, storia 1.4). Il paragrafo «Prima della storia 6.1» non cita le Open Questions nuove (nome e forma della risorsa, cadenza, distinzione CSP/altri errori, valori di profondità, stack e versioni di napi-build, libreria cron). La tabella «Dove si chiudono ...» non ha righe per queste.

Sostituisce «2, 6, 11, 12» con «1, 2, 4, 6, 9, 11, 12». Aggiungere alla tabella «Dove si chiudono ...»:

| Risorsa a secco dei documenti: nome, forma, limite di frequenza e cadenza delle chiamate dall'editor (AD-12) | storia della risorsa a secco (rilievo 12, A) o 6.1 |
| Wasm vietato o caricamento fallito: come distinguere CSP da `.wasm` danneggiato, rete o memoria, e codici di C-7 per l'ospite (AD-11) | storia del ripiego nel nucleo JS (6.1 o C) |
| Valori della costante dei limiti di profondità, conteggio, stack minimo del nativo (AD-11) | Epic 1, storia 1.4 |
| Stack del wasm e versioni di napi-rs (napi-build 2.7.0, emnapi 1.x) (AD-11) | storia che crea `packages/validator` |
| Libreria cron del validatore (AD-11) | Epic 9, storia 9.1 |
| Safari e telefoni non misurati (AD-11, AD-19) | blocco dell'Epic 6 (rilievo 11) |
| Elenco chiuso dei tipi di colonna degli stream (AD-13, AD-16) | Epic 11, storia 11.1 |

e nel paragrafo «Prima della storia 6.1» aggiungere dopo «Android misurati su dispositivi veri»: «nome, forma e limite della risorsa a secco dei documenti, e distinzione tra CSP e altri fallimenti del caricamento, nella spec della storia che li usa».

### 14. Storia 12.1: validazione dell'editor quando il wasm è vietato

Testo attuale: «**E** gli esiti sono gli stessi dell'invio al motore (FR-4), e il lavoro resta solo nel kit». Con il wasm vietato l'editor passa dalla risorsa a secco, con limite di frequenza proprio e `Retry-After`; la cadenza (a ogni modifica o dopo una pausa) è un'Open Question del nucleo JS. Senza un criterio, un editor può perdere gli errori o martellare l'API.

Aggiungere a 12.1:

**Dato** una pagina ospite senza `'wasm-unsafe-eval'` e un tenant che modifica il grafo
**Quando** l'editor valida tramite la risorsa a secco e riceve il codice di C-7 con `Retry-After`
**Allora** l'editor attende e riprova senza perdere le modifiche e senza segnalare il documento come valido, e non supera la cadenza fissata nella spec del nucleo JS
**E** gli esiti restano gli stessi dell'invio e del validatore del browser

### 15. Storia 8.2: contesto con nomi di segreti senza valori

Testo attuale: «AD-4, AD-8 (`$secrets` vietato nei documenti), AD-11» e criteri sul rifiuto all'invio. La spine dice che il contesto contiene «i nomi dei segreti senza valori»; 6.1 rimanda i segreti all'Epic 8 ma nessun criterio dell'Epic 8 li porta nel contesto proiettato.

Aggiungere a 8.2:

**Dato** i segreti del tenant «acme»
**Quando** il nucleo JS legge il contesto di validazione
**Allora** contiene i nomi dei segreti di «acme» e mai i loro valori, e nessun nome di segreti di altri tenant
**E** nativo, wasm e risorsa a secco danno lo stesso esito su un segreto mancante (test di parità, storia 6.1)

---

## Bassa

### 16. Storia 2.1: allineata, due ritocchi

Corrisponde alla spine (limiti di profondità prima del parser, costrutti elencati, funzioni jq anche contro gli 800 KB). Due note: il criterio dice «fino a 10.000 livelli e oltre» ma non «al limite e appena oltre» né che il codice è lo stesso nativo e wasm, e il valore del limite jq lo fissa 1.4 (rilievo 2), non 2.1. Aggiungere:

**E** un'espressione esattamente al limite è accettata o rifiutata per altri motivi, una appena oltre dà il codice del limite, con lo stesso esito sul nativo (stack ridotto) e nel wasm

### 17. Storia 11.2: allineata

Il testo corrisponde a AD-16 e al glossario: `crates/stream-sql` (crate puro, mai dipendenza del dominio né di `crates/napi`). Solo un ritocco: la spine lo vuole anche mai dipendenza del client e usato solo da `crates/engine`, coperto da `purity.rs`. Aggiungere:

**E** `crates/stream-sql` è coperto dal test `purity.rs` (nessuna dipendenza dal resto del workspace, nessun I/O) e lo usa solo `crates/engine`, mai dominio, `crates/napi` o client

### 18. Storia 9.1: libreria cron nel validatore

«un'espressione non valida o un intervallo sotto il minimo dell'installazione sono rifiutati all'invio» è corretto, ma la Open Question «Libreria cron del validatore» (S-4 ha provato croner 4.0.3 con `jiff`, candidato) è per «la prima storia che valida `schedule`», cioè 9.1, e il peso del wasm si ricontrolla con la libreria scelta. Aggiungere:

**E** la libreria cron scelta compila anche per `wasm32-wasip1`, valida la stessa espressione nel browser con lo stesso esito del nativo e il peso del validatore resta ≤ 800 KB (gate di `packages/validator`)

### 19. Storia 5.2: stessi errori dal validatore nativo

Il criterio «riceve gli stessi errori di validazione di un documento inviato a mano» non dice che l'SDK TS usa il validatore nativo di `packages/validator` (AD-16, AD-11) e non una seconda implementazione. Aggiungere:

**E** l'SDK TypeScript valida con il nativo di `packages/validator`, con gli stessi codici e percorsi del motore (parità, storia 6.1)

---

## Controllato e coerente

- Storia 2.1: «Rispetta» e il criterio di profondità coerenti con AD-11 (salvo rilievo 16).
- Storia 11.2: coerente con AD-13, AD-16 e il glossario (salvo rilievo 17); 11.3 e 12.3 coerenti con «il SQL lo valida solo il ruolo ausiliario».
- Riga S-4: il contenuto citato è corretto, mancano solo i rimandi del rilievo 13. AR-107 chiusa correttamente.
- Storie 6.4, 7.1, 2.2: la citazione di AD-11 resta corretta, nessuna modifica.

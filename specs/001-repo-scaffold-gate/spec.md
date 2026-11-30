# Specifica della funzionalità: repository pronto con il gate verde

**Ramo della funzionalità**: `001-repo-scaffold-gate`

**Creata**: 2026-11-29

**Stato**: bozza

**Ingresso**: storia 1.1 delle epiche («Repository pronto con il gate verde»), con i requisiti di
architettura AR-1…AR-6, AR-78, AR-80, AR-82, AR-110 (controlli del pre-push), le regole AD-14,
AD-15 e AD-16 della spine e i principi III e VIII della costituzione.

## Chiarimenti

### Sessione 2026-11-30

- D: Quale dei due binari (motore e CLI) si chiama `topictoast`? → R: il motore si chiama
  `topictoast`; per la CLI Marco propone `tcli`, deciso nella storia della CLI.
- D: Dove stanno utente e password dei servizi dell'ambiente di sviluppo? → R: in un file `.env`
  non committato; nel repository solo un esempio con i nomi delle variabili, senza valori usabili.
- D: Quali avvisi dell'audit delle dipendenze Rust bloccano il push? → R: tutti: vulnerabilità,
  crate non più mantenuti, codice segnalato come non sicuro («unsound») e versioni ritirate.
- D: Restano le tre regole proposte in conseguenza (password dei contenitori di prova generate a
  ogni esecuzione; avviso senza correzione ignorato solo con una voce committata approvata da
  Marco; test di purezza anche sulle dipendenze di sviluppo)? → R: sì, tutte e tre.
- D (piano): Il bus nel contenitore richiede seccomp disattivato e memoria bloccabile senza limite:
  cosa si usa in sviluppo e nei test? → R: seccomp disattivato solo per Iggy, solo sviluppo e test;
  l'installazione vera è una domanda aperta.
- D (piano): La regola delle due settimane vale anche per le dipendenze transitive? → R: sì, con il
  lockfile risolto con una data limite.

## Scenari utente e prove *(obbligatorio)*

L'utente di questa storia è chi sviluppa topictoast (Marco e gli agenti che scrivono il codice),
non chi usa il prodotto. Per questo gli strumenti (gate, hook, ambiente di sviluppo) sono il
requisito stesso e compaiono per nome.

### Storia utente 1 — Gate verde da un clone pulito (Priorità: P1)

Chi sviluppa clona il repository, attiva gli hook e lancia il gate del progetto: il gate passa
senza altri passi, e il binario del motore risponde con la sua versione.

**Perché questa priorità**: ogni storia successiva parte da qui; senza un gate verde nessuna
storia si può chiudere.

**Prova indipendente**: da un clone pulito, attivare gli hook e lanciare i comandi del gate di
CLAUDE.md; passano tutti e il binario del motore stampa la sua versione.

**Scenari di accettazione**:

1. **Dato** un clone pulito con gli hook attivi, **Quando** si esegue il gate di CLAUDE.md,
   **Allora** passano formattazione, analisi statica senza avvisi, test e documentazione senza
   avvisi.
2. **Dato** il workspace costruito, **Quando** si chiede al binario del motore la sua versione,
   **Allora** stampa la versione del workspace ed esce con codice 0.
3. **Dato** un item pubblico senza documentazione, **Quando** si esegue il gate, **Allora** il
   gate fallisce nominando l'item. (Il gate vede la documentazione mancante, non la lingua: che sia
   in italiano lo controlla la revisione.)

---

### Storia utente 2 — Regole di dipendenza imposte dal primo giorno (Priorità: P1)

Le regole di dipendenza della spine (crate puri senza I/O, nessun crate puro che dipende da un
altro crate del workspace vietato) sono controllate da un test che fallisce con un messaggio che
nomina il crate e la dipendenza.

**Perché questa priorità**: la purezza del dominio è un principio non negoziabile (costituzione
III); se non è imposta dal primo commit, si rompe in silenzio.

**Prova indipendente**: aggiungere per prova a un crate puro un runtime async (o un client HTTP, o
un driver di database, o un crate vietato del workspace) e lanciare i test: il test di purezza
fallisce nominando crate e dipendenza; togliendola torna verde.

**Scenari di accettazione**:

1. **Dato** il workspace con i crate puri, **Quando** uno di essi aggiunge un runtime async, un
   client HTTP o un driver di database, **Allora** il test di purezza fallisce nominando il crate
   e la dipendenza.
2. **Dato** il workspace, **Quando** un crate puro aggiunge una dipendenza da un crate del
   workspace che AD-16 vieta, **Allora** il test di purezza fallisce nominando i due crate.
3. **Dato** il workspace senza violazioni, **Quando** si lanciano i test, **Allora** il test di
   purezza passa.

---

### Storia utente 3 — Ambiente di sviluppo con un solo comando (Priorità: P2)

Chi sviluppa avvia con un solo comando il bus, Postgres e RustFS, senza profili né politiche di
riavvio, come chiede il progetto.

**Perché questa priorità**: serve dalla storia del primo avvio in poi; questa storia lo prepara e
lo prova.

**Prova indipendente**: creare una volta il file `.env` dall'esempio del repository, poi avviare
l'ambiente di sviluppo; i tre servizi partono e rispondono; fermarlo li ferma tutti.

**Scenari di accettazione**:

1. **Dato** il file dell'ambiente di sviluppo del repository e un `.env` completo, **Quando** lo
   sviluppatore lo avvia, **Allora** partono il bus scelto dall'ADR del bus, Postgres e RustFS,
   nelle versioni della spine, raggiungibili solo da `127.0.0.1`.
2. **Dato** il file dell'ambiente di sviluppo, **Quando** lo si legge, **Allora** non contiene
   profili, politiche di riavvio né password.
3. **Dato** un `.env` mancante o senza una credenziale, **Quando** lo sviluppatore avvia
   l'ambiente, **Allora** non parte nessun servizio e il messaggio nomina la variabile mancante.

---

### Storia utente 4 — Impalcatura degli scenari BDD (Priorità: P2)

Esiste uno scenario d'esempio in italiano che avvia bus e database reali e il binario del motore
già costruito, come vuole il confine degli scenari della spine. Lo scenario è stato visto rosso
prima di diventare verde.

**Perché questa priorità**: ogni storia successiva comincia scrivendo scenari rossi (costituzione
II); l'impalcatura deve già funzionare.

**Prova indipendente**: lanciare gli scenari BDD; lo scenario d'esempio avvia i servizi reali e il
binario del motore come processo, e passa; la storia del commit mostra lo stesso scenario rosso
prima del codice.

**Scenari di accettazione**:

1. **Dato** lo scenario d'esempio in `features/`, in italiano con `# language: it`, **Quando** gira,
   **Allora** avvia bus e database reali con contenitori di prova e il binario del motore già
   costruito come processo separato, mai il motore dentro il test.
2. **Dato** la storia dei commit della funzionalità, **Quando** la si legge, **Allora** lo scenario
   d'esempio compare rosso prima del codice che lo fa passare.

---

### Storia utente 5 — Controlli del pre-push (Priorità: P3)

Prima di ogni push l'hook esegue, oltre al gate, i controlli di sicurezza decisi per il processo
(per esempio l'audit delle dipendenze Rust contro gli avvisi pubblicati).

**Perché questa priorità**: evita che una dipendenza con un avviso noto entri nel repository; è
utile da subito ma non blocca le altre parti.

**Prova indipendente**: lanciare l'hook di pre-push su un ramo pulito: esegue anche l'audit e
passa; con una dipendenza che ha un avviso pubblicato, fallisce nominandolo.

**Scenari di accettazione**:

1. **Dato** un push verso l'origine, **Quando** gira il pre-push, **Allora** esegue anche l'audit
   delle dipendenze Rust e fallisce se una dipendenza ha un avviso pubblicato di qualsiasi tipo
   (vulnerabilità, crate non più mantenuto, «unsound», versione ritirata) o una licenza fuori dalla
   lista della spine, nominandoli.
2. **Dato** il repository dopo questa storia, **Quando** lo si ispeziona, **Allora** le cartelle
   create sono solo quelle decise per questa storia (vedi FR-010).

---

### Casi limite

- **Valori estremi**: un item pubblico senza rustdoc in un crate qualsiasi fa fallire il gate, non
  solo nei crate puri; una dipendenza vietata arrivata in modo transitivo (attraverso un'altra
  dipendenza) fa fallire il test di purezza come una diretta.
- **Predefiniti risolti dopo la validazione**: la versione stampata dal binario è quella del
  workspace, non un valore scritto a mano in un secondo posto.
- **Ripetizioni**: lanciare il gate due volte di fila dà lo stesso esito; avviare due volte
  l'ambiente di sviluppo non crea servizi doppi.
- **Concorrenza**: due esecuzioni degli scenari BDD in parallelo non si contendono porte o
  contenitori (ognuna avvia i propri).
- **Hook non attivi**: senza `git config core.hooksPath .githooks` gli hook non girano; la guida per
  chi sviluppa lo dice come primo passo dopo il clone.
- **Spike**: le cartelle `spikes/` restano fuori dal workspace e dal gate anche dopo questa storia.
- **Porte occupate**: sulla macchina di sviluppo altri progetti usano già 3000, 3001, 8080 e 9000;
  l'ambiente di sviluppo pubblica i servizi solo su `127.0.0.1`, su porte non predefinite che si
  cambiano dal `.env`.
- **Avviso senza correzione**: un avviso dell'audit per cui non esiste una versione corretta si
  ignora solo con una voce nel file di configurazione dell'audit committato, con l'identificativo
  dell'avviso e il motivo, approvata da Marco; senza la voce il push resta bloccato.
- **Audit senza rete o non installato**: il pre-push fallisce dicendo la causa (database degli
  avvisi non aggiornabile, strumento mancante con il comando per installarlo); si salta solo con
  `SKIP_AUDIT=1`, come gli altri controlli dell'hook.
- **Immagini mancanti**: gli scenari BDD usano esattamente le immagini dell'ambiente di sviluppo
  (stessi tag); se un'immagine manca, il primo `cargo test` la scaricherebbe da solo, quindi Docker
  attivo con le immagini presenti è un prerequisito del gate, e un download chiede prima il
  permesso a Marco.

## Requisiti *(obbligatorio)*

### Requisiti funzionali

- **FR-001**: Il repository DEVE avere un workspace Cargo in `crates/` con almeno i crate puri
  `ows`, `domain`, `protocol` e il crate del motore `engine`; `spikes/` resta escluso dal workspace.
- **FR-002**: Il crate del motore DEVE produrre un solo binario, `topictoast`, che stampa la
  versione del workspace quando glielo si chiede.
- **FR-003**: Un test di purezza DEVE fallire, nominando crate e dipendenza, quando `ows`,
  `domain` o `protocol` dipendono, anche in modo transitivo, da un runtime async, un client HTTP,
  un driver di database o un crate del workspace vietato da AD-16; quando `crates/stream-sql`
  esiste, lo copre allo stesso modo. I crate vietati sono una lista per categoria scritta nel test
  (la costituzione parla di «dipendenze vietate»); contano le dipendenze di ogni tipo (normali, di
  build e di sviluppo).
- **FR-004**: La documentazione mancante su un item pubblico DEVE far fallire il gate
  (`missing_docs` attivo, documentazione generata senza avvisi); crate e moduli hanno la
  documentazione di modulo in italiano.
- **FR-005**: Il gate di CLAUDE.md DEVE passare da un clone pulito con gli hook attivi.
- **FR-006**: Il repository DEVE avere un solo file dell'ambiente di sviluppo che avvia insieme bus
  (Apache Iggy server-0.10.0, ADR del bus), Postgres 18.7 e RustFS 1.0.4 (versioni dello Stack
  della spine), senza profili né politiche di riavvio. Utenti e password vengono da un file `.env`
  non committato (in `.gitignore`); il repository ha solo un esempio con i nomi delle variabili e
  nessun valore usabile; una credenziale mancante ferma l'avvio nominandola (Marco, 2026-11-30).
  I servizi ascoltano solo su `127.0.0.1`, su porte non predefinite scritte nel file
  dell'ambiente, che il `.env` può cambiare. Il contenitore del bus, e solo lui, gira con seccomp
  disattivato e memoria bloccabile senza limite: Iggy 0.10 senza seccomp disattivato esce subito
  («io_uring Permission Denied», misurato il 2026-11-30); vale per sviluppo e test (Marco,
  2026-11-30), l'installazione vera si decide in una domanda aperta della spine.
- **FR-007**: Il pre-push DEVE eseguire anche l'audit delle dipendenze Rust (AR-110) e fallire con
  una dipendenza che ha un avviso pubblicato di qualsiasi tipo: vulnerabilità, crate non più
  mantenuto, «unsound», versione ritirata (Marco, 2026-11-30). Lo stesso controllo verifica le
  licenze di tutto il lockfile, dipendenze di sviluppo comprese, contro la lista della sezione Stack
  della spine, che chiede licenze e avvisi in automatico nel pre-push con lo strumento fissato da
  questa storia.
- **FR-008**: Il repository DEVE avere l'impalcatura degli scenari BDD con cucumber-rs e uno scenario
  d'esempio in italiano (`# language: it`) che avvia bus e database reali con contenitori di prova e
  il binario del motore già costruito come processo, mai il motore dentro il test (AD-14). Le
  password dei contenitori di prova si generano a ogni esecuzione, mai scritte nel codice.
- **FR-009**: Lo scenario d'esempio DEVE essere visto rosso prima del codice che lo fa passare, con
  la prova nella storia dei commit.
- **FR-010**: Questa storia DEVE creare solo i crate puri `ows`, `domain`, `protocol` e il crate
  del motore `engine`. Ogni altro crate (`adapters`, `sdk`, `cli`, `napi`, `bench`, `stream-sql`),
  `packages/` e `dashboard/` nascono con la prima storia che li usa (Marco, 2026-11-30: vale la
  storia, i requisiti di architettura AR-2 e AR-3 si correggono).
- **FR-011**: Ogni identificatore nuovo è in inglese e segue `docs/glossary.md`; commenti e
  rustdoc sono in italiano (costituzione VIII).
- **FR-012**: Le dipendenze nuove sono fissate a una versione esatta pubblicata da almeno due
  settimane, con licenze ammesse dalla sezione Stack della spine. La regola delle due settimane vale
  anche per le dipendenze transitive: il lockfile si risolve con una data limite di oggi meno 14
  giorni (Marco, 2026-11-30).

### Entità chiave

- **Workspace**: l'insieme dei crate Rust del prodotto; porta la versione unica che il binario
  stampa.
- **Crate puro**: un crate che non fa I/O e non dipende da runtime async, client HTTP, driver di
  database né da crate del workspace vietati; oggi `ows`, `domain`, `protocol`.
- **Ambiente di sviluppo**: i servizi esterni che il motore userà (bus, Postgres, RustFS),
  avviati insieme da un solo file.
- **Scenario d'esempio**: il primo scenario BDD, che prova l'impalcatura e il confine degli scenari.

## Criteri di successo *(obbligatorio)*

### Risultati misurabili

- **SC-001**: Da un clone pulito, con Docker attivo e le immagini già presenti, chi sviluppa arriva
  al gate verde con al massimo due comandi oltre al clone (attivare gli hook, lanciare il gate).
- **SC-002**: Il 100 % delle violazioni di purezza provate (runtime async, client HTTP, driver di
  database, crate vietato, diretta o transitiva) fa fallire il test nominando crate e dipendenza.
- **SC-003**: Dopo aver creato una volta il `.env`, l'ambiente di sviluppo avvia i tre servizi con
  un solo comando, e tutti rispondono entro 2 minuti su una macchina di sviluppo con le immagini
  già presenti.
- **SC-004**: Lo scenario d'esempio passa in modo ripetibile: 5 esecuzioni di fila danno lo stesso
  esito.
- **SC-005**: Un item pubblico senza documentazione fa fallire il gate nel 100 % dei casi provati.

## Assunzioni

- Il binario del motore si chiama `topictoast` (un solo binario costruito da `crates/engine`,
  AD-15, AD-16; deciso da Marco il 2026-11-30). Il nome della CLI (proposta di Marco: `tcli`) si
  decide nella storia della CLI.
- Postgres dell'ambiente di sviluppo è 18.7, la versione minima supportata e già presente sulla
  macchina; 19.0 entra quando una storia la prova. L'utente Postgres del `.env` è l'amministratore
  del contenitore: l'utente dell'applicazione, senza superutente né `BYPASSRLS` (costituzione V),
  arriva con la storia dell'adattatore Postgres.
- RustFS 1.0.4 non è presente sulla macchina (c'è solo una beta, che non lo sostituisce): il
  download chiede il permesso a Marco prima della prova dell'ambiente di sviluppo.
- L'audit delle dipendenze usa uno strumento installato da crates.io a una versione fissata
  (cargo-deny, scelto nel piano perché copre avvisi e licenze); il suo database degli avvisi si
  aggiorna da GitHub al momento del pre-push, con il permesso di Marco per il download.
- Lo scenario d'esempio prova solo l'impalcatura: avvia i servizi e il binario, e controlla la
  versione stampata; i contratti veri dell'API arrivano con le storie successive.
- Le immagini dei contenitori (bus, Postgres, RustFS) si scaricano con il permesso di Marco quando
  non sono già presenti sulla macchina.
- I controlli del pre-push che dipendono da npm (`npm ci --ignore-scripts`) arrivano con la prima
  storia che crea un workspace npm.
- La toolchain Rust è quella dello Stack della spine (1.99.1).

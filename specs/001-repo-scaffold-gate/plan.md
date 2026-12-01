# Piano di implementazione: repository pronto con il gate verde

**Ramo**: `001-repo-scaffold-gate` | **Data**: 2026-11-30 | **Spec**: [spec.md](./spec.md)

**Ingresso**: la spec della storia 1.1, chiarita il 2026-11-30, più due decisioni di Marco prese
durante il piano (2026-11-30): seccomp disattivato solo per il contenitore di Iggy, in sviluppo e
nei test; regola delle due settimane estesa alle dipendenze transitive con un lockfile risolto con
una data limite.

## Sintesi

Workspace Cargo con quattro crate: tre puri e vuoti (`ows`, `domain`, `protocol`, con la sola
documentazione di crate) e il motore, che costruisce il binario `topictoast` e stampa la versione
del workspace. Toolchain 1.99.1 fissata nel repository, `missing_docs` attivo per tutto il
workspace, test di purezza che legge il grafo con `cargo tree`, impalcatura BDD con cucumber-rs e
testcontainers e uno scenario d'esempio in italiano, ambiente di sviluppo con `compose.yaml` e un
`.env` non committato, pre-push con `cargo deny` per avvisi e licenze, lockfile risolto con la data
limite di oggi meno 14 giorni. Il primo compito risolve il lockfile e lancia l'audit nel modo più
severo prima di scrivere codice: i risultati vanno a Marco.

## Contesto tecnico

**Linguaggio/versione**: Rust 1.99.1, edition 2024, fissato in `rust-toolchain.toml` con
`rustfmt` e `clippy` (già installati per 1.99.1).

**Dipendenze principali**: solo dipendenze di sviluppo, nel crate del motore:
`cucumber =0.23.0` (2026-04-23), `testcontainers =0.28.0` (2026-08-06),
`tokio =1.54.1` (2026-10-21, feature `macros` e `rt-multi-thread`). Nessuna dipendenza nei crate
puri, nessuna dipendenza di produzione nel motore.

**Strumenti**: `cargo-deny =0.21.0` da crates.io (pubblicato il 2026-11-16 alle 14:28 UTC:
installabile dal 2026-11-30 alle 15:28 ora italiana); la toolchain nightly, già installata, solo per
generare il lockfile con `--publish-time`.

**Archiviazione**: nessuna.

**Test**: `cargo test`: test di unità della funzione che trova le violazioni di purezza, controllo
reale del grafo, scenari BDD in un test con `harness = false`.

**Piattaforma**: Linux x86_64 di sviluppo, Docker attivo con le immagini presenti.

**Tipo di progetto**: workspace Rust (tre librerie e un binario); nessun servizio in ascolto.

**Obiettivi di prestazione**: i tre servizi dell'ambiente di sviluppo rispondono entro 2 minuti
(criterio SC-003); nessun altro.

**Vincoli**: dipendenze pubblicate da almeno due settimane, anche le transitive (Marco,
2026-11-30); licenze della sezione Stack della spine, controllate anche sulle dipendenze di
sviluppo; nessun download senza permesso salvo i crate da crates.io; niente Python.

**Scala**: 4 crate, 1 scenario, 296 pacchetti del registro nel lockfile candidato, quasi tutti
portati dalle dipendenze di sviluppo.

## Controllo della costituzione

*Gate prima della fase 0; ricontrollato dopo la fase 1: stesso esito.*

| Principio | Esito | Come lo rispetta |
| --- | --- | --- |
| I. Architettura decisa prima del codice | passa | spine accettata; il piano rispetta le regole del confine degli scenari, del layout e della direzione delle dipendenze (AD-14, AD-15, AD-16) |
| II. BDD prima, TDD dentro | passa | `features/engine/version.feature` scritto e visto rosso prima di `main`, con il commit rosso nella storia; TDD sulla funzione che trova le violazioni di purezza |
| III. Dominio esagonale puro | passa | test di purezza dal primo commit; nessuna porta ancora, perché non c'è codice di dominio |
| IV. Confini stretti | passa | argomenti letti come `OsString` (nessun panic con argomenti non UTF-8); argomento sconosciuto = messaggio e codice 2; password dei contenitori di prova generate a ogni esecuzione; credenziali dell'ambiente di sviluppo solo nel `.env` |
| V. Dati tipizzati | non si applica | nessun dato |
| VI. Semplicità | passa | argomenti con la libreria standard (niente `clap` per un solo flag); `cargo tree` invece di una dipendenza per il grafo; `GenericImage` invece di `testcontainers-modules`; un solo strumento per avvisi e licenze |
| VII. Niente Python | passa | hook in bash, test in Rust |
| VIII. Codice in inglese, commenti in italiano | passa | identificatori in inglese, rustdoc e messaggi per l'utente in italiano, messaggi degli hook in inglese; il glossario riceve i concetti nuovi prima dell'uso |

**Candidato macro: no**, perché non c'è cablaggio ripetuto: un binario con un flag, una tabella di
regole di purezza, uno scenario. Le macro d'attributo di cucumber sono della libreria.

Nessuna violazione, quindi nessuna deroga scritta. Seccomp disattivato per Iggy non tocca un
principio: è una decisione di Marco per sviluppo e test, con una domanda aperta per l'installazione
vera (scadenza: la spec della storia del primo avvio).

## Struttura del progetto

### Documentazione (questa storia)

```text
specs/001-repo-scaffold-gate/
├── spec.md
├── plan.md              # questo file
├── research.md          # fase 0
├── data-model.md        # fase 1
├── quickstart.md        # fase 1: le prove della storia
├── contracts/
│   ├── cli-version.md       # il binario `topictoast --version`
│   └── dev-environment.md   # compose, `.env`, controlli del pre-push
└── tasks.md             # dopo, con speckit-tasks
```

### Codice (radice del repository)

```text
Cargo.toml               # workspace: members crates/*, exclude spikes, versione 0.1.0, lint missing_docs
Cargo.lock               # risolto con la data limite (oggi meno 14 giorni)
rust-toolchain.toml      # 1.99.1 con rustfmt e clippy
deny.toml                # avvisi: tutti bloccano; licenze: lista della Stack, anche sulle dipendenze di sviluppo
compose.yaml             # Iggy server-0.10.0, Postgres 18.7, RustFS 1.0.4; solo 127.0.0.1
.env.example             # nomi delle variabili, nessun valore usabile
crates/ows/              # Cargo.toml, src/lib.rs (solo la documentazione di crate)
crates/domain/           # Cargo.toml, src/lib.rs, tests/purity.rs
crates/protocol/         # Cargo.toml, src/lib.rs
crates/engine/           # Cargo.toml ([[bin]] topictoast, [[test]] bdd con harness = false),
                         # src/main.rs, tests/bdd.rs
features/engine/version.feature
.githooks/pre-push       # più `cargo deny check advisories licenses`, saltabile con SKIP_AUDIT=1
docs/glossary.md         # più le righe dei concetti nuovi
CLAUDE.md                # comando del lockfile con la data limite
docs/architecture/architecture-topictoast-2026-11-20/ARCHITECTURE-SPINE.md
                         # riga Stack di cargo-deny; domanda aperta su seccomp per Iggy
```

**Decisione sulla struttura**: il layout della spine, ridotto ai quattro crate decisi da Marco. Il
test di purezza sta in `crates/domain`, il crate che la costituzione nomina. Lo scenario sta nei test
di `crates/engine`, perché solo lì Cargo dà il percorso del binario già costruito
(`CARGO_BIN_EXE_topictoast`), come chiede il confine degli scenari.

## Ordine di lavoro

1. **Lockfile e audit prima del codice.** Manifest dei quattro crate con le dipendenze di sviluppo,
   lockfile con la data limite, cargo-deny installato, `cargo deny check advisories licenses` con la
   configurazione severa. I risultati vanno a Marco prima di continuare. Atteso (ipotesi):
   `humantime 2.4.0` «non più mantenuto», portato da cucumber; `chrono 0.4.45` è nel lockfile ma
   fuori dal grafo attivo. Ogni eccezione è una voce con identificativo e motivo, approvata da Marco.
2. **Workspace, toolchain, lint.** Gate verde sui crate vuoti; prova che un item pubblico senza
   documentazione fa fallire il gate.
3. **Test di purezza.** TDD: la funzione che trova le violazioni, provata su testo d'esempio (diretta,
   transitiva, crate del workspace vietato, grafo pulito), rossa poi verde; poi il controllo reale sui
   crate puri.
4. **BDD rosso, poi verde.** Feature, passi e mondo dello scenario; il binario che non stampa nulla
   fa fallire lo scenario: commit rosso. Poi `main`: commit verde.
5. **Ambiente di sviluppo.** `compose.yaml` e `.env.example`; prova con le immagini (RustFS dopo il
   permesso di Marco).
6. **Pre-push e documenti.** `cargo deny` nel pre-push; glossario. In CLAUDE.md:
   - la regola delle dipendenze dice che dopo ogni modifica alle dipendenze (anche un `cargo add`,
     che risolve senza data limite) il lockfile si rigenera con il comando della data limite;
   - l'elenco dei controlli del pre-push aggiunge avvisi e licenze, saltabili con `SKIP_AUDIT=1`;
   - il prompt del subagente Sonnet aggiunge la stessa regola del lockfile.

   Nella spine, fatto dalla sessione principale (non dal subagente) con `memlog.py` e poi
   `lint_spine.py`: riga Stack di cargo-deny 0.21.0 e domanda aperta su seccomp per Iggy
   nell'installazione vera, con scadenza la spec della storia del primo avvio.
7. **Chiusura.** ponytail-review sul diff, gate, prove del quickstart, PR.

## Limiti noti (ponytail)

- **Lista dei crate vietati per nome:** non vede un crate nuovo della stessa categoria. Via d'uscita:
  una lista dei crate ammessi per i crate puri, quando le loro dipendenze crescono.
- **`--publish-time` è instabile nella nightly:** se cambia nome o sparisce, il comando in CLAUDE.md va
  aggiornato. Via d'uscita: un controllo delle date di pubblicazione dal registro.
- **Contenitori rimasti dopo un test ucciso** (per esempio dal tempo massimo del pre-push): hanno
  l'etichetta `topictoast.test=bdd` e si rimuovono filtrando quella, mai altri contenitori.
- **Seccomp disattivato per Iggy**, solo in sviluppo e nei test; l'installazione vera si decide nella
  domanda aperta.
- **Versione del workspace 0.1.0:** il tag di fine sprint deve coincidere; aggiornarla è un passo di
  fine sprint.

## Tracciamento della complessità

Nessuna violazione della costituzione da giustificare.

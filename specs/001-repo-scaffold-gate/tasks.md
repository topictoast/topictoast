# Compiti: repository pronto con il gate verde

**Ingresso**: documenti di progetto in `specs/001-repo-scaffold-gate/` (spec, piano, ricerca,
modello dei dati, contratti, prove).

**Test**: richiesti dalla costituzione (BDD prima, TDD dentro): lo scenario d'esempio è rosso prima
del codice, con un commit rosso; la funzione di purezza nasce in TDD.

**Chi esegue**: **[principale]** = sessione principale (decisioni, download, documenti di processo,
spine, prove, PR); **[sonnet]** = subagente Sonnet in un worktree con il suo `CARGO_TARGET_DIR` su
`/home`, con il prompt minimo di CLAUDE.md e lo skill ponytail (livello full).

**Docs utente**: nessuna. La storia non è una funzione per chi usa topictoast (epiche, storia 1.1:
«Docs utente: nessuna»), quindi niente pagina in `docs/user/`.

## Formato: `[ID] [P?] [Storia] Descrizione`

- **[P]**: si può fare in parallelo (file diversi, nessuna dipendenza da compiti aperti).
- **[US1]…[US5]**: la storia utente della spec.

---

## Fase 1: Preparazione e audit prima del codice

**Scopo**: workspace minimo, lockfile con la data limite e primo audit severo. Nessun codice di
prodotto finché Marco non ha visto i risultati dell'audit.

- [ ] T001 [principale] Portare la storia 1.1 a `in-progress` in `_bmad-output/implementation-artifacts/sprint-status.yaml`
- [ ] T002 [principale] Scrivere i manifest del workspace: `Cargo.toml` alla radice (`[workspace]` con `resolver = "3"`, `members = ["crates/*"]`, `exclude = ["spikes"]`; `[workspace.package]` con `version = "0.1.0"`, `edition = "2024"`, `rust-version = "1.99.1"`, `publish = false`; `[workspace.lints.rust] missing_docs = "warn"`), `rust-toolchain.toml` (`channel = "1.99.1"`, componenti `rustfmt` e `clippy`), `crates/ows/Cargo.toml`, `crates/domain/Cargo.toml`, `crates/protocol/Cargo.toml` (versione, edition e publish dal workspace, `[lints] workspace = true`, nessuna dipendenza) con `src/lib.rs` che contiene solo la documentazione di crate `//!` in italiano; `crates/engine/Cargo.toml` con `[[bin]] name = "topictoast"`, `[[test]] name = "bdd"` con `harness = false` e le dipendenze di sviluppo `cucumber = "=0.23.0"`, `testcontainers = { version = "=0.28.0", default-features = false }`, `tokio = { version = "=1.54.1", features = ["macros", "rt-multi-thread"] }`; `crates/engine/src/main.rs` con la sola documentazione `//!` e un `main` vuoto (lo scenario dovrà essere rosso)
- [ ] T003 [principale] Generare `Cargo.lock` con la data limite: `cargo +nightly -Z unstable-options generate-lockfile --publish-time "$(date -u -d '14 days ago' +%Y-%m-%dT%H:%M:%SZ)"`; poi `cargo build --locked --all-targets` con 1.99.1. Se `testcontainers` non compila senza le feature predefinite, togliere `default-features = false` e rigenerare
- [ ] T004 [principale] Dopo le 15:28 del 2026-11-30 (ora italiana): `cargo install cargo-deny --version 0.21.0 --locked`; confermare il flag `--locked` con `cargo deny --help`; scrivere `deny.toml` (`[advisories]`: `yanked = "deny"`, `unmaintained = "all"`, `unsound = "all"`; `[licenses]`: `allow` = la lista della sezione Stack della spine, `include-dev = true`, CC-BY-4.0 e PSF-2.0 non nella lista globale)
- [ ] T005 [principale] Audit severo: `cargo deny --locked check advisories licenses` (scarica il database degli avvisi da GitHub, permesso dato); output grezzo in `specs/001-repo-scaffold-gate/audit-dry-run.txt`; **fermarsi e portare i risultati a Marco** (atteso, ipotesi: `humantime 2.4.0` «non più mantenuto» via cucumber)
- [ ] T006 [principale] Per ogni eccezione approvata da Marco: voce `ignore` con `id` e `reason` in `deny.toml`; rilanciare l'audit fino a verde
- [ ] T007 [P] [principale] Aggiungere al glossario i concetti nuovi prima dell'uso in `docs/glossary.md`: purezza dei crate → `purity`; mondo dello scenario (stato condiviso dai passi) → `World`
- [ ] T008 [principale] Gate verde sui crate vuoti (fmt, clippy con `-D warnings`, test, doc con `-D warnings`); commit `build: cargo workspace with the pure crates and the engine, toolchain 1.99.1, lockfile with a two-week cutoff, cargo-deny config`

**Punto di controllo**: lockfile e audit approvati da Marco; il gate passa sui crate vuoti.

---

## Fase 2: Fondamenta

Nessun compito: la Fase 1 è già il prerequisito comune di tutte le storie.

---

## Fase 3: Storia utente 1 — Gate verde da un clone pulito (P1) 🎯 MVP

**Obiettivo**: il gate passa da un clone pulito e `topictoast --version` stampa la versione del
workspace (contratto in `contracts/cli-version.md`).

**Prova indipendente**: prove 1 e 2 di `quickstart.md`.

### Test prima del codice (rossi)

- [ ] T009 [US1] [principale] Scrivere lo scenario in italiano in `features/engine/version.feature` (`# language: it`): `Funzionalità: Versione del motore`; uno `Scenario` con `Dato il bus e il database avviati`, `Quando chiedo al motore la sua versione`, `Allora il motore stampa la versione del workspace ed esce con codice 0`
- [ ] T010 [US1] [sonnet] Scrivere l'impalcatura BDD in `crates/engine/tests/bdd.rs` (consegna anche la storia utente 4): runner cucumber con `fail_on_skipped` sulla cartella `features/` della radice; `World` con i contenitori e l'output del binario; passo «Dato»: `GenericImage` `apache/iggy:0.10.0` (`with_security_opt("seccomp=unconfined")`, `with_ulimit("memlock", -1, Some(-1))`, variabili `IGGY_ROOT_USERNAME`/`IGGY_ROOT_PASSWORD` casuali, `IGGY_TCP_ADDRESS=0.0.0.0:8090`, `IGGY_NODE_ADVERTISED_ADDRESS=localhost`, HTTP/QUIC/WebSocket spenti, pronto su stdout `server client listeners started`) e `postgres:18.7` (`POSTGRES_PASSWORD` casuale, healthcheck `pg_isready -h 127.0.0.1` con `WaitFor::healthcheck()`); password da 16 byte di `/dev/urandom` in esadecimale; porte dell'host casuali; etichetta `topictoast.test=bdd` su ogni contenitore; rimozione dei contenitori in un hook `after`; passo «Quando»: il binario già costruito da `env!("CARGO_BIN_EXE_topictoast")` avviato con `std::process::Command` e `--version`; passo «Allora»: stdout esatto `topictoast <CARGO_PKG_VERSION>\n` e codice 0. Rustdoc e commenti in italiano
- [ ] T011 [US1] [sonnet] Lanciare `cargo test -p engine --test bdd` e vederlo rosso perché il binario non stampa nulla (non per un errore dell'impalcatura); commit `test(bdd): example scenario of the engine version (red)`

### Implementazione

- [ ] T012 [US1] [sonnet] Scrivere `crates/engine/src/main.rs` secondo `contracts/cli-version.md`: argomenti con `std::env::args_os`; solo `--version` stampa `topictoast {CARGO_PKG_VERSION}` ed esce con 0; ogni altro caso stampa su stderr `uso: topictoast --version` ed esce con 2 (`std::process::ExitCode`); nessun `unwrap` sugli argomenti, nessun panic con argomenti non UTF-8
- [ ] T013 [US1] [sonnet] Scenario verde e gate verde; commit `feat(engine): topictoast binary prints the workspace version`

**Punto di controllo**: storia utente 1 provabile da sola (prove 1 e 2 del quickstart).

---

## Fase 4: Storia utente 2 — Regole di dipendenza imposte dal primo giorno (P1)

**Obiettivo**: il test di purezza fallisce nominando crate, dipendenza, categoria e se è diretta o
transitiva (regole in `data-model.md`, metodo in `research.md`, R5).

**Prova indipendente**: prova 3 di `quickstart.md`.

### Test prima del codice (rossi)

- [ ] T014 [US2] [sonnet] In `crates/domain/tests/purity.rs`, test di unità rossi per una funzione pura che riceve il nome del crate puro e l'output di `cargo tree --prefix depth --format {p}` e restituisce le violazioni; casi su testo d'esempio: runtime async diretto, client HTTP transitivo, driver di database transitivo, crate del workspace vietato (`domain` → `protocol`, `ows` → `domain`), `domain` → `ows` ammesso, grafo pulito senza violazioni, dipendenza vietata che compare due volte (un solo messaggio)

### Implementazione

- [ ] T015 [US2] [sonnet] Scrivere la funzione e la tabella delle regole nello stesso file: lista dei crate vietati per categoria (runtime async, client HTTP, driver di database), con un commento `ponytail:` sul limite della lista per nome e la via d'uscita; crate del workspace ammessi per crate puro; ogni violazione nomina crate puro, dipendenza, categoria, diretta o transitiva. Test di unità verdi
- [ ] T016 [US2] [sonnet] Nello stesso file, il controllo reale: per `ows`, `domain`, `protocol` (e `stream-sql` se esiste `crates/stream-sql`) lanciare `cargo tree --locked --offline -p <crate> -e normal,build,dev --prefix depth --format {p}` con `env!("CARGO")` dalla radice del workspace; se `cargo tree` fallisce, il test fallisce mostrando il suo stderr; commento `ponytail:` sul controllo limitato alla piattaforma dell'host (ricerca, R5)
- [ ] T017 [US2] [sonnet] Prova di rottura: `cargo add -p domain tokio@=1.54.1`, test rosso con il messaggio atteso, poi ripristino di `crates/domain/Cargo.toml` e `Cargo.lock`; commit `test(domain): purity test on the pure crates' dependency graph`

**Punto di controllo**: storie 1 e 2 funzionano ciascuna da sola.

---

## Fase 5: Storia utente 3 — Ambiente di sviluppo con un solo comando (P2)

**Obiettivo**: `docker compose up` avvia bus, Postgres e RustFS solo su `127.0.0.1`, con le
credenziali dal `.env` (contratto in `contracts/dev-environment.md`, variabili in `data-model.md`).

**Prova indipendente**: prova 5 di `quickstart.md`.

- [ ] T018 [P] [US3] [principale] `docker pull rustfs/rustfs:1.0.4` (permesso dato da Marco il 2026-11-30)
- [ ] T019 [P] [US3] [sonnet] Scrivere `compose.yaml` alla radice secondo il contratto: servizi `iggy` (seccomp disattivato e `memlock` senza limite solo qui), `postgres`, `rustfs`; porte `127.0.0.1:${IGGY_PORT:-18090}:8090`, `127.0.0.1:${POSTGRES_PORT:-15432}:5432`, `127.0.0.1:${RUSTFS_PORT:-19000}:9000`; credenziali con `${VARIABILE:?messaggio in italiano}`; nessun profilo, politica di riavvio, volume o healthcheck; commenti in italiano
- [ ] T020 [P] [US3] [sonnet] Scrivere `.env.example` con i nomi delle sei variabili delle credenziali vuoti e le tre porte commentate con il loro predefinito; verificare che `.env` resti ignorato da git
- [ ] T021 [US3] [principale] Prova 5 del quickstart: senza `.env` il compose si ferma nominando la variabile; con un `.env` di prova i tre servizi sono pronti entro 120 s; `docker compose down`; poi cancellare il `.env` di prova; commit `build: dev environment with Iggy, Postgres and RustFS on loopback, credentials from an uncommitted .env`

**Punto di controllo**: l'ambiente di sviluppo parte e si ferma con un comando.

---

## Fase 6: Storia utente 4 — Impalcatura degli scenari BDD (P2)

**Obiettivo**: l'impalcatura scritta in T010 è ripetibile, non si scontra con un'altra esecuzione e
non lascia contenitori.

**Prova indipendente**: prova 4 di `quickstart.md`.

- [ ] T022 [US4] [principale] Cinque esecuzioni di fila di `cargo test -p engine --test bdd` (`crates/engine/tests/bdd.rs`), tutte verdi; poi due esecuzioni in parallelo con due `CARGO_TARGET_DIR` già costruiti, entrambe verdi
- [ ] T023 [US4] [principale] Dopo le esecuzioni, `docker ps -a --filter label=topictoast.test=bdd` non mostra contenitori; `git log` mostra il commit rosso di T011 prima di quello verde di T013

---

## Fase 7: Storia utente 5 — Controlli del pre-push (P3)

**Obiettivo**: il pre-push blocca avvisi e licenze non ammesse (contratto in
`contracts/dev-environment.md`).

**Prova indipendente**: prova 6 di `quickstart.md`.

- [ ] T024 [US5] [sonnet] In `.githooks/pre-push`, dentro il blocco Cargo e dopo `cargo doc`: se `SKIP_AUDIT` non è `1`, controllare che `cargo-deny` esista (altrimenti fallire con il comando `cargo install cargo-deny --version 0.21.0 --locked` o `SKIP_AUDIT=1`), poi `cargo deny --locked check advisories licenses`, che fallendo ferma il push; messaggi in inglese come il resto dell'hook; aggiornare il commento d'intestazione con `SKIP_AUDIT=1`
- [ ] T025 [US5] [principale] Prova di `.githooks/pre-push`: l'hook fallisce con l'eccezione di T006 tolta per prova e passa con l'eccezione; il repository contiene solo le cartelle decise (`git ls-files | cut -d/ -f1 | sort -u`: niente `packages/` né `dashboard/`); commit `build(hooks): pre-push checks advisories and licenses with cargo-deny`

---

## Fase 8: Documenti di processo, spine e chiusura

- [ ] T026 [P] [principale] In `CLAUDE.md`: nella regola delle dipendenze, dopo ogni modifica alle dipendenze (anche `cargo add`) il lockfile si rigenera con il comando di T003, e una correzione di sicurezza più giovane di due settimane si fissa dopo con `cargo update -p <crate> --precise <versione>` citando l'avviso; nell'elenco degli hook, il pre-push aggiunge avvisi e licenze con `cargo deny`, saltabili con `SKIP_AUDIT=1`; nel prompt del subagente Sonnet, la stessa regola del lockfile
- [ ] T027 [P] [principale] Nella spine: memlog con `uv run _bmad/scripts/memlog.py append --workspace docs/architecture/architecture-topictoast-2026-11-20 --type version --text "…"` (cargo-deny 0.21.0, strumento di avvisi e licenze fissato dalla storia 1.1) e `--type question --text "…"` (seccomp disattivato per Iggy: misurato, deciso per sviluppo e test, installazione vera da decidere entro la spec della storia del primo avvio); riga Stack di cargo-deny e riga in Open Questions in `docs/architecture/architecture-topictoast-2026-11-20/ARCHITECTURE-SPINE.md`; poi `uv run .claude/skills/bmad-architecture/scripts/lint_spine.py` con 0 rilievi
- [ ] T028 [principale] `ponytail:ponytail-review` sul diff del ramo `001-repo-scaffold-gate` (`git diff main...`); applicare i tagli accettati
- [ ] T029 [principale] Gate completo e `cargo deny --locked check advisories licenses`, verdi
- [ ] T030 [principale] Prove 1–6 di `quickstart.md` dalla cartella di lavoro della storia, con l'esito scritto nella PR
- [ ] T031 [principale] PR con il modello dello skill `mattpocock-skills:pr`; controllo che commit e testo della PR non abbiano righe di attribuzione (`git log --format=%B main.. | grep -ciE 'co-authored|claude-session|generated with|claude\.ai/code'` = 0)
- [ ] T032 [principale] Dopo il merge: storia 1.1 a `done` in `_bmad-output/implementation-artifacts/sprint-status.yaml`; `git switch main && git pull && git branch -d 001-repo-scaffold-gate`

---

## Dipendenze e ordine

- **Fase 1** blocca tutto: niente codice prima del sì di Marco sull'audit (T005, T006).
- **Storia utente 1** (Fase 3) dopo la Fase 1. T009 prima di T010; T011 (commit rosso) prima di
  T012.
- **Storia utente 2** (Fase 4) dopo la Fase 1; indipendente dalla storia 1 (file diversi). Lo stesso
  subagente la fa dopo la storia 1 per non contendersi `Cargo.lock`.
- **Storia utente 3** (Fase 5) dopo la Fase 1; indipendente dalle altre.
- **Storia utente 4** (Fase 6) dopo la storia 1 (usa l'impalcatura di T010).
- **Storia utente 5** (Fase 7) dopo T006 (l'eccezione deve esistere).
- **Fase 8** alla fine; T026 e T027 possono partire prima, insieme alle fasi 4–7.

## Parallelismo

- T007 (glossario) in parallelo a T004–T006.
- T018 (download di RustFS) in parallelo alla storia 1.
- T019 e T020 in parallelo tra loro e con la storia 2: file diversi, nessuna dipendenza Rust.
- T026 e T027 in parallelo a qualsiasi fase dopo la 1.

Esempio per il subagente: un solo subagente Sonnet esegue in sequenza T010–T017, poi T019, T020 e
T024; la sessione principale intanto fa T018, T026 e T027.

## Strategia

1. **MVP**: Fase 1 + storia utente 1, cioè gate verde e binario che dice la versione, con lo scenario
   rosso visto prima.
2. Poi la purezza (storia 2), l'ambiente di sviluppo (storia 3), le verifiche dell'impalcatura
   (storia 4), il pre-push (storia 5).
3. Chiusura: documenti di processo, spine, revisione ponytail, gate, prove, PR.

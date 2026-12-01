# Ricerca: repository pronto con il gate verde

Ogni voce dice da dove viene: «misurata» (provata il 2026-11-30 su questa macchina, con un
workspace candidato fuori dal repository), «letta» (sorgente o documentazione alla versione
fissata), «ipotesi» (da provare nel compito indicato).

## R1. Strumento per avvisi e licenze: cargo-deny 0.21.0

- **Decisione:** `cargo-deny =0.21.0`, installato da crates.io, eseguito dal pre-push come
  `cargo deny --locked check advisories licenses`. Configurazione in `deny.toml`:
  - `[advisories]`: `yanked = "deny"`, `unmaintained = "all"`, `unsound = "all"`; vulnerabilità e
    notice sono sempre errori. Un'eccezione è una voce di `ignore` con `id` e `reason`, approvata da
    Marco (spec, chiarimenti del 2026-11-30).
  - `[licenses]`: `allow` = la lista della sezione Stack della spine; `include-dev = true`, perché il
    perimetro della spine è tutto il lockfile; CC-BY-4.0 e PSF-2.0 fuori dalla lista globale: entrano
    come eccezione per un singolo crate di sviluppo solo quando serve.
- **Perché:** la sezione Stack della spine chiede licenze e avvisi controllati in automatico nel
  pre-push, con lo strumento fissato dalla prima storia che aggiunge una dipendenza (questa). Uno
  strumento copre entrambe le cose; l'eccezione ha un campo `reason`.
- **Alternative scartate:** `cargo-audit` 0.23.0 (solo avvisi: per le licenze servirebbe un secondo
  strumento); `cargo-deny` 0.20.2 (più vecchia; la 0.21.0 passa la regola delle due settimane dal
  2026-11-30 alle 14:28 UTC).
- **Fonte:** letta (documentazione di cargo-deny al tag 0.21.0). **Misurata il 2026-12-01:** il flag
  `--locked` esiste (`cargo deny --help`); i quattro crate del workspace non hanno il campo `license`
  e risultano «unlicensed» finché `[licenses.private] ignore = true` non li esclude (hanno
  `publish = false`).
- **Download:** il database degli avvisi viene da GitHub (`RustSec/advisory-db`, scaricato con git):
  circa 48 MB la prima volta (dimensione del repository), poi solo le novità a ogni push. Permesso
  dato da Marco il 2026-11-30, anche per i push successivi.

## R2. Lockfile con la data limite

- **Decisione:** `cargo +nightly -Z unstable-options generate-lockfile --publish-time <oggi meno 14
  giorni, UTC>`; build e test con 1.99.1. Per una correzione di sicurezza più giovane di due
  settimane: dopo la generazione, `cargo update -p <crate> --precise <versione>`, citando l'avviso nel
  commit.
- **Perché:** Marco ha esteso la regola delle due settimane alle dipendenze transitive (2026-11-30).
- **Misurata:** lockfile candidato con 296 pacchetti del registro; `cargo +1.99.1 tree --locked` lo
  legge. `cargo update` della nightly installata (2026-09-16) non ha `--publish-time`: a ogni
  aggiornamento si rigenera tutto il lockfile.
- **Alternativa scartata:** solo le dipendenze dirette (le transitive prenderebbero l'ultima versione
  compatibile, vista solo dall'audit).

## R3. Licenze del lockfile candidato

- **Misurata:** 296 pacchetti su 296 hanno una licenza ammessa dalla Stack; le espressioni con `OR`
  ne hanno sempre almeno una (per esempio `MIT OR Apache-2.0 OR LGPL-2.1-or-later`), quelle con `AND`
  le hanno tutte (`Apache-2.0 AND ISC`, `MIT AND BSD-3-Clause`).

## R4. Avvisi al primo audit

- **Misurata (2026-12-01, output grezzo in `audit-dry-run.txt`):** licenze tutte ammesse; tre avvisi,
  tutti in dipendenze di sviluppo:
  - `url 2.5.8`, vulnerabilità RUSTSEC-2026-0592 (stack overflow in `Url::origin()` con `blob:`
    annidati), via testcontainers e bollard. Corretta in `url 2.5.9` (2026-11-20, più giovane di due
    settimane): fissata con `cargo update -p url --precise 2.5.9`, che porta anche
    `form_urlencoded 1.2.3` (2026-11-20, richiesta da `url 2.5.9`).
  - `humantime 2.4.0` «non più mantenuto» (RUSTSEC-2026-0542), via cucumber 0.23.0: dipendenza
    obbligatoria di cucumber, nessuna versione corretta. Ipotesi della riga Stack confermata.
  - `astral-tokio-tar 0.6.4` «non più mantenuto» (RUSTSEC-2026-0440, fine della manutenzione il
    2026-11-03), via testcontainers 0.28.0: dipendenza obbligatoria, nessuna versione corretta.
  - cucumber 0.23.0 e testcontainers 0.28.0 sono le ultime versioni pubblicate: aggiornare non toglie
    gli avvisi.
- **Decisione (Marco, 2026-12-01):** eccezione in `deny.toml` per `humantime` e per
  `astral-tokio-tar`, ognuna con il motivo, dove arriva e quando si toglie. Con le due eccezioni
  l'audit passa (terza esecuzione in `audit-dry-run.txt`).
- **Misurata:** `chrono 0.4.45` non è segnalato (è solo una dipendenza facoltativa non attiva di
  `serde_with`).

## R5. Test di purezza con `cargo tree`

- **Decisione:** il test lancia, per ogni crate puro,
  `cargo tree --locked --offline -p <crate> -e normal,build,dev --prefix depth --format {p}`
  e passa l'output a una funzione pura che restituisce le violazioni. Profondità 1 = diretta, oltre =
  transitiva; una riga con il percorso tra parentesi è un crate del workspace. Regole: lista dei crate
  vietati per categoria (runtime async, client HTTP, driver di database); crate del workspace ammessi:
  `ows`, `protocol`, `stream-sql` nessuno, `domain` solo `ows`. `stream-sql` entra nel controllo quando
  la sua cartella esiste. Se `cargo tree` stesso fallisce, il test fallisce mostrando il suo errore.
- **Misurata:** `cargo tree` lanciato da dentro `cargo test` funziona (0,07 s, nessun blocco su
  lock); formato delle righe: `0engine v0.1.0 (/percorso)`, `1cucumber v0.23.0`. Con una cache di
  Cargo riempita solo per la piattaforma dell'host (come dopo un `cargo test` da clone pulito),
  `--offline --target all` fallisce («attempting to make an HTTP request, but --offline was
  specified»), mentre senza `--target all` legge tutto il grafo dell'host. Quindi il controllo vale
  per la piattaforma dell'host. Limite (ponytail): una dipendenza vietata presente solo su un'altra
  piattaforma non si vede; i crate puri non hanno dipendenze per piattaforma, e la via d'uscita è
  `--target all` senza `--offline` se un giorno ne avranno.
- **Misurata (2026-12-01, dalla revisione del diff al push):** senza `--all-features` una dipendenza
  vietata facoltativa, dietro una feature non predefinita del crate puro e attivata da un altro crate,
  non compare in `cargo tree -p`; con `--all-features` il test la trova (`tokio` facoltativo in
  `domain`: prima verde, poi rosso).
- **Alternative scartate:** il crate `cargo_metadata` (una dipendenza e il JSON per lo stesso
  risultato); leggere `Cargo.lock` a mano (unione su tutte le feature: falsi positivi).

## R6. Iggy nel contenitore

- **Misurata:** con il seccomp predefinito di Docker il server esce subito (codice 101,
  «io_uring Permission Denied»). Con `seccomp=unconfined`, `memlock` senza limite,
  `IGGY_TCP_ADDRESS=0.0.0.0:8090`, `IGGY_NODE_ADVERTISED_ADDRESS=localhost` e HTTP, QUIC e WebSocket
  spenti, resta in esecuzione e scrive su stdout la riga di pronto
  «server client listeners started … tcp=0.0.0.0:8090». Senza l'indirizzo TCP esplicito ascolta solo
  su loopback dentro il contenitore.
- **Decisione (Marco, 2026-11-30):** seccomp disattivato solo per Iggy, in sviluppo e nei test.
  L'installazione vera è una domanda aperta della spine con scadenza la spec della storia del primo
  avvio.
- **Alternativa scartata:** profilo seccomp su misura (il predefinito di Docker più le tre chiamate
  di io_uring): un file JSON di circa 800 righe da tenere allineato a Docker.

## R7. Contenitori di prova con testcontainers 0.28.0

- **Letta (sorgente 0.28.0):** esistono `with_security_opt`, `with_ulimit`, `with_health_check`,
  `with_label`, `WaitFor::healthcheck()` e `WaitFor::message_on_stdout`.
- **Decisione:** `GenericImage` per `apache/iggy:0.10.0` (pronto sulla riga di stdout di R6) e
  `postgres:18.7` (pronto con un healthcheck `pg_isready -h 127.0.0.1`); password casuali da
  `/dev/urandom` a ogni esecuzione; porte dell'host casuali (due esecuzioni in parallelo non si
  scontrano); etichetta `topictoast.test=bdd`; contenitori rimossi in un hook `after` dello scenario.
  Feature predefinite di testcontainers: sono l'insieme di pacchetti già controllato per le licenze;
  toglierle dopo l'audit cambierebbe il grafo approvato (il TLS verso Docker resta inutilizzato).
- **Misurata (2026-12-01, tre esecuzioni, output in `container-probe.txt`):** con le feature
  predefinite Iggy è pronto in 1,7-1,9 s e la sua porta TCP risponde; Postgres è pronto in 3,3-6,4 s
  con l'healthcheck `pg_isready -h 127.0.0.1` (intervallo 250 ms), e a quel punto il server
  temporaneo dell'inizializzazione è già fermo (la sua riga «ready» è su stdout, quella del server
  vero su stderr): il controllo via TCP non dà un falso pronto. Nessun contenitore rimasto.
  Osservata senza file grezzo: in esecuzioni singole precedenti Iggy era pronto in 0,3 s e Postgres in
  1,1-1,9 s.
- **Letta e misurata:** testcontainers 0.28.0 rimuove i contenitori con `force` e `v` (sorgente,
  `core/client.rs`), quindi anche il volume anonimo dell'immagine di Postgres: volumi orfani sulla
  macchina 13 prima e 13 dopo un'esecuzione dello scenario.
- **Letta (sorgente 0.28.0, `runners/async_runner.rs`):** testcontainers pubblica le porte esposte con
  `publish_all_ports`, cioè su tutte le interfacce dell'host, e non ha un'opzione per limitarle a
  127.0.0.1. Limite noto: per i pochi secondi di uno scenario bus e Postgres ascoltano anche fuori
  dalla macchina, con password casuali di 128 bit. Da decidere con Marco (segnalato nella PR).

## R8. Documentazione mancante

- **Misurata con 1.99.1:** con `missing_docs = "warn"`, sia `cargo clippy -- -D warnings` sia
  `RUSTDOCFLAGS="-D warnings" cargo doc` falliscono su un item pubblico senza documentazione, anche
  in un crate solo binario.
- **Decisione:** `[workspace.lints.rust] missing_docs = "warn"`, e ogni crate eredita i lint del
  workspace. `warn` e non `deny`: durante il TDD build e test non si bloccano, il gate sì.

## R9. Il binario `topictoast`

- **Decisione:** libreria standard, argomenti letti con `args_os`; solo `--version`, che stampa
  `topictoast 0.1.0` (la versione viene dal workspace) ed esce con 0; ogni altro caso stampa l'uso su
  stderr ed esce con 2. Il formato è quello predefinito di `clap`, quindi passare a `clap` quando
  arrivano i sottocomandi non rompe il contratto.
- **Alternativa scartata:** `clap` ora (una dipendenza per un flag).

## R10. Ambiente di sviluppo

- **Decisione:** `compose.yaml` alla radice; immagini `apache/iggy:0.10.0` e `postgres:18.7`
  (presenti), `rustfs/rustfs:1.0.4` (da scaricare). Porte predefinite su `127.0.0.1`: 18090 Iggy
  (solo TCP), 15432 Postgres, 19000 RustFS (S3; la console non si pubblica); cambiabili dal `.env`.
  Utenti e password con `${VARIABILE:?messaggio}`: una variabile mancante ferma l'avvio prima di
  qualsiasi servizio. Niente healthcheck né volumi dichiarati: non servono a questa storia.
- **Misurata:** 18090, 15432 e 19000 sono libere su questa macchina; 3000, 3001, 8080 e 9000 sono
  occupate da altri progetti.
- **Download:** `rustfs/rustfs:1.0.4` da Docker Hub, 109 MB compressi (amd64). Permesso dato
  da Marco il 2026-11-30.

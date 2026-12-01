# Prove: repository pronto con il gate verde

Le prove che Marco esegue sulla PR. Prerequisiti: Docker attivo con `apache/iggy:0.10.0`,
`postgres:18.7` e `rustfs/rustfs:1.0.4` presenti; toolchain 1.99.1 e nightly installate;
`cargo-deny` 0.21.0 installato. Ogni blocco parte dalla cartella di lavoro della storia.

## 1. Gate verde da un clone pulito (storia utente 1)

```bash
cd <cartella di lavoro della storia>
git config core.hooksPath .githooks
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
cargo test
RUSTDOCFLAGS="-D warnings" cargo doc --workspace --no-deps
cargo run -q -p engine --bin topictoast -- --version
```

Atteso: tutti i comandi passano; l'ultimo stampa `topictoast 0.1.0`. Contratto del binario:
`contracts/cli-version.md`.

## 2. Documentazione mancante (criterio SC-005)

```bash
cd <cartella di lavoro della storia>
printf '\npub fn senza_documentazione() {}\n' >> crates/ows/src/lib.rs
cargo clippy --all-targets -- -D warnings; echo "codice: $?"
git checkout crates/ows/src/lib.rs
```

Atteso: `missing documentation for a function` e codice diverso da 0; dopo il ripristino il gate
torna verde.

## 3. Purezza (storia utente 2, criterio SC-002)

```bash
cd <cartella di lavoro della storia>
cargo add -p domain tokio@=1.54.1
cargo test -p domain --test purity; echo "codice: $?"
git checkout crates/domain/Cargo.toml Cargo.lock
```

Atteso: il test fallisce e il messaggio nomina `domain`, `tokio` e la categoria (runtime async,
diretta). Le altre categorie, le dipendenze transitive e i crate del workspace vietati sono coperti
dai test di unità dello stesso file.

## 4. Scenario d'esempio (storia utente 4, criterio SC-004)

```bash
cd <cartella di lavoro della storia>
for i in 1 2 3 4 5; do cargo test -q -p engine --test bdd || break; done
git log --oneline -- features/engine/version.feature crates/engine
```

Atteso: cinque esecuzioni verdi di fila (bus e Postgres veri, il binario avviato come processo); la
storia dei commit mostra il commit con lo scenario rosso prima di quello che lo fa passare.

## 5. Ambiente di sviluppo (storia utente 3, criterio SC-003)

```bash
cd <cartella di lavoro della storia>
docker compose config >/dev/null; echo "senza .env, codice: $?"
cp .env.example .env    # poi scrivere nel .env utenti e password scelti da chi sviluppa
docker compose up -d
start=$(date +%s)
until docker compose logs iggy | grep -q "server client listeners started" \
  && docker compose exec -T postgres pg_isready -q -h 127.0.0.1 \
  && curl -s -o /dev/null http://127.0.0.1:19000/; do
  [ $(( $(date +%s) - start )) -ge 120 ] && { echo "non pronti in 120 s"; break; }
  sleep 2
done
echo "pronti in $(( $(date +%s) - start )) s"
docker compose down -v
```

Atteso: senza `.env` il comando si ferma nominando la prima variabile mancante; con il `.env` il
ciclo stampa «pronti in N s» con N al massimo 120 (Iggy scrive la riga di pronto, Postgres accetta
connessioni via TCP, RustFS risponde in HTTP, anche con 403 senza credenziali); `down -v` li ferma
tutti e cancella i volumi anonimi che le immagini di Postgres e RustFS dichiarano (con `down` e
basta restano sul disco). Contratto:
`contracts/dev-environment.md`.

## 6. Pre-push con avvisi e licenze (storia utente 5)

```bash
cd <cartella di lavoro della storia>
cargo deny --locked check advisories licenses; echo "codice: $?"
```

Atteso: codice 0, con le sole eccezioni approvate da Marco elencate in `deny.toml`.

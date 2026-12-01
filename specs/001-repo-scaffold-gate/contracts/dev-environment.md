# Contratto: ambiente di sviluppo e controlli del pre-push

Lettore: chi sviluppa topictoast.

## `compose.yaml`

| Servizio | Immagine | Porta su `127.0.0.1` (predefinita) | Note |
| --- | --- | --- | --- |
| `iggy` | `apache/iggy:0.10.0` | `IGGY_PORT` (18090) → 8090 TCP | seccomp disattivato e `memlock` senza limite, solo per questo servizio (Marco, 2026-11-30); HTTP, QUIC e WebSocket spenti |
| `postgres` | `postgres:18.7` | `POSTGRES_PORT` (15432) → 5432 | l'utente del `.env` è l'amministratore del contenitore |
| `rustfs` | `rustfs/rustfs:1.0.4` | `RUSTFS_PORT` (19000) → 9000 | solo l'API S3; la console non si pubblica |

- Nome del progetto fisso, `name: topictoast-dev`: cartella principale e worktree avviano lo stesso
  progetto, non due sulle stesse porte.
- Nessun profilo, nessuna politica di riavvio, nessuna password nel file.
- Si ferma con `docker compose down -v`: le immagini di Postgres e RustFS dichiarano un volume, e con
  `down` e basta i volumi anonimi restano sul disco (osservata senza file grezzo, 2026-12-01: i due
  volumi di Postgres e RustFS dopo `down`, spariti con `down -v`). I dati di sviluppo non
  sopravvivono a `down` (nessun volume con nome).
- Utenti e password vengono dal `.env` (variabili in `data-model.md`); se ne manca una, `docker
  compose` si ferma prima di avviare qualsiasi servizio e il messaggio nomina la variabile.
- `.env.example` elenca le variabili senza valori usabili; `.env` è in `.gitignore`.

## Controlli del pre-push (in aggiunta a quelli che già esegue)

| Controllo | Comando | Fallisce quando | Si salta con |
| --- | --- | --- | --- |
| Avvisi e licenze | `cargo deny --locked check advisories licenses` | qualsiasi avviso (vulnerabilità, notice, «unsound», crate non più mantenuto, versione ritirata) senza eccezione approvata; una licenza fuori dalla lista della Stack, anche in una dipendenza di sviluppo | `SKIP_AUDIT=1` |
| Strumento presente | `command -v cargo-deny` | cargo-deny manca: il messaggio dà il comando `cargo install cargo-deny --version 0.21.0 --locked` | `SKIP_AUDIT=1` |

- Senza rete il database degli avvisi non si aggiorna e il push fallisce dicendolo.

## Lockfile

- Si genera con `cargo +nightly -Z unstable-options generate-lockfile --publish-time <oggi meno 14
  giorni, UTC>`; il comando sta in CLAUDE.md.

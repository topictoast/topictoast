# Modello dei dati: repository pronto con il gate verde

Questa storia non ha dati persistenti né tipi di dominio. Le uniche «entità» sono configurazioni
del repository; qui c'è la loro forma.

## Workspace

- Versione unica `0.1.0` in `[workspace.package]`; ogni crate la eredita e il binario la stampa.
- Membri: `crates/*` (oggi `ows`, `domain`, `protocol`, `engine`); `spikes` escluso.
- Lint: `missing_docs = "warn"` per tutti i crate; il gate trasforma gli avvisi in errori.

## Regole di purezza (tabella nel test)

| Crate puro | Crate del workspace ammessi | Crate vietati |
| --- | --- | --- |
| `ows` | nessuno | runtime async, client HTTP, driver di database |
| `domain` | `ows` | runtime async, client HTTP, driver di database |
| `protocol` | nessuno | runtime async, client HTTP, driver di database |
| `stream-sql` (quando esiste) | nessuno | runtime async, client HTTP, driver di database |

- Contano le dipendenze di ogni tipo (normali, di build, di sviluppo), dirette e transitive, anche
  quelle facoltative dietro una feature non predefinita (`--all-features`), per la
  piattaforma dell'host (limite e via d'uscita nella ricerca, R5).
- Una violazione nomina il crate puro, la dipendenza, la categoria e se è diretta o transitiva.

## Variabili del `.env` (ambiente di sviluppo)

| Variabile | Obbligatoria | Predefinito | Uso |
| --- | --- | --- | --- |
| `IGGY_ROOT_USERNAME` | sì | nessuno | utente amministratore del bus |
| `IGGY_ROOT_PASSWORD` | sì | nessuno | password dell'amministratore del bus |
| `POSTGRES_USER` | sì | nessuno | amministratore del contenitore Postgres (non l'utente dell'applicazione) |
| `POSTGRES_PASSWORD` | sì | nessuno | sua password |
| `RUSTFS_ACCESS_KEY` | sì | nessuno | chiave d'accesso S3 di RustFS |
| `RUSTFS_SECRET_KEY` | sì | nessuno | chiave segreta S3 di RustFS |
| `IGGY_PORT` | no | 18090 | porta TCP del bus su `127.0.0.1` |
| `POSTGRES_PORT` | no | 15432 | porta di Postgres su `127.0.0.1` |
| `RUSTFS_PORT` | no | 19000 | porta S3 di RustFS su `127.0.0.1` |

## Eccezioni dell'audit (`deny.toml`)

- Una voce per avviso: identificativo (`RUSTSEC-AAAA-NNNN`) e motivo, approvata da Marco.
- Una licenza fuori dalla lista vale per un solo crate e una sola versione e richiede un ADR (regola
  della spine); CC-BY-4.0 e PSF-2.0 entrano così, e solo per dipendenze di sviluppo.

# Revisione delle versioni, Update S-4 della spine

Data controllo: 2026-11-29. Registri interrogati con User-Agent `spike-dependency-check`, nessun dato personale.

**Verdetto: le versioni dello Stack sono tutte reali, non ritirate, senza avvisi OSV e con almeno 14 giorni di età; le affermazioni sugli strumenti sono vere. Due punti da sistemare: napi-build 2.7.0 rende configurabile lo stack (la spine dice che è fisso), e due note di precisione su pre-release e licenza PSF-2.0.**

## 1. Esistenza, data di pubblicazione, regola delle due settimane (limite: 2026-11-15)

| Pacchetto | Versione | Pubblicata | Età al 29/11 | Esito |
|---|---|---|---|---|
| napi | 3.16.1 | 2026-10-31 | 29 giorni | ok |
| napi-derive | 3.7.0 | 2026-10-30 | 30 giorni | ok |
| napi-build | 2.6.0 | 2026-10-01 | 59 giorni | ok |
| napi-sys (transitiva) | 3.4.1 | 2026-10-22 | 38 giorni | ok |
| @napi-rs/cli | 3.10.12 | 2026-11-03 | 26 giorni | ok |
| @napi-rs/wasm-runtime | 1.2.7 | 2026-11-03 | 26 giorni | ok |
| @emnapi/core, @emnapi/runtime, emnapi | 2.0.0-beta.3 | 2026-11-02 | 27 giorni | ok |
| vite (solo spike) | 8.3.8 | 2026-11-11 | 18 giorni | ok |
| jaq-core / jaq-std / jaq-json (solo spike) | 3.1.2 / 3.0.4 / 2.0.3 | 2026-10-21 / 2026-10-21 / 2026-08-28 | oltre 38 giorni | ok |
| croner (solo spike) | 4.0.3 | 2026-11-04 | 25 giorni | ok |

Fonti: `https://crates.io/api/v1/crates/<nome>/<versione>` (campo `created_at`, `yanked: false` per tutte) e `https://registry.npmjs.org/<nome>` (campo `time`). Le versioni coincidono con `spikes/kit/Cargo.lock` (righe 457, 473, 479, 506 per napi, napi-build, napi-derive, napi-sys) e `spikes/kit/package-lock.json`.

## 2. Avvisi di sicurezza

Interrogato `https://api.osv.dev/v1/querybatch` per ogni versione fissata e per quelle più nuove (napi 3.16.3, napi-build 2.7.0, @napi-rs/cli 3.11.1, vite 8.4.0): **zero avvisi** su tutte, compresi jaq-core, jaq-std, croner, @emnapi/*, emnapi, vite 8.3.8. Coerente con `spikes/kit/risultati/dipendenze.txt` ("avvisi OSV: 0", 244 richieste su 244). Nessuna versione più nuova serve a correggere un avviso: la regola dell'eccezione per vulnerabilità non scatta.

## 3. Affermazioni della spine sugli strumenti

- **napi-build 2.6.0 passa `-zstack-size=64000000`: vero.** `~/.cargo/registry/src/*/napi-build-2.6.0/src/wasi.rs:407-409` ("64000000 bytes = 64MiB", `cargo:rustc-link-arg=-zstack-size=64000000`). Corrisponde ad AD-11 (64.000.000 byte).
- **`@napi-rs/cli` 3.10.12, chiavi `napi.wasm.browser.asyncInit` e `napi.wasm.threadlessInitialMemory`: vero.** Nel worktree `.claude/worktrees/agent-a383c2aa700644c59/spikes/kit/node_modules/@napi-rs/cli/dist/index.js`: `threadlessInitialMemory` alle righe 11690, 11691, 11715; `asyncInit` letto da `config.wasm.browser` alla riga ~12888 (`createWasiBrowserBinding`), default `false` a 7991. Nel checkout principale `spikes/kit/node_modules` non esiste (solo nel worktree).
- **`@emnapi/runtime` 2.0.0-beta.3 rileva con `new Function`: vero.** `node_modules/@emnapi/runtime/dist/emnapi.js:8-16` (`supportNewFunction`: `try { f = new Function() } catch`), e `:92` (`makeDynamicFunction` usa `new Function(...args)` solo se il rilevamento riesce). Il rilevamento è nel `try`, quindi la violazione CSP viene catturata; conferma la frase di AD-19 ("innocua, catturato"). Nota: a riga 56 c'è anche `new Function('return this')()` per `globalThis`; la violazione può quindi essere più di una per caricamento (vedi finding 4).

## 4. Versioni più nuove

- **napi-build 2.7.0** (2026-11-23, 6 giorni: non ancora ammessa dalla regola, lo sarà dal 2026-12-07): **non cambia il default** (64.000.000, `DEFAULT_WASI_STACK_SIZE`) ma **rende lo stack configurabile**: variabile `NAPI_WASI_STACK_SIZE`, chiave `napi.wasm.stackSizeBytes` in `package.json` (inoltrata da `@napi-rs/cli`), `napi_build::setup_with(SetupOptions::new().wasi_stack_size(..))` in `build.rs`; multiplo di 16 obbligatorio (`wasi.rs:323-380`, `lib.rs`). Non corregge nessun avviso.
- **napi 3.16.2** (2026-11-11, 18 giorni, ammissibile) e **3.16.3** (2026-11-23, 6 giorni, non ancora): nessun avviso OSV. 3.16.3 e napi-build 2.7.0 sono usciti insieme lo stesso giorno, probabilmente per accompagnarsi. Non ho letto il changelog di napi 3.16.2/3.16.3 riga per riga: **nessun cambio di stack in napi**, perché lo stack è solo in napi-build.
- Fuori elenco ma da sapere: @napi-rs/cli 3.11.1 è `latest`, emnapi `latest` stabile è 1.11.3 mentre 2.0.0-beta.5 è `beta`.

## Findings

### 1. media: la spine dice che lo stack di napi-build è "fisso"; dal 2.7.0 non lo è più
Evidenza: ADR `docs/decisions/2026-11-29-kit-browser.md:68-69` ("`RUSTFLAGS` perde", riduzione solo con `-zstack-size` aggiunto da `build.rs`) e `:115` ("regola in `build.rs` finché napi-build lo tiene fisso"); AD-11 "quello fisso di napi-build" (spine riga 340). napi-build 2.7.0 ha `NAPI_WASI_STACK_SIZE`, `napi.wasm.stackSizeBytes`, `setup_with`.
Fix: aggiungere una riga alla Open Question sulla memoria iniziale (riga 1095): "napi-build 2.7.0 (2026-11-23, ammissibile dal 2026-12-07) permette di ridurre lo stack senza trucchi in `build.rs`; rivalutare quando si misura su dispositivi veri". Non cambia la decisione di Marco (stack di napi-build), ma toglie il motivo "è fisso" dalla motivazione. Non alzare lo Stack a 2.7.0 prima del 2026-12-07.

### 2. media: pre-release in dipendenza di produzione, solo parzialmente motivato
`@emnapi/*` 2.0.0-beta.3 e `emnapi` sono pre-release; la spine lo dice ("pre-release, dipendenza della build wasm", Stack riga 814) e l'ADR riga 111 lo mette tra i rischi. Esiste già 2.0.0-beta.5 (dist-tag `beta`) e la linea stabile 1.11.3 (`latest`). Non c'è nessun avviso OSV, quindi la regola di sicurezza non obbliga ad aggiornare.
Fix: nella spine dire in una frase perché non si usa 1.11.3 (@napi-rs/cli 3.10.12 genera un caricatore che richiede la linea 2.x, o l'asyncInit lo richiede: da verificare e scrivere) e che l'aggiornamento a una 2.x stabile è una voce da rimisurare, perché il rilevamento `new Function` e la CSP dipendono da questo pacchetto.

### 3. bassa: argparse 3.0.4 (PSF-2.0) segnalato da dipendenze.txt e non trattato nell'ADR
`spikes/kit/risultati/dipendenze.txt` elenca `npm argparse 3.0.4: PSF-2.0` come non ammessa. La spine ammette PSF-2.0 solo in dev (Stack/CLAUDE.md). `argparse` arriva da `@napi-rs/cli`, che nello spike è in `dependencies` (`spikes/kit/package.json`). Nel prodotto @napi-rs/cli è strumento di build, quindi `devDependencies`: la licenza è ammessa.
Fix: una riga nell'ADR o nella spine: "argparse (PSF-2.0) solo transitiva di @napi-rs/cli, devDependency di `packages/validator`"; il pacchetto prodotto non la porta.

### 4. bassa: "una violazione di `script-src` per `eval`" è più precisa del vero
`emnapi.js` costruisce `new Function()` (riga 10) e `new Function('return this')()` (riga 56): sono due tentativi, non uno solo, e il secondo non sta dentro un controllo di rilevamento esplicito (dipende dal contesto). La spine dice "una violazione", l'ADR "catturato".
Fix: scrivere "una o più violazioni `script-src` per `eval`, tutte innocue" e dirlo così nella documentazione per l'integratore, oppure confermare con i risultati K3 il numero osservato.

### 5. bassa: vite 8.3.8 usata dallo spike, non è nello Stack, come previsto
Nessuna incoerenza: la riga 1033 della spine dice che Vite non è ancora scelto, e l'unico uso è nello spike (`spikes/kit/package.json`). Età 18 giorni, nessun avviso. Nota per la prima storia che sceglie Vite: la `latest` è già 8.4.0; fissare allora con la regola delle due settimane.

### 6. nessun finding: jaq e croner
La spine li tratta come candidati, non scelte: S-4 riga 771-772 ("jaq e croner, candidati e non scelte"), ADR riga 148 ("candidati, non scelte del prodotto"), Open Question riga 1096 (elenco jq da scegliere). Non compaiono nella tabella Stack. Unico punto da guardare: AD-11 dice "stessa implementazione Rust di jq" senza nominare jaq, bene; la riga 756 di S-4 scrive "jq con jaq, cron con croner" ma descrive il prototipo, non il prodotto. Nessuna azione.

## Riepilogo azioni
1. Aggiungere a Open Questions (riga 1095) e all'ADR (righe 68-69, 115) il fatto che napi-build 2.7.0 rende configurabile lo stack.
2. Spiegare in una frase perché emnapi 2.0.0-beta.3 e non 1.11.3, e che va rimisurato a 2.x stabile.
3. Annotare argparse PSF-2.0 come solo-dev.
4. Rendere "una violazione" in "una o più violazioni".

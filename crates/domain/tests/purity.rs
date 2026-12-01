//! Test di purezza: i crate puri non dipendono da runtime async, client HTTP,
//! driver di database né da crate del workspace non ammessi (principio III).

use std::collections::BTreeMap;
use std::path::Path;
use std::process::Command;

/// Crate vietati per nome, per categoria.
// ponytail: la lista conosce solo i nomi elencati; un runtime, client o driver nuovo con un altro
// nome passa. Via d'uscita: aggiungere il nome, oppure un controllo per categoria tramite le
// categorie di crates.io se mai servirà.
const FORBIDDEN: &[(&str, &[&str])] = &[
    (
        "runtime async",
        &[
            "tokio",
            "async-std",
            "smol",
            "async-executor",
            "glommio",
            "monoio",
        ],
    ),
    (
        "client HTTP",
        &[
            "reqwest",
            "hyper",
            "ureq",
            "isahc",
            "surf",
            "attohttpc",
            "curl",
        ],
    ),
    (
        "driver di database",
        &[
            "sqlx",
            "diesel",
            "tokio-postgres",
            "postgres",
            "rusqlite",
            "mysql",
            "mongodb",
            "redis",
            "libsql",
        ],
    ),
];

/// Crate del workspace ammessi per ciascun crate puro.
const ALLOWED_WORKSPACE: &[(&str, &[&str])] = &[
    ("ows", &[]),
    ("protocol", &[]),
    ("stream-sql", &[]),
    ("domain", &["ows"]),
];

/// Restituisce le violazioni di purezza di `pure_crate`, dato l'output di
/// `cargo tree --prefix depth --format {p}`. Una dipendenza vietata ripetuta
/// produce un solo messaggio (diretta se compare almeno una volta a profondità 1).
fn violations(pure_crate: &str, tree: &str) -> Vec<String> {
    let allowed = ALLOWED_WORKSPACE
        .iter()
        .find(|(c, _)| *c == pure_crate)
        .map_or(&[][..], |(_, a)| *a);
    // nome della dipendenza -> (profondità minima, categoria)
    let mut found: BTreeMap<&str, (usize, &str)> = BTreeMap::new();
    for line in tree.lines() {
        let rest = line.trim_start_matches(|c: char| c.is_ascii_digit());
        let depth: usize = match line[..line.len() - rest.len()].parse() {
            Ok(d) if d > 0 => d,
            _ => continue, // riga di rumore o crate puro stesso (profondità 0)
        };
        let name = rest.split(' ').next().unwrap_or_default();
        // un crate del workspace ha un percorso assoluto tra parentesi (i suffissi `(*)` e `(proc-macro)` no)
        let category = if rest.contains(" (/") {
            (!allowed.contains(&name)).then_some("crate del workspace vietato")
        } else {
            FORBIDDEN
                .iter()
                .find(|(_, names)| names.contains(&name))
                .map(|(cat, _)| *cat)
        };
        if let Some(cat) = category {
            found
                .entry(name)
                .and_modify(|e| e.0 = e.0.min(depth))
                .or_insert((depth, cat));
        }
    }
    found
        .into_iter()
        .map(|(dep, (depth, cat))| {
            let kind = if depth == 1 { "diretta" } else { "transitiva" };
            format!("{pure_crate}: dipendenza {kind} `{dep}` vietata ({cat})")
        })
        .collect()
}

/// Controllo reale: il grafo di ogni crate puro, con tutte le sue feature (anche una dipendenza
/// facoltativa attivata da un altro crate conta), per la piattaforma dell'host, non ha violazioni.
// ponytail: solo la piattaforma dell'host (con `--offline`, `--target all` fallisce se la cache di
// Cargo è stata riempita solo per l'host, misurato); una dipendenza vietata presente solo su
// un'altra piattaforma non si vede. I crate puri non hanno dipendenze per piattaforma.
// Via d'uscita: `--target all` senza `--offline`.
#[test]
fn pure_crates_have_no_forbidden_dependencies() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let mut all = Vec::new();
    for pure in ["ows", "domain", "protocol", "stream-sql"] {
        if !root.join("crates").join(pure).exists() {
            continue;
        }
        let out = Command::new(env!("CARGO"))
            .current_dir(&root)
            .args([
                "tree",
                "--locked",
                "--offline",
                "-p",
                pure,
                "--all-features",
                "-e",
                "normal,build,dev",
                "--prefix",
                "depth",
                "--format",
                "{p}",
            ])
            .output()
            .expect("impossibile lanciare cargo tree");
        assert!(
            out.status.success(),
            "cargo tree -p {pure} fallito:\n{}",
            String::from_utf8_lossy(&out.stderr)
        );
        all.extend(violations(pure, &String::from_utf8_lossy(&out.stdout)));
    }
    assert!(all.is_empty(), "violazioni di purezza:\n{}", all.join("\n"));
}

mod tests {
    use super::*;

    fn tree(lines: &[&str]) -> String {
        lines.join("\n")
    }

    #[test]
    fn direct_async_runtime() {
        let t = tree(&["0domain v0.1.0 (/w/crates/domain)", "1tokio v1.54.1"]);
        assert_eq!(
            violations("domain", &t),
            ["domain: dipendenza diretta `tokio` vietata (runtime async)"]
        );
    }

    #[test]
    fn transitive_http_client() {
        let t = tree(&[
            "0ows v0.1.0 (/w/crates/ows)",
            "1foo v1.0.0",
            "2reqwest v0.12.0",
        ]);
        assert_eq!(
            violations("ows", &t),
            ["ows: dipendenza transitiva `reqwest` vietata (client HTTP)"]
        );
    }

    #[test]
    fn transitive_database_driver() {
        let t = tree(&[
            "0protocol v0.1.0 (/w/crates/protocol)",
            "1foo v1.0.0",
            "2bar v1.0.0 (*)",
            "3sqlx v0.8.0",
        ]);
        assert_eq!(
            violations("protocol", &t),
            ["protocol: dipendenza transitiva `sqlx` vietata (driver di database)"]
        );
    }

    #[test]
    fn forbidden_workspace_crate() {
        let d = tree(&[
            "0domain v0.1.0 (/w/crates/domain)",
            "1protocol v0.1.0 (/w/crates/protocol)",
        ]);
        assert_eq!(
            violations("domain", &d),
            ["domain: dipendenza diretta `protocol` vietata (crate del workspace vietato)"]
        );
        let o = tree(&[
            "0ows v0.1.0 (/w/crates/ows)",
            "1domain v0.1.0 (/w/crates/domain)",
        ]);
        assert_eq!(
            violations("ows", &o),
            ["ows: dipendenza diretta `domain` vietata (crate del workspace vietato)"]
        );
    }

    #[test]
    fn domain_may_depend_on_ows() {
        let t = tree(&[
            "0domain v0.1.0 (/w/crates/domain)",
            "1ows v0.1.0 (/w/crates/ows)",
            "2serde v1.0.0",
        ]);
        assert!(violations("domain", &t).is_empty());
    }

    #[test]
    fn clean_graph_and_noise_lines() {
        let t = tree(&[
            "",
            "warning: qualcosa",
            "0ows v0.1.0 (/w/crates/ows)",
            "1serde v1.0.0",
            "2serde_derive v1.0.0 (proc-macro)",
            "1serde v1.0.0 (*)",
        ]);
        assert!(violations("ows", &t).is_empty());
    }

    #[test]
    fn repeated_forbidden_dependency_reports_once() {
        let t = tree(&[
            "0domain v0.1.0 (/w/crates/domain)",
            "1a v1.0.0",
            "2tokio v1.54.1",
            "1tokio v1.54.1",
            "1b v1.0.0",
            "2tokio v1.54.1 (*)",
        ]);
        assert_eq!(
            violations("domain", &t),
            ["domain: dipendenza diretta `tokio` vietata (runtime async)"]
        );
    }
}

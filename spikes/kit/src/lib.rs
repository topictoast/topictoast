//! Prototipo del validatore dello spike S-4 (kit nel browser).
//!
//! Esporta a JS, con napi-rs, una sola funzione: `validate(documento, contesto)`.
//! Copre quello che AD-11 assegna al browser: formato (modello ridotto del sottoinsieme OWS),
//! `dag`, schemi (AD-10), espressioni jq (jaq) e cron (croner). Niente SQL.
//!
//! È codice da buttare: il peso misurato vale per questo insieme di dipendenze, per il prodotto
//! resta un'ipotesi. Gli esiti portano solo codice e puntatore JSON, mai testi di libreria, così
//! la build nativa e quella wasm possono dare lo stesso JSON byte per byte (K2).

mod model;
mod schema;

#[cfg(feature = "jq")]
mod jq;

#[cfg(all(test, feature = "jq", feature = "cron"))]
mod tests;

use napi_derive::napi;
use serde::{Deserialize, Serialize};

/// Livelli massimi di annidamento JSON del documento (e del contesto).
pub const MAX_JSON_DEPTH: usize = 128;
/// Livelli massimi di task annidati.
pub const MAX_TASK_DEPTH: usize = 32;
/// Livelli massimi di annidamento di una espressione jq.
pub const MAX_JQ_DEPTH: usize = 64;

/// Un errore di validazione: codice stabile e puntatore JSON (RFC 6901) nel documento.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Issue {
    /// Codice a punti, stabile (`dag.cycle`, `jq.syntax`, ...).
    pub code: &'static str,
    /// Puntatore JSON; vuoto per un errore del documento intero.
    pub path: String,
}

impl Issue {
    pub(crate) fn new(code: &'static str, path: impl Into<String>) -> Self {
        Self {
            path: path.into(),
            code,
        }
    }
}

/// Contesto della validazione: l'unico pezzo che arriva dal server (manifest dei worker).
#[derive(Debug, Default, Deserialize)]
pub struct Context {
    /// Nomi delle funzioni che un task `call` può chiamare oltre a `http`.
    #[serde(default)]
    pub functions: Vec<String>,
}

/// Profondità massima di `[` e `{` del testo JSON, ignorando quelli dentro le stringhe.
///
/// Gira prima di serde_json: niente ricorsione, si ferma appena supera il limite.
fn json_depth(text: &str) -> usize {
    let (mut depth, mut max, mut in_str, mut esc) = (0usize, 0usize, false, false);
    for &b in text.as_bytes() {
        if in_str {
            match (esc, b) {
                (true, _) => esc = false,
                (false, b'\\') => esc = true,
                (false, b'"') => in_str = false,
                _ => {}
            }
            continue;
        }
        match b {
            b'"' => in_str = true,
            b'[' | b'{' => {
                depth += 1;
                max = max.max(depth);
                if max > MAX_JSON_DEPTH {
                    return max;
                }
            }
            b']' | b'}' => depth = depth.saturating_sub(1),
            _ => {}
        }
    }
    max
}

/// Esegue tutti i controlli e restituisce gli errori in ordine deterministico (percorso, codice).
pub fn run(document: &str, context: &str) -> Vec<Issue> {
    if json_depth(document) > MAX_JSON_DEPTH {
        return vec![Issue::new("limit.json_depth", "")];
    }
    if json_depth(context) > MAX_JSON_DEPTH {
        return vec![Issue::new("context.json_depth", "")];
    }
    let Ok(ctx) = serde_json::from_str::<Context>(context) else {
        return vec![Issue::new("context.invalid", "")];
    };
    // Profondità già limitata a 128: si toglie il limite di serde_json (che ferma a 127).
    let mut de = serde_json::Deserializer::from_str(document);
    de.disable_recursion_limit();
    let parsed = model::Workflow::deserialize(&mut de).and_then(|w| de.end().map(|()| w));
    let wf = match parsed {
        Ok(wf) => wf,
        Err(e) if e.is_data() => return vec![Issue::new("format.invalid", "")],
        Err(_) => return vec![Issue::new("format.syntax", "")],
    };
    let mut issues = model::check(&wf, &ctx);
    issues.sort_by(|a, b| (&a.path, a.code).cmp(&(&b.path, b.code)));
    issues.dedup();
    issues
}

/// Valida un documento OWS (JSON) contro un contesto (JSON).
///
/// Restituisce `{"errors":[{"code":"…","path":"<puntatore JSON>"}]}`; `errors` è vuoto se il
/// documento è valido. Non entra mai in panico per input esterni.
#[napi]
pub fn validate(document: String, context: String) -> String {
    #[derive(Serialize)]
    struct Out {
        errors: Vec<Issue>,
    }
    serde_json::to_string(&Out {
        errors: run(&document, &context),
    })
    .unwrap_or_else(|_| String::from("{\"errors\":[{\"code\":\"internal\",\"path\":\"\"}]}"))
}

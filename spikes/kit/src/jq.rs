//! Espressioni jq: scansione dei limiti e delle funzioni vietate (FR-17) prima di jaq, poi
//! compilazione con jaq (jaq-core, jaq-std con tutte le funzioni predefinite, jaq-json).
//!
//! jaq è un candidato dello spike, non una scelta del prodotto.

use jaq_core::load::{Arena, File, Loader};
use jaq_core::{data, Compiler};
use jaq_json::Val;

use crate::{Issue, MAX_JQ_DEPTH};

/// Variabili globali di OWS che un'espressione può usare. `$secrets` e `$authorization` mancano
/// apposta: sono vietate dal controllo del documento.
const GLOBAL_VARS: [&str; 6] = [
    "$input",
    "$output",
    "$context",
    "$task",
    "$workflow",
    "$runtime",
];
/// Funzioni e parole chiave che FR-17 vieta (lette dall'ambiente, dal file system, dai moduli).
const FORBIDDEN_NAMES: [&str; 4] = ["env", "input_filename", "import", "include"];

/// Se la stringa è un'espressione `${ ... }`, restituisce il codice jq interno.
pub fn runtime_expr(s: &str) -> Option<&str> {
    s.trim().strip_prefix("${")?.strip_suffix('}')
}

/// Esito della scansione di un'espressione.
struct Scan {
    depth: usize,
    forbidden: bool,
}

/// Una sola passata, senza ricorsione, sul testo: annidamento di `(`, `[`, `{` e di `\(` nelle
/// stringhe, e nomi vietati (`$ENV`, `env`, `input_filename`, `import`, `include`).
///
/// ponytail: un identificatore seguito da `:` si legge come chiave di oggetto e non si vieta
/// (`{env: 1}`); una chiave `{env}` abbreviata passa, e `.[env:]` (taglio con `:`) si legge come
/// chiave e non è rifiutato. La profondità conta solo parentesi e interpolazioni, non i `|` o gli
/// `if` annidati. Si ferma appena supera il limite.
fn scan(code: &str) -> Scan {
    let b = code.as_bytes();
    // Pila: `S` = dentro una stringa, altrimenti il carattere aperto.
    let (mut stack, mut depth, mut max, mut forbidden, mut i) =
        (Vec::<u8>::new(), 0usize, 0usize, false, 0usize);
    while i < b.len() {
        let c = b[i];
        if stack.last() == Some(&b'S') {
            match c {
                b'\\' if b.get(i + 1) == Some(&b'(') => {
                    stack.push(b'(');
                    depth += 1;
                    max = max.max(depth);
                    i += 1;
                }
                b'\\' => i += 1,
                b'"' => {
                    stack.pop();
                }
                _ => {}
            }
        } else {
            match c {
                b'"' => stack.push(b'S'),
                b'(' | b'[' | b'{' => {
                    stack.push(c);
                    depth += 1;
                    max = max.max(depth);
                }
                b')' | b']' | b'}' => {
                    if stack.pop().is_some() {
                        depth -= 1;
                    }
                }
                b'#' => {
                    while i < b.len() && b[i] != b'\n' {
                        i += 1;
                    }
                }
                c if c.is_ascii_alphabetic() || c == b'_' => {
                    let start = i;
                    while i + 1 < b.len() && (b[i + 1].is_ascii_alphanumeric() || b[i + 1] == b'_')
                    {
                        i += 1;
                    }
                    let word = &code[start..=i];
                    let before = start.checked_sub(1).map(|p| b[p]);
                    let is_key = code[i + 1..].trim_start().starts_with(':');
                    forbidden |= match before {
                        Some(b'$') => word == "ENV",
                        Some(b'.' | b'@') => false,
                        _ => FORBIDDEN_NAMES.contains(&word) && !is_key,
                    };
                }
                _ => {}
            }
        }
        if max > MAX_JQ_DEPTH {
            break;
        }
        i += 1;
    }
    Scan {
        depth: max,
        forbidden,
    }
}

/// Compila `code` con jaq e dice se ci riesce.
fn compiles(code: &str) -> bool {
    let defs = jaq_core::defs()
        .chain(jaq_std::defs())
        .chain(jaq_json::defs());
    let funs = jaq_core::funs::<data::JustLut<Val>>()
        .chain(jaq_std::funs())
        .chain(jaq_json::funs());
    let arena = Arena::default();
    let Ok(modules) = Loader::new(defs).load(&arena, File { code, path: () }) else {
        return false;
    };
    Compiler::default()
        .with_funs(funs)
        .with_global_vars(GLOBAL_VARS)
        .compile(modules)
        .is_ok()
}

/// Controlla tutte le espressioni raccolte e restituisce gli errori.
pub fn check(exprs: &[(String, String)]) -> Vec<Issue> {
    let mut out = Vec::new();
    for (path, code) in exprs {
        let s = scan(code);
        if s.depth > MAX_JQ_DEPTH {
            out.push(Issue::new("limit.jq_depth", path.as_str()));
        } else if s.forbidden {
            out.push(Issue::new("jq.forbidden_function", path.as_str()));
        } else if !compiles(code) {
            out.push(Issue::new("jq.syntax", path.as_str()));
        }
    }
    out
}

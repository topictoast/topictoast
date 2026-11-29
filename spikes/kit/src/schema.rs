//! Sottoinsieme chiuso di JSON Schema di AD-10, scritto a mano.
//!
//! Ammesse: `type`, `properties`, `required`, `items`, `enum`, `default`, `description`, minimi,
//! massimi e lunghezze. Le parole chiave vietate dalla spine si rifiutano per nome; ogni altra
//! parola chiave è rifiutata come sconosciuta. Elenco esatto di minimi e massimi: domanda aperta
//! della spine, qui sei parole chiave.

use serde_json::Value;

use crate::Issue;

const TYPES: [&str; 7] = [
    "object", "array", "string", "number", "integer", "boolean", "null",
];
const FORBIDDEN: [&str; 6] = ["$ref", "oneOf", "anyOf", "allOf", "if", "then"];
const NUMERIC: [&str; 6] = [
    "minimum",
    "maximum",
    "minLength",
    "maxLength",
    "minItems",
    "maxItems",
];

/// Controlla uno schema (e quelli annidati) e aggiunge gli errori con il puntatore alla parola chiave.
pub fn check(schema: &Value, path: &str, out: &mut Vec<Issue>) {
    let Value::Object(map) = schema else {
        out.push(Issue::new("schema.invalid", path));
        return;
    };
    for (key, val) in map {
        let at = format!("{path}/{}", key.replace('~', "~0").replace('/', "~1"));
        match key.as_str() {
            k if FORBIDDEN.contains(&k) => out.push(Issue::new("schema.forbidden_keyword", at)),
            "type" if !val.as_str().is_some_and(|t| TYPES.contains(&t)) => {
                out.push(Issue::new("schema.invalid", at));
            }
            "description" if !val.is_string() => out.push(Issue::new("schema.invalid", at)),
            "required"
                if !val
                    .as_array()
                    .is_some_and(|a| a.iter().all(Value::is_string)) =>
            {
                out.push(Issue::new("schema.invalid", at));
            }
            "enum" if !val.is_array() => out.push(Issue::new("schema.invalid", at)),
            k if NUMERIC.contains(&k) && !val.is_number() => {
                out.push(Issue::new("schema.invalid", at));
            }
            "items" => check(val, &at, out),
            "properties" => match val {
                Value::Object(props) => {
                    for (name, sub) in props {
                        check(
                            sub,
                            &format!("{at}/{}", name.replace('~', "~0").replace('/', "~1")),
                            out,
                        );
                    }
                }
                _ => out.push(Issue::new("schema.invalid", at)),
            },
            "type" | "description" | "required" | "enum" | "default" => {}
            k if NUMERIC.contains(&k) => {}
            _ => out.push(Issue::new("schema.unknown_keyword", at)),
        }
    }
}

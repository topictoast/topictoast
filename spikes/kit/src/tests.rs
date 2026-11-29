//! Controlli minimi della logica: cicli, riferimenti, limiti di profondità, nomi jq vietati.

use super::*;
use serde_json::Value;

fn codes(doc: &str) -> Vec<(&'static str, String)> {
    run(doc, "{}")
        .into_iter()
        .map(|i| (i.code, i.path))
        .collect()
}

const HEAD: &str = r#""document":{"dsl":"1.0.0","namespace":"n","name":"w","version":"1"}"#;

#[test]
fn valid_minimal() {
    let d = format!(r#"{{{HEAD},"do":[{{"a":{{"set":{{"x":"${{ .y }}"}}}}}}]}}"#);
    assert!(codes(&d).is_empty());
}

#[test]
fn dag_cycle_and_unknown() {
    let d = format!(
        r#"{{{HEAD},"do":[{{"g":{{"dag":[{{"a":{{"call":"http","dependsOn":["b","zz"]}}}},{{"b":{{"call":"http","dependsOn":["a"]}}}}]}}}}]}}"#
    );
    let c = codes(&d);
    assert!(c.contains(&("dag.cycle", "/do/0/g/dag".into())));
    assert!(c.contains(&(
        "dag.unknown_reference",
        "/do/0/g/dag/0/a/dependsOn/1".into()
    )));
}

#[test]
fn depth_limits_never_crash() {
    let deep = format!("{}{}", "[".repeat(129), "]".repeat(129));
    assert_eq!(codes(&deep), [("limit.json_depth", String::new())]);
    let parens = format!("${{{}.{}}}", "(".repeat(10_000), ")".repeat(10_000));
    let d = format!(r#"{{{HEAD},"do":[{{"a":{{"set":{{"x":"{parens}"}}}}}}]}}"#);
    assert_eq!(codes(&d), [("limit.jq_depth", "/do/0/a/set/x".into())]);
}

#[test]
fn serde_json_default_limit_is_127() {
    // Misura dietro la scelta di `unbounded_depth`: senza, 128 livelli sono già un errore.
    let at = |n: usize| "[".repeat(n) + &"]".repeat(n);
    assert!(serde_json::from_str::<Value>(&at(127)).is_ok());
    assert!(serde_json::from_str::<Value>(&at(128)).is_err());
}

#[test]
fn forbidden_jq_names() {
    for (expr, bad) in [
        ("$ENV.X", true),
        ("env", true),
        (".env", false),
        ("{env: 1}", false),
        ("input_filename", true),
    ] {
        let d = format!(r#"{{{HEAD},"do":[{{"a":{{"set":{{"x":"${{ {expr} }}"}}}}}}]}}"#);
        assert_eq!(
            codes(&d).iter().any(|c| c.0 == "jq.forbidden_function"),
            bad,
            "{expr}"
        );
    }
}

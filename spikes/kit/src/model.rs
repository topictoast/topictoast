//! Modello ridotto del sottoinsieme OWS (do, set, switch, fork, for, try, call, dag), letto da
//! JSON con serde derivato, e i controlli che lo attraversano: limite dei task annidati, `dag`
//! (riferimenti e cicli), chiamate, cron, schemi di input ed espressioni.
//!
//! Limite noto: serde non dice il percorso dell'errore di forma, quindi `format.invalid` ha il
//! percorso vuoto. Per il prodotto serve un attraversamento a mano o `serde_path_to_error`.

use std::collections::{BTreeMap, BTreeSet};

use serde::Deserialize;
use serde_json::Value;

use crate::{Context, Issue, MAX_TASK_DEPTH};

/// Una voce di lista di task: un oggetto con un solo nome di task come chiave.
type Entry = BTreeMap<String, Task>;

/// Radice del documento.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Workflow {
    document: Document,
    input: Option<InputSpec>,
    schedule: Option<Schedule>,
    r#do: Vec<Entry>,
}

/// Intestazione obbligatoria del documento OWS.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
#[allow(dead_code)] // i campi si leggono solo per la forma
struct Document {
    dsl: String,
    namespace: String,
    name: String,
    version: String,
    title: Option<String>,
    summary: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct InputSpec {
    schema: Option<SchemaSpec>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct SchemaSpec {
    format: String,
    document: Option<Value>,
    resource: Option<Value>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(not(feature = "cron"), allow(dead_code))]
struct Schedule {
    cron: Option<String>,
}

/// Un task: i campi di tutti i tipi, esattamente uno dei quali identifica il tipo.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Task {
    #[serde(rename = "if")]
    if_: Option<String>,
    then: Option<String>,
    #[serde(rename = "dependsOn")]
    depends_on: Option<Vec<String>>,
    set: Option<Value>,
    switch: Option<Vec<BTreeMap<String, Case>>>,
    fork: Option<Fork>,
    #[serde(rename = "for")]
    for_: Option<ForSpec>,
    r#do: Option<Vec<Entry>>,
    #[serde(rename = "try")]
    try_: Option<Vec<Entry>>,
    catch: Option<Catch>,
    call: Option<String>,
    with: Option<Value>,
    dag: Option<Vec<Entry>>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Case {
    when: Option<String>,
    then: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Fork {
    compete: Option<bool>,
    branches: Vec<Entry>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ForSpec {
    each: Option<String>,
    at: Option<String>,
    r#in: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Catch {
    r#as: Option<String>,
    when: Option<String>,
    r#do: Option<Vec<Entry>>,
}

/// Aggiunge un segmento a un puntatore JSON (RFC 6901): `~` e `/` si proteggono.
fn ptr(base: &str, seg: &str) -> String {
    format!("{base}/{}", seg.replace('~', "~0").replace('/', "~1"))
}

/// Attraversa il documento raccogliendo gli errori e le espressioni da compilare.
struct Checker<'a> {
    ctx: &'a Context,
    issues: Vec<Issue>,
    /// Espressioni jq trovate: (puntatore, codice senza `${ }`).
    #[cfg(feature = "jq")]
    exprs: Vec<(String, String)>,
}

/// Controlla tutto il documento e restituisce gli errori (non ordinati).
pub fn check(wf: &Workflow, ctx: &Context) -> Vec<Issue> {
    let mut c = Checker {
        ctx,
        issues: Vec::new(),
        #[cfg(feature = "jq")]
        exprs: Vec::new(),
    };
    #[cfg(feature = "cron")]
    if let Some(cron) = wf.schedule.as_ref().and_then(|s| s.cron.as_deref()) {
        if cron.parse::<croner::Cron>().is_err() {
            c.add("cron.invalid", "/schedule/cron");
        }
    }
    if let Some(schema) = wf.input.as_ref().and_then(|i| i.schema.as_ref()) {
        if schema.format != "json" {
            c.add("schema.format_unsupported", "/input/schema/format");
        }
        if schema.resource.is_some() {
            c.add("schema.resource_unsupported", "/input/schema/resource");
        }
        if let Some(doc) = &schema.document {
            crate::schema::check(doc, "/input/schema/document", &mut c.issues);
        }
    }
    let _ = (&wf.document, &wf.schedule);
    c.entries("/do", &wf.r#do, 1, false);
    #[cfg(feature = "jq")]
    c.issues.extend(crate::jq::check(&c.exprs));
    c.issues
}

impl Checker<'_> {
    fn add(&mut self, code: &'static str, path: &str) {
        self.issues.push(Issue::new(code, path));
    }

    /// Una lista di task (`do`, `dag`, rami, `try`): nomi unici, una chiave per voce.
    fn entries(&mut self, base: &str, list: &[Entry], depth: usize, in_dag: bool) {
        let mut seen = BTreeSet::new();
        for (i, entry) in list.iter().enumerate() {
            let at = ptr(base, &i.to_string());
            let (1, Some((name, task))) = (entry.len(), entry.iter().next()) else {
                self.add("format.entry_shape", &at);
                continue;
            };
            let path = ptr(&at, name);
            if !seen.insert(name.as_str()) {
                self.add("format.duplicate_name", &path);
            }
            if in_dag {
                if task.then.is_some() {
                    self.add("dag.forbidden_key", &ptr(&path, "then"));
                }
                if task.switch.is_some() {
                    self.add("dag.forbidden_key", &ptr(&path, "switch"));
                }
            }
            self.task(&path, task, depth);
        }
    }

    fn task(&mut self, path: &str, t: &Task, depth: usize) {
        if depth > MAX_TASK_DEPTH {
            self.add("limit.task_depth", path);
            return;
        }
        let kinds = [
            t.set.is_some(),
            t.switch.is_some(),
            t.fork.is_some(),
            t.for_.is_some(),
            t.try_.is_some(),
            t.call.is_some(),
            t.dag.is_some(),
            t.r#do.is_some() && t.for_.is_none(),
        ];
        if kinds.iter().filter(|k| **k).count() != 1 {
            self.add("format.task_kind", path);
            return;
        }
        if let Some(s) = &t.if_ {
            self.expr(&ptr(path, "if"), s);
        }
        if let Some(v) = &t.set {
            self.value(&ptr(path, "set"), v);
        }
        if let Some(v) = &t.with {
            self.value(&ptr(path, "with"), v);
        }
        if let Some(cases) = &t.switch {
            for (i, case) in cases.iter().enumerate() {
                let at = ptr(&ptr(path, "switch"), &i.to_string());
                for (name, c) in case {
                    if let Some(w) = &c.when {
                        self.expr(&ptr(&ptr(&at, name), "when"), w);
                    }
                    let _ = &c.then;
                }
            }
        }
        if let Some(f) = &t.fork {
            let _ = f.compete;
            self.entries(
                &ptr(&ptr(path, "fork"), "branches"),
                &f.branches,
                depth + 1,
                false,
            );
        }
        if let Some(f) = &t.for_ {
            self.expr(&ptr(&ptr(path, "for"), "in"), &f.r#in);
            let _ = (&f.each, &f.at);
            match &t.r#do {
                Some(list) => self.entries(&ptr(path, "do"), list, depth + 1, false),
                None => self.add("format.missing_do", path),
            }
        } else if let Some(list) = &t.r#do {
            self.entries(&ptr(path, "do"), list, depth + 1, false);
        }
        if let Some(list) = &t.try_ {
            self.entries(&ptr(path, "try"), list, depth + 1, false);
        }
        if let Some(c) = &t.catch {
            let at = ptr(path, "catch");
            let _ = &c.r#as;
            if let Some(w) = &c.when {
                self.expr(&ptr(&at, "when"), w);
            }
            if let Some(list) = &c.r#do {
                self.entries(&ptr(&at, "do"), list, depth + 1, false);
            }
        }
        if let Some(name) = &t.call {
            if name != "http" && !self.ctx.functions.contains(name) {
                self.add("call.unknown_function", &ptr(path, "call"));
            }
        }
        if let Some(list) = &t.dag {
            let at = ptr(path, "dag");
            self.entries(&at, list, depth + 1, true);
            self.dag_graph(&at, list);
        }
    }

    /// Riferimenti di `dependsOn` a task che non esistono e cicli (algoritmo di Kahn).
    fn dag_graph(&mut self, base: &str, list: &[Entry]) {
        let names: BTreeSet<&str> = list
            .iter()
            .flat_map(|e| e.keys().map(String::as_str))
            .collect();
        // Per ogni task: quante dipendenze valide ha ancora da soddisfare.
        let mut pending: BTreeMap<&str, usize> = BTreeMap::new();
        let mut dependents: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
        for (i, entry) in list.iter().enumerate() {
            let Some((name, task)) = entry.iter().next() else {
                continue;
            };
            let at = ptr(&ptr(base, &i.to_string()), name);
            let deps = task.depends_on.as_deref().unwrap_or_default();
            let mut valid = BTreeSet::new();
            for (j, dep) in deps.iter().enumerate() {
                if names.contains(dep.as_str()) {
                    valid.insert(dep.as_str());
                } else {
                    self.add(
                        "dag.unknown_reference",
                        &ptr(&ptr(&at, "dependsOn"), &j.to_string()),
                    );
                }
            }
            pending.insert(name, valid.len());
            for dep in valid {
                dependents.entry(dep).or_default().push(name);
            }
        }
        let mut ready: Vec<&str> = pending
            .iter()
            .filter(|(_, n)| **n == 0)
            .map(|(k, _)| *k)
            .collect();
        let mut done = 0;
        while let Some(name) = ready.pop() {
            done += 1;
            for d in dependents.get(name).into_iter().flatten() {
                if let Some(n) = pending.get_mut(d) {
                    *n -= 1;
                    if *n == 0 {
                        ready.push(d);
                    }
                }
            }
        }
        if done < pending.len() {
            self.add("dag.cycle", base);
        }
    }

    /// Cerca stringhe-espressione in un valore JSON qualsiasi (`set`, `with`).
    fn value(&mut self, path: &str, v: &Value) {
        match v {
            Value::String(s) => self.expr(path, s),
            Value::Array(a) => {
                for (i, x) in a.iter().enumerate() {
                    self.value(&ptr(path, &i.to_string()), x);
                }
            }
            Value::Object(m) => {
                for (k, x) in m {
                    self.value(&ptr(path, k), x);
                }
            }
            _ => {}
        }
    }

    /// Una stringa del documento: `$secrets` e `$authorization` sono vietati (AD-8); se è
    /// un'espressione `${ ... }` si raccoglie per la compilazione.
    fn expr(&mut self, path: &str, s: &str) {
        if s.contains("$secrets") || s.contains("$authorization") {
            // Non si compila: jaq la rifiuterebbe come variabile non definita.
            self.add("format.forbidden_variable", path);
        } else {
            #[cfg(feature = "jq")]
            if let Some(code) = crate::jq::runtime_expr(s) {
                self.exprs.push((path.to_owned(), code.to_owned()));
            }
        }
    }
}

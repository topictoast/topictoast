//! Smoke dello spike S-4: una sola funzione esportata a JS con napi-rs.

use napi_derive::napi;

/// Legge `doc` come JSON e restituisce un esito JSON:
/// `{"ok":true,"keys":N}` oppure `{"ok":false,"error":"..."}`.
#[napi]
pub fn validate(doc: String) -> String {
    match serde_json::from_str::<serde_json::Value>(&doc) {
        Ok(v) => {
            let keys = v.as_object().map_or(0, |o| o.len());
            serde_json::json!({ "ok": true, "keys": keys }).to_string()
        }
        Err(e) => serde_json::json!({ "ok": false, "error": e.to_string() }).to_string(),
    }
}

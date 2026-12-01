//! Tipi dell'API pubblica e del protocollo dei worker di topictoast; sono la sorgente dello schema
//! OpenAPI.
//!
//! Crate puro: niente I/O, nessuna dipendenza dal resto del workspace. Lo usano il motore e l'SDK
//! Rust. Il test di purezza in `crates/domain/tests/purity.rs` lo verifica sul grafo di Cargo.

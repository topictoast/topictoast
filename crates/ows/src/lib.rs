//! Modello OWS di topictoast: i tipi del sottoinsieme di Open Workflow Specification 1.1
//! supportato, più il task `dag`, con lettura, scrittura e forma canonica del documento.
//!
//! Crate puro: niente I/O, niente runtime async, nessuna dipendenza dal resto del workspace.
//! Il test di purezza in `crates/domain/tests/purity.rs` lo verifica sul grafo di Cargo.

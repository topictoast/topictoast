//! Dominio di topictoast: validatore dei workflow, linguaggio degli schemi, stati delle esecuzioni
//! con la regola di propagazione, e le porte verso gli adattatori.
//!
//! Crate puro: niente I/O, niente runtime async, client HTTP o driver di database. Dal workspace
//! può dipendere solo da `ows`. Il test di purezza in `tests/purity.rs` lo verifica sul grafo di
//! Cargo.

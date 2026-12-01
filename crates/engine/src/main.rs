//! Binario `topictoast`: il motore. È l'unica composition root del sistema, il solo punto che
//! sceglie gli adattatori.

use std::process::ExitCode;

/// Unico argomento riconosciuto in questa storia (contratto in `contracts/cli-version.md`).
const VERSION_FLAG: &str = "--version";

/// Con `--version` come unico argomento stampa la versione del workspace ed esce con 0; in ogni
/// altro caso (anche argomenti non UTF-8) stampa l'uso su stderr ed esce con 2.
fn main() -> ExitCode {
    let mut args = std::env::args_os().skip(1);
    // Il confronto è su `OsString`: un argomento non UTF-8 non può mai andare in panic.
    if args.next().is_some_and(|a| a == VERSION_FLAG) && args.next().is_none() {
        println!("topictoast {}", env!("CARGO_PKG_VERSION"));
        ExitCode::SUCCESS
    } else {
        eprintln!("uso: topictoast {VERSION_FLAG}");
        ExitCode::from(2)
    }
}

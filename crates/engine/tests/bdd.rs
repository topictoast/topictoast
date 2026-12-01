//! Scenari BDD del motore, eseguiti con cucumber sulla cartella `features/` della radice.
//!
//! Il bus (Iggy) e il database (Postgres) sono contenitori veri avviati con testcontainers, con
//! porte dell'host casuali e password generate a ogni esecuzione. Il binario `topictoast` è
//! quello già costruito da cargo: non gira mai dentro il processo di test.

use std::{fs::File, io::Read, process::Command, time::Duration};

use cucumber::{World, given, then, when};
use testcontainers::{
    ContainerAsync, GenericImage, ImageExt,
    core::{Healthcheck, IntoContainerPort, WaitFor},
    runners::AsyncRunner,
};

/// Etichetta messa su ogni contenitore di prova, per riconoscere quelli rimasti.
const LABEL: (&str, &str) = ("topictoast.test", "bdd");

/// Esito del binario `topictoast`: stdout, stderr e codice d'uscita.
#[derive(Debug)]
struct Output {
    stdout: String,
    stderr: String,
    code: Option<i32>,
}

/// `World` dello scenario: i contenitori avviati e l'esito del binario.
#[derive(Debug, Default, World)]
struct EngineWorld {
    containers: Vec<ContainerAsync<GenericImage>>,
    output: Option<Output>,
}

/// Password casuale: 16 byte di `/dev/urandom` in esadecimale.
fn random_password() -> String {
    let mut bytes = [0u8; 16];
    File::open("/dev/urandom")
        .and_then(|mut f| f.read_exact(&mut bytes))
        .expect("/dev/urandom deve essere leggibile");
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Avvia Iggy e Postgres con porte dell'host casuali.
#[given("il bus e il database avviati")]
async fn bus_and_database_started(world: &mut EngineWorld) {
    // Iggy: senza seccomp disattivato e memlock illimitato esce subito (io_uring negato).
    let bus = GenericImage::new("apache/iggy", "0.10.0")
        .with_exposed_port(8090.tcp())
        .with_wait_for(WaitFor::message_on_stdout(
            "server client listeners started",
        ))
        .with_security_opt("seccomp=unconfined")
        .with_ulimit("memlock", -1, Some(-1))
        .with_env_var("IGGY_ROOT_USERNAME", "root")
        .with_env_var("IGGY_ROOT_PASSWORD", random_password())
        .with_env_var("IGGY_TCP_ADDRESS", "0.0.0.0:8090")
        .with_env_var("IGGY_NODE_ADVERTISED_ADDRESS", "localhost")
        .with_env_var("IGGY_HTTP_ENABLED", "false")
        .with_env_var("IGGY_QUIC_ENABLED", "false")
        .with_env_var("IGGY_WEBSOCKET_ENABLED", "false")
        .with_label(LABEL.0, LABEL.1)
        .start()
        .await
        .expect("il bus deve avviarsi");
    world.containers.push(bus);

    let database = GenericImage::new("postgres", "18.7")
        .with_exposed_port(5432.tcp())
        .with_wait_for(WaitFor::healthcheck())
        .with_health_check(
            Healthcheck::cmd_shell("pg_isready -h 127.0.0.1")
                .with_interval(Duration::from_millis(250))
                .with_retries(120),
        )
        .with_env_var("POSTGRES_PASSWORD", random_password())
        .with_label(LABEL.0, LABEL.1)
        .start()
        .await
        .expect("il database deve avviarsi");
    world.containers.push(database);
}

/// Lancia il binario già costruito con `--version` e ne conserva l'esito.
#[when("chiedo al motore la sua versione")]
fn ask_engine_version(world: &mut EngineWorld) {
    let out = Command::new(env!("CARGO_BIN_EXE_topictoast"))
        .arg("--version")
        .output()
        .expect("il binario deve partire");
    world.output = Some(Output {
        stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
        code: out.status.code(),
    });
}

/// Controlla stdout esatto e codice d'uscita 0.
#[then("il motore stampa la versione del workspace ed esce con codice 0")]
fn engine_prints_workspace_version(world: &mut EngineWorld) {
    let out = world.output.as_ref().expect("il binario deve aver girato");
    let expected = format!("topictoast {}\n", env!("CARGO_PKG_VERSION"));
    assert!(
        out.stdout == expected && out.code == Some(0),
        "atteso stdout {expected:?} e codice 0; ricevuto stdout {:?}, stderr {:?}, codice {:?}",
        out.stdout,
        out.stderr,
        out.code
    );
}

#[tokio::main]
async fn main() {
    EngineWorld::cucumber()
        .fail_on_skipped()
        // Rimozione esplicita dei contenitori, anche se lo scenario è fallito.
        .after(|_, _, _, _, world| {
            Box::pin(async move {
                if let Some(world) = world {
                    for container in world.containers.drain(..) {
                        let _ = container.rm().await;
                    }
                }
            })
        })
        .run_and_exit(concat!(env!("CARGO_MANIFEST_DIR"), "/../../features"))
        .await;
}

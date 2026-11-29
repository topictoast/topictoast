//! Script di build dello spike S-4.
//!
//! Dopo `napi_build::setup()` (che passa `-zstack-size=64000000` a wasm-ld) si può aggiungere
//! un secondo `-zstack-size`: con `KIT_STACK_SIZE` impostata vince l'ultimo, che sta dopo quello
//! di napi-build. Le opzioni di `RUSTFLAGS` sarebbero prima e perderebbero (provato). Quale valore
//! vince si legge nel `.wasm` (`wasm-layout.mjs`).

fn main() {
    napi_build::setup();
    println!("cargo:rerun-if-env-changed=KIT_STACK_SIZE");
    if let Ok(size) = std::env::var("KIT_STACK_SIZE") {
        println!("cargo:rustc-link-arg=-zstack-size={size}");
    }
}

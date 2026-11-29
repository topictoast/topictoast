// Bundle ESM preconfezionato del validatore (variante «senza bundler» di K6): le dipendenze
// (@napi-rs/wasm-runtime, @emnapi/runtime) stanno dentro, il .wasm resta un file a parte in
// assets/ (in modo libreria Vite lo metterebbe in linea come data:, che connect-src vieta).
// Solo per questo bundle; la pagina ospite con Vite usa le impostazioni predefinite.
export default {
  build: {
    target: 'esnext',
    assetsInlineLimit: 0,
    modulePreload: false,
    rollupOptions: {
      input: 'host/plain-entry.js',
      preserveEntrySignatures: 'strict',
      output: { entryFileNames: 'validator.bundle.js', format: 'es' },
    },
  },
};

// Scrive il file di configurazione napi di una variante (letto da `napi build --config-path`).
// Parte dalla sezione `napi` di package.json e cambia la memoria iniziale e il tipo di caricatore.
// Uso: node napi-config.mjs <file-uscita> <pagine-iniziali> <async: true|false>
import fs from 'node:fs';

const [out, pages, asyncInit] = process.argv.slice(2);
const { napi } = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
napi.wasm.threadlessInitialMemory = Number(pages);
napi.wasm.browser.asyncInit = asyncInit === 'true';
fs.writeFileSync(out, JSON.stringify(napi, null, 2));

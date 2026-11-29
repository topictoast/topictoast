// Esegue il modulo NATIVO su ogni documento del corpus e scrive l'esito atteso in
// risultati/kit-atteso/<nome>.json: la stringa restituita, byte per byte, senza a capo finale.
// Uso: node make-expected.mjs   (dopo ./build-native.sh)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const corpus = path.join(root, 'corpus');
const outDir = path.join(root, 'risultati', 'kit-atteso');
const native = createRequire(import.meta.url)(path.join(root, 'build/native/validator.linux-x64-gnu.node'));
const context = fs.readFileSync(path.join(corpus, 'context.json'), 'utf8');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
for (const file of fs.readdirSync(corpus).filter((f) => f.endsWith('.json') && f !== 'context.json').sort()) {
  const name = file.slice(0, -5);
  const out = native.validate(fs.readFileSync(path.join(corpus, file), 'utf8'), context);
  fs.writeFileSync(path.join(outDir, file), out);
  const codes = JSON.parse(out).errors.map((e) => `${e.code}@${e.path.length > 60 ? e.path.slice(0, 57) + '...' : e.path}`);
  console.log(`${name.padEnd(40)} ${codes.length ? codes.join(' ') : 'ok'}`);
}

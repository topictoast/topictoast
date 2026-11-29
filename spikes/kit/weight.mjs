// M1: somma dei byte di `gzip -9` di ogni chunk JS e del .wasm che la pagina dell'app ospite
// carica per validare, ricavati dalle richieste registrate dal server (file grezzi delle righe
// m1-<variante> in Chromium). Una riga per file; somma per variante, soglia 614.400 byte sulla
// build giudicata (w-s-full). Il chunk d'ingresso (index-*.js: pagina ospite + prova) è
// elencato e la somma si riporta con e senza.
// Uso: node weight.mjs [smoke]   -> risultati/[smoke-]kit-m1-laptop.txt
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const smoke = process.argv[2] === 'smoke';
const prefix = smoke ? 'smoke-' : '';
const LIMIT = 819200;
const variants = [
  ['w-s-base', 's', 'base'],
  ['w-s-jq', 's', '+jq'],
  ['w-s-cron', 's', '+cron'],
  ['w-s-full', 's', 'completo (giudicata)'],
  ['w-o3-full', '3', 'completo'],
  ['w-z-full', 'z', 'completo'],
];
const gz = (buf) => spawnSync('gzip', ['-9', '-c'], { input: buf, maxBuffer: 1 << 28 }).stdout.length;

const out = [
  'M1: peso gzip -9 dei file che la pagina ospite carica per validare (regole: risultati/kit-regola.txt)',
  `utc: ${new Date().toISOString()}`,
  `prova_di_fumo: ${smoke ? 'si' : 'no'}`,
  `soglia_byte: ${LIMIT} (800 KB come 819.200 byte, soglia di Marco modificata il 2026-11-29)`,
  'fonte dell\'elenco: richieste GET con risposta 200 registrate dal server nei file grezzi kit-m1-<variante>-chromium-1',
];
for (const [name, opt, feat] of variants) {
  const rawFile = path.join(root, 'risultati', `${prefix}kit-m1-${name}-chromium-1-laptop.txt`);
  out.push('', `== ${name} (opt-level ${opt}, ${feat}) ==`, `file_grezzo: risultati/${path.basename(rawFile)}`);
  if (!fs.existsSync(rawFile)) {
    out.push('assente');
    continue;
  }
  const raw = fs.readFileSync(rawFile, 'utf8');
  const files = [...raw.matchAll(/^PAGINA GET (\S+) -> 200 /gm)]
    .map((m) => m[1].split('?')[0])
    .filter((p) => /\.(js|wasm)$/.test(p));
  let total = 0;
  let withoutEntry = 0;
  for (const p of [...new Set(files)]) {
    const buf = fs.readFileSync(path.join(root, 'dist', name, p));
    const g = gz(buf);
    const entry = /\/index-[^/]+\.js$/.test(p);
    total += g;
    if (!entry) withoutEntry += g;
    out.push(`  ${p}: ${buf.length} byte, gzip9 ${g} byte${entry ? ' (chunk d\'ingresso: pagina ospite e prova)' : ''}`);
  }
  out.push(`somma_gzip9_byte: ${total}`, `somma_gzip9_senza_chunk_d_ingresso_byte: ${withoutEntry}`);
  if (name === 'w-s-full') out.push(`m1: ${total <= LIMIT ? 'SUPERATA' : 'FALLITA'} (${total} contro ${LIMIT}; senza chunk d'ingresso ${withoutEntry})`);
}
fs.writeFileSync(path.join(root, 'risultati', `${prefix}kit-m1-laptop.txt`), `${out.join('\n')}\n`);
console.log(out.join('\n'));

// Legge un .wasm e stampa quello che serve a S-4 (PIANO sezione 1, punto 6):
// valore iniziale del primo global (puntatore dello stack) e minimo/massimo dichiarati
// della memoria importata. Solo built-in di Node, nessun modulo wasm caricato.
// Uso: node wasm-layout.mjs <file.wasm> [--json]
import fs from 'node:fs';
import crypto from 'node:crypto';

const file = process.argv[2];
const asJson = process.argv.includes('--json');
const buf = fs.readFileSync(file);
let pos = 8; // dopo magic e versione

function u32() {
  let result = 0n;
  let shift = 0n;
  for (;;) {
    const b = buf[pos++];
    result |= BigInt(b & 0x7f) << shift;
    if (!(b & 0x80)) return Number(result);
    shift += 7n;
  }
}
function s32() {
  let result = 0n;
  let shift = 0n;
  let b;
  do {
    b = buf[pos++];
    result |= BigInt(b & 0x7f) << shift;
    shift += 7n;
  } while (b & 0x80);
  if (b & 0x40) result -= 1n << shift;
  return Number(result);
}
const name = () => {
  const n = u32();
  const s = buf.toString('utf8', pos, pos + n);
  pos += n;
  return s;
};
function limits() {
  const flag = u32();
  const min = u32();
  const max = flag & 1 ? u32() : null;
  return { min, max, shared: Boolean(flag & 2), memory64: Boolean(flag & 4) };
}

const out = { file, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
out.importedGlobals = 0;
while (pos < buf.length) {
  const id = buf[pos++];
  const size = u32();
  const end = pos + size;
  if (id === 2) {
    // Sezione import: modulo, campo, tipo (0 funzione, 1 tabella, 2 memoria, 3 global, 4 tag).
    const n = u32();
    for (let i = 0; i < n; i++) {
      const module = name();
      const field = name();
      const kind = buf[pos++];
      if (kind === 0) u32();
      else if (kind === 1) {
        pos++;
        limits();
      } else if (kind === 2) out.memory = { module, field, ...limits() };
      else if (kind === 3) {
        pos += 2;
        out.importedGlobals++;
      } else if (kind === 4) {
        pos++;
        u32();
      }
    }
  } else if (id === 6) {
    // Sezione global: il primo global definito, se i32.const, è il puntatore dello stack.
    const n = u32();
    out.definedGlobals = n;
    if (n > 0) {
      pos++; // tipo del valore
      pos++; // mutabilità
      const op = buf[pos++];
      if (op === 0x41) out.stackPointerInitial = s32();
    }
  }
  pos = end;
}
if (out.memory) {
  out.memory.minBytes = out.memory.min * 65536;
  out.memory.maxBytes = out.memory.max === null ? null : out.memory.max * 65536;
}
if (asJson) console.log(JSON.stringify(out));
else {
  console.log(`file: ${out.file}`);
  console.log(`dimensione_byte: ${out.bytes}`);
  console.log(`sha256: ${out.sha256}`);
  console.log(`global_importati: ${out.importedGlobals}`);
  console.log(`primo_global_definito_stack_pointer_iniziale: ${out.stackPointerInitial ?? 'n/d'}`);
  const m = out.memory;
  if (m) {
    console.log(`memoria_importata: ${m.module}.${m.field}`);
    console.log(`memoria_minimo_pagine: ${m.min} (${m.minBytes} byte)`);
    console.log(`memoria_massimo_pagine: ${m.max ?? 'nessuno'} (${m.maxBytes ?? 'n/d'} byte)`);
    console.log(`memoria_condivisa: ${m.shared}`);
  } else console.log('memoria_importata: nessuna');
}

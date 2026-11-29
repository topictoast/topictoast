// Prova fuori dalle regole: annidamenti jq che il controllo di profondità non conta (non usano
// parentesi). Un caso per processo, perché un crash del nativo chiude Node.
// Uso: node probe-jq-depth.mjs                 (tutti i casi, scrive su stdout)
//      node probe-jq-depth.mjs <bersaglio> <caso> <n>   (un caso solo, usato dal ciclo)
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname);
const require = createRequire(import.meta.url);

// Espressioni jq senza parentesi tonde, quadre o graffe.
const cases = {
  if: (n) => 'if true then '.repeat(n) + '.' + ' else . end'.repeat(n),
  pipe: (n) => Array(n).fill('.').join(' | '),
  try: (n) => 'try '.repeat(n) + '.',
  neg: (n) => '- '.repeat(n) + '1',
  and: (n) => Array(n).fill('true').join(' and '),
};
const targets = {
  native: () => require(path.join(root, 'build/native/validator.linux-x64-gnu.node')),
  '64m': () => require(path.join(root, 'build/64m/validator.wasip1.cjs')),
  '8m': () => require(path.join(root, 'build/8m/validator.wasip1.cjs')),
  '1m': () => require(path.join(root, 'build/1m/validator.wasip1.cjs')),
};

function doc(expr) {
  return JSON.stringify({
    document: { dsl: '1.0.0', namespace: 'example', name: 'probe', version: '1.0.0' },
    do: [{ a: { set: { x: '${ ' + expr + ' }' } } }],
  });
}

const [target, kind, nText] = process.argv.slice(2);
if (target) {
  const mod = targets[target]();
  const out = mod.validate(doc(cases[kind](Number(nText))), '{}');
  process.stdout.write(out.slice(0, 160));
} else {
  console.log('Prova fuori dalle regole: annidamenti jq senza parentesi');
  console.log(`utc: ${new Date().toISOString()}`);
  console.log('esecuzione: Node ' + process.version + ' (V8, lo stesso motore di Chromium), un processo per caso');
  for (const kind of Object.keys(cases)) {
    for (const n of [64, 1000, 10000, 100000]) {
      for (const target of Object.keys(targets)) {
        const r = spawnSync(process.execPath, [new URL(import.meta.url).pathname, target, kind, String(n)], {
          encoding: 'utf8',
          timeout: 60000,
        });
        const err = (r.stderr || '').split('\n').find((l) => /Error|error|abort|overflow|unreachable/i.test(l)) || '';
        const what = r.status === 0 ? r.stdout : `uscita=${r.status} segnale=${r.signal} ${err.trim().slice(0, 120)}`;
        console.log(`${kind} n=${n} ${target}: ${what}`);
      }
    }
  }
}

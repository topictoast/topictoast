// Genera il corpus dello spike S-4: un file JSON per documento in questa cartella (PIANO sezione 2).
// I file generati si committano; rigenerarli non deve cambiare nulla. Solo built-in di Node.
// Uso: node corpus/generate.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const docs = new Map();
const add = (name, value) => docs.set(name, typeof value === 'string' ? value : JSON.stringify(value));

const document = { dsl: '1.0.0', namespace: 'example', name: 'corpus', version: '1.0.0' };
const wf = (list, extra = {}) => ({ document, ...extra, do: list });
const task = (name, body) => ({ [name]: body });
const http = (url = 'https://example.com/api') => ({ call: 'http', with: { method: 'get', endpoint: url } });

// ---- Contesto fisso -------------------------------------------------------------------------
add('context', { functions: ['notify', 'transform'] });

// ---- Documenti validi -----------------------------------------------------------------------
// Il documento piccolo di M2 e M3.
add('valid-small', wf([task('hello', { set: { greeting: '${ "ciao " + .name }' } }), task('fetch', http())]));

add(
  'valid-all-kinds',
  wf(
    [
      task('prepare', { set: { total: '${ [.items[].price] | add }', label: 'fisso' } }),
      task('route', {
        switch: [
          { big: { when: '${ .total > 100 }', then: 'bulk' } },
          { small: { then: 'single' } },
        ],
      }),
      task('bulk', { call: 'notify', with: { to: 'ops@example.org' }, then: 'fan' }),
      task('single', { call: 'transform', with: { mode: '${ $input.mode // "plain" }' } }),
      task('fan', {
        fork: { compete: false, branches: [task('a', http('https://example.com/a')), task('b', http('https://example.net/b'))] },
      }),
      task('each', { for: { each: 'item', in: '${ .items }', at: 'idx' }, do: [task('log', { set: { n: '${ $task.name }' } })] }),
      task('guarded', {
        try: [task('risky', { ...http('https://example.org/x'), if: '${ .enabled }' })],
        catch: { as: 'err', when: '${ .status == 503 }', do: [task('fallback', { set: { ok: false } })] },
      }),
      task('graph', {
        dag: [
          task('load', http()),
          task('clean', { set: { x: '${ .rows | map(select(. != null)) }' }, dependsOn: ['load'] }),
          task('stats', { set: { n: '${ .rows | length }' }, dependsOn: ['load'] }),
          task('join', { call: 'notify', dependsOn: ['clean', 'stats'] }),
        ],
      }),
    ],
    {
      input: {
        schema: {
          format: 'json',
          document: {
            type: 'object',
            description: 'ordine',
            required: ['items'],
            properties: {
              items: { type: 'array', minItems: 1, maxItems: 100, items: { type: 'object', properties: { price: { type: 'number', minimum: 0 } } } },
              mode: { type: 'string', enum: ['plain', 'rich'], default: 'plain', minLength: 1, maxLength: 16 },
              enabled: { type: 'boolean' },
            },
          },
        },
      },
      schedule: { cron: '*/15 8-18 * * 1-5' },
    },
  ),
);

add(
  'valid-unicode',
  wf([
    task('caffè☕', { set: { saluto: '${ "perché 世界 🌍" }', testo: 'àèéìòù — «virgolette» — 日本語 — ñ' } }),
    task('cittá-ß', { set: { x: '${ "naïve" | ascii_downcase }' } }),
  ]),
);

// 500 task in un dag, 200 con espressioni jq (M3 e il peso del compilatore jq).
{
  const exprs = [
    '${ .a + 1 }',
    '${ .items | map(.id) | join(",") }',
    '${ .name | ascii_downcase | test("^[a-z]+$") }',
    '${ [.[] | select(.n > 3)] | length }',
    '${ .when | todate }',
    '${ .text | @base64 }',
    '${ .a as $x | .b | . + $x }',
    '${ reduce .[] as $i (0; . + $i) }',
    '${ if .ok then "si" else "no" end }',
    '${ .path | split("/") | last }',
  ];
  const nodes = [];
  for (let i = 0; i < 500; i++) {
    const body = i % 5 < 2 ? { set: { v: exprs[(i / 5 | 0) % exprs.length] } } : http(`https://example.com/n/${i}`);
    if (i > 0 && i % 7 !== 0) body.dependsOn = [`t${i - 1}`];
    if (i > 10 && i % 11 === 0) body.dependsOn = [...(body.dependsOn ?? []), `t${i - 10}`];
    nodes.push(task(`t${i}`, body));
  }
  add('valid-large-500', wf([task('big', { dag: nodes })]));
}

// ---- Classi di errore -----------------------------------------------------------------------
add('invalid-format-syntax', '{"document": {"dsl": "1.0.0",');
add('invalid-format-field', wf([task('a', { set: { x: 1 }, unknownField: true })]));
add('invalid-format-root', { document, do: [], extra: 1 });
add('invalid-format-task-kind', wf([task('a', { ...http(), set: { x: 1 } })]));
add('invalid-format-entry-shape', wf([{ a: { set: {} }, b: { set: {} } }]));
add('invalid-format-duplicate-name', wf([task('a', { set: {} }), task('a', { set: {} })]));
add('invalid-format-missing-do', wf([task('a', { for: { in: '${ .x }' } })]));
add('invalid-call-unknown-function', wf([task('a', { call: 'missing_fn' })]));
add('invalid-dag-unknown-reference', wf([task('g', { dag: [task('a', { ...http(), dependsOn: ['ghost'] })] })]));
add(
  'invalid-dag-cycle',
  wf([
    task('g', {
      dag: [task('a', { ...http(), dependsOn: ['c'] }), task('b', { ...http(), dependsOn: ['a'] }), task('c', { ...http(), dependsOn: ['b'] })],
    }),
  ]),
);
add('invalid-dag-self-cycle', wf([task('g', { dag: [task('a', { ...http(), dependsOn: ['a'] })] })]));
add('invalid-dag-forbidden-key', wf([task('g', { dag: [task('a', { ...http(), then: 'end' })] })]));
add(
  'invalid-unicode-path',
  wf([task('gruppo-è', { dag: [task('città', { ...http(), dependsOn: ['perché'] })] })]),
);
add('invalid-schema-ref', wf([task('a', { set: {} })], { input: { schema: { format: 'json', document: { $ref: '#/$defs/x' } } } }));
add(
  'invalid-schema-forbidden-keywords',
  wf([task('a', { set: {} })], {
    input: { schema: { format: 'json', document: { type: 'object', properties: { p: { oneOf: [{ type: 'string' }] }, q: { anyOf: [] }, r: { allOf: [] }, s: { if: {}, then: {} } } } } },
  }),
);
add('invalid-schema-unknown-keyword', wf([task('a', { set: {} })], { input: { schema: { format: 'json', document: { type: 'string', pattern: '^a' } } } }));
add(
  'invalid-schema-format-resource',
  wf([task('a', { set: {} })], { input: { schema: { format: 'avro', resource: { endpoint: 'https://example.com/s.json' } } } }),
);
add('invalid-jq-syntax', wf([task('a', { set: { x: '${ .a | | }' } })]));
add('invalid-jq-undefined-function', wf([task('a', { set: { x: '${ nosuchfunction(.a) }' } })]));
add('invalid-jq-forbidden-dollar-env', wf([task('a', { set: { x: '${ $ENV.HOME }' } })]));
add('invalid-jq-forbidden-env', wf([task('a', { set: { x: '${ env.PATH }' } })]));
add('invalid-jq-forbidden-input-filename', wf([task('a', { set: { x: '${ input_filename }' } })]));
add('invalid-jq-forbidden-import', wf([task('a', { set: { x: '${ import "m" as m; m::f }' } })]));
add('invalid-jq-forbidden-include', wf([task('a', { set: { x: '${ include "m"; f }' } })]));
add('invalid-secrets-variable', wf([task('a', { set: { x: '${ $secrets.token }' } })]));
add('invalid-cron', wf([task('a', { set: {} })], { schedule: { cron: 'ogni minuto' } }));

// ---- Limiti di profondità: al limite (validi) e appena oltre ---------------------------------
// Profondità JSON: radice 1, `do` 2, voce 3, task 4, `set` 5; il valore annidato parte a 6.
const deepJson = (depth) => wf([task('deep', { set: { x: JSON.parse('['.repeat(depth - 5) + ']'.repeat(depth - 5)) } })]);
add('valid-limit-json-128', deepJson(128));
add('limit-json-129', deepJson(129));
// Una riga: serve a provare che il controllo non usa ricorsione (100.000 livelli).
add('limit-json-100000', '['.repeat(100000) + ']'.repeat(100000));

// Task annidati con `do`: il task a livello k è il k-esimo.
const nested = (levels) => {
  let body = { set: { leaf: true } }; // il task di livello `levels`
  for (let k = levels - 1; k >= 1; k--) body = { do: [task(`t${k + 1}`, body)] };
  return wf([task('t1', body)]);
};
add('valid-limit-tasks-32', nested(32));
add('limit-tasks-33', nested(33));

const parens = (n) => '${ ' + '('.repeat(n) + '.a' + ')'.repeat(n) + ' }';
add('valid-limit-jq-64', wf([task('a', { set: { x: parens(64) } })]));
add('limit-jq-65', wf([task('a', { set: { x: parens(65) } })]));
add('limit-jq-10000-parens', wf([task('a', { set: { x: parens(10000) } })]));
add('limit-jq-interpolation', wf([task('a', { set: { x: '${ "' + '\\(1 + '.repeat(70) + '1' + ')'.repeat(70) + '" }' } })]));

// ---- Scrittura ------------------------------------------------------------------------------
for (const f of fs.readdirSync(dir)) if (f.endsWith('.json')) fs.rmSync(path.join(dir, f));
for (const [name, text] of docs) fs.writeFileSync(path.join(dir, `${name}.json`), text);
console.log(`${docs.size} file scritti in ${dir}`);

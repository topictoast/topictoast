// Controlli sulle dipendenze dello spike S-4: avvisi di OSV per ogni pacchetto di Cargo.lock e
// package-lock.json, e licenza di ogni pacchetto (cargo metadata --offline; node_modules/*/
// package.json). Elenco delle licenze ammesse: sezione Stack della spine (NFR-11).
// Ai servizi esterni vanno solo nome e versione dei pacchetti pubblici: i pacchetti locali
// dello spike (kitvalidator, kit-spike, @topictoast/validator) non si mandano.
// Uso: node deps.mjs [smoke]   -> risultati/[smoke-]dipendenze.txt
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const smoke = process.argv[2] === 'smoke';
const UA = { 'User-Agent': 'spike-dependency-check', 'Content-Type': 'application/json' };
const LOCAL = new Set(['kitvalidator', 'kit-spike', '@topictoast/validator']);

// ---- Pacchetti ---------------------------------------------------------------------------------
const cargo = [...fs.readFileSync(path.join(root, 'Cargo.lock'), 'utf8').matchAll(/\[\[package\]\]\nname = "([^"]+)"\nversion = "([^"]+)"(\nsource = "[^"]+")?/g)]
  .filter((m) => m[3] && !LOCAL.has(m[1]))
  .map((m) => ({ eco: 'crates.io', name: m[1], version: m[2] }));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const npm = Object.entries(lock.packages)
  .filter(([k, v]) => k.startsWith('node_modules/') && !v.link && !LOCAL.has(k.replace(/^.*node_modules\//, '')))
  .map(([k, v]) => ({ eco: 'npm', name: k.replace(/^.*node_modules\//, ''), version: v.version, dev: Boolean(v.dev), lockLicense: v.license }));
const all = [...cargo, ...npm];

// ---- OSV ---------------------------------------------------------------------------------------
const queries = all.map((p) => ({ package: { name: p.name, ecosystem: p.eco }, version: p.version }));
const osv = [];
for (let i = 0; i < queries.length; i += 500) {
  const r = await fetch('https://api.osv.dev/v1/querybatch', { method: 'POST', headers: UA, body: JSON.stringify({ queries: queries.slice(i, i + 500) }) });
  if (!r.ok) throw new Error(`OSV: ${r.status}`);
  osv.push(...(await r.json()).results);
}
if (osv.length !== queries.length) throw new Error(`OSV: ${osv.length} risposte per ${queries.length} richieste`);
const advisories = [];
for (const [i, res] of osv.entries()) {
  for (const v of res.vulns ?? []) {
    const d = await (await fetch(`https://api.osv.dev/v1/vulns/${encodeURIComponent(v.id)}`, { headers: UA })).json();
    const fixed = (d.affected ?? []).flatMap((a) => (a.ranges ?? []).flatMap((r) => (r.events ?? []).filter((e) => e.fixed).map((e) => e.fixed)));
    advisories.push(`${all[i].eco} ${all[i].name} ${all[i].version}: ${v.id} (${(d.aliases ?? []).join(', ') || 'nessun alias'}) ${d.summary ?? ''} | corretto in: ${[...new Set(fixed)].join(', ') || 'n/d'}`);
  }
}

// ---- Licenze -----------------------------------------------------------------------------------
const ALLOWED = new Set(['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Zlib', '0BSD', 'Unicode-3.0', 'CDLA-Permissive-2.0', 'BSL-1.0', 'CC0-1.0', 'bzip2-1.0.6', 'BlueOak-1.0.0', 'MPL-2.0']);
const DEV_ONLY = new Set(['CC-BY-4.0', 'PSF-2.0']);
const WITH_OK = new Set(['LLVM-exception']);
/** Valuta un'espressione SPDX con le regole della spine: OR basta una ammessa, AND servono tutte. */
function allowed(expr, dev) {
  const e = expr.replace(/[()]/g, ' ').replace(/\//g, ' OR ');
  return e.split(/\s+OR\s+/).some((alt) =>
    alt.split(/\s+AND\s+/).every((t) => {
      const [id, , exc] = t.trim().split(/\s+/);
      if (exc && !WITH_OK.has(exc)) return false;
      return ALLOWED.has(id) || (dev && DEV_ONLY.has(id));
    }),
  );
}
const meta = JSON.parse(execFileSync('cargo', ['metadata', '--offline', '--format-version', '1', '--locked'], { cwd: root, maxBuffer: 1 << 28, env: { ...process.env, CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? `${process.env.HOME}/.cache/cargo-targets/topictoast-spike-kit` } }));
const licenses = [];
for (const p of meta.packages) {
  if (LOCAL.has(p.name)) continue;
  licenses.push({ eco: 'crates.io', name: p.name, version: p.version, license: p.license ?? (p.license_file ? `file:${p.license_file}` : 'NESSUNA'), dev: false });
}
for (const p of npm) {
  // Pacchetti per altre piattaforme non sono installati: vale la licenza del lockfile.
  const file = path.join(root, 'node_modules', p.name, 'package.json');
  const pj = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { license: p.lockLicense };
  const lic = typeof pj.license === 'string' ? pj.license : pj.license?.type ?? (pj.licenses ?? []).map((l) => l.type).join(' OR ') ?? '';
  licenses.push({ eco: 'npm', name: p.name, version: p.version, license: lic || 'NESSUNA', dev: p.dev });
}
const flagged = licenses.filter((l) => !allowed(l.license, l.dev));
const byLicense = new Map();
for (const l of licenses) byLicense.set(l.license, (byLicense.get(l.license) ?? 0) + 1);

const out = [
  'Dipendenze dello spike S-4: avvisi OSV e licenze',
  `utc: ${new Date().toISOString()}`,
  `prova_di_fumo: ${smoke ? 'si' : 'no'}`,
  `pacchetti_cargo_controllati: ${cargo.length} (Cargo.lock, esclusi i locali)`,
  `pacchetti_npm_controllati: ${npm.length} (package-lock.json, esclusi i locali)`,
  `osv_richieste: ${queries.length}, osv_risposte: ${osv.length}`,
  'osv: POST https://api.osv.dev/v1/querybatch, User-Agent spike-dependency-check; solo nome e versione dei pacchetti pubblici',
  '',
  `== avvisi OSV: ${advisories.length} ==`,
  ...(advisories.length ? advisories : ['nessuno']),
  '',
  '== licenze: elenco della spine (MIT, Apache-2.0 anche WITH LLVM-exception, BSD-2/3, ISC, Zlib, 0BSD, Unicode-3.0, CDLA-Permissive-2.0, BSL-1.0, CC0-1.0, bzip2-1.0.6, BlueOak-1.0.0, MPL-2.0 non modificato; CC-BY-4.0 e PSF-2.0 solo in sviluppo) ==',
  `non_ammesse_o_senza_licenza: ${flagged.length}`,
  ...flagged.map((l) => `  ${l.eco} ${l.name} ${l.version}: ${l.license}`),
  '',
  '== conteggio per espressione di licenza ==',
  ...[...byLicense].sort((a, b) => b[1] - a[1]).map(([l, n]) => `  ${n} ${l}`),
  '',
  '== tutti i pacchetti con licenza ==',
  ...licenses.map((l) => `  ${l.eco} ${l.name} ${l.version}: ${l.license}`),
];
fs.writeFileSync(path.join(root, 'risultati', `${smoke ? 'smoke-' : ''}dipendenze.txt`), `${out.join('\n')}\n`);
console.log(out.slice(0, 16).join('\n'));

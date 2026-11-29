// Legge un file grezzo di una corsa e stampa il riepilogo secondo le regole di lettura
// (risultati/kit-regola.txt): righe `riepilogo_...`. Non cambia nessuna soglia: applica quelle
// scritte. Il file grezzo resta la fonte; queste righe sono una lettura comoda.
// Uso: node summary.mjs <file grezzo>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const raw = fs.readFileSync(process.argv[2], 'utf8');
const field = (k) => raw.match(new RegExp(`^${k}: (.*)$`, 'm'))?.[1] ?? '';
const row = field('riga');
const dist = path.join(root, field('dist_servita'));
const launches = [...raw.matchAll(/^risultato-json: (.*)$/gm)].map((m) => {
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
});
const coopLines = [...raw.matchAll(/^coop_coep_inviati: (.*)$/gm)].map((m) => m[1]);
const out = [];
const say = (k, v) => out.push(`riepilogo_${k}: ${v}`);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

say('lanci_con_risultato', `${launches.filter(Boolean).length} di ${(raw.match(/^##### lancio/gm) ?? []).length}`);
const r = launches.find(Boolean);
if (!r) {
  say('esito', 'NESSUN risultato dalla pagina');
} else {
  say('crossOriginIsolated', launches.map((l) => l?.crossOriginIsolated).join(','));
  say('typeof_SharedArrayBuffer', launches.map((l) => l?.typeofSharedArrayBuffer).join(','));
  say('coop_coep_inviati', coopLines.join(','));

  // ---- Corse con il corpus (K1, K2, K6, M3, M4) ---------------------------------------------
  if (r.corpus) {
    const expectedDir = path.join(root, 'risultati', 'kit-atteso');
    const expected = fs.readdirSync(expectedDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
    const got = new Map(r.corpus.map((c) => [c.name, c]));
    const diffs = [];
    for (const name of expected) {
      const c = got.get(name);
      const want = fs.readFileSync(path.join(expectedDir, `${name}.json`), 'utf8');
      if (!c) diffs.push(`${name}: esito mancante`);
      else if (c.out === null) diffs.push(`${name}: eccezione/trap: ${c.error}`);
      else if (c.out !== want) diffs.push(`${name}: diverso (atteso ${want.slice(0, 80)} | ottenuto ${c.out.slice(0, 80)})`);
    }
    say('k2_documenti', `${expected.length}, differenze: ${diffs.length}`);
    for (const d of diffs) say('k2_differenza', d);
    const k1 =
      r.crossOriginIsolated === false && r.counts.worker === 0 && r.counts.sharedArrayBuffer === 0 && r.ok && r.corpus.length === expected.length && r.corpus.every((c) => c.out !== null);
    say('k1', `${k1 ? 'SUPERATA' : 'FALLITA'} (isolated=${r.crossOriginIsolated} worker=${r.counts.worker} sab=${r.counts.sharedArrayBuffer} validatore_pronto=${r.ok} esiti=${r.corpus.length}/${expected.length})`);
    say('k2', diffs.length === 0 && r.ok ? 'SUPERATA (0 differenze)' : `FALLITA (${diffs.length} differenze)`);
    if (r.m4) say('m4_memoria_byte', `dopo_primo_esito=${r.m4.afterFirstResultBytes} dopo_corpus=${r.m4.afterCorpusBytes} dopo_m3=${r.m4.afterM3Bytes ?? 'n/d'}`);
    if (r.m3) {
      for (const k of ['small', 'large500']) {
        const m = r.m3[k];
        say(`m3_${k}`, `mediana=${m.medianMs.toFixed(3)} ms p99=${m.p99Ms.toFixed(3)} ms totale_su_100=${m.totalMsDividedByN.toFixed(3)} ms (n=${m.n}, riscaldamento=${r.m3.warmupPerDocument})`);
      }
    }
  }
  const pageErrors = [...new Set(launches.flatMap((l) => l?.pageErrors ?? []))];
  say('errori_pagina', pageErrors.length ? pageErrors.join(' || ') : 'nessuno');
  say('risoluzione_timer_ms', launches.map((l) => l?.timerResolutionMs?.toFixed(4)).join(','));

  // ---- K3: violazioni ammesse ----------------------------------------------------------------
  const classify = (v) => {
    const dir = v.effectiveDirective || v.violatedDirective || v.directive;
    if (dir === 'img-src' && /favicon\.ico$/.test(v.blocked)) return 'ammessa: img-src /favicon.ico';
    if (dir === 'script-src' && v.blocked === 'eval') {
      let where = 'sorgente non verificabile';
      try {
        const file = path.join(dist, new URL(v.sourceFile).pathname);
        const text = fs.readFileSync(file, 'utf8').split('\n')[Math.max(0, (v.line || 1) - 1)] ?? '';
        // Le colonne cambiano di poco da un browser all'altro: si guarda una finestra attorno.
        const col = v.column || 1;
        const near = text.slice(Math.max(0, col - 120), col + 20);
        where = /new Function|Function\(/.test(near) ? `new Function in ${path.basename(file)}:${v.line}:${v.column} (emnapi)` : `NON new Function: ${near.slice(-60)}`;
      } catch {
        /* sorgente non verificabile */
      }
      return where.startsWith('NON') ? `NON AMMESSA: eval, ${where}` : `ammessa: script-src eval, ${where}`;
    }
    return `NON AMMESSA: ${dir} ${v.blocked}`;
  };
  // Una riga per violazione distinta (stessa classe e stessa direttiva), con il numero di lanci.
  const seen = new Map();
  for (const l of launches) {
    for (const v of l?.violations ?? []) {
      const key = `${classify(v)} | ${v.directive} ${v.blocked.replace(/:\d+/, ':<porta>')} ${v.line}:${v.column}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  }
  for (const [k, n] of seen) say('violazione', `${k} (in ${n} lanci)`);
  if (row === 'k3') {
    const bad = (r.violations ?? []).filter((v) => classify(v).startsWith('NON'));
    const ok = r.ok && r.engine?.status === 200 && bad.length === 0;
    say('k3', `${ok ? 'SUPERATA' : 'FALLITA'} (validatore=${r.ok} motore=${JSON.stringify(r.engine)} violazioni_non_ammesse=${bad.length})`);
  }
  if (row === 'k4') {
    const uncaught = pageErrors.some((e) => e.startsWith('unhandledrejection'));
    const ok = r.ok === false && Boolean(r.importError) && !uncaught;
    say('k4', `${ok ? 'SUPERATA' : 'FALLITA'} (promessa rifiutata catturata: ${Boolean(r.importError)}; rifiuto non catturato: ${uncaught}; pagina ha inviato il risultato: si)`);
    say('k4_testo_errore', r.importError ?? 'nessun errore');
  }
  // ---- M2 ------------------------------------------------------------------------------------
  if (row === 'm2') {
    const xs = launches.filter((l) => l?.ok).map((l) => l.m2.firstResultMs);
    const med = xs.length >= 2 ? median(xs.length === 10 ? [...xs].sort((a, b) => a - b).slice(4, 6) : xs) : NaN;
    say('m2_campioni_ms', xs.map((x) => x.toFixed(1)).join(' '));
    say('m2', `${xs.length === 10 && med <= 100 ? 'SUPERATA' : 'FALLITA'} mediana(5-6)=${med.toFixed(2)} ms (soglia 100) min=${Math.min(...xs).toFixed(1)} max=${Math.max(...xs).toFixed(1)} campioni=${xs.length}/10`);
  }
  if (row.startsWith('k6-')) say('k6', `carica=${r.ok} ${r.ok ? '' : `errore=${r.importError}`}`);
}
console.log('');
console.log('=== riepilogo ===');
console.log(out.join('\n'));

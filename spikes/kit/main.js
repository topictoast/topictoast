// Pagina di prova dello spike S-4: carica il validatore wasm, lo chiama una volta
// e manda l'esito al server con POST /result. Ogni errore viene catturato.
const result = {
  ua: navigator.userAgent,
  crossOriginIsolated: self.crossOriginIsolated,
  ok: false,
  error: null,
  violations: [],
  timings: {},
  validate: null,
};

// Le violazioni di CSP arrivano come evento, non come eccezione.
document.addEventListener('securitypolicyviolation', (e) => {
  result.violations.push({
    directive: e.violatedDirective,
    blocked: e.blockedURI,
    sample: e.sample,
  });
});
const errors = [];
self.addEventListener('error', (e) => errors.push(`error: ${e.message}`));
self.addEventListener('unhandledrejection', (e) => errors.push(`unhandledrejection: ${e.reason}`));

try {
  const t0 = performance.now();
  const mod = await import('./kitsmoke.wasip1-browser.js');
  const t1 = performance.now();
  const out = mod.validate('{"a":1,"b":2}');
  const t2 = performance.now();
  const bad = mod.validate('{"a":');
  result.timings = { importMs: t1 - t0, validateMs: t2 - t1, beforeImportAt: t0 };
  result.validate = { good: out, bad };
  result.ok = JSON.parse(out).ok === true && JSON.parse(bad).ok === false;
} catch (e) {
  result.error = `${e?.name}: ${e?.message}`;
}

// Lascia arrivare gli eventi di violazione ancora in coda prima di spedire.
await new Promise((r) => setTimeout(r, 200));
result.errors = errors;
try {
  await fetch('/result', { method: 'POST', body: JSON.stringify(result) });
} catch (e) {
  document.title = `POST failed: ${e}`;
}

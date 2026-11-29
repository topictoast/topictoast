// Prova nel browser dello spike S-4. Modulo senza import: lo usano la pagina Vite e quella senza
// bundler. Prima di caricare il validatore installa gli involucri di Worker e SharedArrayBuffer
// e il rilevatore delle violazioni di CSP; poi misura quello che dicono le regole di lettura
// (risultati/kit-regola.txt) e manda tutto al server con POST /result.
//
// Parametri nell'indirizzo: m2=1 (solo il primo esito, per M2), m3=1 (aggiunge M3),
// engine=<porta> (K3: fetch verso il «motore» su un'altra origine).

const counts = { worker: 0, sharedArrayBuffer: 0 };
// Si registra prima di installare l'involucro: dice quello che la pagina vedrebbe.
const typeofSharedArrayBuffer = typeof SharedArrayBuffer;

for (const key of ['Worker', 'SharedArrayBuffer']) {
  const Native = globalThis[key];
  if (typeof Native !== 'function') continue;
  const counter = key === 'Worker' ? 'worker' : 'sharedArrayBuffer';
  globalThis[key] = new Proxy(Native, {
    construct(target, args, newTarget) {
      counts[counter]++;
      return Reflect.construct(target, args, newTarget);
    },
  });
}

const violations = [];
document.addEventListener('securitypolicyviolation', (e) => {
  violations.push({
    directive: e.violatedDirective,
    effectiveDirective: e.effectiveDirective,
    blocked: e.blockedURI,
    sourceFile: e.sourceFile,
    line: e.lineNumber,
    column: e.columnNumber,
    sample: e.sample,
    disposition: e.disposition,
  });
});
const pageErrors = [];
self.addEventListener('error', (e) => pageErrors.push(`error: ${e.message}`));
self.addEventListener('unhandledrejection', (e) => pageErrors.push(`unhandledrejection: ${e.reason}`));

const describe = (e) => `${e?.name}: ${e?.message}`;
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const p99 = (xs) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.99) - 1];

/** Risoluzione osservata di performance.now(): il più piccolo scatto positivo su 50 scatti. */
function timerResolution() {
  let min = Infinity;
  for (let i = 0; i < 50; i++) {
    const a = performance.now();
    let b = performance.now();
    while (b === a) b = performance.now();
    min = Math.min(min, b - a);
  }
  return min;
}

const get = async (url) => (await fetch(url, { cache: 'no-store' })).text();

/** Cronometra `n` chiamate, una per una e tutte insieme. */
function timeBatch(validate, doc, ctx, n) {
  const each = [];
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    const a = performance.now();
    validate(doc, ctx);
    each.push(performance.now() - a);
  }
  const total = performance.now() - t0;
  return { n, medianMs: median(each), p99Ms: p99(each), totalMsDividedByN: total / n, eachMs: each };
}

/**
 * Esegue la prova. `loadValidator` è la funzione che fa l'import dinamico del caricatore: la
 * scrive la pagina, così l'import sta nel bundle dell'ospite (Vite) o nel file senza bundler.
 */
export async function run(loadValidator) {
  const q = new URLSearchParams(location.search);
  const result = {
    ua: navigator.userAgent,
    url: location.href,
    crossOriginIsolated: self.crossOriginIsolated,
    typeofSharedArrayBuffer,
    typeofWorker: typeof Worker,
    params: Object.fromEntries(q),
  };

  // Gli ingressi si leggono prima del cronometro.
  const context = await get('/corpus/context.json');
  const small = await get('/corpus/valid-small.json');

  // M2: dal momento subito prima dell'import dinamico al primo esito del documento piccolo.
  const t0 = performance.now();
  let mod = null;
  try {
    mod = await loadValidator();
    const t1 = performance.now();
    result.firstOut = mod.validate(small, context);
    const t2 = performance.now();
    result.m2 = { importMs: t1 - t0, firstResultMs: t2 - t0, validateMs: t2 - t1 };
    result.ok = true;
  } catch (e) {
    result.ok = false;
    result.importError = describe(e);
    result.m2 = { rejectedAfterMs: performance.now() - t0 };
  }

  if (mod) result.timerResolutionMs = timerResolution();

  if (mod && !q.has('m2')) {
    const memory = () => mod.__kitMemory?.buffer.byteLength ?? null;
    result.m4 = { afterFirstResultBytes: memory() };

    // K1 e K2: ogni documento del corpus, con la stringa esatta restituita.
    result.corpus = [];
    const names = JSON.parse(await get('/corpus/index.json'));
    for (const name of names) {
      const doc = await get(`/corpus/${name}.json`);
      try {
        result.corpus.push({ name, out: mod.validate(doc, context) });
      } catch (e) {
        result.corpus.push({ name, out: null, error: describe(e) });
      }
    }
    result.m4.afterCorpusBytes = memory();

    // M3: 10 validazioni di riscaldamento per documento, poi 100.
    if (q.get('m3') === '1') {
      const large = await get('/corpus/valid-large-500.json');
      const batch = (doc) => {
        timeBatch(mod.validate, doc, context, 10);
        return timeBatch(mod.validate, doc, context, 100);
      };
      result.m3 = { warmupPerDocument: 10, small: batch(small), large500: batch(large) };
      result.m4.afterM3Bytes = memory();
    }
  }

  // K3: raggiungere il motore su un'altra origine (connect-src).
  const engine = q.get('engine');
  if (engine) {
    try {
      const r = await fetch(`http://127.0.0.1:${engine}/ping`, { cache: 'no-store' });
      result.engine = { status: r.status, body: await r.text() };
    } catch (e) {
      result.engine = { error: describe(e) };
    }
  }

  // Le violazioni di CSP arrivano come eventi: si lascia il tempo agli ultimi di arrivare.
  await new Promise((r) => setTimeout(r, 300));
  result.counts = counts;
  result.violations = violations;
  result.pageErrors = pageErrors;
  try {
    await fetch('/result', { method: 'POST', body: JSON.stringify(result) });
  } catch (e) {
    document.title = `POST failed: ${describe(e)}`;
  }
}

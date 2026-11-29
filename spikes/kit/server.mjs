// Server dello spike S-4, solo built-in di Node.
// Uso: node server.mjs --dist <cartella> --csp <base|engine|nowasm> --out <file grezzo>
//        --portfile <file> [--label <testo>]
// Serve la cartella dist (pagina, JS, .wasm) e il corpus (/corpus/*), con la CSP come
// intestazione vera e `Cache-Control: no-store`, mai COOP/COEP. Una seconda porta fa da «motore»
// per K3: risponde 200 a /ping con Access-Control-Allow-Origin uguale all'origine della pagina.
// Registra ogni richiesta con le intestazioni di risposta; al POST /result della pagina
// aggiunge al file grezzo la sezione del server (richieste e risultato) ed esce.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(args.dist);
const corpus = path.join(root, 'corpus');

const CSP = {
  base: () => "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'",
  engine: (enginePort) =>
    `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' http://127.0.0.1:${enginePort}`,
  nowasm: () => "default-src 'none'; script-src 'self'; connect-src 'self'",
};
if (!CSP[args.csp]) throw new Error(`csp sconosciuta: ${args.csp}`);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.css': 'text/css; charset=utf-8',
};

const log = [];
const sentHeaderNames = new Set();
const record = (who, req, status, headers, extra = '') => {
  for (const k of Object.keys(headers)) sentHeaderNames.add(k.toLowerCase());
  log.push(`${who} ${req.method} ${req.url} -> ${status} ${JSON.stringify(headers)}${extra}`);
};

// "Motore": un'altra origine (altra porta) con CORS verso la pagina.
const engine = http.createServer((req, res) => {
  const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' };
  if (req.headers.origin) headers['Access-Control-Allow-Origin'] = req.headers.origin;
  const ok = req.url === '/ping';
  res.writeHead(ok ? 200 : 404, headers).end(ok ? 'pong' : '');
  record('MOTORE', req, ok ? 200 : 404, headers, ` origin-richiesta=${req.headers.origin ?? '-'}`);
});

let csp;
let result = null;
const page = http.createServer((req, res) => {
  const headers = { 'Content-Security-Policy': csp, 'Cache-Control': 'no-store' };
  if (req.method === 'POST' && req.url === '/result') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      result = body;
      res.writeHead(204, headers).end();
      record('PAGINA', req, 204, headers);
      // Un momento per le richieste che il browser fa dopo il risultato (favicon).
      setTimeout(finish, 500);
    });
    return;
  }
  const url = decodeURIComponent(req.url.split('?')[0]);
  let file;
  if (url === '/corpus/index.json') {
    const names = fs
      .readdirSync(corpus)
      .filter((f) => f.endsWith('.json') && f !== 'context.json')
      .map((f) => f.slice(0, -5))
      .sort();
    headers['Content-Type'] = TYPES['.json'];
    res.writeHead(200, headers).end(JSON.stringify(names));
    record('PAGINA', req, 200, headers);
    return;
  }
  if (url.startsWith('/corpus/')) file = path.join(corpus, url.slice('/corpus/'.length));
  else file = path.join(dist, url === '/' ? 'index.html' : url.slice(1));
  const base = url.startsWith('/corpus/') ? corpus : dist;
  if (!file.startsWith(base + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, headers).end();
    record('PAGINA', req, 404, headers);
    return;
  }
  headers['Content-Type'] = TYPES[path.extname(file)] ?? 'application/octet-stream';
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
  record('PAGINA', req, 200, headers);
});

function finish() {
  const coop = ['cross-origin-opener-policy', 'cross-origin-embedder-policy'].filter((h) => sentHeaderNames.has(h));
  fs.appendFileSync(
    args.out,
    [
      '',
      '=== server ===',
      `csp_inviata: ${csp}`,
      `coop_coep_inviati: ${coop.length ? `SI (${coop.join(', ')})` : 'no'}`,
      'richieste e intestazioni di risposta:',
      ...log,
      `risultato-json: ${result}`,
      '',
    ].join('\n'),
  );
  page.close();
  engine.close();
  setTimeout(() => process.exit(0), 50);
}

engine.listen(0, '127.0.0.1', () => {
  csp = CSP[args.csp](engine.address().port);
  page.listen(0, '127.0.0.1', () => {
    fs.writeFileSync(args.portfile, JSON.stringify({ port: page.address().port, enginePort: engine.address().port }));
  });
});

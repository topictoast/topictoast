// Server della prova S-4, solo built-in di Node.
// Uso: node server.mjs <caso> <browser> "<versione>" <file-porta>
// Serve dist/ con una vera intestazione Content-Security-Policy, mai COOP/COEP.
// Scrive il POST /result in risultati/smoke-<caso>-<browser>-laptop.txt ed esce.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [caso, browser, version, portFile] = process.argv.slice(2);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, 'dist');

// A = richiesta del criterio; B = senza 'wasm-unsafe-eval'; le altre sono
// ampliamenti minimi provati solo dopo aver registrato cosa serviva ad A.
const CSP = {
  A: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'",
  B: "default-src 'none'; script-src 'self'; connect-src 'self'",
  A2: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self' blob:",
  A3: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'; connect-src 'self'",
};
const csp = CSP[caso];
if (!csp) throw new Error(`caso sconosciuto: ${caso}`);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
};

const log = [];
const server = http.createServer((req, res) => {
  const headers = { 'Content-Security-Policy': csp, 'Cache-Control': 'no-store' };
  if (req.method === 'POST' && req.url === '/result') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      res.writeHead(204, headers).end();
      const out = path.join(root, 'risultati', `smoke-${caso}-${browser}-laptop.txt`);
      const parsed = JSON.parse(body);
      fs.writeFileSync(
        out,
        [
          `caso: ${caso}`,
          `browser: ${browser}`,
          `versione: ${version}`,
          `csp (intestazione inviata): ${csp}`,
          'coop/coep inviati: no',
          '',
          'richieste e intestazioni di risposta:',
          ...log,
          '',
          'risultato (JSON della pagina):',
          JSON.stringify(parsed, null, 2),
          '',
        ].join('\n'),
      );
      server.close();
      setTimeout(() => process.exit(0), 100);
    });
    return;
  }
  const rel = req.url === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]).slice(1);
  const file = path.join(dist, rel);
  if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    log.push(`GET ${req.url} -> 404`);
    res.writeHead(404, headers).end();
    return;
  }
  headers['Content-Type'] = TYPES[path.extname(file)] ?? 'application/octet-stream';
  log.push(`GET ${req.url} -> 200 ${JSON.stringify(headers)}`);
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
});

server.listen(0, '127.0.0.1', () => {
  fs.writeFileSync(portFile, String(server.address().port));
});

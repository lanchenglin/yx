// Standalone single-file export, not a proxy or an editor endpoint.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const page = readFileSync('/game/index.html');
createServer((req, res) => {
  if (!['GET', 'HEAD'].includes(req.method) || !['/', '/index.html'].includes(req.url)) {
    res.writeHead(404).end(); return;
  }
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8', 'content-length': page.length,
    'x-content-type-options':'nosniff', 'referrer-policy':'no-referrer',
    'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
  });
  res.end(req.method === 'HEAD' ? undefined : page);
}).listen(8080, '0.0.0.0');

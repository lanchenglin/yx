import { timingSafeEqual, createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import { extname } from 'node:path';
import { pipeline } from 'node:stream';

const port = Number(process.env.YX_PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid YX_PORT');
const origin = new URL(`http://127.0.0.1:${port}`);
const secret = (name) => {
  const value = readFileSync(`/run/yx-access/${name}`, 'utf8');
  if (!/^[a-f0-9]{64}$/.test(value)) throw new Error(`Invalid ${name} credential`);
  return value;
};
const basic = `Basic ${Buffer.from(`yx:${secret('password')}`).toString('base64')}`;
const bearer = `Bearer ${secret('daemon')}`;
const digest = (value) => createHash('sha256').update(value).digest();
const expected = digest(basic);
const security = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
  'cross-origin-resource-policy': 'same-origin', 'cache-control': 'no-store',
  'content-security-policy': "object-src 'none'; frame-ancestors 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'",
};
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.wasm': 'application/wasm' };
const fail = (res, code, headers = {}) => { res.writeHead(code, { ...security, ...headers }); res.end(); };

function api(req, res) {
  const path = req.url.slice(4);
  // No URL-controlled origin, redirects, websocket tunnels, or raw game servers.
  // Host auth is scoped to this fixed upstream. Forward only the app contract.
  const headers = { authorization: bearer };
  for (const key of ['accept', 'content-type', 'content-length', 'last-event-id', 'x-workspace-version', 'x-publish-access-token', 'x-plugin-panel']) {
    if (req.headers[key] !== undefined) headers[key] = req.headers[key];
  }
  const proxy = http.request({ hostname: 'daemon', port: 43110, path, method: req.method, headers }, (upstream) => {
    const type = (upstream.headers['content-type'] ?? '').split(';')[0].toLowerCase();
    // Only inert representations of daemon data. In particular no same-origin
    // scripts/HTML/SVG, even from a new upstream route or when wrapped in a blob.
    if ((upstream.statusCode >= 300 && upstream.statusCode < 400) ||
        (type && !/^(application\/(json|x-ndjson|zip|octet-stream)|text\/event-stream|image\/(png|jpeg|webp|gif|avif)|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+|model\/gltf-binary)$/.test(type))) {
      upstream.destroy(); return fail(res, 403);
    }
    const out = { ...security, 'content-security-policy': "sandbox; default-src 'none'; frame-ancestors 'none'", 'content-type': type || 'application/octet-stream' };
    for (const key of ['content-length', 'content-disposition', 'x-workspace-version']) {
      if (upstream.headers[key] !== undefined) out[key] = upstream.headers[key];
    }
    res.writeHead(upstream.statusCode, out);
    res.flushHeaders();
    pipeline(upstream, res, () => {}); // SSE: forward each chunk and release on disconnect.
  });
  res.on('close', () => proxy.destroy());
  proxy.on('error', () => res.headersSent ? res.destroy() : fail(res, 502));
  req.pipe(proxy);
}

async function handle(req, res) {
  if (req.headers.host !== origin.host || (req.headers.origin !== undefined && req.headers.origin !== origin.origin) ||
      ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) return fail(res, 403);
  if (!timingSafeEqual(expected, digest(req.headers.authorization || ''))) return fail(res, 401, { 'www-authenticate': 'Basic realm="YX local"' });
  if (!['GET', 'HEAD', 'PUT', 'POST', 'DELETE', 'PATCH'].includes(req.method)) return fail(res, 405);
  const read = req.method === 'GET' || req.method === 'HEAD';
  if (!read && req.headers.origin !== origin.origin) return fail(res, 403);
  if (req.url.startsWith('/api/')) {
    const dest = req.headers['sec-fetch-dest'];
    if (dest && !['empty', 'image', 'audio', 'video'].includes(dest)) return fail(res, 403);
    return api(req, res);
  }
  if (!read) return fail(res, 405);
  const path = req.url.split('?')[0];
  const file = path === '/' || path === '/index.html' ? 'index.html' : /^\/assets\/[\w.-]+$/.test(path) ? path.slice(1) : '';
  const type = types[extname(file)];
  if (!file || !type || (type === 'text/html' && file !== 'index.html')) return fail(res, 404);
  const src = new URL(`./renderer/${file}`, import.meta.url);
  const info = await stat(src).catch(() => null);
  if (!info?.isFile()) return fail(res, 404);
  res.writeHead(200, { ...security, 'content-length': info.size, 'content-type': type });
  if (req.method === 'HEAD') return res.end();
  pipeline(createReadStream(src), res, () => {});
}

if (process.argv.includes('--check')) {
  // Probe the same path as the operator (including gateway -> daemon auth).
  http.get({ host: '127.0.0.1', port: 8080, path: '/api/health', headers: { host: origin.host, authorization: basic } }, (res) => {
    let body = '';
    res.on('data', (chunk) => { body += chunk; });
    res.on('end', () => { process.exitCode = res.statusCode === 200 && JSON.parse(body).status === 'ok' ? 0 : 1; });
  }).on('error', () => { process.exitCode = 1; });
} else {
  http.createServer((req, res) => handle(req, res).catch(() => res.headersSent ? res.destroy() : fail(res, 500))).listen(8080, '0.0.0.0');
}

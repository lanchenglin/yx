import { open, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve, relative, isAbsolute, extname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { demand, safeTree, HttpError } from './validation.mjs';

export function json(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
  response.end(body);
}
export function requestPath(request) {
  // Host is restricted even without Origin to prevent DNS rebinding. No proxy headers.
  const host = request.headers.host;
  demand(typeof host === 'string' && /^(localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?$/.test(host), 'Only a localhost Host is accepted', 403);
  if (host.includes(':') && !host.endsWith(']')) {
    const port = Number(host.slice(host.lastIndexOf(':') + 1));
    demand(port >= 1 && port <= 65535, 'Invalid Host port', 403);
  }
  const origin = request.headers.origin;
  demand(origin === undefined || origin === `http://${host}`, 'Cross-origin requests are not allowed', 403);
  demand(!request.headers['sec-fetch-site'] || ['none', 'same-origin'].includes(request.headers['sec-fetch-site']), 'Cross-site requests are not allowed', 403);
  const raw = request.url.split('?')[0];
  demand(raw.startsWith('/') && !raw.startsWith('//'), 'Invalid request path');
  let path;
  try { path = decodeURIComponent(raw); } catch { throw new HttpError(400, 'Invalid path encoding'); }
  demand(!path.includes('\\') && !/[\u0000-\u001f\u007f]/.test(path)
    && !path.split('/').some(part => part === '..' || part === '.'), 'Unsafe path', 403);
  return path;
}
export async function bodyJson(request) {
  demand(/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers['content-type'] || ''), 'Use application/json', 415);
  demand(!request.headers['content-encoding'] || request.headers['content-encoding'] === 'identity', 'Encoded request bodies are not supported', 415);
  const limit = 64 * 1024;
  demand(!request.headers['content-length'] || Number(request.headers['content-length']) <= limit, 'Request body exceeds 64KB', 413);
  const chunks = []; let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    demand(size <= limit, 'Request body exceeds 64KB', 413);
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError(400, 'Invalid JSON'); }
  safeTree(body);
  return body;
}
export function within(root, path) {
  const diff = relative(root, path);
  return diff === '' || (!diff.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) && diff !== '..' && !isAbsolute(diff));
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
export async function staticFile(request, response, root, path) {
  demand(root, 'No static web root configured', 404);
  demand(request.method === 'GET' || request.method === 'HEAD', 'Method not allowed', 405);
  demand(!path.split('/').some(part => part.startsWith('.') && part.length), 'Hidden paths are not served', 403);
  let file;
  try {
    const target = await realpath(resolve(root, `.${path === '/' ? '/index.html' : path}`));
    demand(within(root, target), 'Static path escapes web root', 403);
    file = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW);
    const stat = await file.stat();
    demand(stat.isFile(), 'Directory listing is disabled', 404);
    response.writeHead(200, { 'content-type': MIME[extname(target).toLowerCase()] || 'application/octet-stream', 'content-length': stat.size,
      'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-cache' });
    if (request.method === 'HEAD') response.end();
    else await pipeline(file.createReadStream({ autoClose: false }), response);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) throw new HttpError(404, 'Static file not found');
    throw error;
  } finally { if (file) await file.close(); }
}

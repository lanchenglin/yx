// Serve only built academy files from a dedicated static root. No API, course commands or model execution.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const root=process.argv[2];
if (!root || !path.isAbsolute(root)) throw Error('Supply the absolute academy build directory');
const types={html:'text/html; charset=utf-8', js:'text/javascript; charset=utf-8', css:'text/css; charset=utf-8'};
const policy="default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
http.createServer(async(req,res)=>{
  const url=req.url?.split('?')[0];
  const file=url==='/' || url==='/index.html' ? 'index.html' : /^\/assets\/[A-Za-z0-9_-]+\.(js|css)$/.test(url??'') ? url.slice(1) : undefined;
  if(!file || !['GET','HEAD'].includes(req.method)){res.writeHead(404).end();return;}
  try {
    const data=await readFile(path.join(root,file));res.writeHead(200,{'content-type':types[path.extname(file).slice(1)],'content-length':data.length,'content-security-policy':policy,'x-content-type-options':'nosniff','referrer-policy':'no-referrer','cache-control':file==='index.html'?'no-cache':'public, max-age=31536000, immutable'});res.end(req.method==='HEAD'?undefined:data);
  } catch {res.writeHead(404).end();}
}).listen(8080,'0.0.0.0');

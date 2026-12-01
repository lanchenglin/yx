#!/usr/bin/env node
// Exercise a static web export, not the editor and never a signed-in browser.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { lstat, mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const [folder, scenario] = process.argv.slice(2);
if (!folder || !scenario || process.argv.length !== 4) {
  console.error('Usage: node check.mjs WEB_EXPORT_DIRECTORY SCENARIO.json'); process.exit(2);
}
const root = await realpath(folder);
const steps = JSON.parse(await readFile(scenario, 'utf8'));
if (!Array.isArray(steps) || !steps.length || steps.length > 100 || !steps.some(s => s?.op === 'text') || !steps.some(s => s?.op === 'tap')) throw Error('A scenario needs 1–100 scoped steps including tap and text');
for (const step of steps) {
  if (!['text', 'tap'].includes(step?.op) || typeof step.selector !== 'string' || !/^#[a-zA-Z][\w-]{0,100}$/.test(step.selector) || (step.op === 'text' && typeof step.value !== 'string')) throw Error('Invalid scenario step');
}
if (!(await lstat(path.join(root, 'index.html'))).isFile()) throw Error('No static index.html');
const types = {'.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp', '.jpg':'image/jpeg', '.woff2':'font/woff2', '.wasm':'application/wasm', '.mp3':'audio/mpeg', '.ico':'image/x-icon'};
let origin;
const server = createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' || req.headers.host !== new URL(origin).host) { res.writeHead(403).end(); return; }
    const name = decodeURIComponent(new URL(req.url, origin).pathname).replace(/^\/+/, '') || 'index.html';
    const p = await realpath(path.join(root, name)); const rel = path.relative(root, p);
    if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel) || !(await stat(p)).isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(p)] ?? 'application/octet-stream', 'X-Content-Type-Options':'nosniff', 'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-src 'none'; worker-src 'none'; form-action 'none'; object-src 'none'; base-uri 'none'" });
    createReadStream(p).on('error', () => res.destroy()).pipe(res);
  } catch { res.writeHead(404).end(); }
});
const profile = await mkdtemp(path.join(os.tmpdir(), 'yx-browser-')); let child;
try {
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); origin = `http://127.0.0.1:${server.address().port}`;
  child = spawn(process.env.CHROME_BIN || 'google-chrome', ['--headless', '--no-first-run', '--disable-extensions', '--disable-gpu', '--disable-dev-shm-usage', '--disable-background-networking', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', `--user-data-dir=${profile}`, '--remote-debugging-pipe', 'about:blank'], { stdio: ['ignore','ignore','ignore','pipe','pipe'], env: {PATH:process.env.PATH, HOME:profile, LANG:'C.UTF-8'} });
  const pending = new Map(); let buf = Buffer.alloc(0), seq = 0, sid, fault, exited = false;
  const stop = (reason) => { exited = true; for (const p of pending.values()) p.reject(reason); pending.clear(); };
  child.once('error', stop); child.once('exit', () => stop(Error('Chrome exited; use a sandbox-capable Chrome installation')));
  child.stdio[3].on('error', stop);
  function cmd(method, params = {}, sessionId = sid) {
    return new Promise((resolve, reject) => {
      if (exited) return reject(Error('Chrome unavailable'));
      const id = ++seq, timer = setTimeout(() => { pending.delete(id); reject(Error(`Timed out: ${method}`)); }, 8000);
      pending.set(id, {resolve:x => { clearTimeout(timer); resolve(x); }, reject:x => { clearTimeout(timer); reject(x); }});
      child.stdio[3].write(JSON.stringify({id, method, params, sessionId}) + '\0');
    });
  }
  child.stdio[4].on('data', chunk => {
    buf = Buffer.concat([buf, chunk]); let i;
    while ((i = buf.indexOf(0)) >= 0) {
      const m = JSON.parse(buf.subarray(0, i).toString()); buf = buf.subarray(i+1);
      const p = pending.get(m.id);
      if (p) { pending.delete(m.id); if (m.error) p.reject(Error(`Chrome protocol error ${m.error.code}`)); else p.resolve(m.result); }
      else if (m.sessionId && m.sessionId === sid) {
        if (m.method === 'Runtime.exceptionThrown' || (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')) fault = 'game raised a JavaScript or console error';
        if (m.method === 'Fetch.requestPaused') {
          const {requestId, request:{url}} = m.params; const allowed = url.startsWith(origin+'/') || url.startsWith('data:') || url.startsWith('blob:'+origin+'/');
          if (!allowed) fault = 'game requested a resource outside the export';
          cmd(allowed ? 'Fetch.continueRequest' : 'Fetch.failRequest', allowed ? {requestId} : {requestId,errorReason:'BlockedByClient'}).catch(()=>{});
        }
      }
    }
  });
  const {targetInfos} = await cmd('Target.getTargets'); const page = targetInfos.find(t => t.type === 'page');
  ({sessionId:sid} = await cmd('Target.attachToTarget', {targetId:page.targetId, flatten:true}));
  await cmd('Runtime.enable'); await cmd('Page.enable'); await cmd('Fetch.enable', {patterns:[{urlPattern:'*'}]}); await cmd('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true}); await cmd('Emulation.setTouchEmulationEnabled', {enabled:true});
  await cmd('Page.navigate', {url:origin+'/'});
  async function evalPage(expression) { const v = await cmd('Runtime.evaluate', {expression,returnByValue:true}); if (v.exceptionDetails) throw Error('Page evaluation failed'); return v.result?.value; }
  for (const [index, step] of steps.entries()) {
    const el = `document.querySelector(${JSON.stringify(step.selector)})`; let passed = false; const deadline = Date.now()+4000;
    do {
      if (fault) throw Error(fault);
      if (step.op === 'text') passed = await evalPage(`${el}?.textContent?.trim() === ${JSON.stringify(step.value)}`);
      else {
        const point = await evalPage(`(() => {const e = ${el}; if (!e || e.disabled) return null; e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2; return r.width && r.height && e.contains(document.elementFromPoint(x,y)) ? {x,y} : null;})()`);
        if (point) { await cmd('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]}); await cmd('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); passed = true; }
      }
      if (!passed) await delay(50);
    } while (!passed && Date.now() < deadline);
    if (!passed) throw Error(`Step ${index+1} failed: ${step.op} ${step.selector}`);
  }
  await delay(100); if (fault) throw Error(fault);
  const {product} = await cmd('Browser.getVersion'); console.log(JSON.stringify({browser:product, steps:steps.length, result:'passed', viewport:'390x844',input:'touch'}));
} catch (err) { console.error(err.message); process.exitCode = 1; }
finally {
  if (child?.pid && child.exitCode === null && child.signalCode === null) { const done = once(child, 'exit').catch(()=>{}); child.kill('SIGKILL'); await done; }
  server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await rm(profile, {recursive:true,force:true,maxRetries:5,retryDelay:80});
}

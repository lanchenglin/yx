'use strict';

// Standalone Windows Node CLI. No npm install, Python, WSL or running editor needed.
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { parseArgs } = require('node:util');

const VERSION = '3.8.8';
const TARGET = 'web-mobile';
const SCENE = 'db://assets/Main.scene';
const USAGE = `Windows PowerShell (Node 20+):
  & 'C:\\Program Files\\nodejs\\node.exe' 'C:\\tools\\build-web-mobile.cjs' --project 'D:\\games\\My Game' --creator 'D:\\CocosEditors\\Creator-3.8.8\\CocosCreator.exe' --out 'D:\\builds\\run-001'
  [--timeout-seconds 1800]   Creator deadline, 1..86400 seconds.
Close the project in Creator first. Supply local drive-absolute paths and an existing output parent.
Each run reserves a NEW directory. Serve its build\\web-mobile via HTTP only after exit 0.
config.json, creator.stdout.log, creator.stderr.log and result.json stay with the run.
Builds the standard portrait Web-mobile release launcher with Main.scene as the only scene.
Creator may update its usual project caches. No browser/device test, Douyin packaging or upload.`;

function check(ok, message) { if (!ok) throw new Error(message); }
function json(file) { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
function writeJson(file, value) { fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' }); }

function localPath(value, flag) {
  check(typeof value === 'string' && /^[a-z]:[\\/]/i.test(value), `${flag}: expected a drive-absolute Windows path`);
  // The Editor splits --build on ';' and '='. Also exclude Win32 aliases, devices and ADS.
  for (const part of value.slice(3).split(/[\\/]/)) {
    check(part && !/[<>:"|?*;=\x00-\x1f]|[. ]$/.test(part) &&
      !/^(con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9\u00b9\u00b2\u00b3])(?:\.|$)/i.test(part), `${flag}: unsafe path component: ${part}`);
  }
  return path.win32.normalize(value);
}

function physical(file) {
  check(fs.realpathSync.native(file).toLowerCase() === file.toLowerCase(), `use the physical path, not a link/alias: ${file}`);
  return file;
}
function nonempty(file) {
  const s = fs.statSync(physical(file));
  check(s.isFile() && s.size > 0, `expected a nonempty file: ${file}`);
  return file;
}
function inside(child, parent) {
  const rel = path.relative(parent, child);
  return !rel || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep));
}
function systemTool(...parts) { return path.join(process.env.SystemRoot, 'System32', ...parts); }
function editorVersion(creator) {
  // Read version resources of this exact .exe. Do not open the GUI with --version.
  const probe = spawnSync(systemTool('WindowsPowerShell', 'v1.0', 'powershell.exe'), [
    '-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
    '$ErrorActionPreference="Stop"; (Get-Item -LiteralPath $env:YX_CREATOR_EXE).VersionInfo | Select-Object ProductName,ProductVersion | ConvertTo-Json -Compress',
  ], { env: { ...process.env, YX_CREATOR_EXE: creator }, encoding: 'utf8', timeout: 15000, windowsHide: true });
  check(!probe.error && probe.status === 0, `cannot read Creator version resource: ${probe.error || probe.stderr}`);
  const info = JSON.parse(probe.stdout.trim());
  check(info.ProductName === 'CocosCreator' && info.ProductVersion === VERSION,
    `expected CocosCreator ${VERSION}, got ${info.ProductName} ${info.ProductVersion}`);
  return info.ProductVersion;
}

function makeConfig(out, uuid) {
  return { platform: TARGET, taskName: TARGET, stage: 'build', buildPath: path.join(out, 'build').replace(/\\/g, '/'),
    outputName: TARGET, startScene: uuid, scenes: [{ url: SCENE, uuid }], debug: false, md5Cache: false,
    mainBundleCompressionType: 'merge_dep', mainBundleIsRemote: false, startSceneAssetBundle: false,
    packages: { [TARGET]: { orientation: 'portrait', embedWebDebugger: false } } };
}

// Inherit real log file handles, not pipes that a grandchild can keep open after the Editor exits.
// Wait on the actual child process handle; no shell, Start-Process, log scraping or GUI exit-code guess.
function runCreator(creator, argv, out, seconds) {
  const fds = [];
  let child;
  try {
    for (const stream of ['stdout', 'stderr']) fds.push(fs.openSync(path.join(out, `creator.${stream}.log`), 'wx'));
    child = spawn(creator, argv, { cwd: out, windowsHide: true, shell: false, stdio: ['ignore', ...fds] });
  } finally { for (const fd of fds) fs.closeSync(fd); }
  return new Promise((resolve, reject) => {
    let stopped = null, grace;
    function finish(code, signal) {
      clearTimeout(timer); clearTimeout(grace);
      process.off('SIGINT', interrupt); process.off('SIGTERM', interrupt);
      resolve({ creatorExit: code, signal, stopped });
    }
    function stop(why) {
      if (stopped !== null) return;
      stopped = why;
      if (child.pid && child.exitCode === null) {
        // Only this invocation's PID/tree; never match other running editors by image name.
        const kill = spawnSync(systemTool('taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'],
          { timeout: 10000, windowsHide: true, stdio: 'ignore' });
        if (kill.status !== 0) child.kill();
      }
      grace = setTimeout(() => { child.unref(); finish(null, null); }, 3000);
    }
    const interrupt = () => stop('interrupted');
    const timer = setTimeout(() => stop(`timed out after ${seconds}s`), seconds * 1000);
    process.once('SIGINT', interrupt); process.once('SIGTERM', interrupt);
    child.once('error', error => { reject(error); finish(null, null); });
    child.once('exit', finish);
  });
}

function verify(root, uuid) {
  const member = rel => nonempty(path.join(root, rel));
  const html = fs.readFileSync(member('index.html'), 'utf8');
  check(/System\.import\(\s*['"]\.\/index\.js['"]\s*\)/.test(html) && html.includes('src/import-map.json'),
    'index.html does not load the standard Web-mobile bootstrap');
  for (const rel of ['index.js', 'application.js', 'src/system.bundle.js', 'cocos-js/cc.js']) member(rel);
  const imports = json(member('src/import-map.json')).imports;
  check(['../cocos-js/cc.js', './../cocos-js/cc.js'].includes(imports?.cc), 'import map does not load the local cc engine');
  const settings = json(member('src/settings.json'));
  check(settings.CocosEngine === VERSION && settings.engine?.platform === TARGET && settings.launch?.launchScene === SCENE,
    'generated settings: engine version, platform or launchScene mismatch');
  const main = json(member('assets/main/config.json'));
  const sceneRef = main.scenes?.[SCENE];
  const builtUuid = Number.isInteger(sceneRef) ? main.uuids?.[sceneRef] : sceneRef;
  const hex = uuid.replace(/-/g, '').toLowerCase();
  const compressed = hex.slice(0, 2) + Buffer.from(hex.slice(2), 'hex').toString('base64');
  check(builtUuid === uuid || builtUuid === compressed, 'main bundle: scene UUID differs from assets/Main.scene.meta');
  // merge_dep can keep the scene separate or put it in a pack. Unrelated imported assets don't count.
  const ids = [uuid, ...Object.entries(main.packs || {}).filter(([, refs]) => refs.includes(sceneRef)).map(([id]) => id)];
  check(ids.some(id => /^[a-f\d-]+$/i.test(id) && ['json', 'bin', 'cconb'].some(ext => {
    const rel = `assets/main/import/${id.slice(0, 2)}/${id}.${ext}`;
    return fs.existsSync(path.join(root, rel)) && member(rel);
  })), 'main bundle: missing local scene/pack payload');
}

async function main(args) {
  if (args.length === 1 && args[0] === '--help') { console.log(USAGE); return; }
  check(process.platform === 'win32', 'run with native Windows node.exe (see --help)');
  const { values, tokens } = parseArgs({ args, tokens: true, options: { project: { type: 'string' }, creator: { type: 'string' },
    out: { type: 'string' }, 'timeout-seconds': { type: 'string', default: '1800' } } });
  check(new Set(tokens.map(t => t.name)).size === tokens.length, 'duplicate CLI option');
  const seconds = Number(values['timeout-seconds']);
  check(/^\d+$/.test(values['timeout-seconds']) && seconds >= 1 && seconds <= 86400, 'timeout must be 1..86400 seconds');
  const project = physical(localPath(values.project, '--project'));
  const creator = nonempty(localPath(values.creator, '--creator'));
  const out = localPath(values.out, '--out');
  const parent = physical(path.dirname(out));
  check(!inside(out, project) && !inside(project, out) && !inside(out, path.dirname(creator)), 'output must be outside project and Creator');
  check(!inside(project, path.dirname(creator)), 'project must be outside Creator installation');
  check(path.basename(creator).toLowerCase() === 'cocoscreator.exe', 'expected installed CocosCreator.exe');
  for (let p = parent;; p = path.dirname(p)) {
    check(!['game.json', 'index.html', 'project.config.json'].some(name => fs.existsSync(path.join(p, name))), `output inside an existing export: ${p}`);
    if (p === path.dirname(p)) break;
  }
  check(json(nonempty(path.join(project, 'package.json'))).creator?.version === VERSION, `project must pin creator.version to ${VERSION}`);
  const sceneFile = nonempty(path.join(project, 'assets', 'Main.scene'));
  const { uuid, importer } = json(nonempty(sceneFile + '.meta'));
  check(importer === 'scene' && typeof uuid === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(uuid), 'expected scene importer and UUID in Main.scene.meta');
  const version = editorVersion(creator);
  fs.mkdirSync(out); // Atomic exclusive reservation. Never delete, empty, reuse or scan older builds.
  console.log(`Run directory: ${out}`);
  const root = path.join(out, 'build', TARGET);
  const config = path.join(out, 'config.json');
  const argv = ['--project', project, '--build', 'configPath=' + config.replace(/\\/g, '/')];
  const result = { status: 'failed', project, creator, version, argv, root, scene: SCENE, uuid, timeoutSeconds: seconds,
    creatorExit: null, startedAt: new Date().toISOString(), browserTest: 'not_run' };
  try {
    writeJson(config, makeConfig(out, uuid));
    Object.assign(result, await runCreator(creator, argv, out, seconds));
    check(!result.stopped && result.creatorExit === 36, result.stopped || `Creator exited ${result.creatorExit} (only 36 is success)`);
    verify(root, uuid);
    result.status = 'passed';
  } catch (error) { result.error = error.message; throw error; }
  finally { result.finishedAt = new Date().toISOString(); writeJson(path.join(out, 'result.json'), result); }
  console.log(`Creator 36; static Web-mobile checks passed: ${root}`);
}

if (require.main === module) main(process.argv.slice(2)).catch(e => { console.error(`ERROR: ${e.message}`); process.exitCode = 1; });

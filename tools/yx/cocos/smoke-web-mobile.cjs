'use strict';

// Native Windows only. Compiles a tiny local PE fixture with the inbox .NET Framework
// compiler (smoke only). No Creator, real project, network, npm packages or WSL.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const cli = path.join(__dirname, 'build-web-mobile.cjs');
const scene = 'db://assets/Main.scene';
const uuid = '16079c3b-24bf-4229-a90c-798d4a32cbbe';
const compressed = '16B5w7JL9CKakMeY1KMsu+';
const fixtureSource = `using System;
using System.IO;
using System.Reflection;
[assembly: AssemblyProduct("CocosCreator")]
[assembly: AssemblyInformationalVersion("3.8.8")]
class Fixture {
  static int Main(string[] args) {
    Console.WriteLine("fixture stdout"); Console.Error.WriteLine("fixture stderr");
    if (args.Length != 4 || args[0] != "--project" || args[1] != Environment.GetEnvironmentVariable("YX_TEST_PROJECT") ||
        args[2] != "--build" || !args[3].StartsWith("configPath=")) return 32;
    var config = Path.GetFullPath(args[3].Substring(11));
    if (!File.Exists(config) || Path.GetDirectoryName(config) != Environment.CurrentDirectory) return 32;
    var mode = Environment.GetEnvironmentVariable("YX_TEST_MODE");
    if (mode == "timeout") System.Threading.Thread.Sleep(60000);
    var src = Environment.GetEnvironmentVariable("YX_TEST_EXPORT");
    if (mode != "empty") foreach (var f in Directory.GetFiles(src, "*", SearchOption.AllDirectories)) {
      var dst = Path.Combine(Path.GetDirectoryName(config), "build", "web-mobile", f.Substring(src.Length + 1));
      Directory.CreateDirectory(Path.GetDirectoryName(dst)); File.Copy(f, dst);
    }
    return mode == "empty" ? 36 : Int32.Parse(mode);
  }
}`;

function put(root, file, contents) {
  const dst = path.join(root, file);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, typeof contents === 'string' ? contents : JSON.stringify(contents));
}
function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function smoke(base) {
  const project = path.join(base, 'Project 路径 & spaces');
  const creator = path.join(base, 'Editor fixture', 'CocosCreator.exe');
  const pkg = path.join(base, 'Stub export');
  put(project, 'package.json', { creator: { version: '3.8.8' } });
  put(project, 'assets/Main.scene', [{ __type__: 'cc.SceneAsset' }]);
  put(project, 'assets/Main.scene.meta', { importer: 'scene', uuid });
  const src = path.join(base, 'fixture.cs');
  put(base, 'fixture.cs', fixtureSource);
  fs.mkdirSync(path.dirname(creator));
  const csc = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe');
  const compile = spawnSync(csc, ['/nologo', '/target:winexe', '/out:' + creator, src], { encoding: 'utf8', cwd: base, timeout: 30000 });
  assert.equal(compile.status, 0, `${compile.error || ''} ${compile.stdout} ${compile.stderr}`);

  const payload = `assets/main/import/16/${uuid}.json`;
  put(pkg, payload, [{}]);
  put(pkg, 'index.html', `<script src="src/import-map.json"></script><script>System.import('./index.js')</script>`);
  for (const file of ['index.js', 'application.js', 'src/system.bundle.js', 'cocos-js/cc.js']) put(pkg, file, '// fixture');
  put(pkg, 'src/import-map.json', { imports: { cc: './../cocos-js/cc.js' } });
  put(pkg, 'src/settings.json', { CocosEngine: '3.8.8', engine: { platform: 'web-mobile' }, launch: { launchScene: scene } });
  const bundle = { scenes: { [scene]: 0 }, uuids: [compressed], packs: {} };
  put(pkg, 'assets/main/config.json', bundle);

  let num = 0;
  function run(mode, expectedStatus, options = {}) {
    const out = options.out || path.join(base, `Run 构建 ${++num}`);
    const command = spawnSync(process.execPath, [cli, '--project', project, '--creator', options.creator || creator, '--out', out,
      '--timeout-seconds', mode === 'timeout' ? '1' : '30', ...(options.extra || [])], { cwd: base, encoding: 'utf8', timeout: 60000,
      env: { ...process.env, YX_TEST_PROJECT: project, YX_TEST_MODE: mode, YX_TEST_EXPORT: pkg } });
    assert.equal(command.status, expectedStatus, `${mode}: ${command.error || ''} ${command.stdout} ${command.stderr}`);
    return { out, stderr: command.stderr, report: () => readJson(path.join(out, 'result.json')) };
  }
  const ok = run('36', 0);
  const cfg = readJson(path.join(ok.out, 'config.json'));
  assert.equal(cfg.platform, 'web-mobile');
  assert.equal(cfg.startScene, uuid);
  assert.deepEqual(cfg.scenes, [{ url: scene, uuid }]);
  assert.equal(cfg.debug, false);
  assert.equal(cfg.mainBundleCompressionType, 'merge_dep');
  assert.equal(path.normalize(cfg.buildPath), path.join(ok.out, 'build'));
  assert.equal(ok.report().creatorExit, 36);
  for (const stream of ['stdout', 'stderr']) assert.match(fs.readFileSync(path.join(ok.out, `creator.${stream}.log`), 'utf8'), new RegExp('fixture ' + stream));

  assert.match(run('36', 1, { out: ok.out }).stderr, /EEXIST/);
  assert.equal(ok.report().status, 'passed');
  for (const code of ['0', '32', '34']) {
    const failure = run(code, 1).report();
    assert.equal(failure.creatorExit, Number(code)); // Even with complete artifacts.
    assert.equal(failure.status, 'failed');
  }
  assert.match(run('empty', 1).report().error, /index\.html/); // Must not pick up previous success.
  const timeout = run('timeout', 1).report();
  assert.match(timeout.stopped, /timed out/);
  assert.equal(timeout.status, 'failed');

  fs.unlinkSync(path.join(pkg, 'cocos-js/cc.js'));
  assert.match(run('36', 1).report().error, /cc\.js/);
  put(pkg, 'cocos-js/cc.js', '// fixture');
  fs.unlinkSync(path.join(pkg, payload));
  put(pkg, 'assets/main/import/ab/abcdef.json', [{}]);
  assert.match(run('36', 1).report().error, /scene\/pack payload/);
  put(pkg, 'assets/main/config.json', { ...bundle, packs: { abcdef: [0] } });
  assert.equal(run('36', 0).report().status, 'passed');
  put(pkg, 'assets/main/config.json', { ...bundle, uuids: ['wrong uuid'] });
  assert.match(run('36', 1).report().error, /UUID/);
  for (const out of ['relative', path.join(base, 'cfg=other'), path.join(base, 'bad;out'), path.join(base, 'NUL'),
    path.join(project, 'build'), path.join(path.dirname(creator), 'build'), path.join(ok.report().root, 'nested')]) {
    const fail = run('36', 1, { out });
    assert.match(fail.stderr, /drive-absolute|unsafe path|outside project|existing export/);
  }
  // Windows junctions do not require symlink privileges.
  const alias = path.join(base, 'project alias');
  fs.symlinkSync(project, alias, 'junction');
  assert.match(run('36', 1, { out: path.join(alias, 'leak') }).stderr, /physical path/);
  assert.equal(fs.existsSync(path.join(project, 'leak')), false);
  assert.match(run('36', 1, { extra: ['--timeout-seconds', '2'] }).stderr, /duplicate/);
  const impostor = path.join(base, 'not an editor', 'CocosCreator.exe');
  fs.mkdirSync(path.dirname(impostor)); fs.copyFileSync(process.execPath, impostor);
  assert.match(run('36', 1, { creator: impostor }).stderr, /expected CocosCreator 3\.8\.8/);
  put(project, 'package.json', { creator: { version: '3.8.7' } });
  assert.match(run('36', 1).stderr, /must pin/);
}

assert.equal(process.platform, 'win32', 'run with native Windows node.exe');
const base = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'YX Web smoke '));
try { smoke(base); console.log('PASS: native Windows GUI-process fixture; no real Creator or game project used.'); }
finally { fs.rmSync(base, { recursive: true, force: true, maxRetries: 3 }); }

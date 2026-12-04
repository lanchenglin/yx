'use strict';
// Local-only build. Never uploads, previews remotely, or touches another project.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { parseArgs } = require('node:util');
const { values } = parseArgs({ options: { project: { type: 'string' }, creator: { type: 'string' }, out: { type: 'string' }, identity: { type: 'string' } } });
function check(ok, text) { if (!ok) throw new Error(text); }
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
async function main() {
  check(process.platform === 'win32', 'Use native Windows node.exe');
  for (const key of ['project', 'creator', 'out']) check(/^[A-Za-z]:[\\/]/.test(values[key] || '') && !/[;=]/.test(values[key]), 'Expected local Windows path');
  const project = fs.realpathSync(values.project), out = path.resolve(values.out);
  check(!out.toLowerCase().startsWith(project.toLowerCase() + path.sep), 'Output must be outside source');
  const identity = read(values.identity);
  check(identity.production === false && identity.allowedOperations.includes('creator-bytedance-build') && /^tt[a-zA-Z0-9]+$/.test(identity.appid), 'Need authorized local test identity');
  check(read(path.join(project, 'package.json')).creator.version === '3.8.8', 'Expected Creator 3.8.8');
  const uuid = read(path.join(project, 'assets/Main.scene.meta')).uuid;
  fs.mkdirSync(out);
  const platform = 'bytedance-mini-game';
  const config = { platform, taskName: platform, buildPath: path.join(out, 'build').replace(/\\/g, '/'), outputName: platform, startScene: uuid, scenes: [{ url: 'db://assets/Main.scene', uuid }], debug: false, md5Cache: false, mainBundleCompressionType: 'merge_dep', mainBundleIsRemote: false, startSceneAssetBundle: false, packages: { [platform]: { appid: identity.appid, orientation: 'portrait' } } };
  const configPath = path.join(out, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), { flag: 'wx' });
  const stdout = fs.openSync(path.join(out, 'creator.stdout.log'), 'wx');
  const stderr = fs.openSync(path.join(out, 'creator.stderr.log'), 'wx');
  const result = { status: 'failed', creatorExit: null, platform, startedAt: new Date().toISOString(), upload: 'not_run', simulator: 'not_run', phone: 'not_run' };
  try {
    const child = spawn(values.creator, ['--project', project, '--build', 'configPath=' + configPath.replace(/\\/g, '/')], { cwd: out, stdio: ['ignore', stdout, stderr], windowsHide: true });
    result.creatorExit = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { child.kill(); reject(new Error('Creator timeout')); }, 600000);
      child.once('error', e => { clearTimeout(timer); reject(e); });
      child.once('exit', code => { clearTimeout(timer); resolve(code); });
    });
    check(result.creatorExit === 36, 'Creator did not return success code 36');
    result.status = 'built-needs-static-verification';
  } finally {
    fs.closeSync(stdout); fs.closeSync(stderr); result.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2), { flag: 'wx' });
  }
  console.log('Creator returned 36; run tools/yx/douyin/douyin.py verify separately.');
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });

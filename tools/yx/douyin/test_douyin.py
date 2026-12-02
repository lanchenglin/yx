"""CLI integration tests. Every project, editor and export below is a temporary fixture."""

import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

CLI = Path(__file__).with_name('douyin.py')
TARGET = 'bytedance-mini-game'
APPID = 'ttFixtureOnly'
SCENE = 'db://assets/scenes/Tap.scene'


def put(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    if not isinstance(data, str):
        data = json.dumps(data)
    path.write_text(data, encoding='utf-8')


class CliTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name).resolve()
        self.project = self.base / 'source'
        put(self.project / 'package.json', {'creator': {'version': '3.8.7'}})
        put(self.project / 'assets/tap.scene', 'fixture, not an engine scene')
        self.output = self.base / 'run-1'
        self.profile = self.base / 'profile.json'
        self.config = {'platform': TARGET, 'packages': {TARGET: {'appid': APPID, 'orientation': 'portrait'}},
                       'buildPath': str(self.project), 'outputName': '..', 'dest': str(self.project),
                       'logDest': str(self.project / 'package.json')}
        put(self.profile, self.config)
        self.artifact = self.base / 'fixture-export'
        self.settings = {'CocosEngine': '3.8.7', 'engine': {'platform': TARGET}, 'launch': {'launchScene': SCENE},
                         'assets': {'remoteBundles': []}}
        put(self.artifact / 'project.config.json', {'appid': APPID, 'compileType': 'game'})
        put(self.artifact / 'game.json', {'deviceOrientation': 'portrait'})
        put(self.artifact / 'game.js', 'require("./web-adapter");')
        put(self.artifact / 'web-adapter.js', 'tt.getSystemInfoSync(); // fixture only')
        put(self.artifact / 'src/settings.af123.json', self.settings)
        put(self.artifact / 'assets/main/config.aaa.json', {'scenes': {SCENE: 0}})
        put(self.artifact / 'assets/main/import/aa/aa.json', '["fixture-only"]')
        self.editor = self.base / 'editor/CocosCreator'
        put(self.editor.parent / 'resources/app/package.json', {'version': '3.8.7'})
        put(self.base / 'fixture-exit-code', '36')
        # Minimal engine substitute: only accepts the intended Creator invocation. Even on a
        # failure exit it emits a plausible tree, so stale/partial files cannot hide a failure.
        put(self.editor, f'''#!{sys.executable}
from pathlib import Path
import json, shutil, sys
base = Path(__file__).parent.parent
project, build = sys.argv[1:3], sys.argv[3:]
assert project == ['--project', str(base / 'source')]
assert build[0] == '--build' and len(build) == 2 and build[1].startswith('configPath=')
config = json.loads(Path(build[1].split('=', 1)[1]).read_text())
assert config['platform'] == config['outputName'] == {TARGET!r}
assert config['packages'][{TARGET!r}]['appid'] == {APPID!r}
assert 'dest' not in config and 'logDest' not in config
print('fixture editor: emitted non-runnable test data', flush=True)
shutil.copytree(base / 'fixture-export', Path(config['buildPath']) / config['outputName'])
if (base / 'simulate-hang').exists():
    import fcntl, subprocess, time
    # A surviving build worker would keep the log locked after the timeout.
    fcntl.flock(sys.stdout, fcntl.LOCK_EX)
    subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(30)'])
    print('fixture stderr before hang', file=sys.stderr, flush=True)
    time.sleep(30)
sys.exit(int((base / 'fixture-exit-code').read_text()))
''')
        self.editor.chmod(0o700)

    def cli(self, *args, ok=True, contains=None):
        result = subprocess.run([sys.executable, '-I', str(CLI), *map(str, args)], capture_output=True, text=True,
                                timeout=10)
        self.assertEqual(result.returncode == 0, ok, result.stderr + result.stdout)
        if contains:
            self.assertIn(contains, result.stderr)
        return result

    def build(self, out=None, *args, **kwargs):
        return self.cli('build', '--project', self.project, '--creator', self.editor,
                        '--profile', self.profile, '--out', out or self.output, *args, **kwargs)

    def verify(self, *args, **kwargs):
        return self.cli('verify', self.artifact, *args, **kwargs)

    def preflight(self, *args, code):
        result = self.cli('preflight', '--project', self.project, *args, ok=code == 0)
        self.assertEqual(result.returncode, code)
        self.assertEqual(result.stderr, '')
        for private in (str(self.base), APPID, 'fixture-secret'):
            self.assertNotIn(private, result.stdout)
        report = json.loads(result.stdout)
        self.assertEqual([report[k] for k in ('build', 'verify', 'simulator', 'device')], ['not_run'] * 4)
        self.assertTrue(report['next'])
        return report

    def test_preflight_only_checks_static_inputs(self):
        # A --version fallback would even report a match, but leave evidence of execution.
        put(self.editor, '#!/bin/sh\ntouch "$(dirname "$0")/launched"\necho 3.8.7\n')
        self.config['secret'] = 'fixture-secret'
        put(self.profile, self.config)

        def snapshot():
            return {p: (p.stat().st_mtime_ns, p.read_bytes()) if p.is_file() else None
                    for p in self.base.rglob('*')}

        before = snapshot()
        report = self.preflight(code=3)
        self.assertEqual((report['status'], report['project'], report['creator'], report['profile']),
                         ('incomplete', 'checked', 'not_checked', 'not_provided'))
        report = self.preflight('--creator', self.editor, '--profile', self.profile, code=0)
        self.assertEqual((report['status'], report['projectVersion'], report['creator'], report['profile']),
                         ('inputs_checked', '3.8.7', 'matched', 'tt_format_only'))
        self.assertEqual(before, snapshot())
        metadata = self.editor.parent / 'resources/app/package.json'
        metadata.unlink()
        report = self.preflight('--creator', self.editor, '--profile', self.profile, code=3)
        self.assertEqual((report['status'], report['creator']), ('incomplete', 'unverified'))
        self.assertFalse((self.editor.parent / 'launched').exists())

    def test_preflight_separates_waiting_from_invalid(self):
        args = ('--creator', self.editor, '--profile', self.profile)
        platform = self.config['packages'][TARGET]
        del platform['appid']
        for blank in ({}, {'appid': ''}, {'appid': None}):
            with self.subTest(blank=blank):
                platform.update(blank)
                put(self.profile, self.config)
                report = self.preflight(*args, code=3)
                self.assertEqual((report['creator'], report['profile']), ('matched', 'missing_appid'))
        for data in ('{', {'platform': TARGET}, {**self.config, 'platform': 'web-mobile'},
                     {**self.config, 'packages': {TARGET: {'appid': 'wx-fixture-secret'}}}):
            with self.subTest(data=data):
                put(self.profile, data)
                report = self.preflight(*args, code=1)
                self.assertEqual((report['status'], report['profile']), ('invalid', 'invalid'))
        self.profile.unlink()  # Omitted profile is expected; a supplied, unreadable path is not.
        self.assertEqual(self.preflight(*args, code=1)['profile'], 'invalid')

    def test_preflight_does_not_echo_unexpected_arguments(self):
        result = self.cli('preflight', '--project', self.project, '--out', self.base, '--appid', APPID, ok=False)
        self.assertEqual(result.returncode, 2)
        self.assertNotIn(APPID, result.stderr)
        self.assertNotIn(str(self.base), result.stderr)

    def test_preflight_rejects_editor_and_source_errors_even_without_profile(self):
        metadata = self.editor.parent / 'resources/app/package.json'
        for version, state in [('3.8.8', 'mismatch'), ('3.8.fixture-secret', 'invalid')]:
            put(metadata, {'version': version})
            report = self.preflight('--creator', self.editor, code=1)
            self.assertEqual((report['creator'], report['profile']), (state, 'not_provided'))
        self.editor.unlink()
        self.assertEqual(self.preflight('--creator', self.editor, code=1)['creator'], 'invalid')
        (self.project / 'assets/tap.scene').unlink()
        self.assertEqual(self.preflight(code=1)['project'], 'invalid')
        put(self.project / 'assets/new.scene', 'fixture')
        put(self.project / 'package.json', {'creator': {'version': 'fixture-secret'}})
        self.assertEqual(self.preflight(code=1)['status'], 'invalid')

    def test_build_and_read_only_reverify(self):
        self.build()
        report = json.loads((self.output / 'report.json').read_text())
        self.assertEqual(report['creatorExit'], 36)
        self.assertEqual(report['device'], report['simulator'])
        self.assertEqual(report['device'], 'not_run')
        self.assertEqual(report['appidCheck'], 'matched')
        again = json.loads(self.cli('verify', report['importDirectory'], '--expect-appid', APPID).stdout)
        self.assertEqual(report['files'], again['files'])
        self.assertEqual(report['bytes'], sum(f['bytes'] for f in again['files']))
        self.assertIn('fixture editor', (self.output / 'creator.log').read_text())
        self.assertEqual(json.loads(self.profile.read_text()), self.config)
        self.assertEqual(json.loads((self.project / 'package.json').read_text()), {'creator': {'version': '3.8.7'}})
        root = Path(report['importDirectory'])
        self.assertFalse((root / 'report.json').exists())
        self.build(ok=False, contains='already exists')

    def test_non_success_exit_even_with_complete_fixture_files(self):
        for rc in [0, 1, 32, 34]:
            with self.subTest(rc=rc):
                put(self.base / 'fixture-exit-code', str(rc))
                out = self.base / f'failed{rc}'
                self.build(out, ok=False, contains=f'Creator exited {rc} ')
                self.assertTrue((out / 'creator.log').is_file())
                self.assertFalse((out / 'report.json').exists())
                failure = json.loads((out / 'failure.json').read_text())
                self.assertEqual((failure['stage'], failure['creatorExit']), ('creator', rc))

    def test_build_timeout_keeps_evidence_and_allows_only_fresh_retry(self):
        hang = self.base / 'simulate-hang'
        hang.touch()
        self.build(self.output, '--timeout-seconds', '1', ok=False, contains='timed out after 1s')
        failure = self.output / 'failure.json'
        evidence = failure.read_bytes()
        record = json.loads(evidence)
        self.assertEqual((record['stage'], record['creatorExit'], record['timeoutSeconds']), ('creator', None, 1))
        self.assertIn('timed out', record['error'])
        log = (self.output / 'creator.log').read_text()
        self.assertIn('fixture editor', log)
        self.assertIn('fixture stderr before hang', log)
        self.assertTrue((self.output / 'build' / TARGET / 'project.config.json').is_file())
        self.assertFalse((self.output / 'report.json').exists())
        hang.unlink()
        self.build(ok=False, contains='already exists')
        retry = self.base / 'run-2'
        self.build(retry)
        self.assertTrue((retry / 'report.json').is_file())
        self.assertFalse((retry / 'failure.json').exists())
        self.assertEqual(evidence, failure.read_bytes())
        import fcntl
        with (self.output / 'creator.log').open('rb') as stream:
            fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)  # No surviving fixture worker holds the log.

    def test_invalid_timeout_does_not_create_output(self):
        for value in ('0', '-1', '86401', 'nan'):
            with self.subTest(value=value):
                self.build(self.output, '--timeout-seconds', value, ok=False, contains='--timeout-seconds')
                self.assertFalse(self.output.exists())

    def test_success_exit_cannot_hide_partial_package(self):
        (self.artifact / 'web-adapter.js').unlink()
        self.build(ok=False, contains='missing bootstrap module')
        self.assertTrue((self.output / 'creator.log').is_file())
        self.assertFalse((self.output / 'report.json').exists())
        failure = json.loads((self.output / 'failure.json').read_text())
        self.assertEqual((failure['stage'], failure['creatorExit']), ('verify', 36))
        self.assertIn('missing bootstrap module', failure['error'])

    def test_refuse_mismatch_or_missing_editor_before_build(self):
        put(self.editor.parent / 'resources/app/package.json', {'version': '3.8.6'})
        self.build(ok=False, contains='version mismatch')
        self.editor.unlink()
        self.build(ok=False)
        self.verify()  # Read-only verification does not need the editor.
        self.assertFalse(self.output.exists())

    def test_reject_web_profile(self):
        put(self.profile, {**self.config, 'platform': 'web-mobile'})
        self.build(ok=False, contains='Build panel profile')
        self.assertFalse(self.output.exists())

    def test_no_destructive_or_redirected_outputs(self):
        sentinel = self.base / 'keep' / 'marker'
        put(sentinel, 'do not touch')
        empty = self.base / 'empty'
        empty.mkdir()
        alias = self.base / 'alias'
        alias.symlink_to(sentinel.parent, target_is_directory=True)
        dangling = self.base / 'dangling'
        dangling.symlink_to(self.output)
        for out in (self.project, self.project / 'uncreated', self.base, sentinel.parent, sentinel,
                    self.base.anchor, Path.home(), self.editor.parent / 'new', self.artifact / 'new', empty, dangling,
                    alias / 'new', self.base / 'bad;option=value', self.base / 'keep/../run'):
            with self.subTest(out=out):
                self.build(out, ok=False)
        self.assertEqual(sentinel.read_text(), 'do not touch')
        self.assertEqual(list(empty.iterdir()), [])
        self.assertFalse((sentinel.parent / 'new').exists())
        self.assertFalse((self.project / 'uncreated').exists())
        self.assertFalse(self.output.exists())

    def test_web_wechat_and_spoofed_config_not_accepted(self):
        put(self.artifact / 'index.html', 'web')
        self.verify(ok=False, contains='Web entry')
        (self.artifact / 'index.html').unlink()
        put(self.artifact / 'project.config.json', {'appid': 'wxFixture'})
        self.verify(ok=False, contains='AppID')
        put(self.artifact / 'project.config.json', {'appid': APPID})
        for target in ['wechatgame', 'web-mobile']:
            put(self.artifact / 'src/settings.af123.json', {**self.settings, 'engine': {'platform': target}})
            self.verify(ok=False, contains='settings.engine.platform')
        put(self.artifact / 'src/settings.af123.json', self.settings)
        put(self.artifact / 'web-adapter.js', 'wx.getSystemInfoSync();')
        self.verify(ok=False, contains='no tt API marker')

    def test_appid_and_manifest_roles(self):
        self.verify('--expect-appid', 'ttOtherFixture', ok=False, contains='AppID mismatch')
        put(self.artifact / 'game.json', {'appid': APPID})
        put(self.artifact / 'project.config.json', {})
        self.verify(ok=False, contains='AppID')
        put(self.artifact / 'project.config.json', {'appid': APPID, 'compileType': 'miniprogram'})
        self.verify(ok=False, contains='compileType')
        put(self.artifact / 'project.config.json', {'appid': APPID})
        put(self.artifact / 'game.json', '{')
        self.verify(ok=False, contains='game.json')

    def test_nested_tool_root_and_subpackages(self):
        game = self.artifact / 'runtime'
        game.mkdir()
        for p in list(self.artifact.iterdir()):
            if p != game and p.name != 'project.config.json':
                shutil.move(p, game / p.name)
        put(self.artifact / 'project.config.json', {'appid': APPID, 'miniprogramRoot': './runtime/'})
        put(game / 'game.json', {'subpackages': [{'name': 'extras', 'root': 'sub/extras/'}]})
        self.verify(ok=False, contains='missing/empty subpackage')
        put(game / 'sub/extras/game.js', '// fixture')
        self.assertEqual(json.loads(self.verify().stdout)['runtimeRoot'], 'runtime')
        put(game / 'game.json', {'subPackages': [{'root': '../external'}]})
        self.verify(ok=False, contains='package-local')
        put(self.artifact / 'project.config.json', {'appid': APPID, 'srcRoot': '/tmp'})
        self.verify(ok=False, contains='package-local')

    def test_referenced_plugin_script_must_exist_inside_src(self):
        self.settings['plugins'] = {'jsList': ['chunks/plugin.js']}
        put(self.artifact / 'src/settings.af123.json', self.settings)
        self.verify(ok=False, contains='plugin.js')
        put(self.artifact / 'src/chunks/plugin.js', '// fixture plugin')
        self.verify()
        self.settings['plugins']['jsList'] = ['../outside.js']
        put(self.artifact / 'src/settings.af123.json', self.settings)
        self.verify(ok=False, contains='package-local')

    def test_require_concrete_local_scene_bundle_and_resource_data(self):
        put(self.artifact / 'src/settings.af123.json', {**self.settings, 'assets': {'remoteBundles': ['main']}})
        self.verify(ok=False, contains='remote bundles')
        put(self.artifact / 'src/settings.af123.json', self.settings)
        put(self.artifact / 'assets/main/config.aaa.json', {'scenes': {'other': 0}})
        self.verify(ok=False, contains='launch scene not found')
        put(self.artifact / 'assets/main/config.aaa.json', {'scenes': {SCENE: 0}})
        (self.artifact / 'assets/main/import/aa/aa.json').unlink()
        self.verify(ok=False, contains='no imported asset data')

    def test_missing_and_escaped_bootstrap_and_external_package_link(self):
        put(self.artifact / 'game.js', 'require("../creator");')
        self.verify(ok=False, contains='package-local')
        (self.artifact / 'game.js').unlink()
        self.verify(ok=False, contains='game.js')
        (self.artifact / 'outside').symlink_to(self.project, target_is_directory=True)
        self.verify(ok=False, contains='linked/reparse-point')


if __name__ == '__main__':
    unittest.main()

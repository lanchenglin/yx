"""Real CLI processes, isolated HOME/repo layout, ONLY a local file-based executor stub."""
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest

CLI = Path(__file__).with_name('batch.py')
STUB = r'''import argparse, hashlib, json, os, sys, time
from pathlib import Path
p = argparse.ArgumentParser(allow_abbrev=False)
p.add_argument('--out', type=Path, required=True)
p.add_argument('--brief-file', type=Path, required=True)
p.add_argument('--timeout', type=int, required=True)
p.add_argument('--max-requests', type=int, required=True)
g = p.add_mutually_exclusive_group(required=True)
g.add_argument('--fixture', action='store_true')
g.add_argument('--allow-model-call', action='store_true')
a = p.parse_args()
home = Path.home()
out = a.out
out.mkdir(mode=0o700)
brief = a.brief_file.read_bytes()
key = out.name
mode = 'fixture' if a.fixture else 'model'
def log(event):
    with (home/'calls').open('a') as f:
        f.write(json.dumps(dict(event=event, key=key, pid=os.getpid(), mode=mode, argv=sys.argv[1:],
            brief=brief.decode(), env=sorted(os.environ), isolated=sys.flags.isolated, time=time.monotonic()))+'\n')
log('start')
if key.startswith('held'):
    until = time.monotonic()+(18 if key=='held-overdue' else 8)
    while not (home/'release').exists() and time.monotonic()<until:
        time.sleep(.03)
time.sleep(.1)
failed = a.max_requests < 2
res = dict(status='failed' if failed else 'exported', mode=mode, model='gpt-6.2-astra',
    maxRequests=a.max_requests, requestsUsed=min(2, a.max_requests), cleanupConfirmed=True,
    briefSha256=hashlib.sha256(brief).hexdigest(), artifacts={})
if not failed:
    for kind in ('web','project'):
        data = brief+kind.encode()
        (out/(kind+'.zip')).write_bytes(data)
        res['artifacts'][kind] = dict(bytes=len(data), sha256=hashlib.sha256(data).hexdigest())
if key == 'unclean': res['cleanupConfirmed'] = False
if key == 'wrong-mode': res['mode'] = 'model'
if key == 'over-budget': res['requestsUsed'] = a.max_requests+1
if key == 'wrong-brief': res['briefSha256'] = '0'*64
if key == 'bad-hash': (out/'web.zip').write_bytes(b'bad')
if key == 'link':
    (out/'web.zip').unlink()
    (out/'web.zip').symlink_to(out/'project.zip')
if key != 'missing': (out/'result.json').write_text(json.dumps(res))
print('DO_NOT_SAVE_THIS_STDOUT_OR_STDERR')
log('end')
sys.exit(1 if failed or key=='wrong-exit' else 0)
'''


class BatchTest(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.root = Path(t.name)
        self.home = self.root / 'home'
        self.home.mkdir()
        cli = self.root / 'repo' / 'tools' / 'yx' / 'batch' / 'batch.py'
        cli.parent.mkdir(parents=True)
        shutil.copyfile(CLI, cli)
        sandbox = cli.parent.parent / 'sandbox'
        sandbox.mkdir()
        (sandbox / 'job.py').write_text(STUB)
        self.base = [sys.executable, '-IB', str(cli), '--batch']
        self.env = {'PATH': os.defpath, 'LANG': 'C.UTF-8', 'HOME': str(self.home), 'YX_PRIVATE_TEST': 'poison',
                    'DOCKER_HOST': 'poison', 'PYTHONPATH': 'poison', 'ANTHROPIC_BASE_URL': 'https://example.invalid',
                    'ANTHROPIC_AUTH_TOKEN': 'fake-token-never-log', 'ANTHROPIC_API_KEY': 'unused-fake-key'}
        self.procs = []
        self.addCleanup(self.drain)

    def drain(self):
        (self.home / 'release').touch()
        for p in self.procs:
            p.communicate(timeout=10)

    def cmd(self, *args, batch='demo', ok=True):
        p = subprocess.run(self.base + [batch, *args], capture_output=True, text=True, env=self.env, timeout=15)
        if ok is not None:
            self.assertEqual(p.returncode == 0, ok, (args, p.returncode, p.stdout, p.stderr))
        self.assertNotIn('DO_NOT_SAVE_THIS_STDOUT_OR_STDERR', p.stdout + p.stderr)
        return p

    def spawn(self, mode='--fixture', batch='demo'):
        p = subprocess.Popen(self.base + [batch, 'run', '--authorize-batch', batch, mode], stdout=subprocess.PIPE,
                             stderr=subprocess.PIPE, text=True, env=self.env)
        self.procs.append(p)
        return p

    def run_batch(self, mode='--fixture', batch='demo', ok=True):
        return self.cmd('run', '--authorize-batch', batch, mode, batch=batch, ok=ok)

    def init(self, *keys, slots=1, mode='--fixture', batch='demo'):
        args = ['plan', mode, '--request-budget', str(sum(n for _, n in keys))]
        if slots is not None:
            args.extend(['--concurrency', str(slots)])
        for key, n in keys:
            args.extend(['--item', key, str(n), '180', f'Generate a game about {key}'])
        return json.loads(self.cmd(*args, batch=batch).stdout)

    def state(self, batch='demo'):
        return [i['state'] for i in json.loads(self.cmd('status', batch=batch).stdout)['items']]

    def logs(self, event=None):
        path = self.home / 'calls'
        records = [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []
        return [r for r in records if event is None or r['event'] == event]

    def wait_starts(self, n):
        until = time.monotonic() + 5
        while len(self.logs('start')) < n and time.monotonic() < until:
            time.sleep(.03)
        self.assertEqual(len(self.logs('start')), n)

    def test_concurrent_mixed_isolated_budget_and_repeated_run(self):
        p = self.init(('held1', 1), ('held2', 2), ('later', 3), ('last', 2), slots=2)
        self.assertEqual(p['budget'], 8)
        runner = self.spawn()
        self.wait_starts(2)
        self.assertEqual(self.state(), ['running', 'running', 'pending', 'pending'])
        self.run_batch(ok=False)
        self.init(('x', 1), ('y', 2), batch='another')
        self.run_batch(batch='another', ok=False)  # other namespace, same operator slot lock
        (self.home / 'release').touch()
        output, errors = runner.communicate(timeout=10)
        self.assertEqual(runner.returncode, 1, errors)
        rows = json.loads(output)['items']
        self.assertEqual([r['state'] for r in rows], ['failed', 'exported', 'exported', 'exported'])
        self.assertEqual([r['used'] for r in rows], [1, 2, 2, 2])
        self.assertEqual([r['launches'] for r in rows], [1]*4)
        self.assertEqual([r['requests'] for r in rows], [1, 2, 3, 2])  # unused shares stayed put
        active = maximum = 0
        for rec in self.logs():
            active += 1 if rec['event'] == 'start' else -1
            maximum = max(maximum, active)
        self.assertEqual((maximum, active), (2, 0))
        work = self.home / '.yx-batches' / 'demo' / 'fixture'
        for rec in self.logs('start'):
            k = rec['key']
            self.assertEqual(rec['argv'], ['--out', str(work/'runs'/k), '--brief-file', str(work/'briefs'/(k+'.txt')),
                '--timeout', '180', '--max-requests', str(next(r['requests'] for r in rows if r['key'] == k)), '--fixture'])
            self.assertEqual(rec['isolated'], 1)
            self.assertLessEqual(set(rec['env']), {'HOME','PATH','LANG','LC_CTYPE'})
            if k != 'held1':
                self.assertEqual((work/'runs'/k/'web.zip').read_bytes(), rec['brief'].encode()+b'web')
        self.run_batch(ok=False)  # final mixed outcome stays nonzero; no additional executable starts
        self.assertEqual(len(self.logs('start')), 4)

    def test_real_rehearsal_requires_named_batch_opt_in_and_one_default_slot(self):
        p = self.init(('alpha', 2), ('beta', 2), slots=None, mode='--real')
        self.assertEqual(p['concurrency'], 1)
        for args in [('run',), ('run', '--allow-model-call'), ('run','--authorize-batch','demo'),
                     ('run','--authorize-batch','other','--allow-model-call'), ('run','--authorize-batch','demo','--fixture'),
                     ('run','--authorize-batch','demo','--allow-model'),
                     ('run','--authorize-batch','demo','--fixture','--allow-model-call')]:
            self.cmd(*args, ok=False)
        token = self.env.pop('ANTHROPIC_AUTH_TOKEN')
        key = self.env.pop('ANTHROPIC_API_KEY')
        self.run_batch('--allow-model-call', ok=False)
        self.assertFalse(self.logs())
        self.env.update(ANTHROPIC_AUTH_TOKEN=token, ANTHROPIC_API_KEY=key)
        self.run_batch('--allow-model-call')  # copied local stub only: never Docker/network
        self.run_batch('--allow-model-call')
        self.assertEqual([r['event'] for r in self.logs()], ['start','end','start','end'])
        for r in self.logs('start'):
            self.assertEqual(r['argv'][-1], '--allow-model-call')
            self.assertLessEqual(set(r['env']), {'PATH','LANG','HOME','LC_CTYPE','ANTHROPIC_BASE_URL','ANTHROPIC_AUTH_TOKEN'})
            self.assertIn('ANTHROPIC_AUTH_TOKEN', r['env'])
        for f in (self.home / '.yx-batches').rglob('*'):
            if not f.is_symlink():
                self.assertEqual(f.stat().st_mode & 0o077, 0, f)
            if f.is_file():
                self.assertNotIn(token.encode(), f.read_bytes())

    def test_input_rejection_and_immutable_private_namespace(self):
        ok = ['plan','--fixture','--request-budget','4','--concurrency','1',
              '--item','a','2','180','game A','--item','b','2','180','game B']
        for idx, value in [(3,'1'), (3,'33'), (3,'5'), (5,'0'), (5,'3'), (7,'../a'), (8,'9'),
                           (9,'9'), (9,'601'), (10,''), (10,'line\nbreak'), (10,'字'*683), (12,'a'), (15,'game A')]:
            with self.subTest(idx=idx, value=value[:20]):
                bad = ok.copy()
                bad[idx] = value
                self.cmd(*bad, ok=False)
        for args in [ok[:11], ok + ['--item','c','1','60','c']*3, ok + ['--real'],
                     ok + ['--exec','sh'], ok + ['--out','/tmp'], ok + ['--mount','/'],
                     ok + ['--base','http://example.invalid'], ok + ['--brief-file','/etc/passwd'],
                     ok + ['--token-env','PRIVATE'], ok + ['--dollar-budget','2']]:
            self.cmd(*args, ok=False)
        self.cmd(*ok, batch='../escape', ok=False)
        root = self.home / '.yx-batches'
        self.assertFalse(root.exists())
        root.symlink_to(self.root, target_is_directory=True)
        self.cmd(*ok, ok=False)
        root.unlink()
        self.cmd(*ok)
        original = self.cmd('status').stdout
        self.cmd(*ok, ok=False)
        ok[1] = '--real'
        self.cmd(*ok, ok=False)
        self.run_batch('--allow-model-call', ok=False)
        self.assertEqual(original, self.cmd('status').stdout)
        self.assertFalse(self.logs())

    def test_private_state_unrecognized_or_missing_is_not_reinitialized(self):
        self.init(('a', 2), ('b', 2))
        db = self.home / '.yx-batches' / 'demo' / 'batch.sqlite3'
        db.write_bytes(b'not a database')
        self.cmd('status', ok=False)
        self.run_batch(ok=False)
        self.assertEqual(db.read_bytes(), b'not a database')
        db.unlink()
        self.cmd('recover', ok=False)
        self.assertFalse(db.exists())
        self.assertFalse(self.logs())

    def test_shell_text_is_data_and_collision_does_not_overwrite(self):
        marker = self.home / 'must-not-exist'
        brief = f'Make a puzzle; $(touch {marker}) > & | cat /etc/passwd'
        self.cmd('plan','--fixture','--request-budget','4','--item','a','2','30','Game A',
                 '--item','b','2','30',brief)
        work = self.home / '.yx-batches' / 'demo' / 'fixture'
        (work / 'runs' / 'a').symlink_to(self.home, target_is_directory=True)
        self.run_batch(ok=False)
        self.assertEqual(self.state(), ['needs_review','exported'])
        self.assertEqual([r['key'] for r in self.logs('start')], ['b'])
        self.assertFalse(marker.exists())
        self.assertEqual(self.logs('start')[0]['brief'], brief)
        self.assertEqual((work / 'briefs' / 'b.txt').read_text(), brief)
        self.assertTrue((work / 'runs' / 'a').is_symlink())
        self.cmd('resolve','a','--ack-checked')
        self.run_batch(ok=False)
        self.assertEqual(self.state(), ['closed_reviewed','exported'])

    def test_mismatched_receipts_quarantine_and_siblings_continue(self):
        for j, broken in enumerate([('bad-hash','wrong-brief','wrong-mode'), ('link','missing','unclean'),
                                    ('wrong-exit','over-budget')]):
            with self.subTest(broken=broken):
                batch = f'receipts-{j}'
                self.init(*[(k, 2) for k in (*broken, 'ok')], batch=batch, slots=2)
                self.run_batch(batch=batch, ok=False)
                self.assertEqual(self.state(batch), ['needs_review']*len(broken) + ['exported'])
                p = json.loads(self.cmd('status', batch=batch).stdout)
                self.assertTrue(all(r['used'] is None for r in p['items'][:-1]))

    def test_pause_drain_reauthorize_and_permanent_stop(self):
        self.init(('held-a', 2), ('b', 2))
        p = self.spawn()
        self.wait_starts(1)
        self.cmd('pause')
        (self.home / 'release').touch()
        p.communicate(timeout=6)
        self.assertEqual(self.state(), ['exported','pending'])
        self.run_batch()
        self.assertEqual(self.state(), ['exported','exported'])
        self.assertEqual(len(self.logs('start')), 2)
        self.init(('held-c', 2), ('d', 2), batch='stop')
        (self.home / 'release').unlink()
        p = self.spawn(batch='stop')
        self.wait_starts(3)
        self.cmd('stop', batch='stop')
        self.assertEqual(self.state('stop'), ['running','cancelled'])
        (self.home / 'release').touch()
        p.communicate(timeout=6)
        self.cmd('pause', batch='stop')
        self.run_batch(batch='stop', ok=False)
        self.assertEqual(self.state('stop'), ['exported','cancelled'])
        self.assertEqual(len(self.logs('start')), 3)

    def test_supervisor_killed_surviving_executor_holds_lock_no_replay(self):
        self.init(('held-a', 2), ('b', 2))
        p = self.spawn()
        self.wait_starts(1)
        os.kill(p.pid, signal.SIGKILL)
        p.communicate(timeout=3)
        self.cmd('recover', ok=False)
        self.run_batch(ok=False)
        (self.home / 'release').touch()
        until = time.monotonic() + 5
        while time.monotonic() < until:
            result = self.cmd('recover', ok=None)
            if result.returncode == 0:
                break
            time.sleep(.03)
        self.assertEqual(result.returncode, 0)
        self.assertEqual(self.state(), ['needs_review','pending'])
        self.cmd('recover')  # even existing artifacts and a valid result cannot prove an observed finish
        self.cmd('resolve','held-a', ok=False)
        self.cmd('resolve','held-a','--ack-checked')
        self.run_batch(ok=False)
        self.assertEqual(self.state(), ['closed_reviewed','exported'])
        self.assertEqual([r['key'] for r in self.logs('start')], ['held-a','b'])

    def test_parent_watchdog_quarantines_overdue_executor_without_replay(self):
        # Drop only cleanup grace in this temporary copy; exercise the actual 10-second min wall timeout.
        cli = Path(self.base[2])
        original = cli.read_text()
        self.assertEqual(original.count('CLEANUP_GRACE = 30'), 1)
        cli.write_text(original.replace('CLEANUP_GRACE = 30', 'CLEANUP_GRACE = 0'))
        self.cmd('plan','--fixture','--request-budget','4','--item','held-overdue','2','10','slow game',
                 '--item','later','2','10','fast game')
        rows = json.loads(self.run_batch(ok=False).stdout)['items']
        self.assertEqual((rows[0]['state'], rows[0]['reason'], rows[0]['used']), ('needs_review','executor-watchdog',None))
        self.assertEqual(rows[1]['state'], 'exported')
        self.run_batch(ok=False)
        self.assertEqual([r['key'] for r in self.logs('start')], ['held-overdue', 'later'])

    def test_fence_precedes_spawn_even_if_interrupted_in_gap(self):
        self.init(('a', 2), ('b', 2))
        # Only the temp copy: Popen hook exits at the pre-exec boundary; actual CLI has no hook/env override.
        cli = Path(self.base[2])
        backup = cli.read_text()
        needle = 'proc = subprocess.Popen(cmd,'
        self.assertEqual(backup.count(needle), 1)
        cli.write_text(backup.replace(needle, 'os._exit(89)\n        ' + needle))
        self.assertEqual(self.run_batch(ok=False).returncode, 89)
        cli.write_text(backup)
        self.assertFalse(self.logs())
        self.assertEqual(self.state(), ['running','pending'])
        self.run_batch(ok=False)  # require explicit offline recovery
        self.assertFalse(self.logs())
        self.cmd('recover')
        self.run_batch(ok=False)
        self.assertEqual(self.state(), ['needs_review','exported'])
        self.assertEqual([r['key'] for r in self.logs('start')], ['b'])


if __name__ == '__main__':
    unittest.main()

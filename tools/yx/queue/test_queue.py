"""Offline lifecycle tests. Only a copy of the queue and a file-only stand-in are run."""
import concurrent.futures
import contextlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import unittest

import local_queue as q


# This script occupies workflow.py's slot in a temporary layout, NOT the worktree.
# It checks the full launch contract, counts launches, and can fail or block.
STAND_IN = """
import os, sys, time
from pathlib import Path

def offline(event, args):
    if event.startswith('socket.'):
        raise AssertionError('no network')
sys.addaudithook(offline)
assert sys.flags.isolated and sys.dont_write_bytecode
args = sys.argv[1:]
out = Path(args[args.index('--out') + 1])
root = out.parent.parent
with (root / 'launches').open('a') as f:
    print(out.name, file=f, flush=True)
assert out.is_absolute() and out.parent.name == 'runs'
assert args == ['generate', '--allow-model-call', '--base', 'http://127.0.0.1:43120/api',
                '--provider', 'custom-test', '--model', 'gpt-6.2-astra', '--variant',
                (root / 'variant').read_text(), '--name', 'YX Queue ' + out.name, '--out', str(out)]
assert os.environ['YX_WORKBENCH_PASSWORD'] == 'synthetic-test-only'
assert set(os.environ) <= {'LANG', 'PATH', 'LC_CTYPE', 'YX_WORKBENCH_PASSWORD'}
print('synthetic-test-only must never be captured in queue output', file=sys.stderr)
out.mkdir()
mode = (root / 'mode').read_text()
if mode == 'hold':
    end = time.monotonic() + 10
    while not (root / 'release').exists() and time.monotonic() < end:
        time.sleep(.01)
(out / 'finished').touch()
sys.exit(17 if mode == 'error' else 0)
"""


class QueueTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        base = Path(temp.name)
        self.script = base / 'queue' / 'local_queue.py'
        self.script.parent.mkdir()
        shutil.copyfile(q.__file__, self.script)
        self.workflow = base / 'workflow' / 'workflow.py'
        self.workflow.parent.mkdir()
        self.workflow.write_text(STAND_IN)
        self.root = base / 'state'
        self.prefix = [sys.executable, '-I', '-B', str(self.script), '--state-dir', str(self.root)]
        self.env = {'PATH': os.defpath, 'LANG': 'C.UTF-8'}  # never inherit operator credentials
        self.worker_env = {**self.env, 'YX_WORKBENCH_PASSWORD': 'synthetic-test-only', 'SENTINEL': 'do-not-forward'}
        self.call('init', '--provider', 'custom-test')
        (self.root / 'mode').write_text('ok')
        (self.root / 'variant').write_text('v1')

    def call(self, *args, rc=0, auth=False):
        result = subprocess.run(self.prefix + list(args), capture_output=True, text=True,
                                env=self.worker_env if auth else self.env, timeout=8)
        self.assertNotIn('synthetic-test-only', result.stdout + result.stderr)
        self.assertEqual(result.returncode, rc, (args, result.stdout, result.stderr))
        return json.loads(result.stdout) if result.stdout else result.stderr.strip()

    def enqueue(self, key='a', variant='v1'):
        return self.call('enqueue', key, '--variant', variant)

    def start(self, key):
        proc = subprocess.Popen(self.prefix + ['worker', key, '--allow-model-call'], env=self.worker_env,
                                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        def cleanup():
            (self.root / 'release').touch()
            proc.kill()
            proc.wait(timeout=5)

        self.addCleanup(cleanup)
        return proc

    def launches(self):
        path = self.root / 'launches'
        return path.read_text().splitlines() if path.exists() else []

    def until(self, predicate):
        end = time.monotonic() + 5
        while not predicate():
            self.assertLess(time.monotonic(), end, 'timed out waiting for local state')
            time.sleep(.01)

    def test_request_idempotency_and_one_named_job(self):
        self.assertEqual(self.enqueue(variant='baseline'), self.enqueue(variant='baseline'))
        self.assertIn('key-conflict', self.call('enqueue', 'a', rc=1))
        self.enqueue('b')
        (self.root / 'variant').write_text('baseline')
        done = self.call('worker', 'a', '--allow-model-call', auth=True)
        self.assertEqual((done['state'], done['attempts']), ('exported', 1))
        self.assertEqual(self.enqueue(variant='baseline'), done)
        self.assertEqual(self.call('cancel', 'a'), done)
        self.call('worker', 'a', '--allow-model-call', rc=1, auth=True)
        self.assertEqual(self.launches(), ['a'])
        rows = self.call('status')['jobs']
        self.assertEqual({r['job']: r['state'] for r in rows}, {'a': 'exported', 'b': 'queued'})
        self.assertNotIn(b'synthetic-test-only', (self.root / 'queue.sqlite3').read_bytes())
        self.assertEqual((self.root / 'queue.sqlite3').stat().st_mode & 0o077, 0)
        self.call('init', '--provider', 'other', rc=1)
        self.assertEqual(self.call('status', 'a')['provider'], 'custom-test')

    def test_no_unapproved_launch_or_request_passthrough(self):
        self.enqueue()
        for args in [('worker', 'a'), ('worker', 'a', '--allow'), ('worker', '--allow-model-call'),
                     ('enqueue', 'b', '--base', 'http://example.invalid'), ('enqueue', 'b', '--command', 'echo'),
                     ('enqueue', 'b', '--token-env', 'SENTINEL'), ('enqueue', 'b', '--out', '/tmp'),
                     ('enqueue', 'b', '--variant', 'repair'), ('enqueue', 'b', '--prompt-file', '/tmp/x')]:
            self.call(*args, rc=2, auth=True)
        for key in ('../escape', 'a;ls', 'a\nb', 'a' * 65):
            self.call('enqueue', key, rc=1)
        self.call('worker', 'a', '--allow-model-call', '--timeout', '0', rc=1, auth=True)
        self.assertEqual(self.call('status', 'a')['jobs'][0]['attempts'], 0)
        self.assertEqual(self.call('cancel', 'a')['state'], 'cancelled')
        self.call('worker', 'a', '--allow-model-call', rc=1, auth=True)
        self.assertEqual(self.launches(), [])

    def test_bounded_prelaunch_retries_only(self):
        for key in ('a', 'b'):
            self.enqueue(key)
            first = self.call('worker', key, '--allow-model-call', rc=1)
            self.assertEqual((first['state'], first['reason']), ('queued', 'missing-worker-password'))
        second = self.call('worker', 'a', '--allow-model-call', rc=1)
        self.assertEqual((second['state'], second['attempts']), ('failed_local', 2))
        self.call('worker', 'a', '--allow-model-call', rc=1, auth=True)
        self.assertEqual(self.call('worker', 'b', '--allow-model-call', auth=True)['attempts'], 2)
        self.assertEqual(self.launches(), ['b'])

    def test_failure_blocks_other_jobs_until_offline_review(self):
        self.enqueue()
        self.enqueue('b')
        (self.root / 'mode').write_text('error')
        result = self.call('worker', 'a', '--allow-model-call', rc=1, auth=True)
        self.assertEqual((result['state'], result['reason']), ('needs_review', 'workflow-nonzero'))
        self.assertEqual(self.call('cancel', 'a'), result)
        self.assertEqual(self.call('recover'), {'recovered': None})
        self.call('worker', 'b', '--allow-model-call', rc=1, auth=True)
        self.call('resolve', 'a', rc=2)
        resolved = self.call('resolve', 'a', '--ack-checked')
        self.assertEqual((resolved['state'], resolved['reason']), ('closed_reviewed', 'workflow-nonzero'))
        self.call('worker', 'a', '--allow-model-call', rc=1, auth=True)
        (self.root / 'mode').write_text('ok')
        self.call('worker', 'b', '--allow-model-call', auth=True)
        self.assertEqual(self.launches(), ['a', 'b'])

    def test_timeout_and_requested_stop_are_not_remote_cancellation(self):
        self.enqueue()
        self.enqueue('b')
        (self.root / 'mode').write_text('hold')
        result = self.call('worker', 'a', '--allow-model-call', '--timeout', '1', rc=1, auth=True)
        self.assertEqual((result['state'], result['reason']), ('needs_review', 'worker-timeout'))
        self.call('resolve', 'a', '--ack-checked')
        worker = self.start('b')
        self.until(lambda: self.launches() == ['a', 'b'])
        response = self.call('cancel', 'b')
        self.assertEqual((response['state'], response['cancel_requested']), ('running', 1))
        self.assertEqual(worker.wait(timeout=5), 1)
        final = self.call('status', 'b')['jobs'][0]
        self.assertEqual((final['state'], final['reason']), ('needs_review', 'local-stop-requested'))
        for key in ('a', 'b'):
            self.assertFalse((self.root / 'runs' / key / 'finished').exists())

    def test_atomic_competing_claims_and_cancel_before_fence(self):
        self.enqueue()
        self.enqueue('b')
        barrier = threading.Barrier(4, timeout=5)

        def contender(key):
            with contextlib.closing(q.connect(self.root)) as db:
                barrier.wait()
                try:
                    return q.claim(db, key)['job']
                except q.Refused:
                    return None

        with concurrent.futures.ThreadPoolExecutor(4) as pool:
            won = [r for r in pool.map(contender, ['a', 'b', 'b', 'a']) if r]
        self.assertEqual(len(won), 1)
        key, = won
        self.assertEqual(self.call('cancel', key)['state'], 'cancelled')
        with contextlib.closing(q.connect(self.root)) as db:
            self.assertEqual(q.fence(db, self.root, key, 'synthetic')['state'], 'cancelled')
        self.assertEqual(self.launches(), [])

    def crash(self, after_fence):
        # Separate process exits at the specified durable state; no child launched.
        snippet = """
import os, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import local_queue as q
root = Path(sys.argv[2]); db = q.connect(root)
with q.worker_lock(root):
    q.claim(db, 'a')
    if sys.argv[3] == 'fenced':
        q.fence(db, root, 'a', 'synthetic')
    os._exit(71)
"""
        r = subprocess.run([sys.executable, '-I', '-B', '-c', snippet, str(self.script.parent), str(self.root),
                            'fenced' if after_fence else 'claimed'], env=self.env, timeout=5)
        self.assertEqual(r.returncode, 71)

    def test_restart_on_both_sides_of_fence(self):
        self.enqueue()
        self.crash(after_fence=False)
        self.assertEqual(self.call('recover')['state'], 'queued')
        self.crash(after_fence=True)
        self.call('worker', 'a', '--allow-model-call', auth=True, rc=1)
        self.assertEqual(self.call('recover')['state'], 'needs_review')
        self.call('worker', 'a', '--allow-model-call', auth=True, rc=1)
        self.assertEqual(self.launches(), [])  # conservative even with zero real launches

    def test_worker_killed_while_child_alive(self):
        self.enqueue()
        self.enqueue('b')
        (self.root / 'mode').write_text('hold')
        parent = self.start('a')
        self.until(lambda: self.launches() == ['a'])
        for key in ('a', 'b'):
            self.assertIn('still-active', self.call('worker', key, '--allow-model-call', auth=True, rc=1))
        parent.kill()
        parent.wait(timeout=5)
        self.assertIn('still-active', self.call('recover', rc=1))
        self.assertIn('still-active', self.call('worker', 'b', '--allow-model-call', auth=True, rc=1))
        (self.root / 'release').touch()
        self.until(lambda: (self.root / 'runs' / 'a' / 'finished').exists())

        def recovered():
            r = subprocess.run(self.prefix + ['recover'], env=self.env, capture_output=True, timeout=5)
            if r.returncode:
                self.assertIn(b'still-active', r.stderr)
                return False
            self.assertEqual(json.loads(r.stdout)['state'], 'needs_review')
            return True

        self.until(recovered)
        self.call('worker', 'a', '--allow-model-call', auth=True, rc=1)
        self.assertEqual(self.launches(), ['a'])  # child finished, parent's receipt was lost

    def test_unknown_schema_and_existing_evidence_are_not_overwritten(self):
        self.enqueue()
        out = self.root / 'runs' / 'a'
        out.mkdir()
        result = self.call('worker', 'a', '--allow-model-call', auth=True, rc=1)
        self.assertEqual((result['state'], result['reason']), ('needs_review', 'output-already-exists'))
        with contextlib.closing(sqlite3.connect(self.root / 'queue.sqlite3')) as db:
            db.execute('PRAGMA user_version=99')
        self.assertIn('unknown-schema', self.call('recover', rc=1))
        self.assertEqual(self.launches(), [])


if __name__ == '__main__':
    unittest.main()

"""Opt-in real local engine probes. Never load provider settings or contact a model."""
import json
import multiprocessing
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import job


@unittest.skipUnless(os.environ.get('YX_JOB_DOCKER_TEST') == '1', 'set YX_JOB_DOCKER_TEST=1 for local Docker probes')
class DockerIsolation(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir='/tmp', prefix='yx-probe-')
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.config = self.root / 'client'
        self.config.mkdir(mode=0o700)
        self.image = job.image_id(self.config, time.monotonic()+10, lambda: False)
        self.brief = self.root / 'single-brief.txt'
        self.brief.write_bytes(b'fixture only')
        self.private = self.root / 'forbidden-sibling.txt'
        self.private.write_bytes(b'do not mount the parent')
        self.entry = self.root / 'probe.py'
        self.sock = self.root / 'model.sock'
        self.server = socket.socket(socket.AF_UNIX)
        self.addCleanup(self.server.close)
        self.server.bind(str(self.sock))
        self.sock.chmod(0o600)
        self.server.listen(1)
        self.server.settimeout(3)
        self.name = 'yx-job-' + os.urandom(16).hex()
        self.state = job.Cleanup()

    def run_container(self, seconds):
        with mock.patch.object(job, 'ENTRY', self.entry), mock.patch.object(job.secrets, 'token_hex', return_value=self.name[7:]):
            return job.container(self.config, self.image, self.brief, self.sock, time.monotonic()+seconds, lambda: False, self.state)

    def exists(self):
        rc, found = job.docker_cli(self.config, ['container', 'ls', '-aq', '--filter', f'name=^/{self.name}$'], time.monotonic()+5, 1024)
        self.assertEqual(rc, 0)
        return bool(found.strip())

    def test_probe_inside_actual_container(self):
        self.entry.write_text('''import json, os, socket
from pathlib import Path
from errno import EROFS
p = Path
assert os.getuid() == os.getgid() == 1000
assert os.getcwd() == '/opt/yx'
assert not any(k in os.environ for k in ('YX_CANARY_PASSWORD','HTTP_PROXY','HTTPS_PROXY','ANTHROPIC_AUTH_TOKEN','ANTHROPIC_API_KEY'))
assert set(p('/sys/class/net').iterdir()) == {p('/sys/class/net/lo')}
assert not any(p(x).exists() for x in ['/var/run/docker.sock','/home/lan','.git','/yx-input/forbidden-sibling.txt', HOST_SECRET])
assert set(p('/yx-input').iterdir()) == {p('/yx-input/brief.txt')}
assert set(p('/yx-relay').iterdir()) == {p('/yx-relay/model.sock')}
assert set(p('/yx-tools').iterdir()) == {p('/yx-tools/entry.py'), p('/yx-tools/workflow')}
assert p('/yx-tools/workflow/workflow.py').is_file()
assert p('/yx-input/brief.txt').read_bytes() == b'fixture only'
for path in ['/yx-input/brief.txt', '/yx-tools/entry.py', '/yx-tools/workflow/workflow.py', '/home/node/private']:
    try:
        with open(path,'ab'): pass
        raise AssertionError('writable')
    except OSError as e:
        assert e.errno == EROFS
p('/tmp/test').write_text('container-only')
assert p('/proc/1/comm').read_text().strip() == 'timeout'
status = p('/proc/self/status').read_text().splitlines()
assert any(s.startswith('CapEff:') and int(s.split()[-1],16)==0 for s in status)
assert any(s.startswith('NoNewPrivs:') and s.endswith('1') for s in status)
for key, value in [('pids.max', '128'), ('memory.max',str(768<<20)), ('memory.swap.max','0'), ('cpu.max','100000 100000')]:
    assert p('/sys/fs/cgroup',key).read_text().strip() == value
s=socket.socket(socket.AF_UNIX);s.connect('/yx-relay/model.sock');s.sendall(b'probe');s.close()
print('isolation-ok')
'''.replace('HOST_SECRET', repr(str(self.private))))
        with mock.patch.dict(os.environ, YX_CANARY_PASSWORD='synthetic', HTTP_PROXY='http://unused.invalid'):
            self.assertEqual(self.run_container(15), b'isolation-ok\n')
        with self.server.accept()[0] as conn:
            self.assertEqual(conn.recv(64), b'probe')
        self.assertTrue(self.state.confirmed)
        self.assertFalse(self.exists())

    def test_host_timeout_removes_job(self):
        self.entry.write_text("import time; time.sleep(90)\n")
        start = time.monotonic()
        with self.assertRaisesRegex(job.Failure, 'deadline|container-failed'):
            self.run_container(2)
        self.assertLess(time.monotonic() - start, 12)
        self.assertTrue(self.state.confirmed)
        self.assertFalse(self.exists())

    def test_stdout_limit_reaps_container(self):
        self.entry.write_text("import os\nwhile True: os.write(1, b'x'*65536)\n")
        with mock.patch.object(job, 'STDOUT_LIMIT', 16384), self.assertRaisesRegex(job.Failure, 'output-limit'):
            self.run_container(15)
        self.assertTrue(self.state.confirmed)
        self.assertFalse(self.exists())

    def test_host_sigterm_produces_failed_clean_receipt(self):
        # The public CLI has no command injection knobs. Test-only launcher:
        # replace the trusted fixed entry with an inert sleeper before main().
        self.entry.write_text("import time;time.sleep(90)\n")
        launcher = self.root / 'launch.py'
        launcher.write_text(f'import sys\nfrom pathlib import Path\nsys.path.insert(0,{str(job.HERE)!r})\nimport job\n'
                            f'job.ENTRY=Path({str(self.entry)!r})\njob.secrets.token_hex=lambda n:{self.name[7:]!r}\n'
                            'sys.exit(job.main())\n')
        out = self.root / 'out'
        proc = subprocess.Popen([sys.executable, '-IB', str(launcher), '--brief-file', str(self.brief), '--out', str(out),
                                 '--timeout', '30', '--max-requests', '1', '--fixture'], env={'PATH': '/usr/bin:/bin'},
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            end = time.monotonic() + 10
            sock = None
            while time.monotonic() < end and proc.poll() is None:
                rc, data = job.docker_cli(self.config, ['inspect', '--format', '{{.State.Running}} {{json .Mounts}}', self.name], end, 16384)
                if rc == 0 and data.startswith(b'true '):
                    mounts = json.loads(data.split(b' ', 1)[1])
                    sock = Path(next(m['Source'] for m in mounts if m['Destination'] == '/yx-relay/model.sock'))
                    break
                time.sleep(.05)
            self.assertIsNotNone(sock)
            self.assertTrue(sock.is_socket())
            proc.terminate()
            self.assertEqual(proc.wait(timeout=12), 1)
            signed = json.loads((out / 'result.json').read_text())
            self.assertEqual((signed['status'], signed['error'], signed['cleanupConfirmed'], signed['requestsUsed']),
                             ('failed', 'interrupted', True, 0))
            self.assertFalse(self.exists())
            self.assertFalse(sock.parent.exists())
            self.assertEqual({p.name for p in out.iterdir()}, {'result.json'})
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait(timeout=2)
            if self.exists():
                job.docker_cli(self.config, ['rm', '-f', self.name], time.monotonic()+6, 1024)

    def test_lost_host_pid1_timer_still_reaps(self):
        self.entry.write_text("import socket,time\ns=socket.socket(socket.AF_UNIX);s.connect('/yx-relay/model.sock');s.close();time.sleep(90)\n")
        child = multiprocessing.get_context('fork').Process(target=self.run_container, args=(4,))
        child.start()
        try:
            self.server.accept()[0].close()
            self.assertTrue(self.exists())
            rc, data = job.docker_cli(self.config, ['inspect', '--format', '{{json .HostConfig}}', self.name], time.monotonic()+3, 32768)
            self.assertEqual(rc, 0)
            host = json.loads(data)
            self.assertTrue(host['AutoRemove'] and host['ReadonlyRootfs'])
            self.assertEqual((host['NetworkMode'], host['RestartPolicy']['Name'], host['LogConfig']['Type']), ('none', 'no', 'none'))
            self.assertEqual({m['Source'] for m in host['Mounts']}, set(map(str, (self.entry, self.brief, self.sock, job.WORKFLOW))))
            self.assertTrue(all(m['ReadOnly'] for m in host['Mounts']))
            child.kill()  # No Python finally, no external janitor; observe engine-side teardown.
            child.join(2)
            self.assertEqual(child.exitcode, -signal.SIGKILL)
            end = time.monotonic() + 8
            while self.exists() and time.monotonic() < end:
                time.sleep(.2)
            self.assertFalse(self.exists())
        finally:
            if child.is_alive():
                child.kill()
                child.join(2)
            if self.exists():
                job.docker_cli(self.config, ['rm', '-f', self.name], time.monotonic()+6, 1024)


if __name__ == '__main__':
    unittest.main()

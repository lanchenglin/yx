"""Host receipt and lifecycle tests; no Docker or provider traffic."""
import base64
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import socket
import stat
import struct
import subprocess
import sys
import tempfile
import time
import types
import unittest
from unittest import mock
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import job


def archive(entries, compression=zipfile.ZIP_DEFLATED):
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', compression=compression) as z:
        for name, contents in entries:
            z.writestr(name, contents)
    return out.getvalue()


WEB = [('index.html', '<html>demo</html>')]
PROJECT = [('.ohmygame/settings.json', '{"version":1,"kind":"web-game"}'), *WEB]


def blob(web=None, project=None):
    return json.dumps({'schema': 1, 'web': base64.b64encode(archive(WEB) if web is None else web).decode(),
                       'project': base64.b64encode(archive(PROJECT) if project is None else project).decode()}).encode()


class Archives(unittest.TestCase):
    def test_two_archives(self):
        raw = archive(WEB + [('assets/a.js', '// inert'), ('assets/', b'')])
        self.assertEqual(job.exports(blob(web=raw))['web'], raw)

    def test_wrong_or_ambiguous_envelopes(self):
        data = blob()
        for obj in [b'', data + b'\nlogs', data + data, data.replace(b'"schema": 1', b'"schema": true'),
                    data.replace(b'"web":', b'"model": "secret", "web":'), data.replace(b'"web":', b'"web": "", "web":'),
                    data.replace(b'"web": "', b'"web": "!'), b'{}', b'[' * 50000,
                    b'{"schema":1,"web":"Zh==","project":""}']:
            with self.subTest(), self.assertRaises((job.Failure, ValueError)):
                job.exports(obj)

    def test_paths_types_and_collisions(self):
        for name in ['/a.js', '../a.js', 'a/../a.js', 'x//a.js', 'a\\b.js', 'C:a.js', 'bad\n.html', '.env',
                     '.git/config.js', 'a./b.js', 'con.png', 'a.sh', 'README', 'AUX.txt', 'a‮.js', 'INDEX.HTML',
                     'index.html/a.js', 'innocent.exe']:
            with self.subTest(name=name), self.assertRaises(job.Failure):
                job.validate_zip(archive(WEB + [(name, 'bad')]), False)
        for mode in (stat.S_IFLNK | 0o777, stat.S_IFIFO | 0o644, stat.S_IFCHR | 0o644,
                     stat.S_IFREG | 0o755, stat.S_IFREG | 0o4644, stat.S_IFDIR | 0o644):
            f = zipfile.ZipInfo('safe.js')
            f.external_attr = mode << 16
            with self.subTest(mode=mode), self.assertRaises(job.Failure):
                job.validate_zip(archive(WEB + [(f, 'bad')]), False)
        for names in [('ASSETS/app.js', 'assets/img.png'), ('dir/app.js', 'dir'), ('foo.js/', 'foo.js')]:
            with self.subTest(names=names), self.assertRaises(job.Failure):
                job.validate_zip(archive(WEB + [(n, b'') for n in names]), False)

    def test_enforce_real_inflated_size_crc_and_central_local_agreement(self):
        raw = archive([('index.html', '<html>\n' + ('A' * 20000))])
        cd = raw.index(b'PK\x01\x02')
        # A reader that truncates based on the ZIP directory could accept this
        # forged smaller size and matching CRC of only the first five bytes.
        import zlib
        forged = bytearray(raw)
        for pos in (14, cd + 16):
            struct.pack_into('<I', forged, pos, zlib.crc32(b'<html'))
        for pos in (22, cd + 24):
            struct.pack_into('<I', forged, pos, 5)
        for x in (forged, raw.replace(b'index.html', b'other.html', 1), raw + b'junk', b'junk' + raw, raw[:-4],
                  raw[:cd + 16] + b'\0\0\0\0' + raw[cd + 20:]):
            with self.subTest(), self.assertRaises(job.Failure):
                job.validate_zip(x, False)
        with mock.patch.object(job, 'EXPANDED_LIMIT', 10), self.assertRaises(job.Failure):
            job.validate_zip(raw, False)
        with self.assertRaises(job.Failure):
            job.validate_zip(archive([(f'{i}.js', '') for i in range(1025)]), False)

    def test_required_entries(self):
        for files, project in (([('other.html', 'x')], False), ([('index.html', b'')], False),
                               ([('index.html', b'no markup')], False), (WEB, True), (PROJECT[:1], True),
                               ([(PROJECT[0][0], '{"kind":"plugin"}'), *WEB], True),
                               ([(PROJECT[0][0], 'not JSON'), *WEB], True)):
            with self.subTest(files=files), self.assertRaises(job.Failure):
                job.validate_zip(archive(files), project)


class HostJob(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.brief = self.root / 'input.txt'
        self.brief.write_bytes(b'Build a simple offline game.\n')
        self.out = self.root / 'out'
        self.args = types.SimpleNamespace(fixture=True, timeout=20, max_requests=2, brief_file=self.brief)

    def test_brief_and_output_boundaries(self):
        other = self.root / 'other'
        other.symlink_to(self.brief)
        with self.assertRaises(OSError):
            job.read_brief(other)
        for data in (b'', b'sk-demo-fixture-credential-error', b'Authorization: Bearer canary',
                     b'  \n', b'x\x00y', b'API_KEY=canary', b'x' * (job.BRIEF_LIMIT+1)):
            self.brief.write_bytes(data)
            with self.subTest(), self.assertRaises(job.Failure):
                job.read_brief(self.brief)
        self.brief.write_text('A brief with an opaque F1XTURE-CANARY! value.')
        with mock.patch.dict(os.environ, ANTHROPIC_AUTH_TOKEN='F1XTURE-CANARY!'), self.assertRaises(job.Failure):
            job.read_brief(self.brief)
        os.mkfifo(self.root / 'pipe')
        with self.assertRaises(job.Failure):
            job.read_brief(self.root / 'pipe')
        linked = self.root / 'redirect'
        linked.symlink_to(self.root, target_is_directory=True)
        with self.assertRaises(job.Failure):
            job.private_output(linked / 'out')
        self.out.mkdir()
        with self.assertRaises(FileExistsError):
            job.private_output(self.out)

    def execute(self, count=2, data=None, bad_shutdown=False):
        class Relay:
            requests_used = count
            def __init__(self, path, **kw):
                self.path = path
            def __enter__(self):
                self.socket = socket.socket(socket.AF_UNIX)
                self.socket.bind(str(self.path))
                return self
            def __exit__(self, *exc):
                self.socket.close()
                self.path.unlink()
                if bad_shutdown:
                    raise RuntimeError('shutdown-token-must-not-leak')

        def run(config, image, brief, sock, deadline, cancelled, state):
            self.assertEqual(brief.read_bytes(), self.brief.read_bytes())
            self.assertEqual(stat.S_IMODE(sock.stat().st_mode), 0o600)
            self.assertEqual(stat.S_IMODE(config.parent.stat().st_mode), 0o700)
            if isinstance(data, Exception):
                raise data
            return data if data is not None else blob()
        with contextlib.ExitStack() as ctx:
            for name in ('getuid', 'geteuid', 'getgid', 'getegid'):
                ctx.enter_context(mock.patch.object(job.os, name, return_value=1000))
            ctx.enter_context(mock.patch.dict(sys.modules, relay=types.SimpleNamespace(JobRelay=Relay)))
            ctx.enter_context(mock.patch.object(job, 'container', side_effect=run))
            ctx.enter_context(mock.patch.object(job, 'image_id', return_value='sha256:'+'1'*64))
            self.out.mkdir(mode=0o700)
            rc = job.execute(self.args, self.out, lambda: False)
        return rc, json.loads((self.out / 'result.json').read_text())

    def test_trusted_receipt(self):
        rc, r = self.execute()
        self.assertTrue(rc)
        self.assertIs(r['cleanupConfirmed'], True)
        self.assertEqual((r['mode'], r['status'], r['model'], r['requestsUsed'], r['maxRequests']),
                         ('fixture', 'exported', job.MODEL, 2, 2))
        for key in ('web', 'project'):
            f = self.out / (key + '.zip')
            self.assertEqual(r['artifacts'][key], {'sha256': hashlib.sha256(f.read_bytes()).hexdigest(), 'bytes': f.stat().st_size})
            self.assertEqual(stat.S_IMODE(f.stat().st_mode), 0o600)
        self.assertEqual(r['briefSha256'], hashlib.sha256(self.brief.read_bytes()).hexdigest())

    def test_fail_closed_and_redacted(self):
        for i, opts in enumerate([{'count': 0}, {'data': blob(project=b'not a zip')}, {'data': OSError('secret debug prompt')},
                                  {'bad_shutdown': True}]):
            self.out = self.root / str(i)
            rc, r = self.execute(**opts)
            self.assertFalse(rc)
            self.assertEqual(r['status'], 'failed')
            self.assertIn(r['failureStage'], ('relay-close', 'container', 'archive'))
            self.assertIs(r['cleanupConfirmed'], not bool(opts.get('bad_shutdown')))
            self.assertEqual(r['requestsUsed'], opts.get('count', 2))
            self.assertNotIn('secret', str(r))
            self.assertEqual([p.name for p in self.out.iterdir()], ['result.json'])

    def test_no_default_paid_mode_or_overwrite(self):
        cmd = [sys.executable, '-IB', str(job.HERE / 'job.py'), '--brief-file', str(self.brief), '--out', str(self.out),
               '--timeout', '10', '--max-requests', '1']
        for flags in ([], ['--allow'], ['--allow-model-call', '--fixture']):
            proc = subprocess.run(cmd + flags, capture_output=True)
            self.assertEqual(proc.returncode, 2)
        self.assertFalse(self.out.exists())
        self.out.mkdir()
        (self.out / 'marker').write_text('keep')
        self.assertEqual(subprocess.run(cmd + ['--fixture'], capture_output=True).returncode, 1)
        self.assertEqual((self.out / 'marker').read_text(), 'keep')

    def test_unbounded_stdout_cutoff(self):
        with mock.patch.object(job, 'DOCKER', sys.executable), mock.patch.object(job, 'subprocess') as procs:
            popen = subprocess.Popen
            procs.PIPE, procs.DEVNULL = subprocess.PIPE, subprocess.DEVNULL
            procs.Popen.side_effect = lambda unused, **kw: popen([sys.executable, '-I', '-c',
                'import os\nwhile True: os.write(1, b"x" * 65536)'], **kw)
            with self.assertRaisesRegex(job.Failure, 'output-limit'):
                job.docker_cli(self.root, [], time.monotonic()+5, 1024)


if __name__ == '__main__':
    unittest.main()

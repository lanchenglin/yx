#!/usr/bin/env python3
"""Trusted Linux host. Treat all bytes from the one-shot Docker job as hostile data."""
import argparse
import base64
import contextlib
import hashlib
import io
import json
import math
import os
from pathlib import Path
import re
import secrets
import selectors
import signal
import stat
import struct
import subprocess
import sys
import tempfile
import time
import unicodedata
import zipfile
import zlib

HERE = Path(__file__).resolve().parent
WORKFLOW = HERE.parent / 'workflow'
ENTRY = HERE / 'entry.py'
MODEL = 'gpt-6.2-astra'
DOCKER = '/usr/bin/docker'
ENGINE = 'unix:///var/run/docker.sock'
ZIP_LIMIT = 4 << 20
STDOUT_LIMIT = 12 << 20
BRIEF_LIMIT = 65536
MEMBER_LIMIT = 16 << 20
EXPANDED_LIMIT = 32 << 20
CLEANUP_SECONDS = 8
CREDENTIAL = re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-[\w-]{10,}|gh[pousr]_[\w]{12,}|AKIA[0-9A-Z]{16})\b|'
                        r'\bBearer[ \t]+\S+|(?:api[_ -]?key|auth[_ -]?token|password|secret|authorization)["\']?\s*[:=]\s*\S|'
                        r'https?://[^/\s]+:[^/\s]+@', re.I)


class Failure(Exception):
    """A fixed local category, never a message from Docker, the game or the relay."""


class Cleanup:
    confirmed = True  # False from launch until the local engine confirms absence.


def check(condition, code):
    if not condition:
        raise Failure(code)


def tick(deadline, cancelled):
    check(not cancelled(), 'interrupted')
    check(time.monotonic() < deadline, 'deadline')


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read_brief(path):
    # No FIFO blocking, device reads, or following a symlink for the input file.
    fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW)
    with os.fdopen(fd, 'rb') as f:
        info = os.fstat(fd)
        check(stat.S_ISREG(info.st_mode) and 0 < info.st_size <= BRIEF_LIMIT, 'invalid-brief')
        data = f.read(BRIEF_LIMIT + 1)
    text = data.decode('utf-8')
    check(len(data) == info.st_size and text.strip() and not re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', text)
          and not CREDENTIAL.search(text), 'invalid-brief')
    # A real credential may be an opaque string with no recognizable prefix.
    for key in ('ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'YX_WORKBENCH_PASSWORD'):
        value = os.environ.get(key)
        check(not value or value not in text, 'invalid-brief')
    return data


def private_output(path):
    # Docker group/host owner is trusted. Refuse redirectable ancestors, even if
    # the leaf does not exist yet. /tmp is an acceptable root-owned sticky parent.
    p = path.absolute()
    check(p.name not in ('', '.', '..') and p.parent == p.parent.resolve(strict=True), 'unsafe-output')
    for part in [p.parent, *p.parent.parents]:
        info = part.lstat()
        check(stat.S_ISDIR(info.st_mode) and info.st_uid in (0, os.getuid())
              and (not info.st_mode & 0o022 or info.st_uid == 0 and info.st_mode & stat.S_ISVTX), 'unsafe-output')
    check(WORKFLOW not in p.parents and p != WORKFLOW, 'unsafe-output')
    p.mkdir(mode=0o700)  # Exclusive reservation; do not accept even an empty existing directory.
    return p


def write_new(path, data):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
    except BaseException:
        path.unlink(missing_ok=True)
        raise


def docker_cli(config, args, deadline, limit, cancelled=lambda: False):
    # Empty private config, fixed local socket, no PATH lookup, no inherited
    # HTTP_PROXY/DOCKER_CONTEXT, client proxies, credential helpers or build keys.
    tick(deadline, cancelled)
    command = [DOCKER, '--host', ENGINE, '--config', str(config), *args]
    proc = subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            env={'PATH': '/usr/bin:/bin', 'HOME': str(config)}, cwd='/', start_new_session=True)
    data = bytearray()
    try:
        with selectors.DefaultSelector() as sel:
            sel.register(proc.stdout, selectors.EVENT_READ)
            while True:
                tick(deadline, cancelled)
                if sel.select(min(0.2, max(0, deadline - time.monotonic()))):
                    block = os.read(proc.stdout.fileno(), 65536)
                    if not block:
                        break
                    check(len(data) + len(block) <= limit, 'output-limit')
                    data.extend(block)
        while proc.poll() is None:
            tick(deadline, cancelled)
            time.sleep(0.02)
        return proc.returncode, bytes(data)
    finally:
        if proc.poll() is None:
            proc.kill()
        proc.stdout.close()
        proc.wait()


def image_id(config, deadline, cancelled):
    rc, data = docker_cli(config, ['image', 'inspect', '--format', '{{json .}}', 'yx-daemon'], deadline, 1 << 20, cancelled)
    check(rc == 0, 'missing-local-image')
    image = json.loads(data)
    c = image['Config']
    check(re.fullmatch(r'sha256:[0-9a-f]{64}', image['Id']) and not c.get('Volumes') and
          all(k.split('=', 1)[0] in ('PATH', 'NODE_VERSION', 'YARN_VERSION') for k in c['Env']), 'unexpected-image')
    return image['Id']


def trusted_tools():
    check(stat.S_ISREG(ENTRY.lstat().st_mode) and WORKFLOW.resolve(strict=True) == WORKFLOW, 'unsafe-tools')
    # This is a directory bind, not a repository bind. Fail if a stray key,
    # pycache, symlink, new subdirectory or local game appeared in it.
    files = list(WORKFLOW.iterdir())
    for path in (HERE, HERE.parent, WORKFLOW, ENTRY, *files):
        info = path.lstat()
        check(info.st_uid in (0, os.getuid()) and not info.st_mode & 0o022, 'unsafe-tools')
    check({p.name for p in files} == {'workflow.py', 'protocol.py', 'test_workflow.py', 'echo-gates.txt'} and
          all(stat.S_ISREG(p.lstat().st_mode) for p in files), 'unsafe-tools')


def run_args(name, image, seconds, brief, sock):
    args = ['run', '--name', name, '--label', 'yx.sandbox=job', '--pull=never', '--rm', '--restart=no',
            '--network=none', '--ipc=none', '--cgroupns=private', '--read-only', '--user', '1000:1000',
            '--security-opt', 'no-new-privileges=true', '--cap-drop=ALL', '--pids-limit=128', '--cpus=1',
            '--memory=768m', '--memory-swap=768m', '--ulimit', 'nofile=1024:1024', '--ulimit', 'core=0:0',
            '--tmpfs', '/tmp:rw,nosuid,nodev,noexec,size=256m,mode=1777', '--log-driver=none',
            '--no-healthcheck', '--init=false', '--sig-proxy=false', '--workdir', '/opt/yx', '--entrypoint', '/usr/bin/timeout']
    for source, target in ((ENTRY, '/yx-tools/entry.py'), (WORKFLOW, '/yx-tools/workflow'),
                           (brief, '/yx-input/brief.txt'), (sock, '/yx-relay/model.sock')):
        check(not re.search('[,"\r\n]', str(source)), 'unsafe-bind-source')
        args += ['--mount', f'type=bind,source={source},target={target},readonly,bind-recursive=disabled']
    # PID1 stays outside the game process and kills its direct child at the wall
    # limit even when the host CLI is SIGKILLed. Exiting PID1 tears down the namespace.
    return args + [image, '--signal=KILL', str(seconds), 'python3', '-I', '-B', '/yx-tools/entry.py']


def container(config, image, brief, sock, deadline, cancelled, state):
    name = 'yx-job-' + secrets.token_hex(16)
    seconds = max(1, math.ceil(deadline - time.monotonic()))
    args = run_args(name, image, seconds, brief, sock)
    cidfile = config / 'container-id'
    args[1:1] = ['--cidfile', str(cidfile)]
    tick(deadline, cancelled)
    finished = False
    state.confirmed = False
    try:
        rc, data = docker_cli(config, args, deadline, STDOUT_LIMIT, cancelled)
        finished = True
        check(rc == 0, 'container-failed')
        return data
    finally:
        # rm may report 'not found' when --rm has won. Check against the local
        # daemon rather than assuming a dead docker CLI means a dead container.
        end = time.monotonic() + CLEANUP_SECONDS
        removed, _ = docker_cli(config, ['container', 'rm', '-f', name], end - 2, 1024)
        while True:
            rc, found = docker_cli(config, ['container', 'ls', '-aq', '--filter', f'name=^/{name}$'], end, 1024)
            if rc != 0 or not found.strip():
                break
            time.sleep(0.1)
        # A complete cidfile also proves create already ran (rather than racing
        # an interrupted Docker request that might complete after 'ls').
        created = cidfile.is_file() and re.fullmatch(rb'[0-9a-f]{64}', cidfile.read_bytes().strip())
        state.confirmed = bool(rc == 0 and not found.strip() and (finished or removed == 0 or created))
        check(state.confirmed, 'cleanup-unconfirmed')


# A deliberately small static-game export profile. Both ZIPs remain private,
# opaque archives; no loading, extracting, chmod, game execution or serving.
WEB_EXT = set('html htm css js mjs json txt xml svg png jpg jpeg gif webp avif ico bmp woff woff2 ttf otf mp3 wav ogg m4a mp4 webm wasm map atlas'.split())
SOURCE_EXT = WEB_EXT | set('ts tsx jsx cjs mts cts scss sass less md yaml yml glsl vert frag toml lock'.split())


def member_name(i, project):
    text = i.orig_filename
    name = text[:-1] if i.is_dir() else text
    parts = name.split('/')
    check(len(name.encode()) <= 1024 and len(parts) <= 32 and unicodedata.normalize('NFC', name) == name
          and not re.search(r'[\\:"<>|?*]', name) and not any(unicodedata.category(c).startswith('C') for c in name)
          and all(p not in ('', '.', '..') and len(p.encode()) <= 255 and not p.endswith(('.', ' '))
                  and not re.fullmatch(r'(?i)(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?', p) for p in parts), 'unsafe-archive')
    for n, p in enumerate(parts):
        if p.startswith('.'):
            check(project and (n == 0 and p == '.ohmygame' or n == len(parts)-1 and p in ('.gitignore', '.gitattributes')), 'unsafe-archive')
    mode = i.external_attr >> 16
    check(stat.S_IFMT(mode) in (0, stat.S_IFDIR if i.is_dir() else stat.S_IFREG)
          and not mode & 0o7000 and not i.external_attr & (0x400 | 0x08)
          and (i.is_dir() or not (i.external_attr & 0x10 or mode & 0o111)), 'unsafe-archive')
    if not i.is_dir():
        ext = parts[-1].lower().rsplit('.', 1)[-1]
        check(('.' in parts[-1] and ext in (SOURCE_EXT if project else WEB_EXT)) or project and parts[-1] in ('.gitignore', '.gitattributes', 'LICENSE'), 'unsafe-archive')
    return name


def validate_zip(raw, project):
    # Only accept the contiguous, single-disk ZIP32 subset emitted by the
    # trusted workflow's yazl. No ZIP64, comments, path-override extra fields,
    # hidden local records or self-extracting prefix/trailer. Cap the central
    # directory BEFORE ZipFile allocates its list, not just after infolist().
    code = 'invalid-archive'
    check(22 <= len(raw) <= ZIP_LIMIT, code)
    end = struct.unpack_from('<4s4H2IH', raw, len(raw) - 22)
    sig, disk, cd_disk, n, total, size, offset, comment = end
    check(sig == b'PK\x05\x06' and disk == cd_disk == comment == 0 and 0 < n == total <= 1024 and
          0 < size <= 256 << 10 and offset + size == len(raw)-22, code)
    entry = '.ohmygame/settings.json' if project else 'index.html'
    found = False
    files = set()
    dirs = {}
    explicit = set()
    pos = expanded = 0
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            infos = z.infolist()
            check(z.start_dir == offset and len(infos) == n, code)
            for i in sorted(infos, key=lambda x: x.header_offset):
                check(i.header_offset == pos and not i.extra and not i.comment and i.volume == 0 and
                      i.flag_bits & ~0x808 == 0 and i.compress_type in (0, 8), code)
                name = member_name(i, project)
                key = name.casefold()
                check(key not in explicit and key not in files and (i.is_dir() or key not in dirs), 'unsafe-archive')
                explicit.add(key)
                parts = name.split('/')
                for depth in range(1, len(parts) + int(i.is_dir())):
                    directory = '/'.join(parts[:depth])
                    k = directory.casefold()
                    check(k not in files and dirs.setdefault(k, directory) == directory, 'unsafe-archive')
                if not i.is_dir():
                    files.add(key)
                expanded += i.file_size
                check(i.file_size <= MEMBER_LIMIT and expanded <= EXPANDED_LIMIT and
                      (not i.is_dir() or i.file_size == 0), 'archive-limit')
                # ZipExtFile truncates output to the *claimed* size. Verify the
                # actual complete DEFLATE stream, bounded by the checked limit.
                hdr = struct.unpack_from('<4s5H3I2H', raw, pos)
                sig, _, flags, method, _, _, crc, cs, us, nl, xl = hdr
                fields = (i.CRC, i.compress_size, i.file_size)
                check(sig == b'PK\x03\x04' and flags == i.flag_bits and method == i.compress_type and xl == 0 and
                      ((crc, cs, us) == fields or flags & 8 and (crc, cs, us) == (0, 0, 0)), code)
                pos += 30
                check(raw[pos:pos+nl] == i.orig_filename.encode('utf-8' if flags & 0x800 else 'ascii'), code)
                pos += nl
                payload = raw[pos:pos+i.compress_size]
                pos += i.compress_size
                check(pos <= offset, code)
                if flags & 8:
                    check(struct.unpack_from('<4I', raw, pos) == (0x08074b50, *fields), code)
                    pos += 16
                if method == 8:
                    d = zlib.decompressobj(-15)
                    contents = d.decompress(payload, i.file_size + 1)
                    check(d.eof and not d.unused_data and not d.unconsumed_tail, code)
                else:
                    contents = payload
                check(len(contents) == i.file_size and zlib.crc32(contents) == i.CRC, code)
                if name == entry and not i.is_dir():
                    if project:
                        check(len(contents) <= 65536, code)
                        obj = json.loads(contents.decode('utf-8'))
                        check(isinstance(obj, dict) and type(obj.get('version')) is int and obj['version'] == 1
                              and obj.get('kind') == 'web-game', 'invalid-project-entry')
                    else:
                        html = contents.decode('utf-8')
                        check('\0' not in html and re.search(r'<(?:!doctype\s+html|html|head|body|canvas|div|script|main|button)\b', html, re.I), 'invalid-web-entry')
                    found = True
            check(pos == offset and found and (not project or len(files) > 1), 'missing-archive-entry')
    except (zipfile.BadZipFile, struct.error, ValueError, UnicodeError, RecursionError, zlib.error):
        raise Failure(code) from None


def exports(data):
    # Exactly three flat fields; reject pathological JSON structures before
    # parsing attacker-controlled stdout (including duplicated/escaped keys).
    check(0 < len(data) <= STDOUT_LIMIT and data.count(b'"') == 10 and data.count(b'{') == data.count(b'}') == 1
          and not any(x in data for x in (b'[', b']', b'\\')), 'invalid-envelope')
    obj = json.loads(data.decode('ascii'))
    check(type(obj) is dict and set(obj) == {'schema', 'web', 'project'} and type(obj['schema']) is int
          and obj['schema'] == 1, 'invalid-envelope')
    result = {}
    for key in ('web', 'project'):
        b64 = obj[key]
        check(isinstance(b64, str) and 0 < len(b64) <= 4*((ZIP_LIMIT+2)//3), 'artifact-limit')
        raw = base64.b64decode(b64, validate=True)
        check(base64.b64encode(raw).decode() == b64, 'invalid-base64')
        validate_zip(raw, key == 'project')
        result[key] = raw
    return result


@contextlib.contextmanager
def relay_scope(relay, state):
    # Its caller must be able to distinguish a failed job from a failed
    # __exit__. Keep the flag conservative if __enter__ or shutdown raises.
    state.confirmed = False
    relay.__enter__()
    try:
        yield
    finally:
        relay.__exit__(*sys.exc_info())
        state.confirmed = True


def execute(args, out, cancelled):
    deadline = time.monotonic() + args.timeout
    report = {'schema': 1, 'status': 'failed', 'mode': 'fixture' if args.fixture else 'model', 'model': MODEL,
              'briefSha256': None, 'requestsUsed': 0, 'maxRequests': args.max_requests, 'artifacts': {}}
    state = Cleanup()
    published = []
    relay_state = Cleanup()
    relay = None
    stage = 'input'
    try:
        check(os.getuid() == os.geteuid() == os.getgid() == os.getegid() == 1000, 'unsupported-host-uid')
        data = read_brief(args.brief_file)
        report['briefSha256'] = sha(data)
        trusted_tools()
        # The only host job inputs live under a private parent. The daemon sees
        # single bind sources, never this parent, the output, or a user profile.
        with tempfile.TemporaryDirectory(prefix='yx-job-', dir='/tmp') as work:
            root = Path(work)
            config = root / 'client'
            config.mkdir(mode=0o700)
            brief, sock = root / 'brief.txt', root / 'model.sock'
            write_new(brief, data)
            stage = 'image'
            image = image_id(config, deadline, cancelled)
            stage = 'relay-start'
            # -I omits the script dir. Import only the fixed trusted sibling.
            sys.path.insert(0, str(HERE))
            try:
                from relay import JobRelay
            finally:
                sys.path.pop(0)
            relay = JobRelay(sock, fixture=args.fixture, max_requests=args.max_requests, deadline=deadline)
            with relay_scope(relay, relay_state):
                s = sock.lstat()
                check(stat.S_ISSOCK(s.st_mode) and s.st_uid == 1000, 'unsafe-relay-socket')
                sock.chmod(0o600)
                stage = 'container'
                blob = container(config, image, brief, sock, deadline, cancelled, state)
                stage = 'relay-close'
        check(type(relay.requests_used) is int and 0 < relay.requests_used <= args.max_requests, 'missing-relay-receipt')
        tick(deadline, cancelled)
        stage = 'archive'
        bundles = exports(blob)
        stage = 'publish'
        for key, raw in bundles.items():
            tick(deadline, cancelled)
            path = out / (key + '.zip')
            write_new(path, raw)
            published.append(path)
        tick(deadline, cancelled)
        report.update(status='exported', artifacts={k: {'bytes': len(raw), 'sha256': sha(raw)} for k, raw in bundles.items()})
    except Exception as exc:
        report['error'] = str(exc) if isinstance(exc, Failure) else 'job-failed'
        report['failureStage'] = stage
        for path in published:
            path.unlink(missing_ok=True)
    finally:
        if relay is not None and type(relay.requests_used) is int:
            report['requestsUsed'] = relay.requests_used
        report['cleanupConfirmed'] = bool(relay_state.confirmed and state.confirmed)
    # Publish the receipt last, without replacing any preexisting path. A crash
    # is not a successful export; never resume or retry this output directory.
    tmp = out / '.receipt'
    write_new(tmp, (json.dumps(report, separators=(',', ':')) + '\n').encode())
    os.link(tmp, out / 'result.json')
    tmp.unlink()
    return report['status'] == 'exported' and report['cleanupConfirmed']


class Parser(argparse.ArgumentParser):
    def error(self, unused):
        self.exit(2, 'invalid job arguments (see --help)\n')


def main(argv=None):
    p = Parser(description=__doc__, allow_abbrev=False)
    p.add_argument('--out', type=Path, required=True)
    p.add_argument('--brief-file', type=Path, required=True)
    p.add_argument('--timeout', type=int, required=True, choices=range(10, 601), metavar='10..600')
    p.add_argument('--max-requests', type=int, required=True, choices=range(1, 9), metavar='1..8')
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument('--fixture', action='store_true')
    g.add_argument('--allow-model-call', action='store_true')
    args = p.parse_args(argv)
    stop = False

    def interrupt(*_):
        nonlocal stop
        stop = True  # Defer interruption until child/relay cleanup guards are installed.

    for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(sig, interrupt)
    try:
        check(sys.flags.isolated and sys.dont_write_bytecode, 'isolated-python-required')
        os.umask(0o077)
        return 0 if execute(args, private_output(args.out), lambda: stop) else 1
    except Exception:
        print('job failed; no verified export', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())

#!/usr/bin/env python3
"""Plan and explicitly authorize at most four isolated jobs on one trusted Linux host."""
import argparse
import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import sqlite3
import stat
import subprocess
import sys
import time
import unicodedata

JOB = Path(__file__).resolve().parents[1] / 'sandbox' / 'job.py'
MODEL = 'gpt-6.2-astra'
KEY = re.compile(r'[a-z0-9][a-z0-9_-]{0,39}\Z')
CLEANUP_GRACE = 30  # Job owns the actual wall timeout & cleanup; this is a last-resort watchdog.
STATES = ('pending', 'running', 'exported', 'failed', 'needs_review', 'closed_reviewed', 'cancelled')


class Refused(Exception):
    pass


def require(ok, reason):
    if not ok:
        raise Refused(reason)


def check_key(key):
    require(isinstance(key, str) and KEY.fullmatch(key), 'invalid-key')
    return key


def number(value, lo, hi):
    require(type(value) is int and lo <= value <= hi, 'number-out-of-range')
    return value


def item(key, requests, timeout, brief):
    check_key(key)
    number(requests, 1, 8)
    number(timeout, 10, 600)
    require(isinstance(brief, str) and brief == brief.strip() and 1 <= len(brief.encode()) <= 2048
            and not any(unicodedata.category(c).startswith('C') for c in brief), 'invalid-inline-brief')
    return key, requests, timeout, brief


def validate(mode, budget, concurrency, items):
    require(mode in ('fixture', 'model'), 'unknown-mode')
    number(budget, 1, 32)
    number(concurrency, 1, 2)
    require(2 <= len(items) <= 4, 'need-two-to-four-items')
    for values in items:
        item(*values)
    require(len({i[0] for i in items}) == len(items), 'duplicate-project')
    require(len({i[3] for i in items}) == len(items), 'duplicate-brief')
    require(sum(i[1] for i in items) == budget, 'allocate-the-exact-request-budget')


def private(path, *, directory=True):
    info = path.lstat()  # never follow a replacement link
    kind = stat.S_ISDIR if directory else stat.S_ISREG
    require(kind(info.st_mode) and info.st_uid == os.getuid() and not info.st_mode & 0o077,
            'expected-owned-private-' + ('directory' if directory else 'file'))


def sync_dir(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def connect(batch, create=False):
    private(batch.parent)
    private(batch)
    file = batch / 'batch.sqlite3'
    if not create:
        private(file, directory=False)
    db = sqlite3.connect(file.as_uri() + ('?mode=rwc' if create else '?mode=rw'), uri=True)
    db.row_factory = sqlite3.Row
    try:
        db.execute('PRAGMA synchronous=FULL')
        if not create:
            require(db.execute('PRAGMA user_version').fetchone()[0] == 1, 'unknown-schema')
        return db
    except BaseException:
        db.close()
        raise


@contextlib.contextmanager
def transaction(db):
    with db:
        db.execute('BEGIN IMMEDIATE')
        yield


def init(batch, mode, budget, concurrency, items):
    validate(mode, budget, concurrency, items)
    home = batch.parent.parent
    h = home.lstat()
    require(stat.S_ISDIR(h.st_mode) and h.st_uid == os.getuid() and not h.st_mode & 0o022, 'untrusted-home')
    batch.parent.mkdir(mode=0o700, exist_ok=True)
    private(batch.parent)
    sync_dir(home)
    batch.mkdir(mode=0o700)  # also excludes reusing the name with the other mode
    sync_dir(batch.parent)
    work = batch / mode
    work.mkdir(mode=0o700)
    (work / 'briefs').mkdir(mode=0o700)
    (work / 'runs').mkdir(mode=0o700)
    for key, _, _, brief in items:
        with (work / 'briefs' / (key + '.txt')).open('xb') as f:
            f.write(brief.encode())
            f.flush()
            os.fsync(f.fileno())
    sync_dir(work / 'briefs')
    sync_dir(work)
    with contextlib.closing(connect(batch, create=True)) as db, transaction(db):
        db.execute('CREATE TABLE plan (batch TEXT NOT NULL, mode TEXT NOT NULL, budget INTEGER NOT NULL, '
                   'concurrency INTEGER NOT NULL, control TEXT NOT NULL, authorizations INTEGER NOT NULL)')
        db.execute('CREATE TABLE items (key TEXT PRIMARY KEY, requests INTEGER NOT NULL, timeout INTEGER NOT NULL, '
                   'brief TEXT NOT NULL, state TEXT NOT NULL, reason TEXT NOT NULL, launches INTEGER NOT NULL, '
                   'used INTEGER, started INTEGER, finished INTEGER)')
        db.execute("INSERT INTO plan VALUES (?,?,?,?,'ready',0)", (batch.name, mode, budget, concurrency))
        db.executemany("INSERT INTO items VALUES (?,?,?,?,'pending','planned',0,NULL,NULL,NULL)", items)
        db.execute('PRAGMA user_version=1')
    sync_dir(batch)


def plan(db, batch):
    rows = db.execute('SELECT * FROM plan').fetchall()
    require(len(rows) == 1 and rows[0]['batch'] == batch.name, 'wrong-batch')
    p = dict(rows[0])
    rows = db.execute('SELECT * FROM items ORDER BY rowid').fetchall()
    validate(p['mode'], p['budget'], p['concurrency'],
             [(r['key'], r['requests'], r['timeout'], r['brief']) for r in rows])
    require(p['control'] in ('ready', 'paused', 'stopped') and p['authorizations'] >= 0, 'unknown-control')
    for r in rows:
        require(r['state'] in STATES and r['launches'] in (0, 1), 'unknown-item-state')
        require(r['launches'] == int(r['state'] not in ('pending', 'cancelled')), 'invalid-launch-fence')
    return p


def status(db, batch):
    with db:
        db.execute('BEGIN')  # atomic snapshot while another process is changing control/running a job
        p = plan(db, batch)
        rows = [dict(r) for r in db.execute('SELECT * FROM items ORDER BY rowid')]
    return {**p, 'model': MODEL, 'items': rows, 'evidence': str(batch / p['mode'] / 'runs')}


@contextlib.contextmanager
def executor_lock(batch):
    # SAME open file description held by this process and every live executor. Never unlink.
    # Global within the trusted operator home: two batch names cannot double the slot count.
    fd = os.open(batch.parent / 'executor.lock', os.O_CREAT | os.O_NOFOLLOW | os.O_RDWR, 0o600)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Refused('another-worker-or-job-is-active') from None
        yield fd
    finally:
        os.close(fd)


def control(db, action):
    with transaction(db):
        if action == 'stop':
            db.execute("UPDATE plan SET control='stopped'")
            db.execute("UPDATE items SET state='cancelled',reason='stopped-before-launch',finished=? "
                       "WHERE state='pending'", (int(time.time()),))
        else:
            db.execute("UPDATE plan SET control='paused' WHERE control!='stopped'")


def recover(db, batch):
    with executor_lock(batch), transaction(db):
        db.execute("UPDATE items SET state='needs_review',reason='worker-lost-after-fence',finished=? "
                   "WHERE state='running'", (int(time.time()),))
        db.execute("UPDATE plan SET control='paused' WHERE control!='stopped'")


def resolve(db, batch, key):
    with executor_lock(batch), transaction(db):
        changed = db.execute("UPDATE items SET state='closed_reviewed' WHERE key=? AND state='needs_review'", (key,))
        require(changed.rowcount == 1, 'not-awaiting-review')


def job_env(mode):
    env = {'PATH': os.defpath, 'LANG': 'C.UTF-8', 'HOME': str(Path.home())}
    if mode == 'model':
        require(os.environ.get('ANTHROPIC_BASE_URL'), 'missing-host-provider-config')
        token = 'ANTHROPIC_AUTH_TOKEN' if os.environ.get('ANTHROPIC_AUTH_TOKEN') else 'ANTHROPIC_API_KEY'
        require(os.environ.get(token), 'missing-host-provider-auth')
        env.update({k: os.environ[k] for k in ('ANTHROPIC_BASE_URL', token)})
    return env


def start_next(db, work, fd, mode, env):
    # Serialized with pause/stop. The durable write precedes Popen EVEN if nothing is ever sent.
    with transaction(db):
        if db.execute('SELECT control FROM plan').fetchone()[0] != 'ready':
            return None
        r = db.execute("SELECT * FROM items WHERE state='pending' ORDER BY rowid LIMIT 1").fetchone()
        if r is None:
            return None
        key = r['key']
        brief = work / 'briefs' / (key + '.txt')
        out = work / 'runs' / key
        db.execute("UPDATE items SET state='running',reason='may-have-submitted',launches=1,started=? WHERE key=?",
                   (int(time.time()), key))
    try:
        private(work)
        private(brief.parent)
        private(out.parent)
        private(brief, directory=False)
        with brief.open('rb') as f:
            require(f.read(2049) == r['brief'].encode(), 'changed-brief')
        require(not os.path.lexists(out), 'output-already-exists')
        cmd = [sys.executable, '-IB', str(JOB), '--out', str(out), '--brief-file', str(brief),
               '--timeout', str(r['timeout']), '--max-requests', str(r['requests']),
               '--fixture' if mode == 'fixture' else '--allow-model-call']
        deadline = time.monotonic() + r['timeout'] + CLEANUP_GRACE
        proc = subprocess.Popen(cmd, cwd=JOB.parent, env=env, pass_fds=(fd,), start_new_session=True,
                                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return key, (proc, deadline, r)
    except (OSError, Refused):
        finish(db, key, 'needs_review', 'local-input-output-or-exec-error', None)
        return key, None


def finish(db, key, state, reason, used):
    with transaction(db):
        changed = db.execute("UPDATE items SET state=?,reason=?,used=?,finished=? WHERE key=? AND state='running'",
                             (state, reason, used, int(time.time()), key))
        require(changed.rowcount == 1, 'lost-launch-fence')


def read_bounded(path, limit):
    require(stat.S_ISREG(path.lstat().st_mode), 'not-a-regular-artifact')
    with path.open('rb') as f:
        data = f.read(limit + 1)
    require(0 < len(data) <= limit, 'invalid-size')
    return data


def receipt(work, mode, r, code):
    try:
        out = work / 'runs' / r['key']
        private(out)
        result = json.loads(read_bounded(out / 'result.json', 65536))
        require(isinstance(result, dict) and result.get('mode') == mode and result.get('model') == MODEL
                and result.get('briefSha256') == hashlib.sha256(r['brief'].encode()).hexdigest()
                and result.get('cleanupConfirmed') is True, 'receipt-mismatch')
        number(result['maxRequests'], r['requests'], r['requests'])
        used = number(result['requestsUsed'], 0, r['requests'])
        if code > 0 and result['status'] == 'failed':
            require(result['artifacts'] == {} and not any(os.path.lexists(out / name)
                    for name in ('project.zip', 'web.zip')), 'failed-with-exported-artifacts')
            return 'failed', 'executor-reported-failure', used
        require(code == 0 and result['status'] == 'exported' and used > 0, 'exit-or-status-mismatch')
        for kind in ('project', 'web'):
            data = read_bounded(out / (kind + '.zip'), 4 * 1024 * 1024)
            meta = result['artifacts'][kind]
            number(meta['bytes'], len(data), len(data))
            require(meta['sha256'] == hashlib.sha256(data).hexdigest(), 'artifact-mismatch')
        return 'exported', 'verified-job-receipt', used
    except (OSError, ValueError, KeyError, TypeError, RecursionError, Refused):
        return 'needs_review', 'missing-inconsistent-or-unclean-receipt', None


def terminate_overdue(proc):
    for sig in (signal.SIGTERM, signal.SIGKILL):
        with contextlib.suppress(ProcessLookupError):
            os.killpg(proc.pid, sig)
        try:
            proc.wait(timeout=2)
            return
        except subprocess.TimeoutExpired:
            continue
    raise Refused('unreaped-job-check-sandbox-and-recover')


def run(db, batch, mode, authorized):
    p = plan(db, batch)
    require(authorized == batch.name and p['mode'] == mode, 'wrong-authorization-or-mode')
    work = batch / mode
    with executor_lock(batch) as fd:
        with transaction(db):
            require(db.execute('SELECT control FROM plan').fetchone()[0] != 'stopped', 'batch-permanently-stopped')
            require(not db.execute("SELECT 1 FROM items WHERE state='running'").fetchone(), 'recover-before-new-run')
            if not db.execute("SELECT 1 FROM items WHERE state='pending'").fetchone():
                return
            require(JOB.is_file(), 'missing-sandbox-executor')
            env = job_env(mode)
            db.execute("UPDATE plan SET control='ready',authorizations=authorizations+1")
        active = {}
        interrupted = False

        def request_pause(*_):
            nonlocal interrupted
            interrupted = True

        handlers = {s: signal.signal(s, request_pause) for s in (signal.SIGINT, signal.SIGTERM)}
        try:
            while True:
                if interrupted:
                    # No new starts in this invocation. Pause only once; already-fenced jobs drain.
                    if db.execute('SELECT control FROM plan').fetchone()[0] == 'ready':
                        control(db, 'pause')
                for key, (proc, deadline, r) in list(active.items()):
                    code = proc.poll()
                    if code is not None:
                        outcome = receipt(work, mode, r, code)
                    elif time.monotonic() >= deadline:
                        terminate_overdue(proc)
                        outcome = ('needs_review', 'executor-watchdog', None)
                    else:
                        continue
                    finish(db, key, *outcome)
                    del active[key]
                if len(active) < p['concurrency'] and not interrupted:
                    launched = start_next(db, work, fd, mode, env)
                    if launched is not None:
                        key, child = launched
                        if child is not None:
                            active[key] = child
                        continue
                if not active:
                    break
                time.sleep(0.1)
        finally:
            for s, old in handlers.items():
                signal.signal(s, old)
            # If the supervisor itself fails, never pretend to have cancelled Docker. Children
            # have independent sessions, wall times, cleanups and inherited locks; see recover.


class Parser(argparse.ArgumentParser):
    def error(self, unused):
        self.exit(2, 'Invalid batch arguments; see --help.\n')


def parser():
    p = Parser(description=__doc__, allow_abbrev=False)
    p.add_argument('--batch', required=True, metavar='KEY')
    subs = p.add_subparsers(dest='cmd', required=True)

    def sub(name, help_text):
        return subs.add_parser(name, help=help_text, allow_abbrev=False)

    new = sub('plan', 'persist a NEW immutable local plan; no Docker or model call')
    modes = new.add_mutually_exclusive_group(required=True)
    modes.add_argument('--fixture', dest='mode', action='store_const', const='fixture')
    modes.add_argument('--real', dest='mode', action='store_const', const='model')
    new.add_argument('--request-budget', required=True, type=int)
    new.add_argument('--concurrency', type=int, default=1, help='1 (default) or 2')
    new.add_argument('--item', action='append', required=True, nargs=4, metavar=('KEY', 'REQUESTS', 'SECONDS', 'BRIEF'))
    sub('status', 'read plan, item states, reserved and confirmed request counts')
    worker = sub('run', 'authorize this exact batch; run ONLY its pending items')
    worker.add_argument('--authorize-batch', required=True, metavar='KEY')
    modes = worker.add_mutually_exclusive_group(required=True)
    modes.add_argument('--fixture', dest='mode', action='store_const', const='fixture')
    modes.add_argument('--allow-model-call', dest='mode', action='store_const', const='model')
    sub('pause', 'block new starts; drain already fenced jobs')
    sub('stop', 'permanently cancel pending items; drain already fenced jobs')
    sub('recover', 'pause and quarantine orphaned launches; no execution')
    review = sub('resolve', 'close one uncertain item after manual verification; never requeue')
    review.add_argument('key')
    review.add_argument('--ack-checked', action='store_true', required=True)
    return p


def main():
    os.umask(0o077)
    a = parser().parse_args()
    batch = Path.home() / '.yx-batches' / check_key(a.batch)
    require(batch.is_absolute(), 'absolute-home-required')
    if a.cmd == 'plan':
        init(batch, a.mode, a.request_budget, a.concurrency,
             [item(k, int(n), int(t), b) for k, n, t, b in a.item])
    with contextlib.closing(connect(batch)) as db:
        plan(db, batch)  # fail closed on unknown persisted inputs
        if a.cmd == 'run':
            run(db, batch, a.mode, a.authorize_batch)
        elif a.cmd in ('pause', 'stop'):
            control(db, a.cmd)
        elif a.cmd == 'recover':
            recover(db, batch)
        elif a.cmd == 'resolve':
            resolve(db, batch, check_key(a.key))
        result = status(db, batch)
    print(json.dumps(result, ensure_ascii=True))
    return int(a.cmd == 'run' and any(i['state'] != 'exported' for i in result['items']))


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Refused as exc:
        sys.exit('Batch refused: ' + str(exc))
    except FileExistsError:
        sys.exit('Batch refused: existing batch or evidence; never overwrite/reinitialize.')
    except (OSError, sqlite3.Error, UnicodeError, ValueError):
        sys.exit('Batch stopped: invalid input, missing plan or local I/O failure; check status, do not reinitialize.')

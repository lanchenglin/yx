#!/usr/bin/env python3
"""One private SQLite queue, one explicitly authorized generate per invocation (Linux)."""
import argparse
import contextlib
import fcntl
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

WORKFLOW = Path(__file__).resolve().parents[1] / "workflow" / "workflow.py"
MODEL = "gpt-6.2-astra"
ATTEMPT_LIMIT = 2  # claims, not turns; no retry at all beyond the launch fence
KEY = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}\Z")
PROVIDER = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,127}\Z")
VARIANTS = ("v1", "baseline")
SCHEMA = """
BEGIN IMMEDIATE;
CREATE TABLE instance (provider TEXT NOT NULL, port INTEGER NOT NULL);
CREATE TABLE jobs (
    job TEXT PRIMARY KEY NOT NULL, variant TEXT NOT NULL CHECK(variant IN ('v1','baseline')),
    state TEXT NOT NULL CHECK(state IN ('queued','claimed','running','needs_review','closed_reviewed',
                                        'exported','cancelled','failed_local')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 2),
    cancel_requested INTEGER NOT NULL DEFAULT 0 CHECK(cancel_requested IN (0,1)),
    reason TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL
);
CREATE UNIQUE INDEX one_active ON jobs ((1)) WHERE state IN ('claimed','running','needs_review');
PRAGMA user_version=1;
"""


class Refused(Exception):
    """Only fixed local reasons; no credentials, child output or untrusted diagnostics."""


def require(ok, reason):
    if not ok:
        raise Refused(reason)


def check_config(provider, port):
    require(isinstance(provider, str) and PROVIDER.fullmatch(provider), "invalid-provider-id")
    require(isinstance(port, int) and 1 <= port <= 65535, "invalid-loopback-port")


def connect(root, create=False):
    info = root.lstat()
    require(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid() and not info.st_mode & 0o077,
            "state-dir-must-be-private-and-owned")
    path = root / "queue.sqlite3"
    mode = "rwc" if create else "rw"
    db = sqlite3.connect(path.as_uri() + "?mode=" + mode, uri=True, isolation_level=None)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA synchronous=FULL")
        if not create:
            require(db.execute("PRAGMA user_version").fetchone()[0] == 1, "unknown-schema")
    except BaseException:
        db.close()
        raise
    return db


def init(root, provider, port):
    check_config(provider, port)
    # Require a NEW directory: never overwrite or silently initialize a lost queue.
    root.mkdir(mode=0o700)
    (root / "runs").mkdir(mode=0o700)
    with contextlib.closing(connect(root, create=True)) as db, db:
        db.executescript(SCHEMA)
        db.execute("INSERT INTO instance VALUES (?,?)", (provider, port))


def config(db):
    row = db.execute("SELECT provider, port FROM instance").fetchone()
    require(row is not None, "missing-config")
    check_config(*row)
    return {"base": f"http://127.0.0.1:{row['port']}/api", "provider": row['provider'], "model": MODEL}


def job(db, key):
    row = db.execute("SELECT * FROM jobs WHERE job=?", (key,)).fetchone()
    require(row is not None, "unknown-job")
    return dict(row)


def enqueue(db, key, variant):
    require(KEY.fullmatch(key) and variant in VARIANTS, "invalid-request")
    with db:
        db.execute("BEGIN IMMEDIATE")
        stamp = int(time.time())
        db.execute("""INSERT INTO jobs (job,variant,state,reason,created,updated)
                      VALUES (?,?,'queued','enqueued',?,?) ON CONFLICT(job) DO NOTHING""",
                   (key, variant, stamp, stamp))
        current = job(db, key)
        require(current['variant'] == variant, "idempotency-key-conflict")
        return current


def set_state(db, key, state, reason):
    db.execute("UPDATE jobs SET state=?, reason=?, updated=? WHERE job=?", (state, reason, int(time.time()), key))
    return job(db, key)


def cancel(db, key):
    with db:
        db.execute("BEGIN IMMEDIATE")
        current = job(db, key)
        if current['state'] in ('queued', 'claimed'):
            return set_state(db, key, 'cancelled', 'cancelled-before-launch')
        if current['state'] == 'running':
            db.execute("UPDATE jobs SET cancel_requested=1 WHERE job=?", (key,))
            return set_state(db, key, 'running', 'local-stop-requested')
        return current  # idempotent, never erase an uncertain outcome


@contextlib.contextmanager
def worker_lock(root):
    # Never unlink the lock file. Child inherits this SAME open file description:
    # on SIGKILL of its parent, no recovery/new worker until the child also exits.
    with (root / 'worker.lock').open('ab') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Refused('worker-or-workflow-still-active') from None
        yield lock.fileno()


def claim(db, key):
    with db:
        db.execute("BEGIN IMMEDIATE")
        require(not db.execute("SELECT 1 FROM jobs WHERE state IN ('claimed','running','needs_review')").fetchone(),
                "active-or-unresolved-job-check-status")
        cursor = db.execute("""UPDATE jobs SET state='claimed', reason='local-preflight', attempts=attempts+1,
                               updated=? WHERE job=? AND state='queued' AND attempts<?""",
                            (int(time.time()), key, ATTEMPT_LIMIT))
        require(cursor.rowcount == 1, "job-not-claimable")
        return job(db, key)


def local_failure(db, current, reason):
    # Caller holds write transaction, state is claimed, no subprocess could have started.
    state = 'queued' if current['attempts'] < ATTEMPT_LIMIT else 'failed_local'
    return set_state(db, current['job'], state, reason)


def recover(db, root):
    with worker_lock(root), db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT * FROM jobs WHERE state IN ('claimed','running')").fetchone()
        if not row:
            return {"recovered": None}
        if row['state'] == 'claimed':
            return local_failure(db, row, 'worker-lost-before-launch')
        return set_state(db, row['job'], 'needs_review', 'worker-lost-after-launch-fence')


def resolve(db, root, key):
    with worker_lock(root), db:
        db.execute("BEGIN IMMEDIATE")
        current = job(db, key)
        require(current['state'] == 'needs_review', "not-awaiting-review")
        # Keep the reason we stopped; reviewed is neither success nor remote cancellation.
        return set_state(db, key, 'closed_reviewed', current['reason'])


def fence(db, root, key, password):
    # Cancel vs. launch is serialized here. Persist running BEFORE Popen, even
    # if this creates a false positive (crash before exec). Never infer safety
    # from a missing manifest, PID, timeout, error string or elapsed lease.
    with db:
        db.execute("BEGIN IMMEDIATE")
        current = job(db, key)
        if current['state'] == 'cancelled':
            return current
        require(current['state'] == 'claimed', "claim-lost")
        if os.path.lexists(root / 'runs' / key):
            return set_state(db, key, 'needs_review', 'output-already-exists')
        if not password or not WORKFLOW.is_file():
            return local_failure(db, current, 'missing-worker-password' if not password else 'missing-workflow')
        return set_state(db, key, 'running', 'may-have-submitted')


def stop_local(proc):
    if proc.poll() is None:
        # Stop only this local process group, NOT the daemon or its model turn.
        with contextlib.suppress(ProcessLookupError):
            os.killpg(proc.pid, signal.SIGKILL)
        proc.wait()


def invoke(db, key, argv, env, fd, timeout):
    proc = subprocess.Popen(argv, env=env, cwd=WORKFLOW.parent, start_new_session=True, pass_fds=(fd,),
                            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        end = time.monotonic() + timeout
        while True:
            if job(db, key)['cancel_requested']:
                return 'needs_review', 'local-stop-requested'
            remaining = end - time.monotonic()
            if remaining <= 0:
                return 'needs_review', 'worker-timeout'
            try:
                code = proc.wait(timeout=min(0.2, remaining))
                return ('exported', 'workflow-exited-zero') if code == 0 else ('needs_review', 'workflow-nonzero')
            except subprocess.TimeoutExpired:
                pass
    finally:
        stop_local(proc)


def run_one(db, root, key, timeout):
    with worker_lock(root) as fd:
        target = config(db)
        current = claim(db, key)
        require(KEY.fullmatch(key) and current['variant'] in VARIANTS, 'invalid-persisted-request')
        password = os.environ.get('YX_WORKBENCH_PASSWORD')
        argv = [sys.executable, '-I', '-B', str(WORKFLOW), 'generate', '--allow-model-call',
                '--base', target['base'], '--provider', target['provider'], '--model', target['model'],
                '--variant', current['variant'], '--name', 'YX Queue ' + key, '--out', str(root / 'runs' / key)]
        current = fence(db, root, key, password)
        if current['state'] != 'running':
            return current
        env = {'PATH': os.defpath, 'LANG': 'C.UTF-8', 'YX_WORKBENCH_PASSWORD': password}
        try:
            state, reason = invoke(db, key, argv, env, fd, timeout)
        except (OSError, KeyboardInterrupt):
            state, reason = 'needs_review', 'local-error-or-interrupt-after-fence'
        with db:
            db.execute("BEGIN IMMEDIATE")
            if job(db, key)['cancel_requested']:
                state, reason = 'needs_review', 'local-stop-requested'
            return set_state(db, key, state, reason)


def parser():
    p = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    p.add_argument('--state-dir', required=True, type=Path, help='dedicated private local queue directory')
    subs = p.add_subparsers(dest='cmd', required=True)

    def sub(name, help_text):
        return subs.add_parser(name, help=help_text, allow_abbrev=False)

    setup = sub('init', 'create a NEW directory and pin the Compose instance')
    setup.add_argument('--provider', required=True, help='visible provider ID, not a URL or token')
    setup.add_argument('--port', type=int, default=43120)
    add = sub('enqueue', 'record a built-in Echo Gates request; no network')
    add.add_argument('job', help='idempotency key (1..64 ASCII letters/digits/_/-; start alphanumeric)')
    add.add_argument('--variant', choices=VARIANTS, default='v1')
    sub('status', 'show job or latest 50 jobs; no network').add_argument('job', nargs='?')
    sub('cancel', 'prevent launch or request local stop; never reverses remote actions').add_argument('job')
    worker = sub('worker', 'authorize ONLY this job, once; may cost money')
    worker.add_argument('job')
    worker.add_argument('--allow-model-call', action='store_true', required=True)
    worker.add_argument('--timeout', type=int, default=900, metavar='SECONDS', help='local wall clock limit (1..1800)')
    sub('recover', 'classify interrupted worker offline; does not launch or replay anything')
    review = sub('resolve', 'close uncertainty after human verification; NEVER requeue')
    review.add_argument('job')
    review.add_argument('--ack-checked', action='store_true', required=True)
    return p


def main():
    os.umask(0o077)
    args = parser().parse_args()
    root = args.state_dir.absolute()
    if getattr(args, 'job', None) is not None:
        require(KEY.fullmatch(args.job), 'invalid-job-key')
    if args.cmd == 'init':
        init(root, args.provider, args.port)
    rc = 0
    with contextlib.closing(connect(root)) as db:
        if args.cmd == 'init':
            result = config(db)
        elif args.cmd == 'enqueue':
            result = enqueue(db, args.job, args.variant)
        elif args.cmd == 'status':
            if args.job:
                rows = [job(db, args.job)]
            else:
                rows = [dict(r) for r in db.execute("""SELECT * FROM jobs ORDER BY
                        state IN ('claimed','running','needs_review') DESC, updated DESC, rowid DESC LIMIT 50""")]
            result = {**config(db), 'jobs': rows}
        elif args.cmd == 'cancel':
            result = cancel(db, args.job)
        elif args.cmd == 'recover':
            result = recover(db, root)
        elif args.cmd == 'resolve':
            result = resolve(db, root, args.job)
        else:
            require(args.cmd == 'worker' and args.allow_model_call, 'worker-opt-in-required')
            require(1 <= args.timeout <= 1800, 'invalid-timeout')
            result = run_one(db, root, args.job, args.timeout)
            rc = 0 if result['state'] == 'exported' else 1
    print(json.dumps(result, ensure_ascii=True))
    return rc


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Refused as exc:
        sys.exit('Queue refused: ' + str(exc))
    except (OSError, sqlite3.Error):
        sys.exit('Queue stopped: local storage or I/O error; check state-dir and status, do not reinitialize.')

#!/usr/bin/env python3
"""Generate and collect evidence from a local OhMyGame daemon (Linux, Python 3.9+)."""
import argparse
import contextlib
import datetime as dt
import fcntl
import hashlib
import io
import json
import os
import shutil
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile
import time
import zipfile
import zlib

HERE = Path(__file__).resolve().parent
# In isolated mode add only the trusted CLI's own directory, never the game or cwd.
if sys.flags.isolated:
    sys.path.insert(0, str(HERE))
from protocol import Client, Failure, ID, MODEL, ZIP_LIMIT, check, parse_json, resource_id

ROOT = HERE.parents[2]
CHECKS = ("first-frame", "input", "score-outcome", "restart", "console-clean")
HINTS = {
    "baseline": "",
    "v1": "\n\nImplementation constraints: Inspect the workspace first. Implement the smallest complete playable loop with real file tools; preserve the project's existing conventions. For a blank project prefer plain HTML, CSS and JavaScript with no package install. If the project has a build, verify its output. Check the entry point, asset paths, event handlers, score and restart logic. Do not claim to have played in a browser unless you actually did. Do not publish, use remote services, or introduce credentials.",
}


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def git_revision():
    try:
        result = subprocess.run(["git", "-C", str(ROOT), "rev-parse", "--verify", "HEAD"],
                                capture_output=True, timeout=3, check=True).stdout.decode().strip()
        return result if re.fullmatch("[0-9a-f]{40,64}", result) else None
    except (OSError, subprocess.SubprocessError, UnicodeError):
        return None


def save(out, run):
    # Persist each stage before network I/O. Never leave a partially written manifest.
    with tempfile.NamedTemporaryFile(dir=out, delete=False) as f:
        tmp = Path(f.name)
        try:
            f.write((json.dumps(run, ensure_ascii=False, indent=2) + "\n").encode())
            f.flush()
            os.fsync(f.fileno())
        except BaseException:
            tmp.unlink(missing_ok=True)
            raise
    tmp.replace(out / "run.json")


def read_small(path, limit):
    check(path.is_file(), "missing-local-file")
    with path.open("rb") as f:
        raw = f.read(limit + 1)
    check(len(raw) <= limit, "local-file-too-large")
    return raw


@contextlib.contextmanager
def locked(out):
    with (out / ".lock").open("a") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Failure("run-busy") from None
        yield


def first_failure(run, number, stage, code):
    run.setdefault("firstFailure", {"attempt": number, "stage": stage, "code": code, "at": now()})


def archive(client, path, folder, name, entry, extract=False):
    with client.response("POST", path, 200, "application/zip") as response:
        raw = response.read(ZIP_LIMIT + 1)
        check(len(raw) <= ZIP_LIMIT, "zip-too-large")
    # Exported code is untrusted data. Never execute it, follow links, extract
    # project.zip, or serve the evidence directory alongside an active game.
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        staging = Path(tmp)
        content = staging / "web"
        try:
            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                infos = z.infolist()
                check(len(infos) <= 8192 and sum(i.file_size for i in infos) <= 128 << 20, "zip-too-large")
                check(len({i.filename for i in infos}) == len(infos), "invalid-zip")
                check(entry in z.namelist() and z.getinfo(entry).file_size > 0, "zip-missing-entry")
                for i in infos:
                    parts = i.orig_filename.rstrip("/").split("/")
                    check(len(parts) <= 64 and all(p not in ("", ".", "..") for p in parts)
                          and not re.search(r"[\\:\x00-\x1f\x7f]", i.orig_filename)
                          and stat.S_IFMT(i.external_attr >> 16) in (0, stat.S_IFREG, stat.S_IFDIR), "unsafe-zip")
                    if not i.is_dir():
                        # Verify length/CRC and expose the static files only after all pass.
                        with z.open(i) as file:
                            if extract:
                                dest = content.joinpath(*parts)
                                dest.parent.mkdir(parents=True, exist_ok=True)
                                with dest.open("xb") as output:
                                    while block := file.read(65536):
                                        output.write(block)
                            else:
                                while file.read(65536):
                                    pass
        except (zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError, zlib.error, ValueError, FileExistsError, NotADirectoryError):
            raise Failure("invalid-zip") from None
        (folder / name).write_bytes(raw)
        if extract:
            content.rename(folder / "web")
    return {"file": name, "bytes": len(raw), "sha256": sha(raw)}


def client_for(args):
    token = os.environ.get(args.token_env) if args.token_env else None
    check(not args.token_env or token, "daemon-token-not-set")
    password = os.environ.get("YX_WORKBENCH_PASSWORD") if args.base.rstrip("/").endswith("/api") else None
    return Client(args.base, token, args.timeout, password)


def new_run(args, client, out):
    check(ID.fullmatch(args.provider) and MODEL.fullmatch(args.model), "invalid-model-reference")
    check(0 < len(args.name.strip()) <= 200, "invalid-project-name")
    if args.example_id:
        resource_id(args.example_id)
    if args.daemon_revision:
        check(re.fullmatch(r"[0-9a-f]{7,64}", args.daemon_revision), "invalid-daemon-revision")
    raw = read_small(args.prompt_file or HERE / "echo-gates.txt", 65536)
    brief = raw.decode("utf-8")
    check(brief.strip(), "empty-brief")
    # The author explicitly supplies only a non-sensitive brief. No replies,
    # settings, workspace paths, credentials or raw SSE are written as evidence.
    (out / "brief.txt").write_bytes(raw)
    return {"schema": 1, "base": client.base, "mode": "simulated" if args.simulation else "daemon",
            "created": now(), "clientRevision": git_revision(), "daemonRevisionDeclared": args.daemon_revision,
            "clientSha256": {f: sha((HERE / f).read_bytes()) for f in ("workflow.py", "protocol.py")},
            "model": {"provider": args.provider, "id": args.model}, "briefSha256": sha(raw),
            "promptVariant": args.variant, "template": {"exampleId": args.example_id} if args.example_id else "blank-web-game",
            "billing": "not-verified", "attempts": []}


def snapshot(client, path, run):
    view = client.obj("GET", path)
    ref = view.get("conversation", {})
    check(isinstance(ref, dict) and (ref.get("projectId"), ref.get("id")) == (run["projectId"], run["conversationId"]), "conversation-mismatch")
    settings, agent = view.get("settings"), view.get("agent")
    check(isinstance(settings, dict) and settings.get("model") == run["model"], "session-model-mismatch")
    check(isinstance(agent, dict) and agent.get("status") == "idle" and view.get("pendingPrompts") == [], "session-not-idle")
    check(type(view.get("cursor")) is int and view["cursor"] >= 0 and isinstance(view.get("eventEpoch"), str) and ID.fullmatch(view["eventEpoch"]), "missing-event-position")
    return view["cursor"], view["eventEpoch"]


def cancel_once(client, conv, turn, attempt):
    try:
        result = client.obj("POST", f"{conv}/turns/{turn}/cancel", status=202, timeout=5)
        attempt["cancel"] = "requested" if result.get("accepted") is True else "unconfirmed"
    except Failure:
        attempt["cancel"] = "unconfirmed"


def submit(args, client, out, run):
    number = len(run["attempts"])
    check(number <= 2, "repair-limit-handoff")
    folder = out / f"attempt-{number}"
    folder.mkdir(mode=0o700)
    attempt = {"number": number, "started": now(), "status": "in-progress", "stage": "input",
               "tools": {"completed": 0, "failed": 0, "terminal": None}, "artifacts": {}, "reviews": []}
    run["attempts"].append(attempt)
    started = time.monotonic()

    def stage(name):
        attempt["stage"] = name
        save(out, run)

    try:
        brief = read_small(out / "brief.txt", 65536)
        check(sha(brief) == run["briefSha256"], "brief-changed")
        if number == 0:
            prompt = brief.decode() + HINTS[run["promptVariant"]]
        else:
            previous = run["attempts"][-2]
            fault = failed_review(previous) or previous.get("error")
            check(fault, "repair-needs-failure")
            # Repairs refer to the original conversation, not a new model or global setting.
            prompt = (f"Repair only the failure recorded in the previous result: {fault}. "
                      "Keep the original requirements and all working behavior. Use project tools to make the smallest fix. "
                      "Verify the fix locally; do not publish, install dependencies or call external services.")
        (folder / "prompt.txt").write_bytes(prompt.encode())
        attempt["promptSha256"] = sha(prompt.encode())
        if not number:
            stage("model-catalog")
            check(run["model"] in client.models(), "model-not-in-visible-catalog")
            stage("new-project")
            payload = {"type": "web-game", "name": args.name}
            if args.example_id:
                payload["exampleId"] = args.example_id
            project = client.obj("POST", "/projects", payload, 201)
            run["projectId"] = resource_id(project.get("id"))
            check(project.get("type") == "web-game", "unexpected-project-type")
        prefix = "/projects/" + resource_id(run["projectId"])
        if not number:
            stage("new-conversation")
            conversation = client.obj("POST", prefix + "/conversations", {"model": run["model"]}, 201)
            run["conversationId"] = resource_id(conversation.get("id"))
            check(conversation.get("projectId") == run["projectId"], "conversation-mismatch")
        conv = prefix + "/conversations/" + resource_id(run["conversationId"])
        stage("verify-session")
        cursor, epoch = snapshot(client, conv, run)
        attempt["sessionModelVerified"] = True
        stage("request-turn")
        receipt = client.obj("POST", conv + "/turns", {"prompt": prompt, "mode": "normal"}, 202)
        turn = attempt["turnId"] = resource_id(receipt.get("turnId"))
        stage("wait-turn")
        try:
            check(receipt.get("queued") is False, "unexpected-queued-turn")
            client.wait(run["projectId"], run["conversationId"], turn, cursor, epoch, attempt["tools"])
        except (Failure, KeyboardInterrupt):
            if not attempt["tools"]["terminal"]:
                cancel_once(client, conv, turn, attempt)
            raise
        stage("tool-evidence")
        check(attempt["tools"]["completed"] > 0, "no-completed-tool")
        stage("web-build")
        attempt["artifacts"]["web"] = archive(client, prefix + "/build", folder, "web.zip", "index.html", True)
        stage("project-export")
        attempt["artifacts"]["project"] = archive(client, prefix + "/export", folder, "project.zip", ".ohmygame/settings.json")
        attempt.update(status="exported", stage="awaiting-playtest")
    except (Failure, KeyboardInterrupt, OSError, UnicodeError) as exc:
        code = str(exc) if isinstance(exc, Failure) else "interrupted" if isinstance(exc, KeyboardInterrupt) else "local-io"
        attempt.update(status="failed", error=code)
        first_failure(run, number, attempt["stage"], code)
        raise Failure(code) from None
    finally:
        attempt.update(ended=now(), elapsedSeconds=round(time.monotonic() - started, 3))
        save(out, run)


def browser(args, out, run):
    """Run the existing isolated-origin driver, not a second browser/agent."""
    a = run["attempts"][-1]
    check(a["status"] == "exported" and "browser" not in a, "no-new-export-to-playtest")
    art = a["artifacts"]["web"]
    folder = out / f"attempt-{a['number']}"
    raw = read_small(folder / "web.zip", ZIP_LIMIT)
    check(sha(raw) == art["sha256"], "web-zip-changed")
    # Bind results to the served bytes, not merely to the name of their ZIP.
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        files = {i.filename: i for i in z.infolist() if not i.is_dir()}
        web = folder / "web"
        check(web.is_dir() and not web.is_symlink(), "web-files-changed")
        count = 0
        for file in web.rglob("*"):
            check(not file.is_symlink(), "web-files-changed")
            if not file.is_dir():
                i = files.get(file.relative_to(web).as_posix())
                check(i and read_small(file, i.file_size) == z.read(i), "web-files-changed")
                count += 1
        check(count == len(files), "web-files-changed")
    scenario = args.case.resolve()
    check(web.resolve() not in scenario.parents, "keep-scenario-outside-game")
    case_sha = sha(read_small(scenario, 65536))
    record = {"source": "automated-browser", "webSha256": art["sha256"], "caseSha256": case_sha, "at": now()}
    driver = HERE.parent / "playtest" / "check.mjs"
    node = shutil.which("node")
    env = {k: os.environ[k] for k in ("PATH", "CHROME_BIN", "LANG") if k in os.environ}
    try:
        check(node and driver.is_file(), "missing-browser-driver")
        r = subprocess.run([node, str(driver), str(web.resolve()), str(scenario)], cwd=HERE, env=env,
                           capture_output=True, timeout=180)
    except (OSError, Failure, subprocess.TimeoutExpired):
        record.update(result="inconclusive", code="browser-unavailable-or-timeout")
    else:
        err = r.stderr.decode(errors="replace").strip()
        step = re.fullmatch(r"Step ([1-9][0-9]?|100) failed: (tap|text) (#[a-zA-Z][\w-]{0,100})", err)
        if r.returncode == 0:
            result = parse_json(r.stdout)
            check(result.get("result") == "passed" and type(result.get("steps")) is int and result.get("input") == "touch", "unexpected-browser-report")
            record.update(result="pass", steps=result["steps"])
        elif step:
            record.update(result="fail", code="browser-step-" + step[1], operation=step[2], selector=step[3])
        elif err in ("game raised a JavaScript or console error", "game requested a resource outside the export"):
            record.update(result="fail", code="console-error" if "JavaScript" in err else "outside-resource")
        else:
            record.update(result="inconclusive", code="browser-or-scenario-error")
    a["browser"] = record
    if record["result"] == "fail":
        first_failure(run, a["number"], "browser", record["code"])
    save(out, run)
    print("Automated static browser:", record["result"], record.get("code", ""))
    return {"pass": 0, "fail": 1, "inconclusive": 2}[record["result"]]


def failed_review(attempt):
    b = attempt.get("browser", {})
    if b.get("result") == "fail":
        return b["code"] + ("/" + b["selector"] if "selector" in b else "")
    for review in attempt["reviews"]:
        for name in CHECKS:
            if review["checks"][name] == "fail":
                return f"{review['target']}/{name}"
    return None


def review(args, out, run):
    # Label a person's observation, never infer success from an export or a browser URL.
    last = run["attempts"][-1]
    check(last["status"] == "exported", "no-export-to-review")
    digest = last["artifacts"]["web"]["sha256"]
    check(digest == args.web_sha256, "review-hash-mismatch")
    checks = {c: getattr(args, c.replace("-", "_")) for c in CHECKS}
    check(not any(r["target"] == args.target for r in last["reviews"]), "target-already-reviewed")
    result = "fail" if "fail" in checks.values() else "incomplete" if "not-tested" in checks.values() else "pass"
    record = {"source": "human-browser", "target": args.target, "at": now(), "webSha256": digest,
              "checks": checks, "result": result}
    last["reviews"].append(record)
    if result == "fail":
        first_failure(run, last["number"], "playtest", failed_review(last))
    save(out, run)
    print("Recorded human-browser review:", result)
    return {"pass": 0, "incomplete": 2, "fail": 1}[result]


def parser():
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest="command", required=True)
    network = argparse.ArgumentParser(add_help=False)
    network.add_argument("--base", default="http://127.0.0.1:43110", help="loopback daemon root or reverse proxy /api")
    network.add_argument("--token-env", help="explicit environment variable containing ONLY a daemon bearer token")
    network.add_argument("--timeout", type=int, default=300, help="wall clock seconds per HTTP operation (1..1800)")
    sub.add_parser("models", parents=[network], help="list visible provider/model IDs without submitting a turn")
    write = argparse.ArgumentParser(add_help=False, parents=[network])
    write.add_argument("--out", required=True, type=Path, help="local private evidence directory")
    write.add_argument("--allow-model-call", action="store_true", required=True, help="authorize one turn; backend may make multiple calls")
    gen = sub.add_parser("generate", parents=[write], help="start a fresh named web project and conversation")
    gen.add_argument("--provider", required=True)
    gen.add_argument("--model", required=True)
    gen.add_argument("--name", default="YX Echo Gates")
    gen.add_argument("--prompt-file", type=Path, help="public/non-sensitive UTF-8 brief, copied to evidence and sent to model")
    gen.add_argument("--example-id", help="optional installed catalog example (host Remix); default: blank web-game")
    gen.add_argument("--variant", choices=list(HINTS), default="v1")
    gen.add_argument("--daemon-revision", help="operator-verified deployed Git revision; unknown if omitted")
    gen.add_argument("--simulation", action="store_true", help="use only a mock daemon supplying X-YX-Simulation: 1 on all responses")
    sub.add_parser("repair", parents=[write], help="one bounded repair in the same conversation after a recorded failure")
    play = sub.add_parser("browser", help="run the isolated static browser driver; never uses a model")
    play.add_argument("--out", type=Path, required=True)
    play.add_argument("--case", type=Path, required=True, help="trusted, predeclared JSON scenario")
    rev = sub.add_parser("review", help="record manual checks for the last exported attempt (does not run a browser)")
    rev.add_argument("--out", type=Path, required=True)
    rev.add_argument("--web-sha256", required=True, help="hash of the web.zip being reviewed")
    rev.add_argument("--target", required=True, choices=("workbench", "static"))
    for name in CHECKS:
        rev.add_argument("--" + name, choices=("pass", "fail", "not-tested"), required=True)
    return p


def main():
    os.umask(0o077)
    args = parser().parse_args()
    if args.command not in ("review", "browser"):
        check(1 <= args.timeout <= 1800, "invalid-timeout")
        client = client_for(args)
    if args.command == "models":
        print(json.dumps(client.models(), indent=2))
        return 0
    out = args.out
    if args.command == "generate":
        check(not out.exists(), "output-already-exists")
        out.mkdir(mode=0o700, parents=True, exist_ok=False)
    check(out.is_dir() and not out.is_symlink(), "invalid-output-directory")
    with locked(out):
        if args.command == "generate":
            run = new_run(args, client, out)
        else:
            run = parse_json(read_small(out / "run.json", 1 << 20))
            check(run.get("schema") == 1 and isinstance(run.get("attempts"), list) and run["attempts"], "invalid-run")
            if args.command == "review":
                return review(args, out, run)
            if args.command == "browser":
                return browser(args, out, run)
            check(run["base"] == client.base, "different-daemon-base")
            check(len(run["attempts"]) < 3, "repair-limit-handoff")
            last = run["attempts"][-1]
            # No blind retry after an unknown receipt, SSE gap/timeout or backend error.
            correctable = (last["status"] == "failed" and last["stage"] in ("tool-evidence", "web-build")
                           and last["tools"]["terminal"] == "agent.completed"
                           and last["error"] in ("no-completed-tool", "missing-build-entry", "zip-missing-entry"))
            check(correctable or (last["status"] == "exported" and failed_review(last)), "no-confirmed-repairable-failure")
        client.simulation = run["mode"] == "simulated"
        # Fail before any POST to a real daemon, including repair of a mock run.
        if client.simulation and args.command == "repair":
            client.models()
        submit(args, client, out, run)
    print("Exported web.zip and project.zip; browser playtest and billing remain separate. See run.json.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Failure as e:
        print("Workflow stopped:", e, file=sys.stderr)
        sys.exit(1)
    except (OSError, ValueError, KeyError, TypeError, IndexError):
        print("Workflow stopped: invalid local input or I/O failure", file=sys.stderr)
        sys.exit(1)

"""Black-box production protocol regression; synthetic loopback server, NO provider calls."""
import base64
import hashlib
import io
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import zipfile

CLI = Path(__file__).with_name("workflow.py")
REF = {"provider": "custom-test", "id": "gpt-6.2-sol"}
SECRET = "synthetic-secret-do-not-persist"
BASIC = "Basic " + base64.b64encode(("yx:" + SECRET).encode()).decode()


def packed(name, unsafe=False):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr(name, "mock only")
        if unsafe:
            z.writestr("../escape", "bad")
    return buf.getvalue()


class Mock(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def send(self, status, data, mime="application/json"):
        if mime == "application/json":
            data = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Workspace-Version", "fresh")
        if self.server.case != "unmarked":
            self.send_header("X-YX-Simulation", "1")
        self.end_headers()
        self.wfile.write(data)

    def common(self):
        self.s = self.server
        self.s.calls.append((self.command, self.path))
        if self.headers.get("Authorization") != self.s.auth or self.headers.get("Origin") != self.s.origin:
            self.send(401, {"error": SECRET})
            return False
        return True

    def do_POST(self):
        if not self.common():
            return
        body = json.loads(self.rfile.read(int(self.headers.get("content-length", "0"))) or b"{}")
        if self.path == "/api/projects" and body == {"type": "web-game", "name": "YX Echo Gates"}:
            self.send(201, {"id": "p", "type": "web-game", "workspacePath": SECRET})
        elif self.path == "/api/projects/p/conversations" and body == {"model": REF}:
            self.send(201, {"id": "c", "projectId": "p"})
        elif self.headers.get("x-workspace-version") != "fresh":
            self.send(409, {"error": "workspace_stale"})
        elif self.path == "/api/projects/p/conversations/c/turns" and set(body) == {"prompt", "mode"} and body["mode"] == "normal":
            self.s.turns += 1
            self.send(202, {"turnId": "t" + str(self.s.turns), "queued": False})
        elif self.path == "/api/projects/p/conversations/c/turns/t1/cancel":
            self.send(202, {"accepted": True})
        elif self.path == "/api/projects/p/build" and self.s.case == "bad-build":
            self.send(409, {"error": "Project has no build script or static index.html yet"})
        elif self.path == "/api/projects/p/build":
            self.send(200, packed("index.html", self.s.case == "unsafe-zip"), "application/zip")
        elif self.path == "/api/projects/p/export":
            self.send(200, packed(".ohmygame/settings.json"), "application/zip")
        else:
            self.send(404, {"error": SECRET})

    def do_GET(self):
        if not self.common():
            return
        if self.path.removeprefix("/api") == "/models":
            self.send(200, {"models": [{**REF, "providerName": SECRET, "name": SECRET}]})
        elif self.path == "/api/projects/p/conversations/c":
            self.send(200, {"conversation": {"id": "c", "projectId": "p"}, "agent": {"status": "idle"},
                            "settings": {"model": {} if self.s.case == "mismatch" else REF}, "pendingPrompts": [],
                            "turns": [], "cursor": 8, "eventEpoch": "epoch"})
        elif self.path == "/api/projects/p/events?cursor=8&epoch=epoch" and self.headers.get("accept") == "text/event-stream":
            if self.s.case == "expired":
                return self.send(409, {"error": SECRET})
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("X-YX-Simulation", "1")
            self.end_headers()
            if self.s.case == "heartbeat":
                # More frequent than socket idle timeout. Only a wall deadline ends it.
                try:
                    for _ in range(60):
                        self.wfile.write(b": heartbeat\n\n")
                        time.sleep(0.05)
                except OSError:
                    pass
                return
            tid = "t" + str(self.s.turns)
            seq = 8

            def event(kind, data=None, pid="p", cid="c", turn=tid):
                nonlocal seq
                seq += 1
                envelope = {"id": seq, "type": kind, "projectId": pid, "conversationId": cid, "turnId": turn, "data": data or {}}
                self.wfile.write(f"id: {seq}\r\nevent: {kind}\r\ndata: {json.dumps(envelope)}\r\n\r\n".encode())

            event("agent.completed", turn="old")
            event("agent.error", cid="other")
            event("agent.completed", pid="other")
            event("agent.started", {"prompt": SECRET})
            if self.s.case == "eof":
                return
            has_tool = self.s.case not in ("no-tool", "cancelled")
            if has_tool:
                for status in ("failed", "completed"):
                    event("item.completed", {"item": {"id": status, "turnId": tid, "type": "dynamicToolCall", "status": status, "tool": "write", "arguments": SECRET, "output": SECRET}})
            if self.s.case == "cancelled":
                return event("agent.cancelled")
            if self.s.case == "agent-error":
                event("agent.error", {"error": SECRET, "code": "quota_exceeded", "diagnostics": {"requestId": SECRET}})
            # An error followed by a completion must never turn into a pass.
            event("agent.completed")
        else:
            self.send(404, {"error": SECRET})


class WorkflowTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.out = Path(temp.name) / "run"
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Mock)
        self.server.case = "normal"
        self.server.turns = 0
        self.server.calls = []
        self.server.auth = BASIC
        self.server.origin = f"http://127.0.0.1:{self.server.server_port}"
        self.url = self.server.origin + "/api"
        th = threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True)
        th.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def cmd(self, *args, path=None):
        # No real keys, proxy variables or local auth settings inherited by CLI.
        result = subprocess.run([sys.executable, "-I", "-B", str(CLI), *map(str, args)], capture_output=True, timeout=8,
                                env={"PATH": path or os.defpath, "YX_WORKBENCH_PASSWORD": SECRET, "FAKE_DAEMON_TOKEN": "fake-bearer"})
        self.assertNotIn(SECRET.encode(), result.stdout + result.stderr)
        self.assertNotIn(BASIC.encode(), result.stdout + result.stderr)
        return result

    def gen(self, case="normal", timeout=3):
        self.server.case = case
        return self.cmd("generate", "--base", self.url, "--provider", REF["provider"], "--model", REF["id"], "--out", self.out,
                        "--timeout", timeout, "--simulation", "--allow-model-call")

    def run_data(self):
        raw = (self.out / "run.json").read_bytes()
        self.assertNotIn(SECRET.encode(), raw)
        self.assertNotIn(BASIC.encode(), raw)
        data = json.loads(raw)
        self.assertEqual(data["mode"], "simulated")
        return data

    def repair(self):
        return self.cmd("repair", "--base", self.url, "--out", self.out, "--allow-model-call")

    def test_generate_and_review(self):
        r = self.gen()
        self.assertEqual(r.returncode, 0, r.stderr)
        a = self.run_data()["attempts"][0]
        self.assertEqual(a["status"], "exported")
        self.assertEqual(a["tools"], {"completed": 1, "failed": 1, "terminal": "agent.completed"})
        self.assertEqual(a["reviews"], [])
        folder = self.out / "attempt-0"
        for artifact in a["artifacts"].values():
            self.assertEqual(hashlib.sha256((folder / artifact["file"]).read_bytes()).hexdigest(), artifact["sha256"])
        self.assertEqual((folder / "web" / "index.html").read_bytes(), b"mock only")
        self.assertEqual(self.gen().returncode, 1)  # no clobber or duplicate submission
        self.assertEqual(self.repair().returncode, 1)  # exported != failed playtest
        for round_no in range(3):
            last = self.run_data()["attempts"][-1]
            self.assertEqual(last["number"], round_no)
            args = ["review", "--out", self.out, "--target", "static", "--input", "fail", "--first-frame", "pass",
                    "--restart", "not-tested", "--score-outcome", "not-tested", "--console-clean", "pass", "--web-sha256"]
            self.assertNotEqual(self.cmd(*args, "wrong").returncode, 0)
            self.assertEqual(self.run_data()["attempts"][-1]["reviews"], [])
            self.assertEqual(self.cmd(*args, last["artifacts"]["web"]["sha256"]).returncode, 1)
            self.assertEqual(self.repair().returncode, int(round_no == 2))
        self.assertEqual(self.run_data()["firstFailure"]["attempt"], 0)
        self.assertEqual(self.server.turns, 3)

    def test_terminal_failures_and_ambiguous_streams(self):
        for case, code in [("agent-error", "quota_exceeded"), ("cancelled", "agent.cancelled"),
                           ("eof", "sse-ended-without-terminal"), ("expired", "http-409"), ("no-tool", "no-completed-tool")]:
            with self.subTest(case=case):
                self.out = self.out.with_name(case)
                self.assertEqual(self.gen(case).returncode, 1)
                a = self.run_data()["attempts"][0]
                self.assertEqual(a["error"], code)
                self.assertEqual(a.get("cancel"), "requested" if case in ("eof", "expired") else None)
                self.assertFalse(any(p.endswith("/build") for _, p in self.server.calls))
                if case != "no-tool":
                    self.assertEqual(self.repair().returncode, 1)
                self.server.turns = 0

    def test_timeout_under_heartbeat(self):
        start = time.monotonic()
        self.assertNotEqual(self.gen("heartbeat", timeout=1).returncode, 0)
        self.assertLess(time.monotonic() - start, 3)
        a = self.run_data()["attempts"][0]
        self.assertEqual((a["error"], a["cancel"]), ("deadline", "requested"))
        self.assertEqual(self.server.turns, 1)

    def test_before_turn_guards(self):
        for case, code in [("mismatch", "session-model-mismatch"), ("unmarked", "mock-marker-required")]:
            self.out = self.out.with_name(case)
            self.assertNotEqual(self.gen(case).returncode, 0)
            self.assertEqual(self.run_data()["attempts"][0]["error"], code)
        self.assertNotEqual(self.cmd("generate", "--base", self.url, "--out", self.out, "--provider", "x", "--model", "y").returncode, 0)
        self.assertEqual(self.server.turns, 0)

    def test_build_failure_and_repair(self):
        self.assertNotEqual(self.gen("bad-build").returncode, 0)
        a = self.run_data()["attempts"][0]
        self.assertEqual((a["stage"], a["error"]), ("web-build", "missing-build-entry"))
        self.server.case = "normal"
        self.assertEqual(self.repair().returncode, 0)
        data = self.run_data()
        self.assertEqual(data["firstFailure"]["code"], "missing-build-entry")
        self.assertEqual(data["attempts"][1]["status"], "exported")

    def test_invalid_zip(self):
        self.assertNotEqual(self.gen("unsafe-zip").returncode, 0)
        a = self.run_data()["attempts"][0]
        self.assertEqual((a["stage"], a["error"]), ("web-build", "unsafe-zip"))
        self.assertFalse((self.out / "attempt-0" / "web").exists())
        self.assertEqual(a["artifacts"], {})

    def test_synthetic_browser_driver_failure_can_authorize_repair(self):
        self.assertEqual(self.gen().returncode, 0)
        # Test the wrapper contract only. This fixture is NOT a real browser.
        binaries = self.out.parent / "bin"
        binaries.mkdir()
        driver = binaries / "node"
        driver.write_text("#!/bin/sh\n[ -z \"$YX_WORKBENCH_PASSWORD\" ] || exit 99\necho 'Step 2 failed: tap #gate-mid' >&2\nexit 1\n")
        driver.chmod(0o700)
        case = self.out.parent / "case.json"
        case.write_text("[]")
        r = self.cmd("browser", "--out", self.out, "--case", case, path=str(binaries))
        self.assertEqual(r.returncode, 1)
        b = self.run_data()["attempts"][0]["browser"]
        self.assertEqual((b["result"], b["caseSha256"], b["code"]), ("fail", hashlib.sha256(b"[]").hexdigest(), "browser-step-2"))
        self.assertEqual(self.server.turns, 1)
        self.assertEqual(self.repair().returncode, 0)

    def test_browser_checks_export_integrity_before_execution(self):
        self.assertEqual(self.gen().returncode, 0)
        (self.out / "attempt-0" / "web" / "index.html").write_bytes(b"changed")
        r = self.cmd("browser", "--out", self.out, "--case", "unused.json")
        self.assertIn(b"web-files-changed", r.stderr)
        self.assertNotIn("browser", self.run_data()["attempts"][0])
        self.assertEqual(self.server.turns, 1)

    def test_models_and_auth_scope(self):
        result = self.cmd("models", "--base", self.url)
        self.assertEqual(json.loads(result.stdout), [REF])
        self.server.auth = "Bearer fake-bearer"
        result = self.cmd("models", "--base", self.server.origin, "--token-env", "FAKE_DAEMON_TOKEN")
        self.assertEqual(json.loads(result.stdout), [REF])
        count = len(self.server.calls)
        for base in (self.url, "http://example.invalid/api", "http://user:pass@127.0.0.1/api", "http://localhost/api"):
            self.assertNotEqual(self.cmd("models", "--base", base, "--token-env", "FAKE_DAEMON_TOKEN").returncode, 0)
        self.assertEqual(len(self.server.calls), count)


if __name__ == "__main__":
    unittest.main()

"""Small client for the local production daemon. No provider SDK or credentials."""
import base64
import contextlib
import http.client
import ipaddress
import json
import re
import signal
from urllib.parse import urlencode, urlsplit


class Failure(Exception):
    """Only fixed local categories / HTTP status codes may cross into evidence."""


def check(condition, code="invalid-response"):
    if not condition:
        raise Failure(code)


@contextlib.contextmanager
def deadline(seconds):
    # Linux CLI, main thread. A socket idle timeout alone does not bound a
    # heartbeat stream, or a peer trickling a single unfinished line/header.
    def expired(*_):
        raise Failure("deadline")

    old = signal.signal(signal.SIGALRM, expired)
    signal.setitimer(signal.ITIMER_REAL, seconds)
    try:
        yield
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, old)


def parse_json(raw):
    try:
        result = json.loads(raw)
    except (ValueError, UnicodeError, RecursionError):
        raise Failure("invalid-json") from None
    check(isinstance(result, dict))
    return result


ID = re.compile(r"[a-zA-Z0-9_-]{1,128}\Z")
MODEL = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9._/:@+\-]{0,254}\Z")
ERROR_CODES = set("model_not_configured authentication_failed access_denied quota_exceeded rate_limited invalid_request model_unavailable provider_unavailable dns_error connection_refused connection_reset timeout tls_error stream_error network_error runtime_incompatible runtime_probe_failed".split())
ZIP_LIMIT = 64 << 20


def resource_id(value):
    check(isinstance(value, str) and ID.fullmatch(value), "invalid-resource-id")
    return value


def address(value):
    # Do not accept credentials in addresses, forward tokens to redirects, use
    # inherited proxies or search a local data directory for a daemon token.
    try:
        u = urlsplit(value)
        check(u.scheme in ("http", "https") and u.username is None and u.password is None
              and not u.query and not u.fragment and u.path.rstrip("/") in ("", "/api"), "invalid-local-base")
        check(u.hostname and "%" not in u.hostname and ipaddress.ip_address(u.hostname).is_loopback, "invalid-local-base")
        _ = u.port
    except (ValueError, TypeError):
        raise Failure("invalid-local-base") from None
    return u


class Client:
    def __init__(self, base, token, timeout, password=None):
        self.url = address(base)
        self.origin = f"{self.url.scheme}://{self.url.netloc}"
        self.base = self.origin + self.url.path.rstrip("/")
        self.timeout = timeout
        self.simulation = False
        self.headers = {"Origin": self.origin}
        if password:
            check(self.url.path.rstrip("/") == "/api" and not token, "invalid-basic-target")
            self.headers["Authorization"] = "Basic " + base64.b64encode(("yx:" + password).encode()).decode()
        if token:
            check(not self.url.path.rstrip("/"), "daemon-token-requires-daemon-root")
            check(token.isascii() and token.isprintable() and not any(c.isspace() for c in token), "invalid-daemon-token")
            self.headers["Authorization"] = "Bearer " + token
        self.version = "0"  # Fresh project. A conversation snapshot supplies subsequent versions.

    @contextlib.contextmanager
    def response(self, method, path, status, mime, body=None, timeout=None):
        seconds = self.timeout if timeout is None else timeout
        factory = http.client.HTTPSConnection if self.url.scheme == "https" else http.client.HTTPConnection
        conn = factory(self.url.hostname, self.url.port, timeout=seconds)
        headers = {**self.headers, "Accept": mime}
        if body is not None:
            headers["Content-Type"] = "application/json"
        if path.startswith("/projects/") and method != "GET":
            headers["x-workspace-version"] = self.version
        try:
            with deadline(seconds):
                conn.request(method, self.url.path.rstrip("/") + path,
                             None if body is None else json.dumps(body).encode(), headers)
                with conn.getresponse() as response:
                    if self.simulation:
                        check(response.getheader("X-YX-Simulation") == "1", "mock-marker-required")
                    if response.status == 409 and path.endswith("/build"):
                        # Busy/stale-workspace errors also use 409. Only known,
                        # actionable build diagnostics can authorize a repair.
                        msg = parse_json(response.read(4096)).get("error")
                        if msg in ("Project has no build script or static index.html yet",
                                   "Projects with package.json need a non-empty scripts.build command before publishing",
                                   "Build completed but did not produce a static index.html in dist, build, or out",
                                   "package.json is not valid JSON"):
                            raise Failure("missing-build-entry")
                    check(response.status == status, f"http-{response.status}")
                    check(response.headers.get_content_type() == mime, "unexpected-content-type")
                    yield response
        except TimeoutError:
            raise Failure("deadline") from None
        except (OSError, http.client.HTTPException):
            raise Failure("connection-lost") from None
        finally:
            conn.close()

    def obj(self, method, path, body=None, status=200, timeout=None):
        with self.response(method, path, status, "application/json", body, timeout) as response:
            data = response.read((16 << 20) + 1)
            check(len(data) <= 16 << 20, "response-too-large")
            if method == "GET" and "/conversations/" in path:
                version = response.getheader("x-workspace-version")
                if version is not None:
                    self.version = resource_id(version)
            return parse_json(data)

    def models(self):
        models = self.obj("GET", "/models").get("models")
        check(isinstance(models, list))
        return [{"provider": m["provider"], "id": m["id"]} for m in models if isinstance(m, dict)
                and isinstance(m.get("provider"), str) and ID.fullmatch(m["provider"])
                and isinstance(m.get("id"), str) and MODEL.fullmatch(m["id"])]

    def wait(self, pid, cid, turn, cursor, epoch, stats):
        path = f"/projects/{pid}/events?" + urlencode({"cursor": cursor, "epoch": epoch})
        with self.response("GET", path, 200, "text/event-stream") as response:
            for event in events(response):
                check(type(event.get("id")) is int and event["id"] > cursor, "bad-event-cursor")
                cursor = event["id"]
                if (event.get("projectId"), event.get("conversationId"), event.get("turnId")) != (pid, cid, turn):
                    continue
                kind, data = event.get("type"), event.get("data")
                check(isinstance(data, dict))
                if kind == "item.completed":
                    item = data.get("item")
                    check(isinstance(item, dict) and item.get("turnId") == turn)
                    if item.get("type") in ("dynamicToolCall", "mcpToolCall"):
                        status = item.get("status")
                        check(status in ("failed", "completed"), "invalid-tool-status")
                        stats[status] += 1
                if kind in ("agent.error", "agent.cancelled", "prompt.removed", "agent.completed"):
                    stats["terminal"] = kind
                    if kind != "agent.completed":
                        code = data.get("code")
                        raise Failure(code if isinstance(code, str) and code in ERROR_CODES else kind)
                    return
        raise Failure("sse-ended-without-terminal")


def events(response):
    # Daemon sends id/event/data plus a blank line. Comments are heartbeats, not state.
    fields = {}
    while True:
        line = response.readline((8 << 20) + 1)
        if not line:
            return
        check(len(line) <= 8 << 20 and line.endswith(b"\n"), "invalid-sse-line")
        line = line.rstrip(b"\r\n")
        if not line:
            if fields:
                event = parse_json(fields.get(b"data", b""))
                check(type(event.get("id")) is int and str(event["id"]).encode() == fields.get(b"id")
                      and isinstance(event.get("type"), str) and event["type"].encode() == fields.get(b"event"),
                      "invalid-sse-envelope")
                yield event
                fields = {}
        elif not line.startswith(b":"):
            name, _, value = line.partition(b":")
            check(name not in fields and name in (b"id", b"event", b"data"), "invalid-sse-envelope")
            fields[name] = value.removeprefix(b" ")

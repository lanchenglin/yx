"""Drive the actual Foldpost page in Chromium; no game internals or external server."""

import argparse
import hashlib
import functools
import json
import os
import shutil
import tempfile
import threading
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


FILES = {"/index.html": "text/html; charset=utf-8", "/paper.css": "text/css", "/post.js": "text/javascript"}


class PrintDesk(BaseHTTPRequestHandler):
    def __init__(self, *args, assets, **kwargs):
        self.assets = assets
        super().__init__(*args, **kwargs)

    def do_GET(self):
        path = urlsplit(self.path).path
        name = "/index.html" if path == "/" else path
        if name not in self.assets or self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", FILES[name])
        self.end_headers()
        self.wfile.write(self.assets[name])

    def log_message(self, *_):
        pass


@contextmanager
def serve(root, report):
    # Expose only the game, never project metadata, directory listings or symlinks.
    assets = {}
    for name in FILES:
        file = root / name[1:]
        check(file.is_file() and not file.is_symlink(), f"Missing regular file: {name}")
        assets[name] = file.read_bytes()
    report["sha256"] = {name[1:]: hashlib.sha256(data).hexdigest() for name, data in assets.items()}
    handler = functools.partial(PrintDesk, assets=assets)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/"
        finally:
            server.shutdown()
            thread.join()


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def play(browser, url, output, report):
    context = browser.new_context(viewport={"width": 390, "height": 740}, has_touch=True,
                                  is_mobile=True, device_scale_factor=1, service_workers="block")
    page = context.new_page()
    cdp = context.new_cdp_session(page)
    errors = report["errors"]
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.on("requestfailed", lambda req: errors.append(f"{req.method} {urlsplit(req.url).path}: {req.failure}"))
    page.on("response", lambda res: errors.append(f"HTTP {res.status}: {urlsplit(res.url).path}") if res.status >= 400 else None)
    origin = urlsplit(url).netloc
    context.route("**/*", lambda route: route.continue_() if urlsplit(route.request.url).netloc == origin else route.abort())

    def snapshot(label, score, letter, note=None):
        item = {key: page.locator("#" + key).inner_text() for key in ("score", "letter", "feedback")}
        item["stamp"] = page.locator("#stamp").get_attribute("transform")
        item["echo"] = page.locator("#echo").get_attribute("transform")
        item["seal"] = page.locator("#seal").get_attribute("transform")
        report["steps"][label] = item
        check((item["score"], item["letter"]) == (str(score), f"{letter} / 5"), f"{label}: {item}")
        if note:
            check(note in item["feedback"], f"{label}: {item}")
        check(not errors, f"Browser errors: {errors}")
        return item

    def touch(kind, *points):
        cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": list(points)})
        # Wait for a paint, including any coalesced pointermove.
        page.evaluate("() => new Promise(done => requestAnimationFrame(done))")

    sheet = page.locator("#sheet")

    def position(x, y, finger=1):
        rect = sheet.bounding_box()
        return {"x": rect["x"] + x * rect["width"] / 360, "y": rect["y"] + y * rect["height"] / 244, "id": finger}

    def tap(x, y):
        touch("touchStart", position(x, y))
        touch("touchEnd")

    try:
        page.goto(url)
        check(page.title() == "Foldpost", "Wrong document")
        check(sheet.is_visible() and page.locator("#seal").bounding_box()["width"] > 25, "Game board not painted")
        check(page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "Horizontal overflow")
        first = snapshot("first", 0, 1)
        page.screenshot(path=output / "first.png")

        tap(297, 79)  # Receiver is not an input surface.
        check(snapshot("right page ignored", 0, 1) == first, "Input on the right page")
        touch("touchStart", position(90, 122))
        touch("touchMove", position(63, 79))
        moved = snapshot("drag", 0, 1)
        check(moved["echo"] != first["echo"], "Reflection did not move during drag")
        touch("touchCancel")
        check(snapshot("cancel", 0, 1) == first, "Cancel consumed a letter or left ghost ink")
        touch("touchStart", position(90, 122))
        touch("touchMove", position(63, 79))
        touch("touchStart", position(63, 79), position(135, 165, 2))
        snapshot("second finger ignored", 0, 1)
        touch("touchEnd")
        snapshot("pinpoint", 2, 2, "Pinpoint +2")
        tap(120, 158)  # 13 units from the second seal.
        snapshot("near", 3, 3, "In register +1")
        tap(90, 122)
        snapshot("miss", 3, 4, "Off register +0")
        tap(95, 106)
        tap(144, 62)
        won = snapshot("complete", 7, 5, "Shift complete: 7 / 10")
        page.screenshot(path=output / "complete.png")
        tap(144, 62)
        check(snapshot("locked", 7, 5) == won, "Input after completion")
        page.get_by_role("button", name="New shift").tap()
        check(snapshot("reset", 0, 1) == first, "Reset differs from initial frame")
        tap(63, 79)
        snapshot("replayed", 2, 2)
        page.get_by_role("button", name="New shift").click()
        sheet.focus()
        sheet.press("ArrowLeft")
        check(snapshot("keyboard aim", 0, 1)["stamp"] != first["stamp"], "Keyboard did not move stamp")
        sheet.press("Space")
        snapshot("keyboard print", 0, 2)
    except Exception:
        if not page.is_closed():
            page.screenshot(path=output / "failure.png", timeout=3000)
        raise
    finally:
        context.close()


def main():
    repo = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=repo / "resources/examples/yx-templates/foldpost/files",
                        help="static project root; can be a Remix workspace or exported directory")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH") or shutil.which("google-chrome") or shutil.which("chromium"))
    parser.add_argument("--output-parent", type=Path, help="existing directory for a unique result folder")
    args = parser.parse_args()
    output = Path(tempfile.mkdtemp(prefix="foldpost-smoke-", dir=args.output_parent))
    print(f"Results: {output}", flush=True)
    report = {"template": "yx-foldpost-v1", "steps": {}, "errors": [], "passed": False}
    try:
        with serve(args.root.resolve(), report) as url, sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.chrome, chromium_sandbox=True, args=[
                "--disable-background-networking", "--no-proxy-server",
                "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
            ])
            try:
                report["browser"] = browser.version
                play(browser, url, output, report)
                report["passed"] = True
            finally:
                browser.close()
    except Exception as error:
        report["failure"] = str(error)
        raise
    finally:
        (output / "result.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    print(f"PASS: {len(report['steps'])} browser checkpoints, no page or console errors")


if __name__ == "__main__":
    main()

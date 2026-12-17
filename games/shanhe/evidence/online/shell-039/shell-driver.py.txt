"""The web page around the game, on the real Creator export.

What the browser shows in its tab and around the canvas — the title, the description, the
theme colour, the icon — and what is on screen while the engine loads. One page load, no input.
Run with an existing Playwright interpreter; serve only the exported web-mobile folder.
"""
import argparse
import json
import time
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

PROBE = "() => globalThis.cc?.director?.getScene()?.getChildByName('Canvas')?.getComponent('ShanheGame')?.getSnapshot()"
SHELL = """async () => {
  const icon = document.querySelector('link[rel~="icon"]');
  let served = null;
  if (icon) {
    const reply = await fetch(icon.href);
    const text = await reply.text();
    served = { status: reply.status, contentType: reply.headers.get('content-type'), bytes: text.length,
      colours: [...new Set((text.match(/#[0-9a-f]{6}/gi) || []).map(colour => colour.toUpperCase()))].sort(),
      bars: (text.match(/<rect [^>]*rx="1"\\/>/g) || []).length };
  }
  return { title: document.title, description: document.querySelector('meta[name="description"]')?.content ?? null,
    themeColor: document.querySelector('meta[name="theme-color"]')?.content ?? null,
    bodyBackground: getComputedStyle(document.body).backgroundColor,
    icon: icon ? { href: icon.getAttribute('href'), type: icon.type, sameOrigin: new URL(icon.href).origin === location.origin, served } : null };
}"""
RUNNING = f"() => {{ const s = ({PROBE})(); return !!(s && s.phase); }}"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=43146)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(exist_ok=False, parents=True)
    origin = f'http://127.0.0.1:{args.port}'
    receipt = {'status': 'failed', 'checks': [], 'runtimeErrors': [], 'offOrigin': [], 'moments': [], 'shell': None,
               'device': 'Chrome touch emulation, not a physical phone', 'platform': 'web-mobile'}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', chromium_sandbox=True,
                                     args=['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        context = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1,
                                      is_mobile=True, has_touch=True, locale='zh-CN', service_workers='block')

        def route(request):
            url = urlsplit(request.request.url)
            if (url.scheme == 'http' and url.netloc == urlsplit(origin).netloc) or url.scheme in ('data', 'blob'):
                request.continue_()
            else:
                receipt['offOrigin'].append(request.request.url)
                request.abort()
        context.route('**/*', route)
        page = context.new_page()
        page.on('pageerror', lambda e: receipt['runtimeErrors'].append(str(e)))
        page.on('console', lambda m: receipt['runtimeErrors'].append(m.text) if m.type == 'error' else None)

        def check(name, condition):
            if not condition:
                raise AssertionError(name)
            receipt['checks'].append(name)

        try:
            # The load itself: what is on screen at fixed moments, for the record.
            started = time.monotonic()
            page.goto(origin, wait_until='commit')
            for name, delay in (('commit', 0), ('after-500ms', 0.5), ('after-2000ms', 2.0)):
                if delay:
                    page.wait_for_timeout(int(delay * 1000))
                running = page.evaluate(RUNNING)
                receipt['moments'].append({'at': name, 'ms': round((time.monotonic() - started) * 1000), 'gameRunning': running})
                page.screenshot(path=str(args.out / f'load-{len(receipt["moments"])}-{name}.png'))
            page.wait_for_function(f'() => {{const s = ({PROBE})(); return s && s.phase === "playing";}}', timeout=60000)
            receipt['firstPlayingMs'] = round((time.monotonic() - started) * 1000)
            page.wait_for_timeout(400)
            page.screenshot(path=str(args.out / 'loaded.png'))
            receipt['shell'] = page.evaluate(SHELL)
            shell = receipt['shell']
            icon = shell['icon']
            served = icon['served'] if icon else None
            check('the tab is named after the game', shell['title'] == '山河起业')
            check('the page says what the game is', bool(shell['description']) and shell['description'].startswith('山河起业'))
            check('the browser chrome takes the colour of the page behind the game',
                  shell['themeColor'] == '#333333' and shell['bodyBackground'] == 'rgb(51, 51, 51)')
            check('the tab icon is the seal of the header, served as an image from the same origin', bool(icon) and icon['sameOrigin']
                  and served['status'] == 200 and 'image/svg+xml' in served['contentType'] and served['colours'] == ['#A74838', '#FFFAF0'] and served['bars'] == 4)
            check('the game runs from the custom page', page.evaluate(f'() => ({PROBE})().phase') == 'playing')
            # The icon as the browser draws it, for the record.
            if icon:
                icon_page = context.new_page()
                icon_page.set_viewport_size({'width': 96, 'height': 96})
                # Drawn through an image element at three times the tab size; the file alone would fill the viewport.
                icon_page.set_content(f'<body style="margin:0;background:#333"><img src="{origin}/{icon["href"]}" width="96" height="96"></body>')
                icon_page.wait_for_timeout(200)
                icon_page.screenshot(path=str(args.out / 'icon.png'))
                icon_page.close()
            check('no runtime errors', not receipt['runtimeErrors'])
            check('no external requests', not receipt['offOrigin'])
            receipt['status'] = 'passed'
        except Exception as error:
            receipt['error'] = str(error)
            try:
                receipt['shellAtFailure'] = page.evaluate(SHELL)
            except Exception:
                pass
        finally:
            (args.out / 'receipt.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
            browser.close()
    print(json.dumps({'status': receipt['status'], 'checks': len(receipt['checks']), 'error': receipt.get('error'), 'out': str(args.out)}, ensure_ascii=False))


if __name__ == '__main__':
    main()

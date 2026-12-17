"""The web page around the game, on the real Creator export.

What the browser shows in its tab and around the canvas — the title, the description, the
theme colour, the icon —, what is on screen while the engine loads, and (from 051) what a home
screen is given: the web app manifest and the pictures it and the page name (a picture that is
not there or does not decode fails a check of its own). One page load, no input. A picture is
drawn in a page of the server's own origin once the image is decoded (from 050; receipts:
iconDrawn, homeScreenIconDrawn).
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
  const sameOrigin = href => new URL(href, location.href).origin === location.origin;
  const icon = document.querySelector('link[rel~="icon"]');
  let served = null;
  if (icon) {
    const reply = await fetch(icon.href);
    const text = await reply.text();
    served = { status: reply.status, contentType: reply.headers.get('content-type'), bytes: text.length,
      colours: [...new Set((text.match(/#[0-9a-f]{6}/gi) || []).map(colour => colour.toUpperCase()))].sort(),
      bars: (text.match(/<rect [^>]*rx="1"\\/>/g) || []).length };
  }
  // From 051: what a home screen is given, read the way the browser reads it. The manifest is fetched and parsed; the icon
  // the page names for Apple and every picture of the manifest are fetched and decoded, and each is drawn to a canvas to
  // ask what four places show, in the units of the tab icon (64 to the side): the middle of the middle stroke (32, 32), the
  // seal a little inside its top-left corner (8, 8), the very corner (1, 1), and the top of the middle stroke (32, 16) —
  // which the picture made for a launcher that cuts its own shape out of it leaves to the seal.
  const shown = (image, x, y) => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = image.naturalWidth;
    const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
    return [...context.getImageData(Math.round(x / 64 * image.naturalWidth), Math.round(y / 64 * image.naturalHeight), 1, 1).data]; };
  const link = rel => document.querySelector(`link[rel="${rel}"]`);
  let manifest = null;
  if (link('manifest')) {
    const reply = await fetch(link('manifest').href);
    manifest = { href: link('manifest').getAttribute('href'), sameOrigin: sameOrigin(link('manifest').href), status: reply.status,
      contentType: reply.headers.get('content-type'), data: reply.ok ? await reply.json() : null };
  }
  const pictures = [];
  const asked = [{ href: link('apple-touch-icon')?.getAttribute('href') ?? null, kind: 'apple-touch-icon' },
                 ...((manifest?.data?.icons || []).map(icon => ({ href: icon.src, kind: icon.purpose, sizes: icon.sizes })))];
  for (const one of asked) {
    if (!one.href) continue;
    // A picture that is not there or does not decode is kept with what went wrong (error), not dropped: the page says so on a check of its own.
    const image = new Image();
    let error = null;
    try {
      image.src = new URL(one.href, location.href).href;
      await image.decode();
    } catch (problem) { error = String(problem); }
    const reply = await fetch(image.src || one.href);
    pictures.push({ kind: one.kind, href: one.href, sameOrigin: sameOrigin(one.href), status: reply.status, contentType: reply.headers.get('content-type'),
      width: image.naturalWidth, height: image.naturalHeight, error,
      ...(error ? {} : { middle: shown(image, 32, 32), seal: shown(image, 8, 8), corner: shown(image, 1, 1), stroke: shown(image, 32, 16) }) });
  }
  return { title: document.title, description: document.querySelector('meta[name="description"]')?.content ?? null,
    themeColor: document.querySelector('meta[name="theme-color"]')?.content ?? null,
    bodyBackground: getComputedStyle(document.body).backgroundColor,
    icon: icon ? { href: icon.getAttribute('href'), type: icon.type, sameOrigin: sameOrigin(icon.href), served } : null,
    manifest, pictures };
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

        def drawn_page(href, name):
            # An image of the page as the browser draws it, for the record. The page is of the server's own origin (its html
            # is answered here; the server is not asked) and the picture is taken once the image is decoded. Drawn through an
            # image element at three times the tab size; the file alone would fill the viewport. From 050: a page written
            # without an origin (set_content, until 049) had its image stopped by the browser on the game server, which sends
            # the file with "X-Content-Type-Options: nosniff" (net::ERR_BLOCKED_BY_ORB): the picture of the main preview was
            # an empty frame, 200 ms on or later, while the static server's showed the seal.
            icon_page = context.new_page()
            icon_page.set_viewport_size({'width': 96, 'height': 96})
            html = f'<body style="margin:0;background:#333"><img src="{origin}/{href}" width="96" height="96"></body>'
            icon_page.route('**/__icon-of-the-shell-driver',
                            lambda asked: asked.fulfill(status=200, content_type='text/html; charset=utf-8', body=html))
            icon_page.goto(f'{origin}/__icon-of-the-shell-driver')
            icon_page.wait_for_function('() => { const image = document.querySelector("img"); return !!image && image.complete && image.naturalWidth > 0; }',
                                        timeout=15000)
            assert icon_page.evaluate('async () => { await document.querySelector("img").decode(); return true; }'), f'{href} was not decoded'
            size = icon_page.evaluate('() => { const image = document.querySelector("img"); return [image.naturalWidth, image.naturalHeight]; }')
            icon_page.screenshot(path=str(args.out / f'{name}.png'))
            icon_page.close()
            return size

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
            # From 051: what a home screen is given. The colours are the icon's own, opaque: the seal's red and the paper's white;
            # the corner of a picture that shows the rounded seal on nothing shows nothing.
            RED, PAPER, CLEAR = [167, 72, 56, 255], [255, 250, 240, 255], [0, 0, 0, 0]
            app, pictures = shell['manifest'], shell['pictures']
            check('the page names a web app manifest, served as JSON from the same origin: the game by its name, in a window of its own, over the colour behind the game, with three pictures',
                  bool(app) and app['href'] == 'manifest.json' and app['sameOrigin'] and app['status'] == 200 and 'json' in app['contentType'] and bool(app['data'])
                  and sorted(app['data']) == ['background_color', 'description', 'display', 'icons', 'name', 'short_name', 'theme_color']
                  and app['data']['name'] == app['data']['short_name'] == shell['title'] and app['data']['description'] == shell['description']
                  and app['data']['display'] == 'standalone' and app['data']['background_color'] == app['data']['theme_color'] == shell['themeColor']
                  and [(picture['src'], picture['sizes'], picture['purpose']) for picture in app['data']['icons']]
                  == [('icon-192.png', '192x192', 'any'), ('icon-512.png', '512x512', 'any'), ('icon-maskable-512.png', '512x512', 'maskable')])
            check('the four home-screen pictures the page names are fetched and decoded, and what they show is read',
                  len(pictures) == 4 and all(picture['error'] is None and picture['status'] == 200 and 'width' in picture for picture in pictures))

            def drawn(picture, size):
                # A picture of the seal at `size`: fetched from the same origin as a PNG, decoded to that size, the white of the
                # strokes in the middle of the middle stroke and the red of the seal a little inside its corner.
                return (picture['sameOrigin'] and picture['status'] == 200 and 'image/png' in picture['contentType']
                        and [picture['width'], picture['height']] == [size, size] and picture['middle'] == PAPER and picture['seal'] == RED)

            def of_kind(kind):
                return [picture for picture in pictures if picture['kind'] == kind]
            apple, plain, maskable = of_kind('apple-touch-icon'), of_kind('any'), of_kind('maskable')
            check('the home-screen icon the page names for Apple is the seal at 180 by 180, opaque from corner to corner (the system rounds the corners itself)',
                  len(apple) == 1 and apple[0]['href'] == 'apple-touch-icon.png' and drawn(apple[0], 180) and apple[0]['corner'] == RED and apple[0]['stroke'] == PAPER)
            check('every picture of the manifest is the seal at the size it declares: the rounded seal on nothing, and one with the strokes made smaller for a launcher that cuts its own shape out of it',
                  len(plain) == 2 and sorted(picture['width'] for picture in plain) == [192, 512]
                  and all(drawn(picture, picture['width']) and picture['corner'] == CLEAR and picture['stroke'] == PAPER for picture in plain)
                  and len(maskable) == 1 and drawn(maskable[0], 512) and maskable[0]['corner'] == RED and maskable[0]['stroke'] == RED)
            check('the game runs from the custom page', page.evaluate(f'() => ({PROBE})().phase') == 'playing')
            # The icons as the browser draws them, for the record.
            if icon:
                receipt['iconDrawn'] = drawn_page(icon['href'], 'icon')
            if len(apple) == 1:
                receipt['homeScreenIconDrawn'] = drawn_page(apple[0]['href'], 'home-screen-icon')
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
    # From 054: the exit status says how the run ended, as the receipts do — until 053 a run that failed left 0, and a script that ran
    # one driver after another went on.
    raise SystemExit(0 if receipt['status'] == 'passed' else 1)


if __name__ == '__main__':
    main()

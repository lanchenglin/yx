#!/usr/bin/env python3
"""Exercise a new, disposable Compose project, never an existing workbench."""
import base64
import hashlib
import http.client
import io
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[2]
project = 'yx03-smoke-' + secrets.token_hex(8)
with socket.socket() as s:
    s.bind(('127.0.0.1', 0))
    port = s.getsockname()[1]
origin = f'http://127.0.0.1:{port}'
env = {**os.environ, 'YX_PORT': str(port)}
compose = ['docker', 'compose', '--env-file', '/dev/null', '-f', str(ROOT / 'compose.yaml'), '-p', project]


def dc(*args, capture=False):
    p = subprocess.run([*compose, *args], env=env, cwd=ROOT, check=True,
                       stdout=subprocess.PIPE if capture else sys.stderr)
    return p.stdout.decode().strip() if capture else None


def inspect(service, field):
    return subprocess.check_output(['docker', 'inspect', '-f', field, dc('ps', '-q', service, capture=True)], text=True).strip()


def check(ok, label):
    if not ok:
        raise RuntimeError(label)


def request(path, method='GET', payload=None, status=200, **extra):
    headers = {'Authorization': auth, **extra}
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=30)
    if payload is not None:
        headers['Content-Type'] = 'application/json'
    try:
        conn.request(method, path, None if payload is None else json.dumps(payload), headers)
        resp = conn.getresponse()
        check(resp.status == status, f'{method} {path}: expected {status}, got {resp.status}')
        check(resp.getheader('X-Content-Type-Options') == 'nosniff', 'no MIME sniffing')
        return resp.read()
    finally:
        conn.close()


def api(path, method='GET', payload=None, status=200):
    return json.loads(request('/api' + path, method, payload, status, Origin=origin))


if __name__ == '__main__':
    # A random project + explicit file/port; no reuse or deletion of the operator's volume.
    check(not dc('ps', '-aq', capture=True), 'Compose project collision')
    for name in ['access', 'data']:
        check(subprocess.run(['docker', 'volume', 'inspect', f'{project}_{name}'], capture_output=True).returncode != 0,
              'existing named volume')
    print(f'Smoke project: {project}, local port: {port}', file=sys.stderr)
    try:
        dc('config', '--quiet')
        args = [a for k in ('HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY') if env.get(k) for a in ('--build-arg', k)]
        dc('build', *args)
        dc('up', '--no-build', '-d', '--wait', '--wait-timeout', '240')
        old = {k: dc('ps', '-q', k, capture=True) for k in ('daemon', 'gateway')}
        check(json.loads(inspect('daemon', '{{json .HostConfig.PortBindings}}')) in [None, {}], 'daemon port published')
        check(json.loads(inspect('gateway', '{{json .HostConfig.PortBindings}}')) ==
              {'8080/tcp': [{'HostIp': '127.0.0.1', 'HostPort': str(port)}]}, 'non-loopback publication')
        dc('exec', '-T', '-u', 'node', 'daemon', 'sh', '-ec',
           'test ! -r /run/yx-access/daemon; test ! -r /run/yx-access/password; '
           'grep -Eq "^Uid:[[:space:]]+1000[[:space:]]+1000" /proc/1/status; '
           'grep -Eq "^CapEff:[[:space:]]+0+$" /proc/1/status; test ! -e /var/run/docker.sock')
        dc('exec', '-T', 'gateway', 'node', '-e',
           "fetch('http://daemon:43110/projects').then(r=>process.exit(r.status === 401 ? 0 : 1))")
        pw = dc('exec', '-T', 'gateway', 'cat', '/run/yx-access/password', capture=True)
        auth = 'Basic ' + base64.b64encode(('yx:' + pw).encode()).decode()
        request('/api/projects', status=401, Authorization='')
        request('/api/projects', status=403, Host='invalid')
        for origin_header in ({}, {'Origin': 'null'}, {'Origin': 'http://127.0.0.1:1'}):
            request('/api/projects', 'POST', {}, status=403, **origin_header)
        request('/api/projects', status=403, **{'Sec-Fetch-Dest': 'iframe'})
        request('/web-game-host.html', status=404)
        check(api('/projects') == [], 'initial projects not empty')
        html = request('/').decode()
        asset = re.search(r'<script[^>]+src="\.?(/assets/[^"/]+\.js)"', html)
        check(asset and request(asset[1]) and 'id="root"' in html, 'workbench entry and built module')
        api('/settings/onboarding', 'PUT', {'status': 'skipped', 'step': 'connect'})
        game = api('/projects', 'POST', {'name': project, 'type': 'web-game'}, status=201)
        base = '/projects/' + game['id']
        conv = api(base + '/conversations', 'POST', {}, status=201)['id']
        check(conv in [c['id'] for c in api(base + '/conversations')], 'new pending conversation')
        marker = 'persistence-marker.txt'
        api(base + '/files', 'POST', {'kind': 'file', 'name': marker}, status=201)
        api(base + '/files', 'POST', {'kind': 'file', 'name': 'vector.svg'}, status=201)
        request('/api' + base + '/files/raw?path=vector.svg', status=403)
        # The stream must yield actual event data without waiting for connection close.
        conn = http.client.HTTPConnection('127.0.0.1', port, timeout=5)
        try:
            conn.request('GET', '/api/projects/activity/events', headers={'Authorization': auth})
            stream = conn.getresponse()
            check(stream.status == 200 and stream.getheader('Content-Type') == 'text/event-stream', 'SSE media type')
            lines = [stream.readline() for _ in range(4)]
            check(b'event: activity\n' in lines and game['id'].encode() in b''.join(lines), 'live SSE activity snapshot')
        finally:
            conn.close()
        dc('down', '--timeout', '20')  # Retain the new project's volumes.
        dc('up', '--no-build', '-d', '--wait', '--wait-timeout', '240')
        check(all(dc('ps', '-q', name, capture=True) != cid for name, cid in old.items()), 'containers not recreated')
        check(api(base)['name'] == project and api('/projects')[0]['id'] == game['id'], 'restored project')
        # Upstream keeps an unsent conversation in memory; P0-03 sends no prompt.
        drafts = api(base + '/conversations')
        setting = api('/settings/onboarding')
        check((setting['status'], setting['step']) == ('skipped', 'connect'), 'restored setting')
        check(api(base + '/files/content?path=' + marker)['content'] == '', 'restored file')
        archive = request('/api' + base + '/export', 'POST', Origin=origin)
        with zipfile.ZipFile(io.BytesIO(archive)) as z:
            check(marker in z.namelist() and 'ohmygame.json' in z.namelist(), 'exported project contents')
        evidence = dict(compose_project=project, port=port, daemon_image=inspect('daemon', '{{.Image}}'),
                        project_id=game['id'], unsent_draft_restored=any(c['id'] == conv for c in drafts), empty_volume=True, recreated=True,
                        entry_js=asset[1], sse='activity snapshot', restored_onboarding=setting,
                        archive_bytes=len(archive), archive_sha256=hashlib.sha256(archive).hexdigest(),
                        marker=marker, boundaries='Basic 401; foreign Host/origin, missing write Origin, iframe 403; internal bearer 401; loopback gateway only')
    finally:
        dc('down', '-v', '--rmi', 'local', '--timeout', '20')
    print(json.dumps(evidence, indent=2))

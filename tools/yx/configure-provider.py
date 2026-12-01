#!/usr/bin/env python3
"""Register a language model on a trusted local workbench using current Claude env values."""
import argparse
import base64
import json
import os
import re
import sys
from urllib import error, parse, request


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def endpoint(raw):
    u = parse.urlsplit(raw)
    if u.scheme not in ('http', 'https') or not u.hostname or u.username is not None or u.password is not None or u.query or u.fragment:
        raise ValueError('Invalid provider base URL')
    path = u.path.rstrip('/')
    while path.endswith('/v1'):
        path = path[:-3]
    return parse.urlunsplit((u.scheme, u.netloc, path + '/v1', '', ''))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--base', required=True, help='Trusted local workbench URL ending in /api, or a standalone daemon root')
    p.add_argument('--model', default='gpt-6.2-sol')
    p.add_argument('--name', default='Custom game model')
    p.add_argument('--add-model', action='store_true', help='Append a missing language model to a compatible existing provider; do not replace its key or other models')
    a = p.parse_args()
    model = {'id': a.model, 'name': a.model, 'usages': {'language': True}, 'contextWindow': 128000,
             'maxTokens': 4096, 'reasoning': False, 'supportsImages': False}
    base = a.base.rstrip('/')
    u = parse.urlsplit(base)
    if u.scheme not in ('http', 'https') or u.hostname not in ('127.0.0.1', '::1') or u.username is not None or u.password is not None or u.path not in ('', '/api') or u.query or u.fragment:
        p.error('--base must point to a trusted numeric loopback address, optionally ending in /api')
    key = os.getenv('ANTHROPIC_AUTH_TOKEN') or os.getenv('ANTHROPIC_API_KEY')
    if not key or not os.getenv('ANTHROPIC_BASE_URL'):
        p.error('ANTHROPIC_BASE_URL and ANTHROPIC_AUTH_TOKEN (or ANTHROPIC_API_KEY) must be set')
    url = endpoint(os.environ['ANTHROPIC_BASE_URL'])
    h = {'Origin': parse.urlunsplit((u.scheme, u.netloc, '', '', '')), 'Accept': 'application/json'}
    # Send credentials to this local listener only, not a proxy or redirect target.
    token = os.getenv('OHMYGAME_DAEMON_TOKEN')
    password = os.getenv('YX_WORKBENCH_PASSWORD')
    if token and password:
        p.error('Set only the credential for the selected local endpoint')
    if password:
        if u.path != '/api':
            p.error('Workbench Basic authentication requires --base ending in /api')
        h['Authorization'] = 'Basic ' + base64.b64encode(('yx:' + password).encode()).decode('ascii')
    elif token:
        h['Authorization'] = 'Bearer ' + token
    op = request.build_opener(request.ProxyHandler({}), NoRedirect())

    def call(path, data=None):
        headers = dict(h)
        if data is not None:
            headers['Content-Type'] = 'application/json'
        req = request.Request(base + path, headers=headers, data=None if data is None else json.dumps(data).encode())
        with op.open(req, timeout=30) as r:
            return json.load(r)

    match = next((x for x in call('/settings/providers') if x['name'] == a.name), None)
    if match:
        pid = match['id']
        if not match.get('custom') or not re.fullmatch(r'custom-[\w-]+', pid):
            p.error('A non-custom provider already has this name')
        saved = call('/settings/models/providers/' + pid + '/custom')
        if saved['baseUrl'] != url or saved['api'] != 'openai-completions' or a.model in saved.get('hiddenModelIds', []) or not match.get('enabled'):
            p.error('Existing provider configuration differs; inspect it in Settings or choose a new --name')
        if a.model not in [m['id'] for m in saved['models']]:
            if not a.add_model:
                p.error('Model is missing; use --add-model to append it without replacing the provider')
            call('/settings/models/providers/' + pid + '/models/custom', model)
        # Do not rotate a stored key implicitly or overwrite any other models.
        print(pid)
        return
    data = {'name': a.name, 'api': 'openai-completions', 'baseUrl': url, 'authentication': 'api_key', 'apiKey': key,
            'models': [model]}
    pid = call('/settings/models/providers/custom', data)['id']
    if not re.fullmatch(r'custom-[\w-]+', pid):
        p.error('Workbench returned an unexpected provider ID')
    print(pid)


if __name__ == '__main__':
    try:
        main()
    except error.HTTPError as e:
        sys.exit(f'Workbench returned HTTP {e.code}; no response body or credentials printed.')
    except (OSError, ValueError, TypeError, KeyError) as e:
        sys.exit(f'Configuration failed ({type(e).__name__}); check endpoint, runtime environment and workbench.')

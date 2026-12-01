import contextlib
import importlib.util
import io
import json
import os
import sys
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('provider', Path(__file__).with_name('configure-provider.py'))
cli = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cli)


class ProviderTests(unittest.TestCase):
    def test_single_version_and_credential_free_url(self):
        self.assertEqual(cli.endpoint('https://test.invalid/service/v1/v1/'), 'https://test.invalid/service/v1')
        for url in ('https://user:pass@test.invalid', 'https://test.invalid?token=x', 'file:///tmp/conf'):
            with self.assertRaises(ValueError):
                cli.endpoint(url)

    def test_loopback_can_register_once_then_reuse_without_overwriting_key(self):
        posts = []
        auth_headers = []
        added = []

        class Handler(BaseHTTPRequestHandler):
            def send_json(self, status, obj):
                data = json.dumps(obj).encode()
                self.send_response(status)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_GET(self):
                auth_headers.append(self.headers['Authorization'])
                if self.path == '/api/settings/providers':
                    self.send_json(200, [{'id': 'custom-test', 'name': 'Custom game model', 'custom': True, 'enabled': True}] if posts else [])
                elif self.path == '/api/settings/models/providers/custom-test/custom':
                    self.send_json(200, {k:v for k,v in posts[0].items() if k != 'apiKey'})
                else:
                    self.send_error(404)

            def do_POST(self):
                auth_headers.append(self.headers['Authorization'])
                if self.path == '/api/settings/models/providers/custom-test/models/custom':
                    data = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                    added.append(data)
                    posts[0]['models'].append(data)
                    return self.send_json(201, {'models': posts[0]['models']})
                if self.path != '/api/settings/models/providers/custom':
                    return self.send_error(404)
                posts.append(json.loads(self.rfile.read(int(self.headers['Content-Length']))))
                self.send_json(201, {'id': 'custom-test'})

            def log_message(self, *_):
                pass

        with HTTPServer(('127.0.0.1', 0), Handler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                base = 'http://127.0.0.1:%s/api' % server.server_port
                env = {'ANTHROPIC_BASE_URL': 'https://test.invalid/v1/', 'ANTHROPIC_AUTH_TOKEN': 'model-fixture', 'YX_WORKBENCH_PASSWORD': 'pass'}
                out = io.StringIO()
                with patch.dict(os.environ, env, clear=True), patch.object(sys, 'argv', ['cli', '--base', base]), contextlib.redirect_stdout(out):
                    cli.main()
                    cli.main()
                    with patch.object(sys, 'argv', ['cli', '--base', base, '--model', 'gpt-6.2-astra']):
                        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                            cli.main()
                        sys.argv.append('--add-model')
                        cli.main()
                        cli.main()
                self.assertEqual(out.getvalue(), 'custom-test\n' * 4)
                self.assertEqual([m['id'] for m in added], ['gpt-6.2-astra'])
                self.assertNotIn('apiKey', added[0])
                self.assertEqual(len(posts), 1)
                self.assertEqual(posts[0]['apiKey'], 'model-fixture')
                self.assertEqual(posts[0]['models'][0]['id'], 'gpt-6.2-sol')
                self.assertEqual(set(auth_headers), {'Basic eXg6cGFzcw=='})
            finally:
                server.shutdown()
                thread.join()

    def test_refuses_nonlocal_target_before_reading_credentials(self):
        with patch.object(sys, 'argv', ['cli', '--base', 'https://test.invalid/api']), contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            cli.main()


if __name__ == '__main__':
    unittest.main()

"""Offline boundary tests. Real UDS/HTTP/SSE; formal mode uses only a loopback fake."""
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import socket
import socketserver
import stat
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import relay


WRITE = {'type': 'function', 'function': {'name': 'write', 'description': 'Write a file', 'strict': True,
         'parameters': {'type': 'object', 'properties': {'path': {'type': 'string'}, 'content': {'type': 'string'}},
                        'required': ['path', 'content'], 'additionalProperties': False}}}
BRIEF = 'Bell garden, round one.'


def payload(**updates):
    p = {'model': relay.MODEL, 'stream': True, 'store': False, 'stream_options': {'include_usage': True},
         'messages': [{'role': 'system', 'content': 'test'}, {'role': 'user', 'content': [{'type': 'text', 'text': BRIEF}]}],
         'tools': [WRITE], 'max_completion_tokens': 4096}
    return dict(p, **updates)


def wire(p=None, *, method='POST', path=relay.PATH, protocol='HTTP/1.1', extra='', body=None):
    data = body if body is not None else json.dumps(p if p is not None else payload()).encode()
    return (f'{method} {path} {protocol}\r\nHost: 127.0.0.1:43111\r\nContent-Type: application/json\r\n'
            f'Content-Length: {len(data)}\r\nAuthorization: Bearer inner-placeholder\r\n{extra}\r\n').encode() + data


def receive(sock):
    chunks = []
    try:
        while data := sock.recv(8192):
            chunks.append(data)
    except ConnectionResetError:
        pass
    return b''.join(chunks)


def status(raw):
    return int(raw.split(b' ', 2)[1])


def records(raw):
    assert raw.endswith(b'data: [DONE]\n\n')
    return [json.loads(line[6:]) for line in raw.splitlines() if line.startswith(b'data: ') and line != b'data: [DONE]']


def response(body, code='200 OK', mime='text/event-stream', headers=b''):
    return f'HTTP/1.1 {code}\r\nContent-Type: {mime}\r\n'.encode() + headers + b'Connection: close\r\n\r\n' + body


def event(delta, reason=None, **extras):
    return b'data: ' + json.dumps({'choices': [{'index': 0, 'delta': delta, 'finish_reason': reason}], **extras}).encode() + b'\n\n'


class Stub(socketserver.ThreadingTCPServer):
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, *args):
        # A rejected request deliberately closes the socket. Never log bodies.
        pass


@contextlib.contextmanager
def upstream(reply):
    requests = []

    class Handler(socketserver.StreamRequestHandler):
        def handle(self):
            self.request.settimeout(3)
            first = self.rfile.readline().strip()
            h = {}
            while (line := self.rfile.readline()) not in (b'', b'\r\n'):
                k, v = line.split(b':', 1)
                h[k.lower()] = v.strip()
            requests.append((first, h, json.loads(self.rfile.read(int(h[b'content-length'])))))
            if callable(reply):
                reply(self.request)
            else:
                self.request.sendall(reply)

    with Stub(('127.0.0.1', 0), Handler) as server:
        t = threading.Thread(target=server.serve_forever, args=(.01,), daemon=True)
        t.start()
        try:
            with mock.patch.dict(os.environ, {'ANTHROPIC_BASE_URL': f'http://127.0.0.1:{server.server_address[1]}/api/v1/v1/',
                                 'ANTHROPIC_AUTH_TOKEN': 'host-only-key', 'ANTHROPIC_API_KEY': 'fallback-only-key',
                                 'HTTP_PROXY': 'http://127.0.0.1:1', 'NO_PROXY': ''}, clear=True):
                yield requests
        finally:
            server.shutdown()
            t.join()


class RelayTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name, 'job', 'model.sock')

    def job(self, n=2, fixture=True, lifetime=5):
        return relay.JobRelay(self.path, fixture=fixture, max_requests=n, deadline=time.monotonic() + lifetime)

    def connect(self):
        sock = socket.socket(socket.AF_UNIX)
        sock.settimeout(3)
        sock.connect(str(self.path))
        return sock

    def send(self, data):
        with self.connect() as sock:
            sock.sendall(data)
            return receive(sock)

    def test_fixture_two_pi_rounds_without_provider_config(self):
        with mock.patch.object(relay, 'upstream_config', side_effect=AssertionError), self.job() as job:
            self.assertEqual(stat.S_IMODE(self.path.parent.stat().st_mode), 0o700)
            self.assertEqual(stat.S_IMODE(self.path.stat().st_mode), 0o600)
            p = payload(tools=[WRITE, {'type': 'function', 'function': {'name': 'sample', 'strict': False,
                               'parameters': {'type': 'object', 'properties': {'amount': {'type': 'number',
                               'exclusiveMinimum': 0, 'exclusiveMaximum': 10, 'multipleOf': .5}}}}}])
            first = records(self.send(wire(p)))
            self.assertEqual([e['choices'][0]['finish_reason'] for e in first], [None, None, 'tool_calls'])
            call, = first[1]['choices'][0]['delta']['tool_calls']
            call.pop('index')
            self.assertEqual(call['function']['name'], 'write')
            args = json.loads(call['function']['arguments'])
            self.assertEqual(args['path'], 'index.html')
            html = args['content']
            for text in ['fixture', 'id="score"', 'id="collect"', 'id="reset"', hashlib.sha256(BRIEF.encode()).hexdigest()[:16]]:
                self.assertIn(text, html)
            self.assertNotIn(BRIEF, html)
            p['messages'] += [{'role': 'assistant', 'content': None, 'tool_calls': [call]},
                              {'role': 'tool', 'content': 'Successfully wrote to index.html', 'tool_call_id': call['id']}]
            second = records(self.send(wire(p)))
            self.assertIn('fixture complete', second[1]['choices'][0]['delta']['content'])
            self.assertEqual(second[-1]['choices'][0]['finish_reason'], 'stop')
            self.assertEqual(status(self.send(wire(p))), 429)
            self.assertEqual(job.requests_used, 2)
        self.assertFalse(self.path.exists())
        self.assertEqual(job.requests_used, 2)

    def test_fixture_requires_declared_write_and_matching_result(self):
        with self.job(5) as job:
            for tools in [[], [{**WRITE, 'function': {**WRITE['function'], 'name': 'other'}}],
                          [{**WRITE, 'function': {**WRITE['function'], 'parameters': {'type': 'object'}}}]]:
                self.assertEqual(status(self.send(wire(payload(tools=tools)))), 502)
            r = records(self.send(wire(payload())))
            call = r[1]['choices'][0]['delta']['tool_calls'][0]
            p = payload()
            p['messages'].append({'role': 'tool', 'content': 'Successfully wrote to index.html', 'tool_call_id': call['id']})
            self.assertEqual(status(self.send(wire(p))), 502)
            self.assertEqual(job.requests_used, 5)

    def test_one_request_budget(self):
        with self.job(1) as job:
            self.assertEqual(status(self.send(wire())), 200)
            self.assertEqual(status(self.send(wire())), 429)
            self.assertEqual(job.requests_used, 1)

    def test_protocol_and_non_text_rejections_are_free(self):
        bad = [wire(method='GET'), wire(path='http://localhost' + relay.PATH), wire(path=relay.PATH + '?forward'),
               wire(protocol='HTTP/1.0'), wire(extra='Content-Length: 1\r\n'), wire(extra='Transfer-Encoding: chunked\r\n'),
               wire(extra='Content-Encoding: gzip\r\n'), wire(extra='Proxy-Authorization: dummy\r\n'),
               wire(body=b'{"model":"a","model":"b"}'), wire(body=b'[]'), wire(body=b'[' * 5000),
               wire().replace(b'127.0.0.1:43111', b'untrusted.invalid'),
               wire(extra='Long: ' + 'a' * relay.HEADER_BYTES + '\r\n'),
               wire().replace(b'Content-Length: ', b'Content-Length: 8888888;'),
               b'POST /v1/chat/completions HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: 1048577\r\n\r\n']
        bad += [wire(payload(**v)) for v in [{'stream': 1}, {'stream': False}, {'model': 'other'}, {'store': True},
                {'provider': {'order': ['elsewhere']}}, {'web_search_options': {}}, {'base_url': 'http://unused.invalid'},
                {'n': 10}, {'tool_choice': {'type': 'web_search'}}, {'tools': [{'type': 'file_search'}]},
                {'stream_options': {'include_usage': 1}}, {'temperature': True}, {'modalities': ['audio']},
                {'max_completion_tokens': 4097}, {'max_completion_tokens': 0}, {'max_completion_tokens': True},
                {'max_completion_tokens': 4096.0}, {'max_tokens': 8}, {'tools': [{**WRITE, 'function': {**WRITE['function'],
                   'parameters': {'type': 'object', 'properties': {'p': {'$ref': 'https://unused.invalid/s'}}}}}]}]]
        for part in [{'type': 'image_url', 'image_url': {'url': 'https://unused.invalid/img'}},
                     {'type': 'file', 'file': {'file_id': 'id'}}, {'type': 'text', 'text': 'ok', 'file_id': 'other'}]:
            bad.append(wire(payload(messages=[{'role': 'user', 'content': [part]}])))
        with self.job(1) as job:
            for i, req in enumerate(bad):
                with self.subTest(case=i):
                    answer = self.send(req)
                    self.assertEqual(status(answer), 400)
                    self.assertNotIn(b'inner-placeholder', answer)
            self.assertEqual(job.requests_used, 0)
            self.assertEqual(status(self.send(wire())), 200)

    def test_real_contract_chunked_direct_upstream_and_projection(self):
        content = (b': ignored comment\r\nid: ignored-id\r\nretry: 999\r\n\r\n' +
                   event({'role': 'assistant', 'content': 'hi\nthere'}, unused='provider-private') +
                   event({'tool_calls': [{'index': 0, 'id': 'call_x', 'type': 'function', 'function': {'name': 'write', 'arguments': '{}'}}]}, 'tool_calls') +
                   b'data: {"choices": [],\ndata: "usage":{"total_tokens":9,"debug":"host-only-key"}}\n\n' + relay._DONE)
        frames = [content[i:i + 13] for i in range(0, len(content), 13)]
        chunked = b''.join(b'%x\r\n' % len(block) + block + b'\r\n' for block in frames) + b'0\r\n\r\n'
        with upstream(response(chunked, headers=b'Transfer-Encoding: chunked\r\nX-Debug: host-only-key\r\n')) as seen, self.job(3, False) as job:
            p = payload()
            del p['max_completion_tokens']
            for limit in [{}, {'max_tokens': 55}, {'max_completion_tokens': 6}]:
                r = self.send(wire({**p, **limit}, extra='Cookie: inner-cookie\r\nX-Forwarded-Host: nowhere.invalid\r\nX-Api-Key: inner-key\r\n'))
                self.assertEqual(status(r), 200)
                sanitized = records(r)
                self.assertEqual(sanitized[-1]['usage'], {'total_tokens': 9})
                self.assertEqual(sanitized[0]['choices'][0]['delta']['content'], 'hi\nthere')
                self.assertTrue(all(c['model'] == relay.MODEL for c in sanitized))
                for secret in [b'provider-private', b'host-only-key', b'ignored-', b'inner-placeholder']:
                    self.assertNotIn(secret, r)
                first, h, body = seen[-1]
                self.assertEqual(first, b'POST /api/v1/chat/completions HTTP/1.1')
                self.assertEqual(h[b'authorization'], b'Bearer host-only-key')
                for field in [b'cookie', b'x-forwarded-host', b'x-api-key']:
                    self.assertNotIn(field, h)
                self.assertNotIn(b'inner-placeholder', str(seen[-1]).encode())
                self.assertEqual(body, {**p, **(limit or {'max_completion_tokens': relay.MAX_TOKENS})})
            self.assertEqual(job.requests_used, len(seen))

    def test_redirect_location_is_never_contacted(self):
        with upstream(response(event({}, 'stop') + relay._DONE)) as target:
            destination = os.environ['ANTHROPIC_BASE_URL'].encode()
            redirect = response(b'', code='307 Temporary Redirect', headers=b'Location: ' + destination + b'\r\n')
            with upstream(redirect) as source, self.job(1, False) as job:
                self.assertEqual(status(self.send(wire())), 502)
                self.assertEqual(len(source), job.requests_used)
                self.assertEqual(target, [])

    def test_api_key_fallback_and_invalid_config(self):
        with upstream(response(event({}, 'stop') + relay._DONE)) as seen:
            os.environ.pop('ANTHROPIC_AUTH_TOKEN')
            with self.job(1, False), mock.patch.dict(os.environ, ANTHROPIC_BASE_URL='http://127.0.0.1:1/', ANTHROPIC_AUTH_TOKEN='changed'):
                self.assertEqual(status(self.send(wire())), 200)
            self.assertEqual(seen[0][1][b'authorization'], b'Bearer fallback-only-key')
            for url in ['file:///tmp/x', 'http://key@unused.invalid', 'https://bad.invalid/x?q=key', 'http://bad.invalid/#key',
                        'http://bad.invalid/../x', 'http://bad.invalid\\@other.invalid', 'https://bad.invalid:65536/']:
                with self.subTest(url=url), mock.patch.dict(os.environ, ANTHROPIC_BASE_URL=url), self.assertRaisesRegex(ValueError, '^invalid relay upstream configuration$'):
                    with self.job(1, False):
                        self.fail('invalid configuration accepted')
            self.assertFalse(self.path.exists())

    def test_only_real_sse_and_bounded_sanitized_errors(self):
        secret = b'host-only-key'
        cases = [response(secret, code='401 host-only-key', headers=b'WWW-Authenticate: host-only-key\r\n'),
                 response(secret, code='307 Temporary Redirect', headers=b'Location: http://127.0.0.1:1/leak\r\n'),
                 response(secret, mime='application/json'), response(secret, headers=b'Content-Encoding: gzip\r\n'),
                 response(b'event: error\ndata: {"message":"host-only-key"}\n\n'),
                 response(b'not-data: {"error":"host-only-key"}\n\n' + relay._DONE),
                 response(b'data: {"error":{"message":"host-only-key"}}\n\n'), response(b'data: {}\n\n'),
                 response(event({'content': 'host-only-key'})), response(b': ' + b'x' * relay.EVENT_BYTES + b'\n\n'),
                 response(relay._DONE), response(b'', headers=b'Content-Length: 99999999\r\n')]
        with contextlib.redirect_stderr(io.StringIO()) as err:
            for i, answer in enumerate(cases):
                with self.subTest(i=i), upstream(answer) as seen, self.job(1, False) as j:
                    r = self.send(wire())
                    self.assertEqual(status(r), 502)
                    self.assertNotIn(secret, r)
                    self.assertLess(len(r), 256)
                    self.assertEqual((len(seen), j.requests_used), (1, 1))
        self.assertEqual(err.getvalue(), '')

    def test_midstream_error_or_eof_is_not_success(self):
        for suffix in [b'data: {"error":"host-only-key"}\n\n', b'']:
            with upstream(response(event({'content': 'prefix'}) + suffix)), self.job(1, False):
                r = self.send(wire())
                self.assertEqual(status(r), 200)
                self.assertIn(b'prefix', r)
                self.assertTrue(r.endswith(relay._STREAM_ERROR))
                self.assertNotIn(relay._DONE, r)
                self.assertNotIn(b'host-only-key', r)

    def test_total_stream_limit_counts_discarded_comments(self):
        with mock.patch.object(relay, 'STREAM_BYTES', 1024), upstream(response(b': ping\n\n' * 250 + event({}, 'stop') + relay._DONE)), self.job(1, False):
            self.assertEqual(status(self.send(wire())), 502)

    def test_single_active_connection_and_generation(self):
        started, resume = threading.Event(), threading.Event()

        def hold(s):
            started.set()
            resume.wait(2)
            s.sendall(response(event({}, 'stop') + relay._DONE))

        with upstream(hold) as seen, self.job(1, False) as job, self.connect() as first:
            first.sendall(wire())
            self.assertTrue(started.wait(1))
            self.assertEqual(status(self.send(wire())), 429)
            self.assertEqual(job.requests_used, 1)
            resume.set()
            self.assertEqual(status(receive(first)), 200)
            self.assertEqual(status(self.send(wire())), 429)
            self.assertEqual(len(seen), 1)

    def test_client_read_timeout_and_absolute_deadline(self):
        with mock.patch.object(relay, 'CLIENT_TIMEOUT', .12), self.job(1) as job, self.connect() as sock:
            sock.sendall(b'POST /')
            self.assertEqual(status(receive(sock)), 408)
            self.assertEqual(job.requests_used, 0)
            self.assertEqual(status(self.send(wire())), 200)
        with self.job(1, lifetime=.12) as job, self.connect() as sock:
            sock.sendall(b'POST /')
            self.assertEqual(receive(sock), b'')
            job._thread.join(1)
            self.assertFalse(self.path.exists())  # revoked even before __exit__
            self.assertEqual(job.requests_used, 0)

    def test_shutdown_closes_upstream_downstream_and_uds(self):
        for early_exit in (False, True):
            started, closed = threading.Event(), threading.Event()

            def wait_for_close(s):
                started.set()
                if not s.recv(1):
                    closed.set()

            with self.subTest(early_exit=early_exit), upstream(wait_for_close):
                start = time.monotonic()
                with contextlib.ExitStack() as stack:
                    with self.job(1, False, 5 if early_exit else .25) as job:
                        sock = stack.enter_context(self.connect())
                        sock.sendall(wire())
                        self.assertTrue(started.wait(1))
                        if not early_exit:
                            self.assertEqual(receive(sock), b'')
                    self.assertEqual(receive(sock), b'')
                self.assertTrue(closed.wait(1))
                self.assertLess(time.monotonic() - start, 2)
                self.assertEqual(job.requests_used, 1)
                self.assertFalse(self.path.exists())

    def test_background_failure_revokes_socket_and_fails_receipt_without_leaking_raw_error(self):
        async def broken(_):
            raise RuntimeError('private fixture text')
        with mock.patch.object(relay.JobRelay, '_serve', broken):
            with self.assertRaisesRegex(RuntimeError, '^relay shutdown unconfirmed$'):
                with self.job() as job:
                    job._thread.join(2)
        self.assertFalse(self.path.exists())

    def test_upstream_read_timeout(self):
        closed = threading.Event()

        def hold(s):
            s.sendall(response(event({'content': 'start'})))
            if not s.recv(1):
                closed.set()

        with mock.patch.object(relay, 'UPSTREAM_TIMEOUT', .1), upstream(hold), self.job(1, False):
            r = self.send(wire())
            self.assertTrue(r.endswith(relay._STREAM_ERROR))
            self.assertNotIn(relay._DONE, r)
            self.assertTrue(closed.wait(1))

    def test_private_socket_does_not_change_existing_objects(self):
        self.path.parent.mkdir(mode=0o755)
        self.path.parent.chmod(0o755)
        with self.assertRaises(ValueError):
            with self.job():
                self.fail()
        self.assertEqual(stat.S_IMODE(self.path.parent.stat().st_mode), 0o755)
        self.path.parent.chmod(0o700)
        self.path.write_bytes(b'sentinel')
        with self.assertRaises(OSError):
            with self.job():
                self.fail()
        self.assertEqual(self.path.read_bytes(), b'sentinel')
        self.path.unlink()
        with self.job():
            self.path.unlink()
            self.path.write_bytes(b'replacement')
        self.assertEqual(self.path.read_bytes(), b'replacement')


if __name__ == '__main__':
    unittest.main()

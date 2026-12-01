"""One job, one private Unix socket, one fixed text-streaming model. Host stdlib only.

The in-container TCP bridge is just a transport. No client-selected credentials,
URL, headers or provider extensions cross this boundary. requests_used counts
validated requests admitted for generation (including failed generations).
"""
import asyncio
import contextlib
import hashlib
import json
import math
import os
from pathlib import Path
import re
import secrets
import socket
import ssl
import stat
import threading
import time
from urllib.parse import urlsplit

MODEL = 'gpt-6.2-astra'
MAX_TOKENS = 4096
REQUEST_BYTES = 1 << 20
STREAM_BYTES = 4 << 20
EVENT_BYTES = 128 << 10
HEADER_BYTES = 16 << 10
CLIENT_TIMEOUT = 10
UPSTREAM_TIMEOUT = 30
PATH = '/v1/chat/completions'


class Rejected(ValueError):
    pass


def need(condition):
    if not condition:
        raise Rejected('invalid relay input')


def fields(obj, required, optional=''):
    need(type(obj) is dict and set(required.split()) <= obj.keys() <= set((required + ' ' + optional).split()))


def objects(pairs):
    result = dict(pairs)
    need(len(pairs) == len(result))
    return result


def load(data):
    def number(s):
        need(len(s) <= 32)
        v = float(s) if '.' in s or 'e' in s.lower() else int(s)
        need(math.isfinite(v))
        return v

    return json.loads(data.decode('utf-8'), object_pairs_hook=objects, parse_int=number,
                      parse_float=number, parse_constant=lambda _: need(False))


def dump(obj):
    return json.dumps(obj, ensure_ascii=True, allow_nan=False, separators=(',', ':')).encode('ascii')


def integer(n, low, high):
    return type(n) is int and low <= n <= high


def name(s):
    return type(s) is str and re.fullmatch(r'[A-Za-z0-9_-]{1,128}', s)


def schema(s, depth=0):
    # Function schemas describe local tools (including tools with file/path
    # parameters). They are NOT provider tools. Never pass resolver keywords
    # such as $ref, $schema, $id, or contentSchema to the provider.
    if type(s) is bool:
        return
    fields(s, '', 'type properties patternProperties additionalProperties items anyOf oneOf allOf required '
                  'description title enum const minimum maximum exclusiveMinimum exclusiveMaximum multipleOf minLength maxLength minItems maxItems uniqueItems pattern default')
    need(depth < 24)
    for k, v in s.items():
        if k in ('properties', 'patternProperties'):
            need(type(v) is dict)
            for child in v.values():
                schema(child, depth + 1)
        elif k in ('items', 'additionalProperties'):
            if k != 'additionalProperties' or type(v) is not bool:
                schema(v, depth + 1)
        elif k in ('anyOf', 'oneOf', 'allOf'):
            need(type(v) is list)
            for child in v:
                schema(child, depth + 1)
        elif k in ('enum', 'type', 'required') and type(v) is list:
            need(all(not isinstance(item, (dict, list)) for item in v))
        else:
            need(not isinstance(v, (dict, list)))


def validate(p):
    fields(p, 'model stream messages', 'max_tokens max_completion_tokens store stream_options temperature tools tool_choice')
    need(p['model'] == MODEL and p['stream'] is True and p.get('store', False) is False)
    if 'stream_options' in p:
        fields(p['stream_options'], 'include_usage')
        need(type(p['stream_options']['include_usage']) is bool)
    need(p.get('tool_choice', 'auto') == 'auto')
    t = p.get('temperature', 1)
    need(type(t) in (float, int) and 0 <= t <= 2)
    need(not ('max_tokens' in p and 'max_completion_tokens' in p))
    cap = p.setdefault('max_completion_tokens', MAX_TOKENS) if 'max_tokens' not in p else p['max_tokens']
    need(integer(cap, 1, MAX_TOKENS))
    tools = p.get('tools', [])
    need(type(tools) is list and len(tools) <= 128)
    names = set()
    for tool in tools:
        fields(tool, 'type function')
        f = tool['function']
        fields(f, 'name parameters', 'strict description')
        need(tool['type'] == 'function' and name(f['name']) and f['name'] not in names)
        names.add(f['name'])
        need(type(f.get('strict', False)) is bool and type(f.get('description', '')) is str)
        need(type(f['parameters']) is dict and f['parameters'].get('type') == 'object')
        schema(f['parameters'])
    messages = p['messages']
    need(type(messages) is list and 0 < len(messages) <= 1024)
    for m in messages:
        need(type(m) is dict)
        role = m.get('role')
        if role == 'assistant':
            fields(m, 'role content', 'tool_calls reasoning_content reasoning_text reasoning')
            for k in ('reasoning_content', 'reasoning_text', 'reasoning'):
                need(type(m.get(k, '')) is str)
            if 'tool_calls' in m:
                calls = m['tool_calls']
                need(type(calls) is list and 0 < len(calls) <= 128)
                for c in calls:
                    fields(c, 'type id function')
                    fields(c['function'], 'name arguments')
                    need(c['type'] == 'function' and name(c['id']) and name(c['function']['name'])
                         and type(c['function']['arguments']) is str)
        elif role == 'tool':
            fields(m, 'role content tool_call_id', 'name')
            need(name(m['tool_call_id']) and ('name' not in m or name(m['name'])))
        else:
            need(role in ('system', 'developer', 'user'))
            fields(m, 'role content')
        text = m['content']
        if type(text) is list:
            need(len(text) > 0)
            for part in text:
                fields(part, 'type text')
                need(part['type'] == 'text' and type(part['text']) is str)
        else:
            need(type(text) is str or (text is None and role == 'assistant' and 'tool_calls' in m))
    return p


def header_map(lines):
    h = {}
    for line in lines:
        k, sep, v = line.partition(b':')
        k = k.lower()
        need(sep and re.fullmatch(rb"[!#$%&'*+.^_`|~0-9a-z-]+", k) and k not in h)
        need(not re.search(rb'[\x00-\x08\x0a-\x1f\x7f]', v))
        h[k] = v.strip(b' \t')
    return h


async def headers(r):
    data = await r.readuntil(b'\r\n\r\n')
    need(len(data) <= HEADER_BYTES)
    first, *lines = data[:-4].split(b'\r\n')
    return first, header_map(lines)


async def request(r):
    first, h = await headers(r)
    need(first == b'POST /v1/chat/completions HTTP/1.1')
    need(re.fullmatch(rb'(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]{1,5})?', h.get(b'host', b'')))
    need(re.fullmatch(rb'application/json(?:;\s*charset=utf-8)?', h.get(b'content-type', b'').lower()))
    need(not ({b'transfer-encoding', b'content-encoding', b'expect', b'upgrade', b'x-http-method-override'} & h.keys())
         and not any(k.startswith(b'proxy-') for k in h))
    length = h.get(b'content-length', b'')
    need(re.fullmatch(rb'[1-9][0-9]{0,7}', length) and int(length) <= REQUEST_BYTES)
    return validate(load(await r.readexactly(int(length))))


def upstream_config():
    try:
        raw = os.environ['ANTHROPIC_BASE_URL']
        key = os.getenv('ANTHROPIC_AUTH_TOKEN') or os.environ['ANTHROPIC_API_KEY']
        need(re.fullmatch(r'[!-~]{1,4096}', key) and re.fullmatch(r'[!-~]+', raw))
        u = urlsplit(raw)
        need(u.scheme in ('https', 'http') and u.hostname and u.username is None and not re.search(r'[?#\\]', raw))
        need(re.fullmatch(r'(?:\[[0-9a-fA-F:]+\]|[A-Za-z0-9._-]+)(?::[0-9]+)?', u.netloc) and u.port != 0)
        path = u.path.rstrip('/')
        need(all(re.fullmatch(r'[A-Za-z0-9._~-]+', part) and part not in ('.', '..') for part in path.split('/')[1:]))
        while path.endswith('/v1'):
            path = path[:-3]
        tls = None
        if u.scheme == 'https':
            tls = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
            tls.load_default_certs()
        return u.hostname, u.port or (443 if tls else 80), tls, u.netloc, path + PATH, key
    except (ValueError, KeyError, OSError):
        raise ValueError('invalid relay upstream configuration') from None


# Count bytes even when the provider sends only SSE comments or chunk framing.
async def body_blocks(r, h):
    transfer = h.get(b'transfer-encoding')
    length = h.get(b'content-length')
    need(h.get(b'content-encoding', b'identity').lower() == b'identity')
    budget = STREAM_BYTES
    if transfer is not None:
        need(transfer.lower() == b'chunked' and length is None)
        while True:
            line = await asyncio.wait_for(r.readuntil(b'\r\n'), UPSTREAM_TIMEOUT)
            need(re.fullmatch(rb'[0-9A-Fa-f]{1,8}\r\n', line))
            n = int(line, 16)
            budget -= len(line) + n + 2
            need(budget >= 0)
            if not n:
                need(await asyncio.wait_for(r.readexactly(2), UPSTREAM_TIMEOUT) == b'\r\n')
                return
            while n:
                data = await asyncio.wait_for(r.read(min(n, 16384)), UPSTREAM_TIMEOUT)
                need(data)
                n -= len(data)
                yield data
            need(await asyncio.wait_for(r.readexactly(2), UPSTREAM_TIMEOUT) == b'\r\n')
    else:
        if length is not None:
            need(re.fullmatch(rb'[0-9]{1,8}', length) and int(length) <= budget)
        left = int(length) if length is not None else None
        while left is None or left:
            data = await asyncio.wait_for(r.read(min(left or 16384, 16384)), UPSTREAM_TIMEOUT)
            if not data:
                need(left is None)
                return
            budget -= len(data)
            need(budget >= 0)
            if left is not None:
                left -= len(data)
            yield data


async def events(blocks):
    # Event boundaries matter: never turn an upstream event:error, arbitrary
    # JSON line, comment, or partial packet into a successful completion.
    pending = bytearray()
    parts = []
    size = 0
    kind = b''
    async for block in blocks:
        pending.extend(block)
        lines = pending.split(b'\n')
        pending = lines.pop()
        need(len(pending) <= EVENT_BYTES)
        for raw in lines:
            size += len(raw) + 1
            need(size <= EVENT_BYTES)
            line = bytes(raw).removesuffix(b'\r')
            need(b'\r' not in line)
            if line:
                field, _, val = line.partition(b':')
                val = val.removeprefix(b' ')
                if field == b'data':
                    parts.append(val)
                elif field == b'event':
                    kind = val
            else:
                need(kind in (b'', b'message'))
                if parts:
                    yield b'\n'.join(parts)
                parts, kind, size = [], b'', 0
    raise Rejected('incomplete stream')


def envelope(ident, choices):
    return {'id': ident, 'object': 'chat.completion.chunk', 'created': 0, 'model': MODEL, 'choices': choices}


def clean_chunk(chunk, ident):
    need(type(chunk) is dict and 'error' not in chunk and chunk.get('object', 'chat.completion.chunk') == 'chat.completion.chunk')
    choices = chunk.get('choices')
    need(type(choices) is list and len(choices) <= 1)
    result = envelope(ident, [])
    if choices:
        c = choices[0]
        need(type(c) is dict and integer(c.get('index'), 0, 0))
        reason = c.get('finish_reason')
        need(reason in (None, 'length', 'stop', 'tool_calls'))
        d = c.get('delta')
        need(type(d) is dict and d.get('role', 'assistant') == 'assistant')
        clean = {}
        for k in ('role', 'content', 'reasoning', 'reasoning_text', 'reasoning_content'):
            if d.get(k) is not None:
                need(type(d[k]) is str)
                clean[k] = d[k]
        if d.get('tool_calls') is not None:
            calls = d['tool_calls']
            need(type(calls) is list and 0 < len(calls) <= 128)
            clean['tool_calls'] = []
            for c0 in calls:
                need(type(c0) is dict and integer(c0.get('index'), 0, 127) and c0.get('type', 'function') == 'function')
                call = {'index': c0['index'], 'type': 'function'}
                if c0.get('id') is not None:
                    need(name(c0['id']))
                    call['id'] = c0['id']
                f = c0.get('function', {})
                need(type(f) is dict)
                call['function'] = {k: f[k] for k in ('name', 'arguments') if f.get(k) is not None}
                need(all(type(v) is str for v in call['function'].values()))
                clean['tool_calls'].append(call)
        result['choices'].append({'index': 0, 'delta': clean, 'finish_reason': reason})
    usage = chunk.get('usage')
    if usage is not None:
        need(type(usage) is dict)
        stats = {k: usage[k] for k in ('prompt_tokens', 'completion_tokens', 'total_tokens', 'cached_tokens', 'prompt_cache_hit_tokens') if k in usage}
        need(all(integer(v, 0, 1 << 40) for v in stats.values()))
        for key, names in [('prompt_tokens_details', ('cached_tokens', 'cache_write_tokens')), ('completion_tokens_details', ('reasoning_tokens',))]:
            if usage.get(key) is not None:
                need(type(usage[key]) is dict)
                stats[key] = {k: usage[key][k] for k in names if k in usage[key]}
                need(all(integer(v, 0, 1 << 40) for v in stats[key].values()))
        result['usage'] = stats
    need(choices or usage is not None)
    return result


_GAME = '''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<!-- offline fixture brief: DIGEST --><title>Bell Garden · fixture</title><style>
body{font:1.3em system-ui;background:#172821;color:#faf2d0;text-align:center;margin:10vh auto}button{padding:1em;margin:.3em;font:inherit}
</style><main><h1>Bell Garden</h1><p>Offline fixture · ring a seed bell to grow a leaf.</p>
<p>Leaves: <output id="score">0</output></p><button id="collect">Ring a bell</button><button id="reset">Restart</button></main>
<script>let leaves=0;const score=document.querySelector('#score');document.querySelector('#collect').onclick=()=>score.value=++leaves;
document.querySelector('#reset').onclick=()=>score.value=leaves=0;</script></html>'''


class Fixture:
    def __init__(self):
        self.call_id = None
        self.finished = False

    def reply(self, p):
        messages = p['messages']
        last = messages[-1]
        need(not self.finished)
        if self.call_id is None:
            need(last['role'] == 'user')
            f = next((t['function'] for t in p.get('tools', []) if t['function']['name'] == 'write'), None)
            need(f is not None)
            s = f['parameters']
            need(set(s.get('required', [])) == {'path', 'content'} and set(s.get('properties', {})) == {'path', 'content'}
                 and all(type(v) is dict and v.get('type') == 'string' for v in s['properties'].values()))
            brief = last['content']
            if type(brief) is list:
                brief = '\n'.join(v['text'] for v in brief)
            digest = hashlib.sha256(brief.encode()).hexdigest()[:16]
            self.call_id = 'call_' + secrets.token_hex(8)
            args = dump({'path': 'index.html', 'content': _GAME.replace('DIGEST', digest)}).decode()
            delta = {'tool_calls': [{'index': 0, 'id': self.call_id, 'type': 'function', 'function': {'name': 'write', 'arguments': args}}]}
            reason = 'tool_calls'
        else:
            need(last['role'] == 'tool' and last.get('tool_call_id') == self.call_id and last['content'] == 'Successfully wrote to index.html')
            prev = messages[-2] if len(messages) >= 2 else {}
            need(prev.get('role') == 'assistant' and any(c['id'] == self.call_id and c['function']['name'] == 'write' for c in prev.get('tool_calls', [])))
            delta = {'content': 'Offline fixture complete: Bell Garden was written to index.html.'}
            reason = 'stop'
            self.finished = True
        ident = 'chatcmpl-fixture-' + self.call_id
        return [envelope(ident, [{'index': 0, 'delta': d, 'finish_reason': end}]) for d, end in
                [({'role': 'assistant'}, None), (delta, None), ({}, reason)]]


_ERRORS = {400: 'Bad Request', 408: 'Request Timeout', 429: 'Too Many Requests', 502: 'Bad Gateway', 504: 'Gateway Timeout'}


def error(code):
    body = dump({'error': {'message': _ERRORS[code]}})
    return (f'HTTP/1.1 {code} {_ERRORS[code]}\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {len(body)}\r\n\r\n'.encode() + body)


_SSE = b'HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Type: text/event-stream\r\nCache-Control: no-store\r\n\r\n'
_DONE = b'data: [DONE]\n\n'
_STREAM_ERROR = b'data: {"error":{"message":"Relay stream failed"}}\n\n'


async def emit(w, data):
    w.write(data)
    await asyncio.wait_for(w.drain(), CLIENT_TIMEOUT)


async def provider(config, p):
    host, port, tls, authority, path, key = config
    payload = dump(p)
    need(len(payload) <= REQUEST_BYTES)
    r, w = await asyncio.wait_for(asyncio.open_connection(host, port, ssl=tls, limit=HEADER_BYTES), UPSTREAM_TIMEOUT)
    try:
        # Direct stdlib TCP/TLS: no proxy lookup, redirects, cookies, SDK
        # retries, transparent decompression, or client-provided headers.
        w.write((f'POST {path} HTTP/1.1\r\nHost: {authority}\r\nAuthorization: Bearer {key}\r\nContent-Type: application/json\r\n'
                 f'Accept: text/event-stream\r\nAccept-Encoding: identity\r\nConnection: close\r\nContent-Length: {len(payload)}\r\n\r\n').encode('ascii') + payload)
        await asyncio.wait_for(w.drain(), UPSTREAM_TIMEOUT)
        first, h = await asyncio.wait_for(headers(r), UPSTREAM_TIMEOUT)
        need(re.fullmatch(rb'HTTP/1\.[01] 200(?: [^\r\n]*)?', first) and
             h.get(b'content-type', b'').partition(b';')[0].strip().lower() == b'text/event-stream')
        ident = 'chatcmpl-' + secrets.token_hex(8)
        finished = False
        async for data in events(body_blocks(r, h)):
            if data == b'[DONE]':
                need(finished)
                return
            chunk = clean_chunk(load(data), ident)
            if chunk['choices']:
                need(not finished)
                finished = chunk['choices'][0]['finish_reason'] is not None
            encoded = dump(chunk)
            need(dump(key)[1:-1] not in encoded)
            yield encoded
    finally:
        w.transport.abort()


class JobRelay:
    """Single-use context manager; deadline is an absolute time.monotonic() value."""

    def __init__(self, socket_path, *, fixture: bool, max_requests: int, deadline: float):
        if type(fixture) is not bool or type(max_requests) is not int or max_requests < 0 or not math.isfinite(deadline):
            raise ValueError('invalid relay limits')
        self.socket_path = Path(socket_path).absolute()
        self._fixture = Fixture() if fixture else None
        self._max_requests = max_requests
        self._deadline = deadline
        self._used = 0
        self._thread = None
        self._failed = False

    @property
    def requests_used(self):
        return self._used

    def __enter__(self):
        if self._thread or time.monotonic() >= self._deadline:
            raise ValueError('relay unavailable')
        self._config = None if self._fixture else upstream_config()
        parent = self.socket_path.parent
        parent.mkdir(mode=0o700, exist_ok=True)
        info = parent.lstat()
        if not stat.S_ISDIR(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o700 or info.st_uid != os.geteuid():
            raise ValueError('relay requires a private parent directory')
        self._listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self._identity = None
        try:
            self._listener.bind(str(self.socket_path))  # Never unlink a pre-existing socket/file.
            self._identity = self.socket_path.lstat()
            self.socket_path.chmod(0o600)
            self._listener.listen(1)
            self._listener.setblocking(False)
            self._loop = asyncio.new_event_loop()
            self._stop = asyncio.Event()
            self._thread = threading.Thread(target=self._run, name='yx-job-relay', daemon=True)
            self._thread.start()
        except BaseException:
            self._cleanup()
            raise
        return self

    def _cleanup(self):
        self._listener.close()
        if self._identity:
            with contextlib.suppress(FileNotFoundError):
                if os.path.samestat(self._identity, self.socket_path.lstat()):
                    self.socket_path.unlink()
        self._config = None

    def __exit__(self, *_):
        try:
            self._loop.call_soon_threadsafe(self._stop.set)
        except RuntimeError:  # Already expired and closed.
            pass
        self._thread.join(timeout=3)
        if self._thread.is_alive() or self._failed:
            raise RuntimeError('relay shutdown unconfirmed')

    def _run(self):
        try:
            try:
                asyncio.set_event_loop(self._loop)
                self._loop.run_until_complete(self._serve())
                self._loop.run_until_complete(self._loop.shutdown_asyncgens())
            finally:
                try:
                    self._cleanup()
                finally:
                    self._loop.close()
        except BaseException:
            # Fail closed on worker/cleanup exceptions; do not log upstream text.
            self._failed = True

    async def _serve(self):
        active = None
        active_socket = None

        async def accept():
            nonlocal active, active_socket
            while True:
                sock, _ = await self._loop.sock_accept(self._listener)
                sock.setblocking(False)
                if active is not None and not active.done():
                    with sock, contextlib.suppress(OSError):
                        sock.send(error(429))
                else:
                    active_socket = sock
                    active = self._loop.create_task(self._handle(sock))
                # Yield even on a continuously full listen queue.
                await asyncio.sleep(0)

        acceptor = self._loop.create_task(accept())
        try:
            with contextlib.suppress(asyncio.TimeoutError):
                await asyncio.wait_for(self._stop.wait(), max(0, self._deadline - time.monotonic()))
        finally:
            tasks = [t for t in (acceptor, active) if t is not None]
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            if active_socket is not None:
                active_socket.close()  # Also if cancelled before _handle's first instruction.

    async def _handle(self, sock):
        w = None
        streaming = False
        status = 400
        try:
            r, w = await asyncio.open_connection(sock=sock, limit=HEADER_BYTES)
            p = await asyncio.wait_for(request(r), CLIENT_TIMEOUT)
            if self._used >= self._max_requests:
                await emit(w, error(429))
                return
            need(time.monotonic() < self._deadline)
            self._used += 1  # No await between reservation and update; no refunds/retries.
            status = 502
            if self._fixture:
                chunks = self._fixture.reply(p)
                await emit(w, _SSE + b''.join(b'data: ' + dump(c) + b'\n\n' for c in chunks) + _DONE)
            else:
                total = 0
                chunks = provider(self._config, p)
                try:
                    async for data in chunks:
                        frame = b'data: ' + data + b'\n\n'
                        total += len(frame)
                        need(total + len(_STREAM_ERROR) + len(_DONE) <= STREAM_BYTES)
                        if not streaming:
                            await emit(w, _SSE)
                            streaming = True
                        await emit(w, frame)
                    await emit(w, _DONE)
                finally:
                    await chunks.aclose()
        except Exception as exc:
            # Never log exceptions, bodies, headers, prompts or raw SSE; even a
            # protocol parser exception can include attacker-controlled bytes.
            if w is not None:
                if isinstance(exc, asyncio.TimeoutError):
                    status = 408 if status == 400 else 504
                with contextlib.suppress(OSError, asyncio.TimeoutError):
                    await emit(w, _STREAM_ERROR if streaming else error(status))
        finally:
            if w is not None:
                w.close()
                # No lingering buffered output after the lifetime ends.
                try:
                    if not self._stop.is_set() and time.monotonic() < self._deadline:
                        with contextlib.suppress(OSError, asyncio.TimeoutError):
                            await asyncio.wait_for(w.wait_closed(), CLIENT_TIMEOUT)
                finally:
                    w.transport.abort()
            else:
                sock.close()

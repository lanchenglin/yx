#!/usr/bin/env python3
"""Trusted in-container bootstrap. No host credentials; stdout is an untrusted artifact channel."""
import asyncio
import base64
import json
import os
from pathlib import Path
import re
import sys
import tempfile
from urllib import request

MODEL = 'gpt-6.2-astra'
LOCAL = 'http://127.0.0.1:43110'
SOCKET = '/yx-relay/model.sock'
WORKFLOW = '/yx-tools/workflow/workflow.py'


async def pipe(reader, writer):
    try:
        while data := await reader.read(65536):
            writer.write(data)
            await writer.drain()
    finally:
        if writer.can_write_eof():
            writer.write_eof()


async def bridge(client_in, client_out):
    # Raw transport only. The host relay enforces HTTP, model, request count and byte limits.
    upstream = None
    tasks = []
    try:
        incoming, upstream = await asyncio.wait_for(asyncio.open_unix_connection(SOCKET), timeout=3)
        tasks = [asyncio.create_task(pipe(client_in, upstream)), asyncio.create_task(pipe(incoming, client_out))]
        await asyncio.gather(*tasks)
    except (OSError, asyncio.TimeoutError):
        pass
    finally:
        for task in tasks:
            task.cancel()
        for writer in (upstream, client_out):
            if writer:
                writer.close()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)


def local(path, body=None):
    op = request.build_opener(request.ProxyHandler({}))
    req = request.Request(LOCAL + path, headers={'Content-Type':'application/json'} if body is not None else {},
                          data=None if body is None else json.dumps(body).encode())
    with op.open(req, timeout=10) as response:
        return json.load(response)


def encode_zip(path):
    # Host checks again; never accept arbitrary paths from the game.
    with path.open('rb') as f:
        data = f.read(4 * 1024 * 1024 + 1)
    if not 0 < len(data) <= 4 * 1024 * 1024:
        raise ValueError('artifact-size')
    return base64.b64encode(data).decode('ascii')


async def run():
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir='/tmp', prefix='yx-job-') as tmp:
        window = Path(tmp)
        env = {'PATH':'/usr/local/bin:/usr/bin:/bin', 'LANG':'C.UTF-8', 'HOME': tmp,
               'OHMYGAME_DATA_DIR': str(window/'profile'), 'DAEMON_HOST':'127.0.0.1', 'DAEMON_PORT':'43110'}
        async with await asyncio.start_server(bridge, '127.0.0.1', 43111):
            daemon = await asyncio.create_subprocess_exec('node', 'dist/daemon/server.js', cwd='/opt/yx', env=env,
                                                         stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.DEVNULL,
                                                         stderr=asyncio.subprocess.DEVNULL)
            try:
                # First boot initializes all locked extensions on one CPU. The
                # outer job deadline remains authoritative, even during startup.
                for _ in range(600):
                    if daemon.returncode is not None:
                        raise RuntimeError('daemon-start')
                    try:
                        if (await asyncio.to_thread(local, '/health')).get('status') == 'ok':
                            break
                    except OSError:
                        pass
                    await asyncio.sleep(.1)
                else:
                    raise RuntimeError('daemon-ready')
                provider = await asyncio.to_thread(local, '/settings/models/providers/custom', {
                    'name':'Job-local model', 'api':'openai-completions', 'baseUrl':'http://127.0.0.1:43111/v1',
                    'authentication':'none', 'models':[{'id':MODEL,'name':MODEL,'usages':{'language':True},
                        'contextWindow':128000,'maxTokens':4096,'reasoning':False,'supportsImages':False}]})
                if not re.fullmatch(r'custom-[\w-]+', provider['id']):
                    raise RuntimeError('provider-registration')
                out = window / 'evidence'
                workflow = await asyncio.create_subprocess_exec(sys.executable, '-IB', WORKFLOW, 'generate',
                    '--base', LOCAL, '--provider', provider['id'], '--model', MODEL, '--name','Game build',
                    '--prompt-file','/yx-input/brief.txt', '--variant','baseline', '--out',str(out),
                    '--timeout','600','--allow-model-call', cwd=tmp, env=env,
                    stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)
                if await workflow.wait():
                    raise RuntimeError('workflow-failed')
                attempt = out / 'attempt-0'
                return {'schema':1, 'web': encode_zip(attempt/'web.zip'), 'project':encode_zip(attempt/'project.zip')}
            finally:
                if daemon.returncode is None:
                    daemon.terminate()
                    try:
                        await asyncio.wait_for(daemon.wait(), 3)
                    except asyncio.TimeoutError:
                        daemon.kill(); await daemon.wait()


if __name__ == '__main__':
    try:
        print(json.dumps(asyncio.run(run()), separators=(',', ':')))
    except Exception:
        # No game text, model response, local file paths or diagnostics on the control channel.
        sys.exit(1)

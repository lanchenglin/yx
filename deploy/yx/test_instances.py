"""Opt-in on a local Docker host: two fresh workbenches, synthetic files, no model calls."""
import base64
from concurrent.futures import ThreadPoolExecutor
import http.client
import json
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from instances import compose, project_name


class Instance:
    def __init__(self):
        self.label = 'smoke-' + secrets.token_hex(10)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            self.port = sock.getsockname()[1]
        self.cmd, self.env = compose(self.label, self.port)
        self.pw = None
        self.owned = False

    def dc(self, *args):
        return subprocess.run([*self.cmd, *args], env=self.env, check=True, stdout=subprocess.PIPE, text=True).stdout.strip()

    def start(self):
        name = project_name(self.label)
        for kind in ('volume', 'network', 'container'):
            if subprocess.check_output(['docker', kind, 'ls', '-q', '--filter', f'label=com.docker.compose.project={name}']).strip():
                raise RuntimeError('Smoke instance collision')
        self.owned = True
        self.dc('up', '-d', '--build', '--wait', '--wait-timeout', '240')
        self.pw = self.dc('exec', '-T', 'gateway', 'cat', '/run/yx-access/password')

    def stop(self):
        if self.owned:
            self.dc('down', '-v', '--rmi', 'local')

    def call(self, path, *, method='GET', password=None, data=None, expect=200):
        auth = base64.b64encode(('yx:' + (self.pw if password is None else password)).encode()).decode()
        h = {'Authorization': 'Basic ' + auth, 'Origin': f'http://127.0.0.1:{self.port}'}
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=30)
        try:
            if data is not None:
                h['Content-Type'] = 'application/json'
            conn.request(method, '/api' + path, body=None if data is None else json.dumps(data), headers=h)
            r = conn.getresponse()
            if r.status != expect:
                raise AssertionError(f'{method} {path}: expected {expect}, got {r.status}')
            raw = r.read()
            return json.loads(raw) if raw and r.getheader('Content-Type', '').startswith('application/json') else raw
        finally:
            conn.close()

    def seed(self):
        self.project = self.call('/projects', method='POST', data={'name': 'Private game', 'type':'web-game'}, expect=201)['id']
        self.prefix = '/projects/' + self.project
        self.marker = secrets.token_hex(12) + '.txt'
        self.call(self.prefix + '/files', method='POST', data={'kind':'file','name':self.marker}, expect=201)
        self.call(self.prefix + '/files/content?path=' + self.marker)
        # A real settings record with a synthetic key, never used for inference.
        self.provider = self.call('/settings/models/providers/custom', method='POST', expect=201, data={
            'name':'Test provider', 'baseUrl':'http://127.0.0.1:1/v1', 'api':'openai-completions',
            'authentication':'api_key', 'apiKey':'fixture-' + secrets.token_hex(12), 'models':[]})['id']

    def check_other(self, other):
        for path in ('/projects', other.prefix + '/files/content?path=' + other.marker,
                     '/settings/models/providers/' + other.provider + '/custom'):
            other.call(path, password=self.pw, expect=401)
        other.call('/diagnostics/export', method='POST', password=self.pw, expect=401)
        other.call(other.prefix+'/files', method='POST', data={'kind':'file','name':'foreign.txt'}, password=self.pw, expect=401)
        assert [p['id'] for p in self.call('/projects')] == [self.project]
        for path in (other.prefix, other.prefix+'/files/content?path='+other.marker, '/settings/models/providers/'+other.provider+'/custom'):
            self.call(path, expect=404)
        self.call(other.prefix+'/files', method='POST', data={'kind':'file','name':'foreign.txt'}, expect=404)
        def metadata(s):
            cid = s.dc('ps','-q','daemon')
            tpl = '{{json .NetworkSettings.Networks}}\n{{json .Mounts}}'
            networks, mounts = map(json.loads, subprocess.check_output(['docker','inspect','-f',tpl,cid], text=True).splitlines())
            if any(m['Type'] != 'volume' for m in mounts if m['Destination'] != '/tmp'):
                raise AssertionError('unexpected daemon mount')
            return set(networks), {m['Name'] for m in mounts if m.get('Name')}
        net, vol=metadata(self); net2, vol2=metadata(other)
        assert net and vol and net.isdisjoint(net2) and vol.isdisjoint(vol2)


class IsolationTest(unittest.TestCase):
    def test_two_workbenches(self):
        first, second = Instance(), Instance()
        while second.port == first.port:
            second = Instance()
        self.addCleanup(first.stop); self.addCleanup(second.stop)
        # Not the operator's existing Compose project; each gets new volumes, credentials and bridge.
        with ThreadPoolExecutor(2) as pool:
            list(pool.map(lambda x: x.start(), (first,second)))
        self.assertNotEqual(first.pw, second.pw)
        first.seed(); second.seed()
        first.check_other(second); second.check_other(first)


if __name__ == '__main__':
    unittest.main()

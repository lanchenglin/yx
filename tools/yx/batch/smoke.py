#!/usr/bin/env python3
"""Two real offline Docker jobs; only the model responses are deterministic fixtures."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile

CLI = Path(__file__).with_name('batch.py')


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--evidence', type=Path, required=True, help='new private directory; retained on failure')
    args = p.parse_args()
    root = args.evidence.absolute()
    root.mkdir(mode=0o700)  # Never overwrite a previous acceptance run.
    # Fake operator home, no provider, Git, Compose, cloud or proxy credentials.
    with tempfile.TemporaryDirectory(prefix='operator-', dir=root) as scratch:
        env = {'HOME': scratch, 'LANG': 'C.UTF-8', 'PATH': os.defpath}
        def call(*flags, expected=0):
            r = subprocess.run([sys.executable, '-IB', str(CLI), '--batch','mixed-check', *flags],
                               env=env, capture_output=True, timeout=225)
            if r.returncode != expected:
                raise RuntimeError(f'{flags[0]} unexpected exit: {r.returncode}')
            return json.loads(r.stdout)
        call('plan', '--fixture','--concurrency','2','--request-budget','3',
             '--item','short','1','160','A tiny colorful offline tap score game.',
             '--item','garden','2','160','An original offline garden collecting game.')
        run = call('run','--authorize-batch','mixed-check','--fixture', expected=1)
        output = Path(run['evidence']); items = {i['key']:i for i in run['items']}
        result = {k: json.loads((output / k / 'result.json').read_text()) for k in items}
        report = {'modelEndpoint':'fixture', 'realDockerAndDaemon':True, 'concurrencyLimit':2,
                  'maxRequests':3, 'items': {k:{'state':v['state'],'launches':v['launches'],'used':v['used'],
                                               'cleanupConfirmed':result[k]['cleanupConfirmed']} for k,v in items.items()}}
        (root / 'evidence.json').write_text(json.dumps(report, indent=2)+'\n')
        if report['items'] != {'short':{'state':'failed','launches':1,'used':1,'cleanupConfirmed':True},
                               'garden':{'state':'exported','launches':1,'used':2,'cleanupConfirmed':True}}:
            raise RuntimeError('Unexpected mixed batch outcome; see evidence.json')
        if (output/'short/web.zip').exists():
            raise RuntimeError('Failed item left a Web ZIP')
        with zipfile.ZipFile(output/'garden/web.zip') as z:
            html = z.read('index.html');
            if not html or b'fixture' not in html:
                raise RuntimeError('Missing fixture game')
            report['fixtureIndexSha256'] = hashlib.sha256(html).hexdigest()
        # Another explicit run of this same terminal plan must not start another job.
        second = call('run','--authorize-batch','mixed-check','--fixture', expected=1)
        if second['items'] != run['items']:
            raise RuntimeError('Terminal batch was replayed')
        report['repeatedInvocationLaunchedNothing'] = True
        (root / 'evidence.json').write_text(json.dumps(report, indent=2)+'\n')
        print(json.dumps(report))


if __name__ == '__main__':
    os.umask(0o077)
    main()

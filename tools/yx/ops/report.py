#!/usr/bin/env python3
"""Aggregate explicit workflow records, not users. No network, account data or model calls."""
import argparse
from collections import Counter, defaultdict
from decimal import Decimal, localcontext
import hashlib
import json
from pathlib import Path
import re


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read(path):
    with path.open('rb') as handle:
        data = handle.read(2_000_001)
    require(len(data) <= 2_000_000, 'report input too large')
    return json.loads(data), hashlib.sha256(data).hexdigest()


def fraction(n, d):
    return {'numerator': n, 'denominator': d, 'percent': round(n * 100 / d, 2) if d else None}


def aggregate(paths, *, simulation=False):
    mode = 'simulated' if simulation else 'daemon'
    seen, ids = set(), set()
    outcomes, first, devices = Counter(), Counter(), Counter()
    costs = defaultdict(list)
    for path in paths:
        r, sha = read(path)
        require(r.get('schema') == 1 and r.get('mode') == mode and r.get('attempts'), 'wrong run schema/mode or no attempts')
        require(sha not in seen, 'duplicate run')
        seen.add(sha)
        if r.get('conversationId'):
            key = (r.get('base'), r.get('projectId'), r['conversationId'])
            require(key not in ids, 'two snapshots of one run'); ids.add(key)
        attempts = r['attempts']
        require(all(a.get('number') == n for n, a in enumerate(attempts)), 'invalid attempt ordering')
        final = attempts[-1]
        def web(a):
            digest = a.get('artifacts', {}).get('web', {}).get('sha256')
            return digest if re.fullmatch(r'[0-9a-f]{64}', str(digest)) and a.get('status') == 'exported' else None
        def exported(a):
            return web(a) and a.get('sessionModelVerified') is True and a.get('tools', {}).get('terminal') == 'agent.completed' and a['tools'].get('completed', 0) > 0 and re.fullmatch(r'[0-9a-f]{64}', str(a.get('artifacts', {}).get('project', {}).get('sha256')))
        if final.get('status') == 'exported':
            require(exported(final), 'exported run missing evidence');outcomes['exported'] += 1
        else:
            require(final.get('status') in ('failed','in-progress'), 'unknown run state');outcomes[final['status']] += 1
        a = attempts[0]; b = a.get('browser')
        if b:
            require(exported(a) and b.get('webSha256') == web(a) and b.get('source') == 'automated-browser' and b.get('result') in ('pass','fail','inconclusive'), 'browser result not bound to first export')
            require(b['result'] != 'pass' or (type(b.get('steps')) is int and b['steps'] > 0), 'empty browser pass')
            first[b['result']] += 1
        else:
            first['no-browser-result'] += 1
        bill = path.with_name('billing-report.json')
        if bill.exists():
            v,_ = read(bill)
            require(v.get('inputSha256', {}).get('run') == sha, 'bill input hash mismatch')
            if v.get('status') == 'reconciled':
                require(not simulation and v.get('billSource') == 'provider-bill' and v.get('issues') == [] and all(k in r and v.get(k)==r[k] for k in ('projectId','conversationId','model')), 'bill is not for this task')
                require(re.fullmatch('[A-Z]{3}', str(v.get('currency'))) and re.fullmatch(r'\d{1,24}(?:\.\d{1,18})?', str(v.get('taskBilledAmount'))), 'invalid settled currency/amount')
                costs[v['currency']].append(Decimal(str(v['taskBilledAmount'])))
        att = path.with_name('device-check.json')
        if att.exists():
            v,_ = read(att)
            # A Web ZIP hash is NOT a mini-game package. Require an explicit, separate build attestation.
            require(set(v)=={'source','runSha256','webSha256','devicePackageSha256','result'} and exported(final) and not simulation and v['source']=='operator-device-review' and v['runSha256']==sha and v['webSha256']==web(final) and re.fullmatch('[0-9a-f]{64}', str(v['devicePackageSha256'])) and v['devicePackageSha256']!=web(final) and v['result'] in ('pass','fail'), 'invalid device attestation')
            devices[v['result']] += 1
    n=len(seen)
    require(n>0,'empty cohort')
    with localcontext() as ctx:
        ctx.prec=60
        charges={k:{'settledTasks':len(v),'total':str(sum(v)), 'meanPerSettledTask':str(sum(v)/len(v))} for k,v in sorted(costs.items())}
    return {'mode':mode, 'submittedTasks':n,'finalStates':dict(outcomes), 'exportSuccess':fraction(outcomes['exported'], n),
            'firstPlayable':fraction(first['pass'], n),'firstBrowserStates':dict(first), 'settledCostsByCurrency':charges,
            'tasksWithUnknownCost':n-sum(map(len,costs.values())), 'devicePassAmongTested':fraction(devices['pass'], sum(devices.values())),
            'tasksWithoutDeviceReview':n-sum(devices.values())}


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('runs',nargs='+',type=Path,help='Explicit run.json files, including failed/missing-playtest tasks');p.add_argument('--simulation',action='store_true');args=p.parse_args()
    try: print(json.dumps(aggregate(args.runs,simulation=args.simulation),indent=2))
    except (OSError,ValueError,TypeError,KeyError,AttributeError,ArithmeticError) as e:
        p.exit(2,'Invalid or inconsistent metrics inputs: '+(str(e) if type(e) is ValueError and len(str(e))<90 else type(e).__name__)+ '\n')

if __name__ == '__main__':
    main()

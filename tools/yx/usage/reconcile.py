"""Cross-check a single dedicated workflow task against an OFFLINE normalized request bill."""
import argparse
from collections import Counter
from datetime import datetime
from decimal import Decimal, localcontext
import hashlib
import json
from pathlib import Path
import re
import sys

# Support python -I without importing from the evidence directory or cwd.
if sys.flags.isolated:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
from cost import KINDS, deltas


MODEL = re.compile(r'[A-Za-z0-9][A-Za-z0-9._/:@+\-]{0,254}')


def require(ok, message):
    if not ok:
        raise ValueError(message)


def alias(value):
    return isinstance(value, str) and re.fullmatch(r'[A-Za-z0-9_-]{1,128}', value)


def instant(value):
    if not isinstance(value, str) or not re.fullmatch(
            r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)', value):
        return None
    try:
        return datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError:
        return None


def amount(value):
    # Fixed-point major currency units, not tokens, quota, a float or an estimate.
    if isinstance(value, str) and re.fullmatch(r'(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,12})?', value):
        return Decimal(value)
    return None


def fields(obj, names):
    require(isinstance(obj, dict) and obj.keys() <= set(names.split()), 'unexpected normalized fields')


def task_turns(run, issue):
    require(type(run.get('schema')) is int and run['schema'] == 1 and run['mode'] in ('simulated', 'daemon'),
            'expected workflow schema 1')
    require(alias(run['projectId']) and alias(run['conversationId']) and alias(run['model']['provider'])
            and isinstance(run['model']['id'], str) and MODEL.fullmatch(run['model']['id']), 'invalid workflow identity')
    attempts = run['attempts']
    require(isinstance(attempts, list) and 1 <= len(attempts) <= 3, 'expected generation plus up to two repairs')
    turns = {}
    for number, a in enumerate(attempts):
        turn = a.get('turnId')
        start, end = instant(a.get('started')), instant(a.get('ended'))
        if (type(a.get('number')) is not int or a['number'] != number or not alias(turn) or turn in turns
                or not start or not end or start > end or a.get('sessionModelVerified') is not True
                or a.get('status') not in ('exported', 'failed') or a.get('tools', {}).get('terminal') not in
                ('agent.completed', 'agent.cancelled', 'agent.error', 'prompt.removed')):
            issue('incomplete-or-duplicate-workflow-turn', number)
            continue
        turns[turn] = (number, start, end)
    return turns


def reconcile(run, before, after, mapping, bill):
    issues = []

    def issue(code, index=None):
        issues.append({'code': code, **({'index': index} if index is not None else {})})

    turns = task_turns(run, issue)
    model = (run['model']['provider'], run['model']['id'])
    fields(mapping, 'projectId conversationId scopeId dedicated complete requests')
    fields(bill, 'source scopeId complete windowStart windowEnd control rows')
    require(isinstance(mapping['requests'], list) and isinstance(bill['rows'], list), 'expected request lists')
    require(bill.get('source') in ('provider-bill', 'fixture'), 'expected a normalized bill or fixture')
    if run['mode'] == 'simulated' and bill['source'] != 'fixture':
        issue('simulation-is-not-provider-evidence')
    if (any(mapping.get(k) != run[k] for k in ('projectId', 'conversationId'))
            or not alias(mapping.get('scopeId')) or mapping['scopeId'] != bill.get('scopeId')
            or mapping.get('dedicated') is not True):
        issue('task-scope-not-established')
    if mapping.get('complete') is not True or bill.get('complete') is not True:
        issue('incomplete-export-or-map')
    start, end = instant(bill.get('windowStart')), instant(bill.get('windowEnd'))
    if not start or not end or start >= end or any(s < start or e >= end for _, s, e in turns.values()):
        issue('bill-window-does-not-cover-task')

    expected, expected_counts = {}, Counter()
    for i, row in enumerate(mapping['requests']):
        fields(row, 'requestId turnId')
        key, turn = row.get('requestId'), row.get('turnId')
        if not alias(key) or not alias(turn) or turn not in turns:
            issue('unattributed-map-request', i)
        elif key in expected:
            issue('duplicate-mapped-request', i)
        else:
            expected[key] = (turn, i)
            expected_counts[turn] += 1
    for turn, (number, _, _) in turns.items():
        if not expected_counts[turn]:
            issue('turn-without-mapped-requests', number)

    control = bill.get('control', {})
    fields(control, 'requestCount currency amount')
    currency = control.get('currency')
    if not isinstance(currency, str) or not re.fullmatch('[A-Z]{3}', currency):
        issue('unknown-control-currency')
        currency = None
    rows = bill['rows']
    control_count = control.get('requestCount')
    if not rows or type(control_count) is not int or control_count != len(rows):
        issue('missing-or-mismatched-control-count')

    seen, joined, totals = set(), Counter(), dict.fromkeys(KINDS, 0)
    money_known, tokens_known = bool(rows), bool(rows)
    line_sum = Decimal(0)
    with localcontext() as ctx:
        ctx.prec = 40  # 16 integer + 12 fractional digits per line, input bounded to 16 MiB.
        for i, row in enumerate(rows):
            fields(row, 'requestId at provider model amount currency tokens')
            key, at = row.get('requestId'), instant(row.get('at'))
            if not alias(key) or key not in expected:
                issue('unattributed-bill-request', i)
            elif key not in seen:
                turn, _ = expected[key]
                _, s, e = turns[turn]
                # Workflow timestamps have second precision, not microsecond precision.
                if not at or not s <= at.replace(microsecond=0) <= e:
                    issue('request-outside-mapped-turn', i)
                joined[turn] += 1
            if alias(key):
                if key in seen:
                    issue('duplicate-bill-request', i)
                seen.add(key)
            if not at or not start or not end or not start <= at < end:
                issue('request-outside-export-window', i)
            if (row.get('provider'), row.get('model')) != model:
                issue('request-model-mismatch', i)
            value = amount(row.get('amount'))
            if value is None:
                issue('unknown-line-amount', i)
                money_known = False
            if not currency or row.get('currency') != currency:
                issue('mixed-or-unknown-currency', i)
                money_known = False
            if money_known:
                line_sum += value
            counts = row.get('tokens')
            if (not isinstance(counts, dict) or counts.keys() != set(KINDS)
                    or any(type(v) is not int or v < 0 for v in counts.values())):
                issue('incomplete-token-breakdown', i)
                tokens_known = False
            else:
                for k in KINDS:
                    totals[k] += counts[k]
    for key, (_, i) in expected.items():
        if key not in seen:
            issue('missing-bill-request', i)
    control_amount = amount(control.get('amount'))
    if control_amount is None:
        issue('unknown-control-amount')
    elif money_known and control_amount != line_sum:
        issue('amount-control-mismatch')

    usage = dict(deltas(before, after, run['projectId'], (*KINDS, 'turns')))
    if usage.keys() - {model}:
        issue('unexpected-usage-model')
    local = usage.get(model, dict.fromkeys((*KINDS, 'turns'), 0))
    if local['turns'] != len(run['attempts']):
        issue('usage-turn-count-mismatch')
    local_tokens = {k: local[k] for k in KINDS}
    if not any(local_tokens.values()):
        issue('no-reported-usage-tokens')
    elif tokens_known and totals != local_tokens:
        issue('token-breakdown-mismatch')

    status = 'not-reconciled' if issues else 'fixture-match' if bill['source'] == 'fixture' else 'reconciled'
    return {'status': status, 'billSource': bill['source'], 'projectId': run['projectId'],
            'conversationId': run['conversationId'], 'model': {'provider': model[0], 'id': model[1]},
            'attempts': [{'number': n, 'turnId': t, 'mappedRequests': expected_counts[t],
                          'matchedRequestIds': joined[t]} for t, (n, _, _) in turns.items()],
            'usageTurns': local['turns'], 'billRows': len(rows), 'uniqueBillRequests': len(seen),
            'billControlRequests': control_count if type(control_count) is int else None,
            'usageTokens': local_tokens, 'billTokens': totals if tokens_known else None,
            'currency': currency, 'billLineSum': format(line_sum, 'f') if money_known else None,
            'billControlAmount': format(control_amount, 'f') if control_amount is not None else None,
            'taskBilledAmount': format(line_sum, 'f') if status == 'reconciled' else None, 'issues': issues}


def unique_fields(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs), 'duplicate JSON key')
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ('run', 'before', 'after', 'map', 'bill'):
        p.add_argument('--' + name, type=Path, required=True)
    args = p.parse_args()
    inputs, hashes = {}, {}
    try:
        for name, path in vars(args).items():
            require(path.is_file(), 'expected a regular file')
            with path.open('rb') as f:
                raw = f.read((16 << 20) + 1)
            require(len(raw) <= 16 << 20, 'input exceeds 16 MiB')
            hashes[name] = hashlib.sha256(raw).hexdigest()
            inputs[name] = json.loads(raw.decode('utf-8'), object_pairs_hook=unique_fields)
        result = reconcile(inputs['run'], inputs['before'], inputs['after'], inputs['map'], inputs['bill'])
    except (OSError, ValueError, KeyError, TypeError, AttributeError, RecursionError):
        p.exit(2, 'Invalid local input; check file access, JSON and the billing guide.\n')
    print(json.dumps({**result, 'inputSha256': hashes}, indent=2))
    return int(result['status'] == 'not-reconciled')


if __name__ == '__main__':
    sys.exit(main())

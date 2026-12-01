"""Estimate one isolated project's usage delta. Never treat absent pricing as free."""
import argparse
import json
from decimal import Decimal, InvalidOperation
from pathlib import Path


KINDS = ('input', 'output', 'cacheRead', 'cacheWrite')


def index(snapshot, project, kinds=KINDS):
    if not isinstance(snapshot, dict) or not isinstance(snapshot.get('rows'), list):
        raise ValueError('Expected a /usage snapshot with rows')
    totals = {}
    for row in snapshot['rows']:
        if row['projectId'] != project:
            continue
        key = (row['provider'], row['model'])
        counts = totals.setdefault(key, dict.fromkeys(kinds, 0))
        for kind in kinds:
            count = row[kind]
            if type(count) is not int or count < 0:
                raise ValueError('Usage counters must be nonnegative integers')
            counts[kind] += count
    return totals


def deltas(before, after, project, kinds=KINDS):
    start, end = index(before, project, kinds), index(after, project, kinds)
    for key in sorted(start.keys() | end.keys()):
        change = {f: end.get(key, {}).get(f, 0) - start.get(key, {}).get(f, 0) for f in kinds}
        if min(change.values()) < 0:
            raise ValueError('Usage went backwards; do not compare different or reset profiles')
        if any(change.values()):
            yield key, change


def estimate(before, after, project, prices=None):
    if prices is not None and (not isinstance(prices.get('currency'), str) or not prices['currency'] or not prices.get('version') or not isinstance(prices.get('ratesPerMillion'), dict)):
        raise ValueError('Provide one currency, price version and ratesPerMillion object')
    rows, subtotal = [], Decimal(0)
    for (provider, model), change in deltas(before, after, project):
        rates = (prices or {}).get('ratesPerMillion', {}).get(provider, {}).get(model, {})
        value, known = Decimal(0), True
        for kind, count in change.items():
            if not count:
                continue
            if kind not in rates or rates[kind] is None:
                known = False
                continue
            rate = Decimal(str(rates[kind]))
            if not rate.is_finite() or rate < 0:
                raise ValueError('Rates must be finite and nonnegative')
            value += rate * count / 1_000_000
        if known:
            subtotal += value
        rows.append({'provider': provider, 'model': model, 'tokens': change,
                     'estimate': format(value, 'f') if known else None})
    complete = bool(rows) and all(r['estimate'] is not None for r in rows)
    return {'source': 'OhMyGame /usage snapshot delta (not a bill)', 'projectId': project,
            'currency': (prices or {}).get('currency'), 'priceVersion': (prices or {}).get('version'),
            'coverage': 'no-reported-tokens' if not rows else 'priced' if complete else 'unknown-price',
            'rows': rows, 'estimate': format(subtotal, 'f') if complete else None}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('before', 'after', 'project'):
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--prices', help='Optional local, versioned price table; an omitted price is unknown')
    a = parser.parse_args()
    try:
        def load(p):
            return json.loads(Path(p).read_text(encoding='utf-8'), parse_float=Decimal)
        print(json.dumps(estimate(load(a.before), load(a.after), a.project, load(a.prices) if a.prices else None), indent=2))
    except (OSError, TypeError, ValueError, KeyError, AttributeError, InvalidOperation) as err:
        parser.exit(2, f'Invalid input ({type(err).__name__}); check snapshot and pricing formats.\n')


if __name__ == '__main__':
    main()

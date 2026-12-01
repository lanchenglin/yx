"""All amounts, identities and controls here are invented, never account evidence."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from reconcile import reconcile


def example():
    run = {'schema': 1, 'mode': 'simulated', 'projectId': 'p', 'conversationId': 'c',
           'model': {'provider': 'custom-demo', 'id': 'm'}, 'attempts': []}
    for i in range(2):
        run['attempts'].append({'number': i, 'turnId': f't{i}', 'started': f'2026-11-03T12:0{i}:00+00:00',
                                'ended': f'2026-11-03T12:0{i}:59+00:00', 'sessionModelVerified': True,
                                'status': 'failed' if i == 0 else 'exported',
                                'tools': {'terminal': 'agent.completed', 'completed': 8, 'failed': 1}})
    mapping = {'projectId': 'p', 'conversationId': 'c', 'scopeId': 'dedicated-demo',
               'dedicated': True, 'complete': True, 'requests': []}
    bill = {'source': 'fixture', 'scopeId': 'dedicated-demo', 'complete': True,
            'windowStart': '2026-11-03T12:00:00Z', 'windowEnd': '2026-11-03T12:02:00Z',
            'control': {'requestCount': 3, 'amount': '0.30', 'currency': 'USD'}, 'rows': []}
    for key, minute, charge in [('a', 0, '0.10'), ('b', 0, '0'), ('c', 1, '0.20')]:
        mapping['requests'].append({'requestId': key, 'turnId': f't{minute}'})
        bill['rows'].append({'requestId': key, 'at': f'2026-11-03T12:0{minute}:59.987Z',
                             'provider': 'custom-demo', 'model': 'm', 'amount': charge, 'currency': 'USD',
                             'tokens': {'input': 4, 'output': 1, 'cacheRead': 2, 'cacheWrite': 0}})
    def snap(turns, n):
        return {'rows': [{'projectId': 'p', 'provider': 'custom-demo', 'model': 'm', 'turns': turns,
                          'input': 4*n, 'output': n, 'cacheRead': 2*n, 'cacheWrite': 0}]}
    return {'run': run, 'before': snap(0, 0), 'after': snap(2, 3), 'map': mapping, 'bill': bill}


class ReconciliationTests(unittest.TestCase):
    def setUp(self):
        self.data = example()
        self.bill = self.data['bill']
        self.rows = self.bill['rows']
        self.requests = self.data['map']['requests']

    def report(self):
        return reconcile(*[self.data[k] for k in ('run', 'before', 'after', 'map', 'bill')])

    def not_matched(self, *codes):
        report = self.report()
        self.assertEqual(report['status'], 'not-reconciled')
        self.assertIsNone(report['taskBilledAmount'])
        self.assertLessEqual(set(codes), {v['code'] for v in report['issues']})
        return report

    def test_multiple_requests_and_repair_not_tools_or_turns(self):
        r = self.report()
        self.assertEqual(r['status'], 'fixture-match')
        self.assertIsNone(r['taskBilledAmount'])
        self.assertEqual(r['billLineSum'], '0.30')
        self.assertEqual(r['billTokens'], r['usageTokens'])
        self.assertEqual([a['matchedRequestIds'] for a in r['attempts']], [2, 1])
        self.assertEqual((r['usageTurns'], r['uniqueBillRequests']), (2, 3))
        self.bill['source'] = 'provider-bill'
        self.not_matched('simulation-is-not-provider-evidence')
        # Exercise the operator-supplied evidence branch; inputs are still synthetic here.
        self.data['run']['mode'] = 'daemon'
        self.assertEqual(self.report()['taskBilledAmount'], '0.30')

    def test_omission_and_duplicate_even_when_all_totals_are_unchanged(self):
        self.rows[0]['requestId'] = 'b'
        self.not_matched('duplicate-bill-request', 'missing-bill-request')

    def test_no_filtering_extra_or_unattributable_rows(self):
        del self.rows[1]['requestId']
        self.requests[2]['turnId'] = 'other'
        self.not_matched('unattributed-bill-request', 'missing-bill-request', 'unattributed-map-request',
                         'turn-without-mapped-requests')

    def test_missing_free_request_on_both_sides_caught_by_control(self):
        self.rows.pop(1)
        self.requests.pop(1)
        self.not_matched('missing-or-mismatched-control-count', 'token-breakdown-mismatch')

    def test_absent_controls_and_empty_bill_never_mean_no_charge(self):
        self.rows.clear()
        del self.bill['control']
        r = self.not_matched('missing-or-mismatched-control-count', 'unknown-control-amount',
                             'unknown-control-currency', 'missing-bill-request')
        self.assertIsNone(r['billLineSum'])
        self.assertIsNone(r['billTokens'])

    def test_explicit_fully_credited_bill_can_reconcile_to_zero(self):
        self.data['run']['mode'] = 'daemon'
        self.bill['source'] = 'provider-bill'
        self.bill['control']['amount'] = '0.00'
        for row in self.rows:
            row['amount'] = '0.00'
        self.assertEqual(self.report()['taskBilledAmount'], '0.00')

    def test_money_and_token_checks_are_independent(self):
        self.rows[0]['amount'] = '0.100000000001'
        r = self.not_matched('amount-control-mismatch')
        self.assertEqual(r['billTokens'], r['usageTokens'])
        self.rows[0]['amount'] = '0.10'
        self.rows[1]['tokens'].update(input=3, cacheRead=3)  # same gross token count
        r = self.not_matched('token-breakdown-mismatch')
        self.assertEqual(r['billLineSum'], r['billControlAmount'])

    def test_unknown_cost_or_currency_never_summed(self):
        for value in (None, -1, True, 0.1, 'NaN', '1e12', '-0.3', '0.0000000000001'):
            with self.subTest(value=value):
                self.rows[0]['amount'] = value
                self.assertIsNone(self.not_matched('unknown-line-amount')['billLineSum'])
        self.rows[0]['amount'] = '0.10'
        self.rows[1]['currency'] = 'EUR'
        self.assertIsNone(self.not_matched('mixed-or-unknown-currency')['billLineSum'])

    def test_unknown_counts_and_zero_are_different(self):
        del self.rows[1]['tokens']['cacheWrite']
        self.bill['control'].pop('amount')
        r = self.not_matched('incomplete-token-breakdown', 'unknown-control-amount')
        self.assertIsNone(r['billTokens'])
        self.assertIsNone(r['billControlAmount'])
        self.data['after'] = self.data['before']
        self.not_matched('no-reported-usage-tokens', 'usage-turn-count-mismatch')

    def test_scope_model_and_incomplete_evidence(self):
        self.data['map'].update(projectId='other', scopeId='other', complete=False)
        self.data['after']['rows'].append({**self.data['after']['rows'][0], 'provider': 'another'})
        self.rows[2]['model'] = 'other'
        self.requests.append(self.requests[0])
        self.not_matched('task-scope-not-established', 'request-model-mismatch', 'unexpected-usage-model',
                         'duplicate-mapped-request', 'incomplete-export-or-map')

    def test_windows_and_incomplete_attempts(self):
        self.rows[0]['at'] = self.bill['windowEnd']
        self.bill['windowStart'] = '2026-11-03T21:00:01+09:00'
        self.data['run']['attempts'][1]['turnId'] = 't0'
        self.not_matched('request-outside-export-window', 'request-outside-mapped-turn',
                         'bill-window-does-not-cover-task', 'incomplete-or-duplicate-workflow-turn')
        del self.data['run']['attempts'][1]['turnId']
        self.not_matched('incomplete-or-duplicate-workflow-turn')

    def test_cli_exit_codes_hashes_and_redaction(self):
        with TemporaryDirectory() as tmp:
            args = [sys.executable, '-IB', str(Path(__file__).with_name('reconcile.py'))]
            for k, value in self.data.items():
                path = Path(tmp, k)
                path.write_text(json.dumps(value))
                args += ['--' + k, str(path)]
            def cli():
                return subprocess.run(args, capture_output=True, text=True)
            ok = cli()
            self.assertEqual(ok.returncode, 0, ok.stderr)
            self.assertEqual(set(json.loads(ok.stdout)['inputSha256']), self.data.keys())
            self.rows.pop(1)
            path = Path(tmp, 'bill')
            path.write_text(json.dumps(self.bill))
            self.assertEqual(cli().returncode, 1)
            for bad in ('{"secret":"PRIVATE-VALUE", "secret":0}',
                        json.dumps({**self.bill, 'PRIVATE-VALUE': 'x'})):
                path.write_text(bad)
                result = cli()
                self.assertEqual(result.returncode, 2)
                self.assertNotIn('PRIVATE-VALUE', result.stdout + result.stderr)


if __name__ == '__main__':
    unittest.main()

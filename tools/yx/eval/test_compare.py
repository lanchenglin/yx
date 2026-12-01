"""Offline synthetic data only; no daemon, browser, provider or network."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

if sys.flags.isolated:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
import compare

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'tools/yx/workflow'))
from workflow import HINTS  # actual producer's prompt, including whitespace


def sha(data):
    return hashlib.sha256(data).hexdigest()


class CompareTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.plan = {'schema': 1, 'mode': 'simulated', 'pairs': []}
        self.case = sha(b'one predeclared browser case')
        self.pair('one')

    def pair(self, name):
        brief = b'public synthetic brief\r\n'
        p = {'id': name, 'briefSha256': sha(brief), 'caseSha256': self.case}
        self.plan['pairs'].append(p)
        for arm in compare.ARMS:
            p[arm] = name + '-' + arm
            folder = self.root / p[arm] / 'attempt-0'
            folder.mkdir(parents=True)
            prompt = brief + HINTS[arm].encode()
            (folder / 'prompt.txt').write_bytes(prompt)
            web = sha(p[arm].encode())
            a = {'number': 0, 'stage': 'awaiting-playtest', 'status': 'exported', 'promptSha256': sha(prompt),
                 'turnId': 't', 'sessionModelVerified': True, 'artifacts': {'web': {'sha256': web}},
                 'browser': {'source': 'automated-browser', 'result': 'pass', 'caseSha256': self.case, 'webSha256': web},
                 'tools': {'terminal': 'agent.completed', 'completed': 2, 'failed': 2}, 'elapsedSeconds': 9.5, 'reviews': []}
            run = {'schema': 1, 'mode': 'simulated', 'base': 'http://127.0.0.1:1234', 'briefSha256': sha(brief),
                   'promptVariant': arm, 'model': {'provider': 'test', 'id': 'test-model'}, 'template': 'blank-web-game',
                   'clientRevision': 'c'*40, 'daemonRevisionDeclared': 'd'*40, 'projectId': p[arm], 'attempts': [a],
                   'clientSha256': {'workflow.py': 'f'*64, 'protocol.py': 'a'*64}}
            (folder.parent / 'run.json').write_text(json.dumps(run))
        return p

    def change(self, arm, fn, name='one'):
        path = self.root / (name + '-' + arm) / 'run.json'
        data = json.loads(path.read_bytes())
        fn(data, data['attempts'][0])
        path.write_text(json.dumps(data))

    def report(self):
        return compare.compare(self.plan, self.root)

    def cli(self):
        path = self.root / 'plan.json'
        path.write_text(json.dumps(self.plan))
        return subprocess.run([sys.executable, '-I', '-B', str(Path(compare.__file__)), str(path)], capture_output=True)

    def test_planned_pairs_include_generation_failure_and_ignore_repair(self):
        self.pair('two')

        def repaired(run, a):
            run['attempts'].append({**a, 'number': 1, 'elapsedSeconds': 1000})
            a.update(status='failed', stage='web-build', elapsedSeconds=3, artifacts={}, tools={**a['tools'], 'failed': 1})
            del a['browser']
        self.change('baseline', repaired)
        self.change('v1', lambda _, a: a['browser'].update(result='fail'), 'two')
        report = json.loads(self.cli().stdout)
        m = report['matched']
        self.assertEqual((report['mode'], report['plannedSlots'], m['pairs']), ('simulated', 4, 2))
        self.assertEqual(m['baseline']['outcomes'], {'pass': 1, 'generation-failed': 1})
        self.assertEqual(m['v1']['outcomes'], {'pass': 1, 'fail': 1})
        self.assertEqual(m['baseline']['confirmedFirstPlayableRate'], 0.5)
        self.assertEqual(m['toolsFailed']['sum'], {'baseline': 3, 'v1': 4})
        self.assertEqual(m['elapsedSeconds']['meanDeltaV1MinusBaseline'], 3.25)
        self.assertEqual(report['rows'][0]['baseline']['laterAttempts'], 1)

    def test_browser_evidence_not_interchangeable(self):
        for change, expected in [
                ({'caseSha256': 'f'*64}, 'wrong-browser-case'), ({'webSha256': None}, 'unbound-browser-result'),
                ({'source': 'human-browser'}, 'unbound-browser-result'), ({'result': 'inconclusive'}, 'inconclusive'),
                (None, 'not-tested')]:
            with self.subTest(expected=expected):
                def mutate(_, a):
                    a['reviews'] = [{'target': 'static', 'result': 'pass'}]
                    a['browser'] = {**a['browser'], 'source': 'automated-browser', 'caseSha256': self.case,
                                    'webSha256': a['artifacts']['web']['sha256'], 'result': 'pass', **(change or {})}
                    if change is None:
                        del a['browser']
                self.change('v1', mutate)
                report = self.report()
                self.assertEqual(report['registeredSlots']['v1']['outcomes'], {expected: 1})
                self.assertEqual(report['matched']['v1']['confirmedPasses'], 0)
                self.assertEqual(report['nonComparablePairs'], int(expected in ('wrong-browser-case', 'unbound-browser-result')))

    def test_unknown_or_mismatched_versions(self):
        self.change('baseline', lambda r, _: r.update(daemonRevisionDeclared=None))
        report = self.report()
        self.assertEqual((report['matched']['pairs'], report['versionUnknown']['pairs']), (0, 1))
        self.assertIn('unknown-daemonRevisionDeclared', report['rows'][0]['reasons'])
        self.change('baseline', lambda r, _: r.update(daemonRevisionDeclared='d'*40))
        for field, value, reason in [('model', {'id': 'other', 'provider': 'test'}, 'different-model'),
                                     ('model', {'id': 'test-model', 'provider': 'else'}, 'different-provider'),
                                     ('template', {'exampleId': 'another'}, 'different-template'),
                                     ('daemonRevisionDeclared', 'e'*40, 'different-daemonRevisionDeclared'),
                                     ('clientSha256', {'protocol.py': 'a'*64, 'workflow.py': '0'*64}, 'different-workflowSha256')]:
            with self.subTest(reason=reason):
                self.change('v1', lambda r, _: r.update({field: value}))
                self.assertIn(reason, self.report()['rows'][0]['reasons'])

    def test_metrics_unknown_on_partial_stream_not_zero_or_different_subsets(self):
        self.pair('two')
        self.change('baseline', lambda _, a: a.update(status='failed', tools={'terminal': None, 'failed': 1}, elapsedSeconds=False))
        self.change('v1', lambda _, a: a.update(tools={'terminal': 'agent.error', 'failed': None}), 'two')
        report = self.report()
        self.assertEqual(report['rows'][0]['baseline']['toolsFailedObserved'], 1)
        self.assertEqual(report['matched']['toolsFailed']['sum'], dict.fromkeys(compare.ARMS))
        self.assertEqual(report['matched']['toolsFailed']['unknownPairs'], 2)
        self.assertEqual(report['matched']['elapsedSeconds']['knownPairs'], 1)

    def test_missing_and_mixed_mode_stay_visible(self):
        p = self.pair('two')
        p['v1'] = 'not-collected'
        self.change('v1', lambda r, _: r.update(mode='daemon'))
        report = self.report()
        self.assertEqual((report['nonComparablePairs'], report['matched']['pairs'], report['plannedSlots']), (2, 0, 4))
        self.assertIsNone(report['matched']['v1']['confirmedFirstPlayableRate'])
        self.assertEqual(report['registeredSlots']['v1']['outcomes'], {'ineligible': 2})
        self.assertEqual(report['registeredSlots']['baseline']['confirmedPasses'], 2)
        self.assertIsNone(report['rows'][0]['v1']['toolsFailed'])
        (self.root / 'one-v1/run.json').write_bytes(b'{')
        self.assertIn('v1:missing-or-invalid-run.json', self.report()['rows'][0]['reasons'])

    def test_actual_prompt_hash_and_pinned_treatment(self):
        prompt = self.root / 'one-v1/attempt-0/prompt.txt'
        original = prompt.read_bytes()
        for bad in (original.replace(b'brief', b'other'), original[:-1] + b'!', original[:-compare.V1_BYTES]):
            prompt.write_bytes(bad)
            self.change('v1', lambda _, a: a.update(promptSha256=sha(bad)))  # label + self-consistent hash not enough
            self.assertIn('v1:prompt-bytes-mismatch', self.report()['rows'][0]['reasons'])
        prompt.write_bytes(original)
        self.assertIn('v1:prompt-bytes-mismatch', self.report()['rows'][0]['reasons'])
        prompt.unlink()
        self.assertIn('v1:missing-or-invalid-prompt.txt', self.report()['rows'][0]['reasons'])
        self.change('baseline', lambda r, _: r.update(briefSha256='1'*64))
        self.assertIn('baseline:variant-or-brief-mismatch', self.report()['rows'][0]['reasons'])

    def test_copied_evidence_or_duplicate_path_not_an_independent_trial(self):
        self.change('v1', lambda r, _: r.update(projectId='one-baseline'))
        self.assertIn('baseline:reused-project', self.report()['rows'][0]['reasons'])
        self.pair('two')['baseline'] = 'one-baseline'
        report = self.report()
        self.assertEqual(report['nonComparablePairs'], 2)
        self.assertIn('baseline:reused-directory', report['rows'][1]['reasons'])

    def test_ambiguous_or_missing_attempt_zero(self):
        self.change('v1', lambda r, a: r['attempts'].append(a.copy()))
        self.assertIn('v1:missing-or-ambiguous-attempt-0', self.report()['rows'][0]['reasons'])
        self.change('v1', lambda r, _: r.update(attempts=[]))
        self.assertEqual(self.report()['nonComparablePairs'], 1)

    def test_wrong_mode_and_plan_errors(self):
        self.plan['mode'] = 'daemon'
        report = json.loads(self.cli().stdout)
        self.assertEqual(report['matched']['pairs'], 0)
        self.assertEqual(report['registeredSlots']['baseline']['outcomes'], {'ineligible': 1})
        self.plan['pairs'].append(self.plan['pairs'][0])
        self.assertEqual(self.cli().returncode, 2)


if __name__ == '__main__':
    unittest.main()

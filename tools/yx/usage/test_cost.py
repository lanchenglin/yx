import unittest
from cost import estimate


def snapshot(model='game', **counts):
    return {'rows': [{'provider': 'custom-example', 'model': model, 'projectId': 'p',
                      'input': 0, 'output': 0, 'cacheRead': 0, 'cacheWrite': 0, **counts}]}


def prices(**rates):
    return {'version': 'fixture-1', 'currency': 'USD', 'ratesPerMillion': {'custom-example': {'game': rates}}}


class CostTests(unittest.TestCase):
    def test_multiple_days_and_cache(self):
        end = snapshot(input=7, cacheRead=2)
        end['rows'] += snapshot(input=5, output=5)['rows']
        result = estimate(snapshot(input=2), end, 'p', prices(input='1.5', output=2, cacheRead='0.5'))
        self.assertEqual(result['estimate'], '0.000026')
        self.assertEqual(result['coverage'], 'priced')

    def test_unknown_not_zero_even_with_partial_table(self):
        result = estimate(snapshot(), snapshot(input=10, output=1), 'p', prices(input=0))
        self.assertIsNone(result['estimate'])
        self.assertIsNone(result['rows'][0]['estimate'])
        self.assertEqual(estimate(snapshot(), snapshot(input=1), 'p', prices(input=0))['estimate'], '0')

    def test_empty_or_other_project_not_free(self):
        for p in ('p', 'other'):
            result = estimate(snapshot(input=5), snapshot(input=5), p)
            self.assertIsNone(result['estimate'])
            self.assertEqual(result['coverage'], 'no-reported-tokens')

    def test_decrease_or_missing_counts_rejected(self):
        with self.assertRaises(ValueError):
            estimate(snapshot(input=2), snapshot(input=1), 'p')
        with self.assertRaises(ValueError):
            estimate(snapshot(), snapshot(input=True), 'p')
        with self.assertRaises(ValueError):
            estimate(snapshot(), snapshot(input=1), 'p', prices(input='NaN'))


if __name__ == '__main__':
    unittest.main()

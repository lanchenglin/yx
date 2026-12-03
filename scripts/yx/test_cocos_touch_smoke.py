"""Offline validation of the generic browser driver's input contract."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('driver', Path(__file__).with_name('cocos-touch-smoke.py'))
driver = importlib.util.module_from_spec(spec)
spec.loader.exec_module(driver)


class Cases(unittest.TestCase):
    def load(self, obj):
        with tempfile.TemporaryDirectory() as directory:
            p = Path(directory) / 'case.json'
            p.write_text(json.dumps(obj), encoding='utf-8')
            return driver.load_case(p)

    def test_all_supported_actions(self):
        steps = [{'wait': "s.phase === 'ready'"}, {'tap': [185, 755]},
                 {'delayMs': 100}, {'shot': 'first-frame'}, {'reload': True}]
        self.assertEqual(self.load({'steps': steps}), steps)

    def test_invalid_cases(self):
        for case in [[], {}, {'steps': []}, {'steps': 'bad'}, {'steps': [{'tap': [1, 2]}], 'extra': True}]:
            with self.subTest(case=case), self.assertRaises(ValueError):
                self.load(case)

    def test_rejects_unsafe_paths_and_invalid_coordinates(self):
        for step in [{'shot': '../escape'}, {'shot': '/tmp/escape'}, {'tap': [-1, 2]},
                     {'tap': [390, 845]}, {'tap': [True, 2]}, {'tap': [1, 2, 3]},
                     {'wait': ''}, {'delayMs': 5001}, {'reload': False}, {'eval': 'mutate()'},
                     {'tap': [1, 2], 'shot': 'bad'}]:
            with self.subTest(step=step), self.assertRaises(ValueError):
                self.load({'steps': [step]})

    def test_unique_screenshots_and_step_limit(self):
        for steps in [[{'shot': 'same'}, {'shot': 'same'}], [{'reload': True}] * 501]:
            with self.assertRaises(ValueError):
                self.load({'steps': steps})


if __name__ == '__main__':
    unittest.main()

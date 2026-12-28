"""Exercise the actual Linux workflow commands. Scratch TAP is never acceptance evidence."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import textwrap
import unittest

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = (ROOT / '.github/workflows/wb129-full-regression.yml').read_text()
STEPS = {part.splitlines()[0]: textwrap.dedent(part.split('run: |\n', 1)[1])
         for part in WORKFLOW.split('      - name: ')[1:] if 'run: |\n' in part}


class LinuxRegressionRunner(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.ev = self.root / 'wb129-evidence'
        self.ev.mkdir()
        self.tests = self.root / 'V6_BO/tests'
        self.tests.mkdir(parents=True)

    def step(self, prefix, expect, **env):
        step, = [body for title, body in STEPS.items() if title.startswith(prefix)]
        proc = subprocess.run(['bash', '--noprofile', '--norc', '-e', '-o', 'pipefail', '-c', step],
                              cwd=self.root, capture_output=True, text=True, timeout=40,
                              env=dict(PATH=os.environ['PATH'], RUNNER_TEMP=str(self.root),
                                       GITHUB_OUTPUT=str(self.root/'outputs'),
                                       GITHUB_STEP_SUMMARY=str(self.root/'summary'), **env))
        self.assertEqual(proc.returncode, expect, proc.stdout + proc.stderr)
        return proc.stdout + proc.stderr

    def test_failed_child_does_not_stop_the_selection_or_lose_its_own_receipt(self):
        for i in range(20):
            group = 126 + min(i, 3)
            self.tests.joinpath(f'wb{group}-{i:02}.test.js').write_text(
                "require('node:test')('runner control', () => {" +
                ("throw Error('expected negative control')" if i == 3 else "") + "});\n")
        self.step('Dynamically select', 0)
        self.step('Run every selected', 1)
        entries = [line.split('\t') for line in (self.ev / 'results.tsv').read_text().splitlines()]
        self.assertEqual([r[0] for r in entries], (self.root/'wb129-tests.txt').read_text().splitlines())
        self.assertEqual([i for i, r in enumerate(entries) if r[1] != '0'], [3])
        self.assertIn('expected negative control', Path(entries[3][-1]).read_text())
        (self.tests/'fayo-integration-http-1229.test.js').write_text("throw Error('expected failure');\n")
        self.step('Existing 1229', 1)
        self.step('Build per-commit', 0)
        report = self.ev / 'wb129-full-regression-evidence.json'
        result = json.loads(report.read_text())
        self.assertEqual(result['totals']['failedFiles'], 2)
        self.assertEqual(result['coverage']['recorded'], 21)
        self.assertTrue(result['coverage']['complete'])
        # Even with all exit codes green, missing or duplicated paths cannot attest the selection.
        tsv = self.ev/'results.tsv'
        green = [line for line in tsv.read_text().splitlines() if line.split('\t')[1] == '0']
        tsv.write_text('\n'.join(green + green[:2]) + '\n')
        self.step('Build per-commit', 0)
        result = json.loads(report.read_text())
        self.assertEqual(result['totals']['failedFiles'], 0)
        self.assertEqual(len(result['coverage']['missing']), 2)
        self.assertFalse(result['coverage']['complete'])

    def test_missing_selection_and_wrong_revision_fail(self):
        self.step('Dynamically select', 1)
        self.step('Run every selected', 1)
        err = self.step('Verify exact', 1, GITHUB_SHA='a'*40, REQUESTED_SHA='b'*40)
        self.assertIn('candidate_sha', err)


if __name__ == '__main__':
    unittest.main()

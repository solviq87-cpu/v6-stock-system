"""Isolated publication controls; synthetic mutations are not market evidence.

QS_PUBLICATION_BASE_REF=7cf7ae1 reproduces the old renderer without changing
the checked-in result, source archive, reports or plot. No collector, original
market experiment, network request, message or account operation is run here.
"""
import copy
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

FOLDER=Path(__file__).resolve().parent
REPO=FOLDER.parents[2]
RELATIVE=FOLDER.relative_to(REPO)
BASE_REF=os.environ.get('QS_PUBLICATION_BASE_REF')
OLD_MD='PREVIOUS VERIFIED REPORT — must survive rejection\n'
OLD_PNG=b'previous-verified-plot\x00\xff'


def read_fixture(name):
    if BASE_REF:
        return subprocess.check_output(['git','show',f'{BASE_REF}:{RELATIVE/name}'],cwd=REPO)
    return (FOLDER/name).read_bytes()


def rebind(data,receipt):
    """Synthetic display fixture only; this is NOT independent arithmetic."""
    raw=(json.dumps(data,ensure_ascii=False,indent=2)+'\n').encode()
    receipt=copy.deepcopy(receipt)
    receipt['resultSha256']=hashlib.sha256(raw).hexdigest()
    receipt['resultBytes']=len(raw)
    return raw,receipt


class PublicationTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(prefix='qs-publication-control-')
        self.addCleanup(self.tmp.cleanup)
        self.folder=Path(self.tmp.name)
        # New helpers are copied for the actual consumer under test. The old
        # renderer does not import them, so baseline behaviour remains old.
        for candidate in FOLDER.glob('*.py'):
            if candidate.name.startswith('test-'):
                continue
            target=self.folder/candidate.name
            if BASE_REF and candidate.name in ('render-real-ohlc.py','verify-real-ohlc.py'):
                target.write_bytes(read_fixture(candidate.name))
            elif not BASE_REF or candidate.name not in ('render-real-ohlc.py','verify-real-ohlc.py'):
                target.write_bytes(candidate.read_bytes())
        specs=FOLDER/'result-contract-fields.json'
        if specs.exists():
            (self.folder/specs.name).write_bytes(specs.read_bytes())
        reference=FOLDER/'result-contract-reference.json'
        if reference.exists():(self.folder/reference.name).write_bytes(reference.read_bytes())
        self.raw=read_fixture('real-ohlc-result.json')
        self.data=json.loads(self.raw)
        self.receipt=json.loads(read_fixture('real-ohlc-independent.json'))
        (self.folder/'real-ohlc-result.json').write_bytes(self.raw)
        self.write_receipt(self.receipt)
        (self.folder/'REAL_OHLC.md').write_text(OLD_MD)
        (self.folder/'real-ohlc-estimators.png').write_bytes(OLD_PNG)

    def write_receipt(self,receipt):
        (self.folder/'real-ohlc-independent.json').write_text(json.dumps(receipt))

    def write_data(self,data,*,bind=False):
        raw=(json.dumps(data,ensure_ascii=False,indent=2)+'\n').encode()
        if bind:
            raw,receipt=rebind(data,self.receipt)
            self.write_receipt(receipt)
        (self.folder/'real-ohlc-result.json').write_bytes(raw)

    def render(self):
        env={**os.environ,'MPLBACKEND':'Agg','PYTHONPATH':str(self.folder)}
        return subprocess.run([sys.executable,str(self.folder/'render-real-ohlc.py')],
                              cwd=self.folder,env=env,capture_output=True,text=True,timeout=30)

    def assert_rejected_unchanged(self):
        result=self.render()
        self.assertNotEqual(result.returncode,0,'unverified input was published successfully')
        if not BASE_REF:self.assertNotIn('ModuleNotFoundError',result.stderr,'missing runtime is not a contract rejection')
        self.assertEqual((self.folder/'REAL_OHLC.md').read_text(),OLD_MD)
        self.assertEqual((self.folder/'real-ohlc-estimators.png').read_bytes(),OLD_PNG)

    def test_valid_original_result_remains_readable(self):
        result=self.render()
        self.assertEqual(result.returncode,0,result.stderr)
        report=(self.folder/'REAL_OHLC.md').read_text()
        self.assertIn('119',report)
        self.assertIn('独立',report)
        self.assertNotEqual(report,OLD_MD)
        self.assertGreater(len((self.folder/'real-ohlc-estimators.png').read_bytes()),1000)

    def test_changed_estimate_cannot_reuse_the_old_arithmetic_receipt(self):
        altered=copy.deepcopy(self.data)
        altered['estimates']['parkinson']['annualizedVolatilityPct']=99
        self.write_data(altered)
        self.assert_rejected_unchanged()

    def test_missing_arithmetic_receipt_cannot_publish(self):
        (self.folder/'real-ohlc-independent.json').unlink()
        self.assert_rejected_unchanged()

    def test_wrong_result_hash_cannot_publish(self):
        altered=copy.deepcopy(self.receipt)
        altered['resultSha256']='0'*64
        altered['resultBytes']=len(self.raw)
        self.write_receipt(altered)
        self.assert_rejected_unchanged()

    def test_unverified_receipt_status_cannot_publish(self):
        altered=copy.deepcopy(self.receipt)
        altered['status']='not-evaluated'
        self.write_receipt(altered)
        self.assert_rejected_unchanged()

    def test_bound_but_inconsistent_denominator_cannot_publish(self):
        altered=copy.deepcopy(self.data)
        altered['coverage']['returnObservations']+=1
        self.write_data(altered,bind=True)
        self.assert_rejected_unchanged()

    def test_bound_trade_permission_cannot_become_research_evidence(self):
        altered=copy.deepcopy(self.data)
        altered['canTrade']=True
        self.write_data(altered,bind=True)
        self.assert_rejected_unchanged()

    def test_dynamic_annualization_and_axis_use_the_supplied_result(self):
        # Conditional display fixture: no new market data, prediction, outcome
        # or independent arithmetic receipt is asserted by this mutation.
        altered=copy.deepcopy(self.data)
        altered['sample']['periodsPerYear']=366
        values=[]
        for row in altered['estimates'].values():
            row['annualizedVolatilityPct']=math.sqrt(row['dailyVariance']*366)*100
            values.append(row['annualizedVolatilityPct'])
        helper=self.folder/'qs_result_contract.py'
        if helper.exists() and not BASE_REF:
            spec=importlib.util.spec_from_file_location('qs_display_fixture_contract',helper)
            module=importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            altered['resultContract']=module.build_contract(altered)
        self.write_data(altered,bind=True)
        # Observe the real axes used by the renderer, including after close().
        # The hook changes no plotting behaviour and lives only in this temp.
        (self.folder/'sitecustomize.py').write_text('''
import atexit,json
from pathlib import Path
from matplotlib.axes import Axes
original=Axes.set_xlim
axes=[]
def record(self,*args,**kwargs):
    result=original(self,*args,**kwargs)
    if not any(item is self for item in axes): axes.append(self)
    return result
Axes.set_xlim=record
@atexit.register
def save():
    Path('plot-limits.json').write_text(json.dumps([list(a.get_xlim()) for a in axes]))
''')
        result=self.render()
        self.assertEqual(result.returncode,0,result.stderr)
        report=(self.folder/'REAL_OHLC.md').read_text()
        self.assertIn('366',report)
        self.assertIn(f'{min(values):.2f}%',report)
        self.assertIn(f'{max(values):.2f}%',report)
        self.assertNotIn('21.88%至23.51%',report)
        axes=json.loads((self.folder/'plot-limits.json').read_text())
        self.assertTrue(axes,'no real plot axes were observed')
        self.assertTrue(any(lo<=0 and hi>=max(values) for lo,hi in axes),axes)

    def test_missing_assumptions_preserves_both_outputs(self):
        altered=copy.deepcopy(self.data)
        del altered['estimates']['parkinson']['assumptions']
        if not BASE_REF:
            spec=importlib.util.spec_from_file_location('qs_missing_text_contract',self.folder/'qs_result_contract.py')
            module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
            altered['resultContract']=module.build_contract(altered)
        self.write_data(altered,bind=True)
        self.assert_rejected_unchanged()


if __name__=='__main__':
    unittest.main(verbosity=2)

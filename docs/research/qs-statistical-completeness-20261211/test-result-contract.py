"""Standard-library contract checks; no plot, market recomputation or network."""
import copy
import hashlib
import json
from pathlib import Path
import unittest
from qs_result_contract import build_contract,validate_publication,load_json

FOLDER=Path(__file__).resolve().parent
class ContractTests(unittest.TestCase):
    def setUp(self):
        self.raw=(FOLDER/'real-ohlc-result.json').read_bytes()
        self.data=load_json(self.raw)
        self.receipt=load_json((FOLDER/'real-ohlc-independent.json').read_bytes())
    def check(self,data=None,receipt=None,rebind=False):
        data=copy.deepcopy(self.data if data is None else data)
        receipt=copy.deepcopy(self.receipt if receipt is None else receipt)
        raw=self.raw if data==self.data else (json.dumps(data)+'\n').encode()
        if rebind:
            data['resultContract']=build_contract(data)
            raw=(json.dumps(data)+'\n').encode()
            receipt.update(resultSha256=hashlib.sha256(raw).hexdigest(),resultBytes=len(raw))
        return validate_publication(data,raw,receipt)
    def test_original_contract_and_receipt(self):
        result=self.check()
        self.assertEqual(len(result['fields']),30)
        fields={f['id']:f for f in result['fields']}
        self.assertEqual((fields['excluded']['state'],fields['excluded']['value']),('zero',0))
        self.assertEqual((fields['expected']['state'],fields['expected']['value']),('missing',None))
        self.assertEqual(fields['distribution']['state'],'not-run')
        self.assertEqual(fields['successCase']['state'],'not-applicable')
    def test_stale_receipt(self):
        receipt=copy.deepcopy(self.receipt);receipt['resultSha256']='0'*64
        with self.assertRaises(ValueError):self.check(receipt=receipt)
    def test_unbound_extra_result_text_changes_identity(self):
        data=copy.deepcopy(self.data);data['extra']='different publication'
        with self.assertRaises(ValueError):self.check(data)
    def test_changed_contract_state_and_missing_field_are_rejected(self):
        for mutation in ('missing-state','drop-field','duplicate-field'):
            with self.subTest(mutation=mutation):
                data=copy.deepcopy(self.data)
                if mutation=='missing-state':data['resultContract']['fields'][7]['state']='zero'
                elif mutation=='drop-field':data['resultContract']['fields'].pop()
                else:data['resultContract']['fields'][-1]=data['resultContract']['fields'][0]
                with self.assertRaises(ValueError):self.check(data)
    def test_source_identity_and_clocks_cannot_be_laundered(self):
        for field,value in [('provider','sina'),('runId','0'*64),('receivedAt',1796043950979),('supplierFinalityConfirmed',True)]:
            with self.subTest(field=field):
                data=copy.deepcopy(self.data);data['source'][field]=value
                with self.assertRaises(ValueError):self.check(data,rebind=True)
    def test_counts_keep_missing_distinct_from_zero(self):
        for field,value in [('returnObservations',120),('missingExchangeSessions',0),('independentMatureEffectSamples',119),('excludedBars',False)]:
            with self.subTest(field=field):
                data=copy.deepcopy(self.data);data['coverage'][field]=value
                with self.assertRaises(ValueError):self.check(data,rebind=True)
    def test_annualized_values_need_the_original_declared_scale(self):
        data=copy.deepcopy(self.data);data['estimates']['parkinson']['annualizedVolatilityPct']=99
        with self.assertRaises(ValueError):self.check(data,rebind=True)
    def test_receipt_cannot_promote_source_or_causal_truth(self):
        for field in ('sourceIndependentlyAuthenticated','causalEffectVerified'):
            receipt=copy.deepcopy(self.receipt);receipt[field]=True
            with self.assertRaises(ValueError):self.check(receipt=receipt)
    def test_nonfinite_json_is_rejected(self):
        for value in ('NaN','Infinity','-Infinity'):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):load_json('{"value":'+value+'}')
    def test_bound_failed_arithmetic_is_not_a_pass(self):
        receipt=copy.deepcopy(self.receipt);receipt['varianceAbsoluteDeltas']['parkinson']=1
        with self.assertRaises(ValueError):self.check(receipt=receipt)
    def test_original_sample_period_cannot_be_relabelled(self):
        data=copy.deepcopy(self.data)
        data['sample'].update(referenceDate='2026-01-01',**{'from':'2026-01-02','to':'2026-01-03'})
        with self.assertRaises(ValueError):self.check(data,rebind=True)
    def test_method_version_and_hash_must_match_the_frozen_study(self):
        for field,value in [('formulaVersion','invented-v999'),('implementationSha256','0'*64)]:
            data=copy.deepcopy(self.data);data['method'][field]=value
            with self.assertRaises(ValueError):self.check(data,rebind=True)
    def test_unverified_deployment_and_time_claims_cannot_be_promoted(self):
        for section,field in [('sample','calendarCoverageCertified'),('clocks','historicalSignalTimeCertified'),('consumer','formalDeploymentVerified'),('consumer','continuousUpdateVerified')]:
            data=copy.deepcopy(self.data);data[section][field]=True
            with self.assertRaises(ValueError):self.check(data,rebind=True)
    def test_missing_renderer_field_and_boolean_zero_alias_are_rejected(self):
        data=copy.deepcopy(self.data);del data['estimates']['parkinson']['assumptions']
        with self.assertRaises(ValueError):self.check(data,rebind=True)
        data=copy.deepcopy(self.data)
        next(f for f in data['resultContract']['fields'] if f['id']=='excluded')['value']=False
        with self.assertRaises(ValueError):self.check(data)
if __name__=='__main__':unittest.main(verbosity=2)

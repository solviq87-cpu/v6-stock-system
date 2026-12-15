'use strict';
// Separate original80 whole-item registration must not sign a new condition
// or silently promote another whole item. No business experiment is rerun.
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const code=String.raw`
import runpy,json,sys,copy
from pathlib import Path
p=Path('V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py')
ns=runpy.run_path(str(p));d=json.loads(p.with_name('acceptance-80.json').read_text())
followups=d['capabilityAcceptanceFollowups20261212']
whole36_path=p.with_name('whole36-existing-proof-20261215')/'audit.json'
indexes=[i for i, entry in enumerate(followups) if entry['path']==whole36_path.as_posix()]
assert len(indexes)==1 and indexes[0]>0, 'expected one original36 audit and its predecessor'
index=indexes[0]
descriptor=followups[index]
a=json.loads(Path(descriptor['path']).read_text())
previous=json.loads(Path(followups[index-1]['path']).read_text())['wholeItemsAfter']
conditions={c['id']:copy.deepcopy(c) for i in d['items'] for c in i['acceptanceConditions']}
approved=a['preservedAcceptedConditionIds'];case=sys.argv[1]
if case=='another-whole': a['taskClosures']=[54]
elif case=='new-condition': a['newConditions']=[a['sourceConditionProofs'][0]]
elif case=='missing-proof': a['sourceConditionProofs'].pop()
elif case=='unsigned-child': conditions['36.h']['verification']='未验收'
elif case=='changed-original':
 conditions['36.h']['requirement']='invented replacement'
 a['sourceConditionProofs'][7]['requirement']='invented replacement'
elif case=='wrong-origin': a['sourceRequirementOrigin']['commit']='0'*40
elif case=='missing-binding': a['bindings']=[b for b in a['bindings'] if not b['path'].endswith('original-ledger-3aa.json.gz')]
elif case=='wrong-review-kind': a['independentReview']['kind']='automatic-checkboxes'
elif case=='overclaim-scope': d['items'][35]['wholeItemProofLimit']='all securities and real execution certified'
elif case=='wrong-item-receipt': d['items'][35]['wholeItemAcceptance']['sha256']='0'*64
elif case=='coordinated-overclaim':
 a['proofLimit']=a['whole36Review']['proofLimit']=d['items'][35]['wholeItemProofLimit']='all securities and real execution certified'
elif case=='swap-review':
 for key in ['path','sha256']: a['independentReview'][key]=a['whole36Review'][key]
ns['validate_whole36_composition'](a,conditions,approved,previous,d['items'][35],descriptor)
`;
for(const scenario of ['positive','another-whole','new-condition','missing-proof','unsigned-child','changed-original','wrong-origin','missing-binding','wrong-review-kind','overclaim-scope','wrong-item-receipt','coordinated-overclaim','swap-review'])
 test('original36 reviewed composition '+scenario,()=>{
  const r=spawnSync(process.env.V6_NATIVE_PYTHON||'python3',['-c',code,scenario],
   {cwd:root,encoding:'utf8',timeout:5000,maxBuffer:128*1024});
  assert.equal(r.error,undefined);
  if(scenario==='positive')assert.equal(r.status,0,r.stderr);
  else {assert.equal(r.status,1,r.stderr);assert.match(r.stderr,/AssertionError/);}
 });

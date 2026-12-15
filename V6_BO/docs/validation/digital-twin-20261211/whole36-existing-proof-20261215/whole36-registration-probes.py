"""Read-only finite original36 registration probes; no experiment reruns."""
import runpy,json,copy,sys
from pathlib import Path
root=Path('/workspace/whole36-composition')
ns=runpy.run_path(str(root/'V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py'))
d0=json.loads((root/'V6_BO/docs/validation/digital-twin-20261211/acceptance-80.json').read_text())
results=[]
for case in ['positive','coordinated-scope-overclaim','swapped-review-identities']:
    d=copy.deepcopy(d0);descriptor=d['capabilityAcceptanceFollowups20261212'][-1]
    a=json.loads((root/descriptor['path']).read_text())
    previous=json.loads((root/d['capabilityAcceptanceFollowups20261212'][-2]['path']).read_text())['wholeItemsAfter']
    conditions={c['id']:copy.deepcopy(c) for i in d['items'] for c in i['acceptanceConditions']}
    if case=='coordinated-scope-overclaim':
        wrong='all securities and real execution certified'
        a['proofLimit']=wrong;a['whole36Review']['proofLimit']=wrong;d['items'][35]['wholeItemProofLimit']=wrong
    if case=='swapped-review-identities':
        w,i=a['whole36Review'],a['independentReview']
        w['path'],i['path']=i['path'],w['path']
        w['sha256'],i['sha256']=i['sha256'],w['sha256']
    try:
        ns['validate_whole36_composition'](a,conditions,a['preservedAcceptedConditionIds'],previous,d['items'][35],descriptor)
        accepted=True
    except AssertionError:
        accepted=False
    expected=case=='positive'
    results.append({'case':case,'accepted':accepted,'expected':expected,'pass':accepted==expected})
out={'scope':'finite original36 registration guard only; original business proof not rerun','candidateCommitted':False,'results':results,'pass':sum(r['pass'] for r in results),'fail':sum(not r['pass'] for r in results),'sourceMutated':False,'formalAcceptanceRegistered':False}
target=Path(sys.argv[1])
target.write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(out,ensure_ascii=False))
sys.exit(bool(out['fail']))

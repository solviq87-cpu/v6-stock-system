"""Check the existing C-line file list, original authorization catalog and provider specification. No network requests."""
from pathlib import Path
import json,hashlib,subprocess
from collections import Counter
def committed(rev,file,root='.'):
 return subprocess.check_output(['git','-C',root,'show',rev+':'+file])
def sha(data):return hashlib.sha256(data).hexdigest()
base=Path(__file__).parent
config=json.loads((base/'coverage-input.json').read_text())
candidate=config['candidate']
result={}
for f,h in config['previousHashes'].items():
 assert sha(committed(config['prior'],f))==h
 current=sha(committed(candidate,f))
 result[f]={'previous':h,'current':current,'retained':h==current}
c=json.loads(committed(candidate,'V6_BO/config/data-source-catalog.json'))
r=json.loads(committed(candidate,'V6_BO/config/data-source-registry-2026.json'))
private={s['id']:s['access'] for s in c['sources']}
labels=Counter(s['upstreamGroup'] for s in r['sources'])
assert len(private)==len(c['sources'])==14 and len(r['sources'])==126 and len(labels)==81
assert not r['productionEntitlementGranted'] and not r['autoEnableNewProviders'] and not r['defaultCanTrade']
assert all(private[x]=='permission-pending' for x in ['tencent','eastmoney','sina'])
assert private['baostock']=='enabled-private-research'
o=config['spec'];docs={}
for f,lines in o['contract'].items():
 b=committed(o['sha'],f,__import__('sys').argv[1])
 assert sha(b)==lines['sha256']
 src=b.decode().splitlines()
 for k,v in lines['witness'].items():assert src[int(k)-1]==v
 docs[f]=list(lines['witness'])
print(json.dumps(dict(candidate=candidate,catalog=private,registry=len(r['sources']),upstreamLabels=len(labels),
 nonUniqueLabels=sum(n for n in labels.values() if n>1),realTimeEntitlement=False,portableEvidenceOnly=True,checkedFiles=result,providerContractLines=docs,externalRequests=0),ensure_ascii=False,indent=2))

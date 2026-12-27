from pathlib import Path
import json,sys,hashlib,re
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent
a,b=map(Path,sys.argv[1:3])
sha=lambda x:hashlib.sha256(x).hexdigest()
file='V6_BO/src/core/wb129-research-evidence.cjs'
def parts(root):
 raw=(root/file).read_bytes()
 start=raw.index(b'function costStressAndDrawdown(');end=raw.index(b'function ablationNetGain(')
 return {'whole':sha(raw),'beforeCost':sha(raw[:start]),'cost':sha(raw[start:end]),'afterCost':sha(raw[end:]),'costStart':raw[:start].count(b'\n')+1,'nextFunction':raw[:end].count(b'\n')+1}
aa=parts(a);bb=parts(b)
assert aa['whole']==json.loads((O.parent/'raa52/transfer-ranks.json').read_bytes())['nativeSource']
assert aa['beforeCost']==bb['beforeCost'] and aa['afterCost']==bb['afterCost'] and aa['cost']!=bb['cost']
files={}
for f in ['V6_BO/src/core/'+k for k in ['taskbook-real-verification-runtime.cjs','factor-shadow-evolution.js','data-kind-paired-evidence.js','overnight-gap-risk-evaluation.js','relay-close-review.js','auction-source-rows.js','learning-restore-proof.cjs','research-calendar-source.js']]+['V6_BO/public/nova/review-pool-contract.mjs','V6_BO/src/strategy/a-share-patterns.js']:
 files[f]=sha((a/f).read_bytes());assert files[f]==sha((b/f).read_bytes())
out=dict(previous='aa526144453b477752f72deb06c00f3418e3e3d7',pin=json.loads((O/'plan.json').read_bytes())['pin'],code=file,earlier=aa,current=bb,unmodified=files,scope='No new cost claim. The change lies entirely inside the cost-stress function. The source slices for selection, label clocks, proxies, training alignment and overfit diagnostics have identical bytes.')
(O/'continuity.json').write_text(json.dumps(out,indent=2)+'\n');print(aa['nextFunction'],bb['nextFunction'],len(files))

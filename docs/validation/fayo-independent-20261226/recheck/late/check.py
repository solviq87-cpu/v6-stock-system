"""Verify prior market proof selectors and actual diff on the candidate. Local git history only."""
import csv
import hashlib
import json
import os
import subprocess
import tempfile
import shutil
from pathlib import Path

here=Path(__file__).resolve().parent
head=Path(os.environ['HEAD_PATH']).resolve()
parent='897c017768298a331107ed202c4399db5ee67882'
target='14f8c342c683ac91c04c73a39988521ff708d72e'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
load=lambda rel:json.loads((here.parent/rel).read_text())

def git(*args):
 return subprocess.check_output(['git','--no-optional-locks','-C',str(head),*args],text=True).strip()

assert git('rev-parse','HEAD')==target
changed=git('diff','--name-only',parent,target).splitlines()
seals={}
for group,hexdigest in [('legacy','168c27235f50c1b06c184088b2bf1fbda75a6f85044e71961b378bd9492c28a3'),
                         ('increment','dfd3b4e5228cf22f259879d24e22f6d01898f2c247a27add26c08b0f996a44dc')]:
 manifest=here.parent/group/'sha256.csv'
 assert sha(manifest)==hexdigest,(group,sha(manifest))
 with manifest.open() as f:rows=list(csv.DictReader(f))
 for x in rows:assert sha(manifest.parent/x['file'])==x['sha256'],x['file']
 seals[group]={'sha256':hexdigest,'verified':len(rows)}
v='V6_BO/'
core=v+'src/core/'
selectors=[('legacy/check-risk.json','original/readback/files',v),
           ('legacy/check-pool.json','original/readback/sha',core),
           ('legacy/archive.json','repoInputs',''),
           ('increment/sse-native.json','sha256',v),
           ('increment/day-native.json','sha',v+'src/'),
           ('increment/recheck.json','liveBuild/sha',v)]
for group in ['boards','link-controls','observation']:
 selectors.append(('increment/combined.json','before/'+group+'/hashes',v if group=='boards' else core))
observed={}
summary=[]
for file,selector,prefix in selectors:
 x=load(file)
 for attr in selector.split('/'):x=x[attr]
 mismatch=[]
 for suffix,recorded in x.items():
  rel=prefix+suffix
  dig=sha(head/rel)
  observed[rel]=dig
  if dig!=recorded:mismatch.append({'rel':rel,'prior':recorded})
 summary.append({'file':file,'selector':selector,'n':len(x),'differentFromOriginalAtThatStage':mismatch})
# check-risk.py staged its own extra tests before measuring the pristine business code.
diffs=[v for m in summary for v in m['differentFromOriginalAtThatStage']]
assert len(diffs)==1 and diffs[0]['rel']=='V6_BO/tests/terminal-dashboard.test.js'
with tempfile.TemporaryDirectory() as tmp:
 dst=Path(tmp)/diffs[0]['rel']
 dst.parent.mkdir(parents=True)
 shutil.copyfile(head/diffs[0]['rel'],dst)
 subprocess.run(['patch','--batch','--forward','-F0','-p1','-s','-i',here.parent/'legacy/optional-flow.test.diff'],cwd=tmp,check=True)
 assert sha(dst)==diffs[0]['prior']
 diffs[0]['stagedTestOnlyMatchesWith']='legacy/optional-flow.test.diff'
assert not set(changed).intersection(observed)
assert len(changed)==8
for rel,digest in observed.items():
 for ref in [parent,target]:
  b=subprocess.check_output(['git','--no-optional-locks','-C',str(head),'show',ref+':'+rel])
  assert hashlib.sha256(b).hexdigest()==digest,rel
print(json.dumps({'parent':parent,'target':target,'changed':changed,'auditManifests':seals,'selectors':summary,
 'matchingGitObjectsAcrossBothHeads':len(observed),'sha256':dict(sorted(observed.items()))},
 ensure_ascii=False,indent=2))

"""Check the exact backend failure against both local TAP results. No remote writes."""
import json,hashlib,sys,zipfile,re
from pathlib import Path
assert __debug__
D=Path(__file__).resolve().parent
H=lambda b:hashlib.sha256(b).hexdigest()
old='aa526144453b477752f72deb06c00f3418e3e3d7'
new='54040488e65584a4ce80c9a1e77ad3088028864d'
def collect(ci,zipdir,retest):
 m=json.loads((ci/'ci-aa526144.json').read_bytes())
 run=next(x for x in m['runs']if x['id']==52063819297)
 assert m['head']==old and run['conclusion']=='failure'
 artifact=next(x for x in run['artifacts']if x['id']==17958501699)
 f=zipdir/'17958501699.zip'
 assert artifact['digest']=='sha256:'+H(f.read_bytes())
 with zipfile.ZipFile(f)as z:
  assert z.testzip() is None
  err=z.read('full.tap.failure.json')
  ident=json.loads(z.read('identity-backend.json'))
 assert ident['sourceSha']==m['provisionalMerge'] and ident['sourceTree']==m['commits'][old]['tree']
 e=json.loads(err)
 assert len(e['failures'])==1
 cause=e['failures'][0]
 assert cause['number']==6631 and cause['code']=='ERR_ASSERTION' and not cause['timeout']
 assert cause['location'].endswith('V6_BO/tests/fayo-ledger-window-events.test.js:9:1')
 tests={}
 for h,n,r in [(old,22,1),(new,24,0)]:
  body=(retest/(h[:4]+'.tap')).read_bytes();s=body.decode()
  assert ('not ok 1 - 'if r else 'ok 1 - ')+cause['title'] in s
  if r:assert '18 !== 19' in s and 'fayo-ledger-window-events.test.js:64:10' in s and 'ERR_ASSERTION' in s
  nums={k:int(x) for k,x in re.findall('^# (tests|pass|fail|skipped|cancelled|todo) (\\d+)$',s,re.M)}
  assert nums==dict(tests=n,**{'pass':n-r},fail=r,cancelled=0,skipped=0,todo=0)
  out=(retest/('contrast-'+h[:4]+'.json')).read_bytes()
  assert out==(D/'contrast.json').read_bytes()
  tests[h]=dict(counts=nums,tap=H(body),contrast=H(out))
 return dict(run=run['id'],job=160983318869,artifact=artifact['id'],archiveHash=artifact['digest'],failureHash=H(err),tree=ident['sourceTree'],provisional=ident['sourceSha'],failed={**cause,'location':'V6_BO/'+cause['location'].split('V6_BO/')[-1]},isolated=tests)
if len(sys.argv)==4:print(json.dumps(collect(*map(Path,sys.argv[1:])),indent=1,ensure_ascii=False))
else:
 r=json.loads((D/'receipt.json').read_bytes())
 assert r['run']==52063819297 and r['failed']['number']==6631 and r['failed']['code']=='ERR_ASSERTION'
 for pin,n,e in [(old,22,1),(new,24,0)]:
  x=r['isolated'][pin]
  assert x['counts']['tests']==n and x['counts']['fail']==e and x['contrast']==H((D/'contrast.json').read_bytes())
 print('C23 snapshot and both checks verified')

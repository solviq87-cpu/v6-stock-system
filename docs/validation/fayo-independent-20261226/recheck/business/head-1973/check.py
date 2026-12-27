"""Verify selective 1973 successor checks against the original checkout and earlier immutable receipts."""
from pathlib import Path
import hashlib,json,sys,tempfile,subprocess,re
assert __debug__
D=Path(__file__).resolve().parent
root=Path(sys.argv[1]).resolve()
sha='19739e0ab5c7fef6c40ec41002877c2fe1c30e89'
def git(*args):return subprocess.check_output(['git','-C',root,*args])
assert git('rev-parse','HEAD').decode().strip()==sha
src=root/'V6_BO'
H=lambda b:hashlib.sha256(b).hexdigest()
def read(file):
 b=(D/(file+'.json')).read_bytes()
 if not file.startswith('../'):
  assert not re.search(rb'https?://|/workspace/|github_pat_|^(?:authorization|cookie)\b',b,re.I|re.M)
  j=json.loads(b);assert j['sha']==sha
 return json.loads(b)
j=read('impact')
assert git('rev-parse','HEAD^').decode().strip()==j['parent']
diff=lambda name:git('diff',j['parent'],sha,'--','V6_BO/'+name)
for name in j['sameFiles']:assert not diff(name)
for name,val in j['changedPatchSHA256'].items():assert diff(name) and H(diff(name))==val
for k,ext in [('linkage','.cjs'),('replay','.py')]:
 q=j[k]
 assert H((D.parent/'trigger'/(k+ext)).read_bytes())==q['source']
 assert H((D.parent/'trigger'/(k+'.json')).read_bytes())==q['oldReceipt']
r=j['replay']
assert r['exactFullIDsSame']and r['openingRecomputed']and r['bothPricesAndTotalsSame']and len(r['retainedOriginalMissing'])==3
assert r['reader']==H((src/'src/research/auction-display.js').read_bytes())
assert j['linkage']['totals']==read('../trigger/linkage')['totals'] and j['linkage']['covered']==0
with tempfile.TemporaryDirectory()as t:
 f=Path(t)/'V6_BO/public/nova/tianshu.html';f.parent.mkdir(parents=True)
 f.write_bytes((src/'public/nova/tianshu.html').read_bytes())
 subprocess.run(['patch','-s','--batch','--fuzz=0','-p1','-i',str(D.parent/'continuity/late-risk.patch')],cwd=t,check=True)
 fixed=H(f.read_bytes())
def check(n):
 a=read(n)
 assert a['node']=='v22.23.4'
 for name,hash in a['sources'].items():
  assert (fixed if n=='owner-v6fix'and name=='public/nova/tianshu.html'else H((src/name).read_bytes()))==hash,name
 return a
for name in ['owner-bound','owner-v6','owner-v6fix']:
 o=check(name)
 assert o['done']and o['setup']==o['revocations']==1 and o['unlocks']==2 and o['cancelledNoWrite']and o['beforeCanRead']
 assert not any(o[k]for k in ('deniedWrites','privateProbeRequests','forgotRequests','externalBlocked','accountsWritten'))
 assert o['heldHTTP']==200 and o['delayedReleased']and o['returnedToLogin']and o['bannerAfter']
 assert o['beforeReload']==dict(absent=True,login=True,privateDOM=False)
 assert o['afterReload']==dict(absent=True,privateDOM=False)
 assert o['revoked']==dict(http=200,ok=True,one=True)
 for key in ['adminAfter','adminAfterReload']:assert o[key]['active']and o[key]['dualPaper']and o[key]['deviceCount']==1
 assert sum(s['pageErrors']for s in o['sessions'])==(2 if name=='owner-bound'else 0)
 if name=='owner-bound':assert o['sessions'][-1]['errorLine']=='10161'
a=check('weight')
assert len(a['cases'])==17 and a['cases']==read('../continuity/weight-before')['cases']
assert sum(x!=y for x,y in zip(a['cases'],read('../continuity/weight-after')['cases']))==7
u=check('row-stop')
assert u['done']and u['sessions']==read('../head-522f/stop-after')['sessions']
assert not any(u[k]for k in ('deniedWrites','privateProbeRequests','forgotRequests','externalBlocked','accountsWritten'))
a=read('fresh');b=read('../head-6493/fresh-after')
assert {k for k in a if a[k]!=b[k]}=={'sha','tianshuSHA256'}
assert a['reads']==15 and a['controls']==4 and a['writes']==a['externalMessages']==0
assert a['tianshuSHA256']==H((src/'public/nova/tianshu.html').read_bytes())
print('19739e0a: checks for C08/C09, SYS41, STATE07, EV05, 35 versions / 175 review windows OK')

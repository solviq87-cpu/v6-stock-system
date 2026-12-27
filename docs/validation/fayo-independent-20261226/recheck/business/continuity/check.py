"""Read-only receipt checks, offline. Input is the full candidate root, no credentials required."""
import sys,pathlib,csv,json,subprocess,hashlib,tempfile
assert __debug__
D=pathlib.Path(__file__).resolve().parent
base=pathlib.Path(sys.argv[1]).resolve()
sha='649386b78cd12f41f0698da6368d01a2973d6f23'
def read(name):return json.loads((D/name).read_text())
def H(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def csvrows(p):return list(csv.DictReader(p.open(encoding='utf-8-sig')))
def verify(o,root):
 assert o['sha']==sha
 for name,value in o['sources'].items():assert H(root/name)==value,name
def receipt(case,root):
 x=read('release-'+case+'.json')
 verify(x,root)
 assert x['ok'] and x['epochs']==4 and x['commandIdentityReused']
 assert not any(x[k] for k in ('consumerStarted','authorizedExternal','externalMessages','executions','external','otherPOST','suppressed'))
 u=x['acceptedUI'];w=x['observations'];assert len(u)==6 and len(w)==16
 assert [(a['boot'],a['width'],a['chosen'])for a in u]==[(1,1440,'publish'),(2,390,'update'),(3,390,None),(3,1440,None),(4,390,None),(4,1440,None)]
 assert all(a['cancelledWithoutSubmission'] and a['submittedOnce'] for a in u[:2])
 assert all('本地已复核' in a['read'] for a in u[2:4]) and all(a['read']=='verified' for a in u[4:])
 for i,y in enumerate(w):
  assert y['queueFiles']==int(i>=2) and (i<2 or y['unchanged'])
  assert y['file']==('pending' if i<6 else 'verified') and y['conflict']==(6<=i<11)
  assert (y['inbox']==y['file'])!=(6<=i<11)
  pending=i>=2 and (case=='before' or i<6)
  assert y['commandPending']==pending and y['commandQueue']==int(pending)
  assert y['commandState']==('none' if i<2 else 'pending' if pending else 'needs-review')
  assert y['idAndFileMatch']==(True if pending else None)
  assert y['commandOK']==(pending or i<2)
 b=read('batches-'+case+'.json')
 assert b['sha']==sha and b['serverSHA256']==x['sources']['server.js']
 assert b['fileCount']==2 and b['unchanged'] and not b['executions'] and not b['externalMessages']
 assert [(s['eligible'],s['offered'])for s in b['steps']]==([(2,'pair')]*3 if case=='before' else [(2,'pair'),(1,'single'),(0,None)])
 return w
root=base/'V6_BO'
original=receipt('before',root)
with tempfile.TemporaryDirectory() as td:
 scratch=pathlib.Path(td)/'V6_BO';scratch.mkdir()
 for name in read('release-before.json')['sources']:
  p=scratch/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes((root/name).read_bytes())
 subprocess.run(['patch','-s','--batch','--fuzz=0','-p1','-i',str(D/'release-observe.patch')],cwd=td,check=True)
 changed=receipt('after',scratch)
 for x,y in zip(original,changed):
  for key in ('stage','boot','file','inbox','conflict','queueFiles','unchanged'):assert x[key]==y[key]
refs={r['id']:r['source'] for r in csvrows(D.parent/'scope-next/actions.csv')}
data=csvrows(D/'minimum.csv')
assert len(data)==12 and {r['id'] for r in data}==set('FN065 FN066 C07 C11 C25 SITE03 FD008 FD009 FD010 FD011 FD012 FD017'.split())
assert all(r['source']==refs[r['id']] and all(r.values())for r in data)
print('release 2 x 4 starts, 2 x 16 snapshots, 2 x 3 batch controls, 12 source links OK')
def single_diff(before,after,delta):
 verify(before,root)
 with tempfile.TemporaryDirectory()as td:
  scratch=pathlib.Path(td)/'V6_BO';scratch.mkdir()
  assert list(before['sources'])==list(after['sources'])
  for name in before['sources']:
   p=scratch/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes((root/name).read_bytes())
  subprocess.run(['patch','-s','--batch','--fuzz=0','-p1','-i',str(D/delta)],cwd=td,check=True)
  verify(after,scratch)
initial=read('owner-state.json')
verify(initial,root)
assert initial['unboundSetupReturned'] and initial['unboundSessionCleared'] and initial['unlocks']==1
first=read('owner-bound.json');fixed=read('owner-bound-after.json')
single_diff(first,fixed,'late-risk.patch')
for owner in [initial,first,fixed]:
 assert owner['done'] and owner['setup']==1 and owner['cancelledNoWrite'] and owner['beforeCanRead']
 assert not any(owner[k]for k in ('deniedWrites','privateProbeRequests','forgotRequests','externalBlocked','accountsWritten'))
 assert owner['revocations']==1 and owner['revoked']==dict(http=200,ok=True,one=True)
 assert owner['heldHTTP']==200 and owner['delayedReleased'] and owner['returnedToLogin'] and owner['bannerAfter']
 assert owner['beforeReload']==dict(absent=True,login=True,privateDOM=False)
 assert owner['afterReload']==dict(absent=True,privateDOM=False)
 assert all(p['afterLogin']['dualPaper'] and p['afterLogin']['active']for p in owner['sessions'])
 if owner is not initial:
  assert owner['unlocks']==2
  for x in ['adminAfter','adminAfterReload']:
   state=owner[x];assert state['active'] and state['stateActive'] and state['deviceCount']==1 and state['paperReadable']
assert first['sessions'][-1]['lastErrorKind']=='TypeError' and first['sessions'][-1]['errorLine']=='10127'
assert sum(s['pageErrors'] for s in fixed['sessions'])==0
before=read('weight-before.json');after=read('weight-after.json')
single_diff(before,after,'weight.patch')
changed=set('unknown-label numeric-string boolean other mixed sold non-list'.split())
rejected=set('weight-over weight-under missing-price invalid-code'.split())
for obj in [before,after]:
 assert obj['sourceInput']==H(D.parent/'head-522f/news.json')
 assert len(obj['cases'])==len(set(x['name']for x in obj['cases']))==17
 assert all(x['dispatch']==x['state'] and x['acceptance']=='not-formally-accepted'for x in obj['cases'])
 assert {x['name']for x in obj['cases']if x['state']=='rejected'}==(rejected if obj is before else rejected|changed)
for a,b in zip(before['cases'],after['cases']):
 assert a['name']==b['name'] and (a==b)==(a['name']not in changed)
print('owner setup and bound revocation checked, negative and UI controls retained, 2 x 17 offline SYS41 verified')

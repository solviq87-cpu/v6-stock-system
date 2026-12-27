"""Read-only cross-check for isolated 522f98ce business evidence. No app or network calls."""
from pathlib import Path
import hashlib, json, re, subprocess, sys, tempfile
assert __debug__
here=Path(__file__).resolve().parent
repo=Path(sys.argv[1]).resolve()
src=repo/'V6_BO'
head='522f98cebfd7adff52c422fb73255dfe01823e55'
assert subprocess.check_output(['git','-C',str(repo),'rev-parse','HEAD']).decode().strip()==head
def H(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def read(n):
 f=here/(n+'.json');j=json.loads(f.read_bytes())
 assert j['sha']==head and j['node']=='v22.23.4'
 assert not re.search(r'https?://|/workspace/|github_pat_|^(?:authorization|cookie)\b',f.read_text(),re.I|re.M)
 return j
def sources(j,patched=False):
 for name,expected in j['sources'].items():
  assert (fixed if patched and name=='public/nova/tianshu.html' else H(src/name))==expected,name
def browser(j):
 assert j['done'] and j['setup']==1 and j['unlocks']==1 and j['deniedWrites']==j['privateProbeRequests']==j['forgotRequests']==j['externalBlocked']==0
 assert [x['width'] for x in j['sessions']]==[1440,390]
 assert all(x['pageErrors']==0 and x['clearAfterExit'] for x in j['sessions'])
def tap(name,n):
 text=(here/(name+'.tap')).read_text()
 assert len(re.findall(r'^ok \d+ - ',text,re.M))==n
 assert '# pass '+str(n)+'\n' in text and '# fail 0' in text and '# skipped 0' in text
tap('position-tests',11);tap('clock-controls',6)
with tempfile.TemporaryDirectory() as temp:
 f=Path(temp)/'V6_BO/public/nova/tianshu.html';f.parent.mkdir(parents=True)
 f.write_bytes((src/'public/nova/tianshu.html').read_bytes())
 subprocess.run(['git','apply',str(here/'declared-clock.patch')],cwd=temp,check=True)
 fixed=H(f)
base=H(src/'public/nova/tianshu.html')
assert fixed!=base
proof=repo/'docs/validation/fayo-unified-20261226/proof/risk-radar/risk'
f=json.loads((proof/'fresh.json').read_bytes())
b=read('fresh-before');a=read('fresh-after')
assert b['tianshuSHA256']==base!=f['page'] and a['tianshuSHA256']==fixed
assert b['producerSHA256']==a['producerSHA256']==f['server']==H(src/'holdings.js')
assert H(proof/'fresh.json')==b['receiptSHA256']==a['receiptSHA256']
assert b['cases'][:8]==a['cases'][:8]
for j in [a,b]:
 assert j['reads']==15 and j['writes']==j['externalMessages']==0 and j['controls']==4
 assert all(not x['disagreements'] for x in j['cases'][:6])
 assert [x['remainingMs'] for x in j['cases'][5:7]]==[0,1]
 for x in j['cases'][-3:]:
  assert x['bookStatus']=='incomplete' and x['warnings'] is None
  assert x['eligible'] and '止损' in x['urgent'] and not x['invalidOtherStop'] and not x['secondPriceShown']
  assert x['visibleStop']==(j is a)
w=read('positions');sources(w);browser(w)
assert w['position']==dict(cash=96990,mv=3120,equity=100110,largest=2080,largestPct=2.08,timeToExpiry=12500)
for s in w['sessions']:
 x={r['stage']:r for r in s['stages']}
 assert len(x)==15 and s['originalUnchanged'] and s['responses']['blocked']==3
 for key,r in x.items():
  assert r['pageOverflow']==0 and r['overflow'] in (0,None)
  good=key in ['boot','fresh','restored','restored-again','recovered','version-reload','version-fresh']
  assert r['warning']==(1 if good else None) and (r['exposure']=='9.5%')==good
  assert all(t['stop']==(good or key in ['unpriced','no-capital']) for t in r['tables'])
  active=key not in ['expired','unavailable']
  assert r['concentrated']==r['otherLinked']==r['noHedgeApproval']==r['shown']==r['unverified']==active
  assert all(t['exposure']==good for t in r['terms'])
  if key in ['version','version-reread']:assert r['versionHint'] and r['mutedCleared']
  if key in ['version-reload','version-fresh']:assert all(t['replacement'] and not t['second'] for t in r['tables'])
n=read('news')
assert n['archiveSHA256']==H(repo/'docs/validation/fayo-1149-risk-links.json')
assert n['helperSHA256']==H(src/'tests/risk-workbench.test.js')
for k,v in n['sourceSHA256'].items():assert H(src/k)==v
assert [r['actualLinkedInProjection'] for r in n['cases']]==[0,2,2,0,0,1,0]
for r in n['cases']:
 assert r['unchanged'] and not r['canTrade'] and not r['writesAccount'] and r['linked']==r['actualLinkedInProjection']
 assert r['firstUnusableMs']==15000 and r['quantity']==200 and r['value']==1860 and r['equity']==99855 and r['maxPct']==1.86
c=read('c37-owner');sources(c)
assert c['done'] and c['journalUnchanged'] and c['externalBlocked']==c['blockedWrites']==c['dispatchAttempts']==c['pageErrors']==0
assert c['summary']==dict(nativeReads=22,exactArchiveMatches=22,noStore=22,gzip=22,private=0,privateOnIdentity=True,priorArchiveWithheld=True)
geom=[r['geometry']for layout in c['layouts']for r in layout['review']]
assert len(geom)==8 and sum(x['cellCount']for x in geom)==646
assert all(x['overlaps']==x['outside']==x['textOverflow']==0 and x['grid']==([1] if x['width']==390 else [2]) for x in geom)
for tag in ['before','after']:
 j=read('stop-'+tag);patched=tag=='after';sources(j,patched);browser(j)
 assert j['localDelta']==('declared-clock.patch' if patched else 'none')
 for s in j['sessions']:
  assert len(s['stages'])==6
  for r in s['stages']:
   good=r['caseId']=='current'
   assert r['serverUrgent'] and r['unknown']!=good and r['exposure19']==good and r['inactiveMarkWithdrawn']!=good and r['overflow']==0
   assert r['warnings']==(1 if good else None)
   assert all(t['both'] and t['stop']==(patched or good or r['caseId']=='missing') for t in r['tables'])
print('522f98ce C08 C09 SYS41 C37 validated. 11 unchanged controls and 6 patch controls. 30 UI stages, 24 clock checks, 22 authenticated C37 reads. No new signoff.')

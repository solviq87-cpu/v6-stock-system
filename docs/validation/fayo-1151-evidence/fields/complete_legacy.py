"""FN096/STR06. Replay old simulated account files through the current owner API.
The earlier version generates the original files. No hand-edited reports, live
identities, external market data, notification or real order is involved.
"""
import io, tarfile
from pair import *

legacy='c09508e91923a031d515bbffa5fdff2ffe1db03a'
files=['src/core/paper-session.js','src/core/paper-audit.js','src/core/paper-replay.js',
       'src/core/execution-risk.js','tests/workbench-cost-stress-fixture.mjs']
out=dict(sha=sha,legacy=legacy,source=instrument(files+['server.js']),
 scope='Original old-version simulated paper files. Read and extend at the current isolated owner endpoint.',cases=[],issues=[])
generator="""
import {factorHistory,require} from './tests/workbench-cost-stress-fixture.mjs';
const {buildSession,saveSession}=require('../src/core/paper-session');
const {auditPaperAccount}=require('../src/core/paper-audit');
const policy={version:'single-1-percent',maxPositionPct:1};
const fees=[{version:'probe-min',effectiveFrom:'2025-01-01',feeBps:1,minFee:88,sellTaxBps:5,transferBps:1}];
const samples={baseline:[{},{}],historyPolicy:[{riskPolicy:policy},{}],declaredButIgnored:[{riskPolicy:policy},{riskPolicy:policy}],
  datedFees:[{feeSchedules:fees},{}],minTurnover:[{minPriorTurnover:1e10},{}]};
for(const [key,[settings,config]] of Object.entries(samples)){
 const h={...factorHistory(),...settings},file=process.argv[1]+'/'+key+'.json';
 const {session}=buildSession(h,config);saveSession(file,session);
 const audit=auditPaperAccount(file);
 if(!audit.ok)throw Error(JSON.stringify(audit.failures));
}
console.log(JSON.stringify({extra:factorHistory(.4,41)}));
"""
checker="""
const {auditPaperAccount}=require('./src/core/paper-audit');
const result=auditPaperAccount(process.argv[1]);
console.log(JSON.stringify({ok:result.ok,failures:result.failures,warnings:result.warnings}));
"""
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def audit(path):
 return json.loads(subprocess.check_output(['node','-e',checker,str(path)],cwd=ROOT))
def request(p,key,history=None):
 payload=dict(accountId=key,action='read') if history is None else dict(action='append',accountId=key,history=history)
 return p.evaluate("""async data=>{
 const r=await fetch('/api/research/paper-account',{method:'POST',headers:{'Content-Type':'application/json',
   Authorization:'Bearer '+localStorage.getItem('qd_device')},body:JSON.stringify(data)});
 const b=await r.json(),fills=b.report?.orders?.filter(x=>x.side==='buy'&&x.status==='filled');
 return {http:r.status,ok:b.ok,error:b.error,status:b.status,revision:b.account?.revision,
  reportHash:b.account?.reportHash,historyHash:b.account?.historyHash,updated:b.updated,
  buys:fills?.length,firstAmount:fills?.[0]?.amount,firstFees:fills?.[0]?.fees,
  risk:b.report?.config?.riskPolicy?.version};
 }""",payload)
with tempfile.TemporaryDirectory() as source, pair() as (pc,phone,w,restart,retired):
 old=Path(source)/'V6_BO'
 parts=['V6_BO/src','V6_BO/config','V6_BO/strategies','V6_BO/tests/workbench-cost-stress-fixture.mjs',
        'V6_BO/package.json','V6_BO/*.js']
 archive=subprocess.check_output(['git','-C',str(ROOT.parent),'archive',legacy,'--',*parts])
 with tarfile.open(fileobj=io.BytesIO(archive),mode='r:') as package:
  package.extractall(path=source,filter='data')
 out['legacySource']={name:digest(old/name) for name in files}
 folder=w/'data/paper-accounts'
 folder.mkdir(exist_ok=True,parents=True)
 extra=json.loads(subprocess.check_output(['node','--input-type=module','-e',generator,str(folder)],cwd=old))['extra']
 visit(pc)
 for path in sorted(folder.glob('*.json')):
  key=path.stem
  raw=json.loads(path.read_bytes())
  before=digest(path)
  history=raw['history'];expected=key=='baseline'
  r=dict(account=key,oldBytes=before,oldHistory=raw['historyHash'],oldReport=raw['reportHash'],
   oldRiskPolicy=history.get('riskPolicy'),oldDeclaredConfig=raw['config'],oldRuntimeAudit=True,
   currentAudit=audit(path))
  out['cases'].append(r)
  r['read']=request(pc,key)
  r['sameInput']=request(pc,key,history)
  r['noOpPreservedBytes']=digest(path)==before
  assert r['noOpPreservedBytes']
  r['oneMoreDay']=request(pc,key,dict(history,stocks=extra['stocks']))
  r['readBack']=request(pc,key)
  r['finalBytes']=digest(path)
  r['finalAudit']=audit(path)
  backup=Path(str(path)+'.bak')
  r['oldBackup']=digest(backup) if backup.exists() else None
  if expected:
   assert r['currentAudit']['ok'] and r['read']['ok'] and r['sameInput']['ok'] and not r['sameInput']['updated']
   assert r['oneMoreDay']['ok'] and r['readBack']['revision']==2 and r['oldBackup']==before and r['finalAudit']['ok']
  elif not r['currentAudit']['ok']:
   for name in ['read','sameInput','oneMoreDay','readBack']:
    if r[name].get('ok'):out['issues'].append([key,name,'inconsistent historical report accepted'])
   if r['finalBytes']!=before:out['issues'].append([key,'file','changed despite independent replay failure'])
  print(key,r['currentAudit'],r['read'],r['oneMoreDay'],r['finalAudit'],flush=True)
  record('fn096-legacy-'+sha[:8]+'.json',out)
assert len(out['cases'])==5
if out['issues']:raise SystemExit(1)

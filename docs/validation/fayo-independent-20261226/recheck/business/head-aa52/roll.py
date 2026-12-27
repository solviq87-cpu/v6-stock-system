"""Repeat both legacy and fixed paper arms. Inherit the HTTP evidence only for byte-identical original fills, dates, issuer input and server code."""
import collections,hashlib,json,os,sys,tempfile,subprocess
from pathlib import Path
assert __debug__
D=Path(__file__).resolve().parent
E=D.parent/'settlement'
prior='19739e0ab5c7fef6c40ec41002877c2fe1c30e89'
pin='aa526144453b477752f72deb06c00f3418e3e3d7'
root=Path(sys.argv[1]).resolve();issuer=Path(sys.argv[2]).resolve()
def git(*a):return subprocess.check_output(['git','-C',root,*a])
H=lambda b:hashlib.sha256(b).hexdigest()
assert git('rev-parse','HEAD').decode().strip()==pin
assert git('rev-parse','HEAD^^').decode().strip()==prior
report={'sha':pin,'base':prior,'parent':git('rev-parse','HEAD^').decode().strip(),'scope':'Four native paper arms recomputed from the exact original. No second HTTP import of identical fills. The initial HTTP exercise is inherited only when its UI, ledger, accounting and service modules, original simulated fills, corporate-action sources and data clocks match.',
 'receipts':{},'unchanged':{},'sameAsPriorCostProof':{},'changed':{}}
for name in ['costs.cjs','book.cjs','replay.cjs','legacy-http.json','fixed-http.json','authority.cjs','authority.json','costs.json','manual-before.json','manual-after.json']:
 report['receipts'][name]=H((E/name).read_bytes())
for name in ['authority','fixed-http','manual-before']:
 for f,value in json.loads((E/(name+'.json')).read_text())['sourceFiles'].items():
  if f=='src/core/total-taskbook-closure-runtime.cjs':continue
  assert value==H((root/'V6_BO'/f).read_bytes())
  report['unchanged'][f]=value
for n in ['src/core/total-taskbook-closure-runtime.cjs','src/core/taskbook-real-verification-runtime.cjs','src/core/fayo-integration-runtime.cjs','public/nova/muse-p1b-handler-complete.mjs','public/nova/tianshu.html']:
 report['changed'][n]=H((root/'V6_BO'/n).read_bytes())
with tempfile.TemporaryDirectory() as td:
 t=Path(td)
 code=(E/'book.cjs').read_text();assert code.count(prior)==1
 (t/'book.cjs').write_text(code.replace(prior,pin))
 (t/'costs.cjs').write_bytes((E/'costs.cjs').read_bytes())
 env=dict(PATH=os.environ['PATH'],TZ='UTC',HOME=td,AUDIT_SHA=pin)
 b=subprocess.check_output(['node','--require',D.parent/'head-522f/offline.cjs',t/'costs.cjs',root,issuer],cwd=root/'V6_BO',env=env)
cur=json.loads(b);old=json.loads((E/'costs.json').read_text())
report['computedSHA']=H(b)
assert {f for f,v in cur['sourceFiles'].items()if old['sourceFiles'][f]!=v}=={'src/core/total-taskbook-closure-runtime.cjs'}
for mode in ['fixed','legacy']:
 a=cur[mode];b=old[mode];assert a['source']['sha']==pin
 assert a['source']|{'sha':prior}==b['source']
 for arm in ['candidate','baseline']:
  r=a[arm]
  report['sameAsPriorCostProof'][mode+'.'+arm]={'identical':r==b[arm],**{k:r[k]for k in ['digestOriginalFills','digestClosed','tally','closed','openBuys','gross','fees','net','wins','feesAll','hypotheticalCreditBeforeTax','identicalRatesRounding']}}
  assert r==b[arm]
 report['sameAsPriorCostProof'][mode+'.httpFills']=json.loads((E/(mode+'-http.json')).read_text())['result']['actualFills']
report['issuer']=H(issuer.read_bytes());report['input']=cur['fixed']['source']['input']
print(json.dumps(report,indent=2))

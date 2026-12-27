from pathlib import Path
import json,sys,hashlib,subprocess,re,tempfile,shutil
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent;A,B=map(lambda p:Path(p).resolve(),sys.argv[1:3]);J=lambda f:json.loads(f.read_bytes());H=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
a=J(O.parent/'r5404/inputs.json')['pin'];b=J(O/'gate.json')['pin'];assert a!=b
for path,target in [(A,a),(B,b)]:assert subprocess.check_output(['git','-C',str(path),'rev-parse','HEAD']).decode().strip()==target
def delta(a,b):return subprocess.check_output(['git','-C',str(B),'diff','--name-only',a,b]).decode().splitlines()
names=delta(a,b);src=[k for k in names if k.startswith('V6_BO/src/')]
assert set(src)=={'V6_BO/src/core/'+k for k in ['factor-capture-provenance.js','factor-forward-progress.js','total-taskbook-closure-runtime.cjs']}
paths=set(J(O.parent/'r5404/continuity.json')['unmodified'])
paths.update('V6_BO/src/'+k for k in J(O.parent/'r5404-followup/native.json')['sources'])
paths.update('docs/validation/fayo-1149-'+k+'.json'for k in J(O.parent/'r5404-followup/plan.json')['source'])
paths.update('V6_BO/src/core/'+k for k in ['wb129-research-evidence.cjs','factor-global-trial-budget.js','factor-candidate-prereg.js','factor-rank-baselines.js','factor-redundancy.js','factor-marginal-contribution.js','evolution-research-statistics.js','forward-signal-observer.js','daily-pick-review.js','learning-outcome-integrity.js','market-mechanism-risk.js'])
paths.update('V6_BO/src/strategy/'+k for k in ['public-factor-features.js','kline-bar-validation.js'])
paths.update('docs/validation/'+k for k in J(O.parent/'r5404/inputs.json')['sourceBytes'])
paths.add('docs/validation/fayo-wb122-real-market-input-20261225.json')
same={k:H(A/k)for k in sorted(paths)}
for k,d in same.items():assert H(B/k)==d and k not in names
c='V6_BO/src/core/total-taskbook-closure-runtime.cjs'
def trace(P):
 s=(P/c).read_text();body=s[s.index('function businessLoop(root)'):];left=body[:body.index('const review = VERIFY.nextSessionReview')];review=body.splitlines()[len(left.splitlines())-1]
 return dict(full=H(P/c),unchangedThroughLedgers=hashlib.sha256(left.encode()).hexdigest(),reviewLine=review.strip())
old=trace(A);new=trace(B);assert old['unchangedThroughLedgers']==new['unchangedThroughLedgers']
assert 'bySym' in old['reviewLine'] and old['reviewLine'].replace('bySym','usable')==new['reviewLine']
patches=[O/'amount.patch',O.parent/'raa52/proxy.patch',O.parent/'r5404/risk-clock.patch',O.parent/'r5404-followup/follow-clock.patch']
def apply(order):
 with tempfile.TemporaryDirectory()as td:
  root=Path(td);paths=set()
  for fix in order:
   for name in re.findall(r'^--- a/(.+)$',fix.read_text(),re.M):
    assert name.startswith('V6_BO/src/')and '..'not in Path(name).parts
    if name not in paths:
     (root/name).parent.mkdir(parents=True,exist_ok=True);shutil.copy2(B/name,root/name);paths.add(name)
   subprocess.run(['patch','-p1','--fuzz=0','-i',str(fix)],cwd=root,check=True,stdout=subprocess.PIPE)
  return {k:H(root/k)for k in sorted(paths)}
both=apply(patches);assert both==apply(list(reversed(patches)))
assert apply([patches[0]])['V6_BO/src/core/wb129-research-evidence.cjs']==J(O/'gate.json')['after']
out=dict(previous=a,pin=b,changed=names,unchanged=same,old=old,new=new,orderedPatches={str(k.relative_to(O.parent)):H(k)for k in patches},combined=both,scope='Comparison of impacted code, full-file SHA-256 and ordered zero-fuzz application only. No combined runtime claim. SYS46 preflight and paper projection verified separately; WB129 retains its four fitted signals and no estimated admission.')
(O/'continuity.json').write_text(json.dumps(out,indent=2)+'\n')
print(len(names),len(paths),len(both))

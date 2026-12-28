"""Reproduce packaging decisions using only disposable files and names."""
import json,pathlib,subprocess,runpy
p=pathlib.Path(__file__).resolve().parent
f=runpy.run_path('V6_BO/scripts/build-complete-engineering-bundle.py')
w=runpy.run_path('V6_BO/scripts/build-windows-host-bundle.py')
samples=json.loads((p/'staged.json').read_text())
other=['V6_BO/'+x for x in ['news.json','news.json.bak','news.json.tmp','news.json.corrupt-101','.news.json-876b1.tmp','holdings.json.bak','paper.json','paper.json.corrupt-101','pushlog.json','.holdings_ops.json','stocks_snapshot.json','config/hithink-finance/credentials.env','src/credentials.env.bak','tools/Credentials.ENV','run/owner-setup-token']]
allPaths=samples+other
assert len(allPaths)==len(set(allPaths))
seen=subprocess.run(['git','check-ignore','--no-index','--stdin'],input='\n'.join(allPaths)+'\n',text=True,stdout=subprocess.PIPE)
assert seen.returncode in (0,1)
unprotected=sorted(set(allPaths)-set(seen.stdout.splitlines()))
def passes(q):
 try:f['check_path'](q);return True
 except ValueError as exc:
  assert str(exc)=='private-path-tracked';return False
safe=['src/core/refresh-cadence.js','config/data-source-catalog.json','scripts/configure-hithink-key.py','public/nova/tianshu.html','package.json']
assert all(w['selected'](x) and passes('V6_BO/'+x) for x in safe)
assert passes('V6_BO/.env.example')
paths=allPaths+['V6_BO/config/'+x.split('/')[-1] for x in samples]
full=[x for x in paths if passes(x)]
host=[x for x in paths if w['selected'](x.removeprefix('V6_BO/'))]
print(json.dumps(dict(realStageCount=len(samples),filesExamined=len(paths),safeSource=safe,unprotected=unprotected,fullAllows=full,hostAllows=host),ensure_ascii=False,indent=2))
assert not (unprotected or full or host)

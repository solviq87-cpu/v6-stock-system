"""Run with unshare -Urn python3 -B verify.py HEAD6493 HEAD522F MARKET MINI [HEAD3E29 RAW LOCAL BUSINESS_WEB]."""
import os,socket,sys,tempfile,json,pathlib,subprocess,csv,hashlib
from pathlib import Path
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'} and len(sys.argv) in (5,9)
base=Path(__file__).resolve().parent
repo,prior,market,mini=map(lambda x:Path(x).resolve(),sys.argv[1:5])
files=list(csv.DictReader((base/'sha256.csv').open()))
assert {x['file'] for x in files}=={f.name for f in base.iterdir() if f.is_file() and f.name!='sha256.csv'}
for row in files:
 assert row['sha256']==hashlib.sha256((base/row['file']).read_bytes()).hexdigest(),row['file']
with tempfile.TemporaryDirectory() as t:
 tmp=Path(t)
 env={'PATH':os.environ['PATH'],'HOME':t,'PYTHONDONTWRITEBYTECODE':'1','V6_MARKET_REQUEST_STATE_DIR':str(tmp/'private')}
 def call(name,*args):
  cmd=['node'] if name.endswith('.cjs') else [sys.executable,'-B']
  return subprocess.check_output([*cmd,base/name,*args],env=env)
 def compare(n,d):
  assert (base/n).read_bytes()==d,n
 for name in ['contract','order','ages']:compare(name+'.json',call(name+'.cjs',repo))
 for name in ['votes','partition']:compare(name+'.json',call('check-'+name+'.py',repo))
 for name in ['route','samples']:compare(name+'.json',call(name+'.py',repo,market))
 args=[Path(p).resolve() for p in sys.argv[5:]]
 compare('legal.json',call('legal.py',repo,*([args[2]/'terms'] if args else [])))
 compare('rights.json',call('rights.py',repo,market,tmp))
 call('decisions.py',market,tmp)
 for name in ['rows.csv','changes.csv','scope.csv']:compare(name,(tmp/name).read_bytes())
 c=json.loads(call('compare.py',repo,prior,market,mini,*args))
 orig=json.loads((base/'compare.json').read_bytes())
 assert c.pop('replayedCachedQuotes')==bool(args) and orig.pop('replayedCachedQuotes') and c==orig
 print(json.dumps(dict(candidate=c['candidate'],checksummedFiles=len(files),priorEvidenceFiles=c['priorEvidenceChecked'],recheckedPrivateFiles=bool(args),reviewed=50,technicalRecommendations=17,remaining=33,officialSignatures=0,networkCalls=0)))

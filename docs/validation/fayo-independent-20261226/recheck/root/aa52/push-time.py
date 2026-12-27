"""Bound when these exact blobs had reached GitHub. This does not infer any earlier publication time."""
from pathlib import Path
import subprocess,json,sys,hashlib
assert __debug__
repo=Path(sys.argv[1]).resolve()
def git(*args):return subprocess.check_output(['git','-C',repo,*args]).decode().strip()
head='54040488e65584a4ce80c9a1e77ad3088028864d'
out={}
for stamp in ['daily-themes','relay-ranking','pool-review','opening180','auction199','pool-recovered']:
 p='docs/validation/fayo-1149-'+stamp+'.json'
 added=git('log','--diff-filter=A','--format=%H',head,'--',p).splitlines()
 assert len(added)==1
 a=added[0]
 artifact=git('rev-parse',a+':'+p)
 assert artifact==git('rev-parse',head+':'+p)
 o={'introduced':a,'blob':artifact,'sha256':hashlib.sha256(subprocess.check_output(['git','-C',repo,'show',head+':'+p])).hexdigest()}
 if len(sys.argv)>2:
  z=json.loads((Path(sys.argv[2])/(a+'-runs.json')).read_bytes())
  assert len(z['workflow_runs'])==z['total_count']
  records=sorted((r['created_at'],r['id']) for r in z['workflow_runs'] if r['event']=='push' and r['head_sha']==a and r['repository']['full_name']=='solviq87-cpu/v6-stock-system')
  when,run=records[0]
  o.update(pushRun=run,knownNoLaterThanUTC=when,matchingPushes=len(records))
 out[p]=o
if len(sys.argv)>2:print(json.dumps(out,indent=2))
else:
 saved=json.loads(Path(__file__).with_name('push-time.json').read_text())
 for path,record in out.items():
  assert record.items()<=saved[path].items() and (saved[path]['knownNoLaterThanUTC']<'2026-12-21T01:15:00Z')==path.endswith(('daily-themes.json','relay-ranking.json','pool-review.json'))
 print('All six Git objects match. Three push bounds precede Dec 21 09:15 Asia/Shanghai.')

"""Read-only GitHub checks. Only the normalized job and artifact metadata leave the private directory."""
import os,hashlib,io,zipfile,sys,json,re,subprocess,datetime
from pathlib import Path
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')
remote='repos/solviq87-cpu/v6-stock-system/'
def api(path,raw=False):
 q=subprocess.run(['gh','api',remote+path],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
 if q.returncode:raise RuntimeError(path,q.returncode)
 return q.stdout if raw else json.loads(q.stdout)
def take(d,columns):return {c:d.get(c) for c in columns.split()}
root,local=map(Path,sys.argv[1:3])
root.mkdir(exist_ok=True);local.mkdir(exist_ok=True)
pr=api('pulls/1151');head=pr['head']['sha'];merge=pr['merge_commit_sha']
if len(sys.argv)>3 and sys.argv[3]!=head:
 if len(sys.argv)!=5:raise RuntimeError('head changed',head)
 current=head
 prior=Path(sys.argv[4])
 first=json.loads(prior.read_bytes());head=first['head'];merge=first['provisionalMerge']
 assert head==sys.argv[3] and first['branch']==pr['head']['ref']=='integration/fayo-wb129-phoenix-20261226'
 assert first['commits'][merge]['parents']==[first['base'],head]
 data=take(first,'observedAt head base branch provisionalMerge state draft mergeable merged commits')
 data.update(runs=[],priorSnapshot=hashlib.sha256(prior.read_bytes()).hexdigest(),supersededAtLookupBy=current,runLookupAt=now())
else:
 data=dict(observedAt=now(),head=head,base=pr['base']['sha'],branch=pr['head']['ref'],provisionalMerge=merge,**take(pr,'state draft mergeable merged'),commits={},runs=[])
for obj in [head,merge]:
 if not obj:continue
 try:
  a=api('git/commits/'+obj)
  c=dict(tree=a['tree']['sha'],parents=[p['sha'] for p in a['parents']])
  if data['commits'].get(obj):assert data['commits'][obj]==c
  data['commits'][obj]=c
 except RuntimeError:data['commits'].setdefault(obj,None)
for r in api('actions/runs?head_sha='+head+'&per_page=100')['workflow_runs']:
 assert r['head_sha']==head
 run=take(r,'id name event run_attempt status conclusion created_at updated_at html_url')
 print(run['name'],run['status'],run['conclusion'],flush=True)
 data['runs'].append(run)
 run['jobs']=[]
 for j in api('actions/runs/%d/jobs?per_page=100'%r['id'])['jobs']:
  job=take(j,'id name status conclusion started_at completed_at')
  job['steps']=[take(s,'number name conclusion') for s in j['steps']]
  run['jobs'].append(job)
 run['artifacts']=[]
 for art in api('actions/runs/%d/artifacts?per_page=100'%r['id'])['artifacts']:
  a=take(art,'id name digest expired size_in_bytes')
  run['artifacts'].append(a)
  print('artifact',a['id'],a['name'],a['size_in_bytes'],flush=True)
  if a['expired'] or not r['name'] in ('V6 CI','V6 UI Browser Geometry','WB129 Full Regression Reverify','V6 PR Commit Coverage') or a['size_in_bytes']>180000000:continue
  file=local/(str(a['id'])+'.zip')
  if not file.exists():
   try:raw=api('actions/artifacts/%d/zip'%a['id'],True)
   except RuntimeError:a['readError']='download unavailable';continue
   file.write_bytes(raw)
  a['observed']='sha256:'+hashlib.sha256(file.read_bytes()).hexdigest()
  if a['digest']:assert a['digest']==a['observed']
  with zipfile.ZipFile(file) as z:
   a['entries']=len(z.namelist());a['crcAll']=z.testzip() is None
   assert a['crcAll']
data['finishedAt']=now()
file=root/('ci-'+head[:8]+'.json')
file.write_text(json.dumps(data,indent=1,ensure_ascii=False)+'\n')
print('Saved',file)

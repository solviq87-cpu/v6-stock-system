import collections,gzip,hashlib,io,json,os,re,subprocess,sys,zipfile
from pathlib import Path
assert __debug__
pin='897c017768298a331107ed202c4399db5ee67882'
root=Path(sys.argv[1]).resolve()
env={'PATH':os.environ['PATH'],'GIT_NO_LAZY_FETCH':'1','GIT_OPTIONAL_LOCKS':'0','LC_ALL':'C'}
def cmd(*a):return ['git','-C',str(root),*a]
def git(*a,input=None):return subprocess.check_output(cmd(*a),input=input,env=env)
assert git('rev-parse','HEAD').decode().strip()==pin
H=lambda b:hashlib.sha256(b).hexdigest()
sources={}
def read(n):
 name='docs/validation/fayo-'+n+'.json'
 b=git('show',pin+':'+name);sources[name]=H(b)
 return json.loads(b)
chart=read('1149-chart-marks')
refs=read('1149-daily-reference')
order=read('1149-close-order')
ev=read('1151-browser/review-4d7a387a/ev05/dom')
targets={}
for case in chart['views'][0]['cases']:
 code=case['code']
 rows={x['provider']:x['sha256']for x in refs['files']if x['code']==code}
 assert set(rows)=={'ths','tx'}and rows['ths']==case['sha256']
 for provider,d in rows.items():targets[d]='qfq-'+provider+'-'+code
 recovered=next(x['hash']for x in order['recovered']if x['code']==code)
 if recovered!=case['sha256']:
  assert code=='600797'
  targets[recovered]='recovered-'+code
for label,key in [('first','涨停'),('paired','zt')]:targets[ev[key]['bodyHash']]='EV05-body-'+label
assert len(targets)==9 and all(re.fullmatch('[a-f0-9]{64}',k) for k in targets)
names=('docs/validation','V6_BO/docs/validation')
current={}
for r in git('ls-tree','-rz',pin,'--',*names).split(b'\0'):
 if not r:continue
 meta,name=r.split(b'\t',1)
 if b' blob 'not in meta:continue
 current.setdefault(meta.split()[-1],name)
start='2026-12-18T00:00:00+08:00'
hist={}
for r in git('rev-list','--objects','--since='+start,pin,'--',*names).splitlines():
 oid,_,path=r.partition(b' ')
 if not path or oid in current:continue
 hist.setdefault(oid,path)
proc=subprocess.Popen(cmd('cat-file','--batch'),env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
wanted={k.encode():v for k,v in targets.items()}
hits=collections.defaultdict(list)
seen=collections.Counter();attempts=[];unknown=[]
def scan(b,oid,name,level):
 if level>3:unknown.append('deep:'+oid);return
 limit=128*1024*1024
 if b.startswith(b'\x1f\x8b'):
  try:
   with gzip.GzipFile(fileobj=io.BytesIO(b))as f:raw=f.read(limit+1)
  except (OSError,EOFError):unknown.append('gzip:'+oid);return
  if len(raw)>limit:unknown.append('large:'+oid);return
  seen['gzip']+=1;scan(raw,oid,name,level+1);return
 if b.startswith(b'PK\x03\x04'):
  try:
   with zipfile.ZipFile(io.BytesIO(b))as z:
    seen['zip']+=1
    for x in z.infolist():
     if x.is_dir():continue
     if x.file_size>limit:unknown.append('largeEntry:'+oid);continue
     seen['members']+=1;scan(z.read(x),oid,name,level+1)
  except (zipfile.BadZipFile,RuntimeError):unknown.append('zip:'+oid)
  return
 seen['unpacked']+=1
 digest=H(b)
 if digest in targets:attempts.append([targets[digest],oid])
 for term,label in wanted.items():
  if term in b:hits[label].append(oid)
try:
 for group,ids in [('head',current),('older',hist)]:
  for oid,fp in sorted(ids.items()):
   proc.stdin.write(oid+b'\n');proc.stdin.flush()
   h,t,size=proc.stdout.readline().split()
   assert h==oid
   b=proc.stdout.read(int(size));assert proc.stdout.read(1)==b'\n'
   if t!=b'blob':continue
   seen[group]+=1
   scan(b,oid.decode(),fp.decode('utf-8','replace'),0)
finally:
 proc.stdin.close();assert proc.wait()==0
print(json.dumps(dict(sha=pin,starts=start,shallow=git('rev-parse','--is-shallow-repository').strip()==b'true',
 scope='Candidate validation trees and reachable local history after cutoff. Raw JSON and gzip/zip members checked by exact bytes. Text mentions do not supply raw market archives. No external accounts or endpoints.',
 sources=sources,targets={v:k for k,v in targets.items()},scanned=dict(seen),matches=attempts,
 mentions={k:sorted(set(hits[k]))for k in sorted(targets.values())},skipped=unknown),indent=2))

"""Locate original signed-internal journal identities in the read-only validation evidence. No production roots or external data."""
import collections,gzip,hashlib,io,json,os,re,subprocess,sys,zipfile
from pathlib import Path
assert __debug__
pin='19739e0ab5c7fef6c40ec41002877c2fe1c30e89'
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
C=read('1149-review-core');D=read('1149-pick-journal');P=read('1151-browser/10584ca5/pick-review');F=read('1149-frozen-stage-route')
E=read('1151-browser/review-4d7a387a/ev05/checks')['verifiedUI'][0]
assert sorted(C['independentHashes'])==sorted(D['producers'])
assert len(C['centralUnavailable'])==D['centralFreezes']==5 and P['centralFreezes']==18
assert P['views'][0]['checked']==P['views'][1]['checked']or set(P['views'][0]['checked'])==set(P['views'][1]['checked'])
targets={}
def add(prefix,items):
 for i,k in enumerate(items):
  assert re.fullmatch('[a-f0-9]{64}',k)
  assert k not in targets
  targets[k]=prefix if len(items)==1 else prefix+'-'+str(i+1)
add('index22',[D['indexSha256']]);add('index25',[P['indexSha256']])
add('central22',C['centralUnavailable']);add('independent22',list(D['producers']));add('independent25',list(P['producers']))
add('stageJournal22',[F['journalHash']]);add('stageSignal22',[F['selection']['signalId']]);add('independentSignal25',P['views'][0]['checked'])
add('EV05trigger',[E['triggerSignal']]);add('EV05pair',[E['pairedRecord']])
J=read('1151-browser/10584ca5/journal-checks')['runs']
assert J['2026-12-25/pm']['index']==P['indexSha256']
add('index23pm',[J['2026-12-23/pm']['index']]);add('index25am',[J['2026-12-25/am']['index']])
U=read('1151-browser/review-79330c88/relay/down')
assert U['paths'][0]['bodyHash']==U['paths'][1]['bodyHash']
add('downBody25',[U['paths'][0]['bodyHash']]);add('downDigest25',[U['down']['digest']]);add('downFile25',[U['down']['sha256']])
add('downRecord25',[U['sourceFiles']['record.json']]);add('downDay25',[U['sourceFiles']['2026-12-25.json']])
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
seen=collections.Counter();attempts=[];priorNames=[];unknown=[]
types=('daily-pick-freeze','daily-pick-producer-freeze','daily-pick-outcomes','daily-pick-producer-outcomes')
for n in ['src/core/pick-producer-freeze.js','src/core/daily-pick-review.js']:
 path='V6_BO/'+n;raw=git('show',pin+':'+path)
 sources[path]=H(raw)
 assert set(x.decode() for x in re.findall(rb"'(daily-pick-[a-z-]+)'",raw))=={x for x in types if ('producer' in x)==('producer' in n)}
markers=collections.Counter();markedFiles=[]
def encodings(t):
 return [t.encode('utf-8'),t.encode('gb18030'),t.encode('unicode_escape'),t.encode('unicode_escape').upper().replace(b'\\U',b'\\u')]
def regex(phrases):return re.compile(b'|'.join(re.escape(b)for term in phrases for b in encodings(term)))
causes=regex(['触及跌停','跌停原因解密','下跌原因','跌停原因分析','跌停归因','跌停成因','异动分析或为','跌停原因或为'])
dates=re.compile(rb'2026[-/]?12[-/]?(?:1[478]|21|25)')
actor=re.compile(rb'(?:600567|603009|600606|603580|605255)(?![0-9])')
price=re.compile(rb'"(?:preClose|preclose|previousClose|pre_close|prevClose|yestclose|close|high|low|highest|lowest|hq)"\s*:')
causeFiles=[];issuerFiles=[]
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
 if b'daily-pick-'in b:
  for typ in types:
   if re.search(rb'"type"\s*:\s*"'+typ.encode()+rb'"',b):
    markers[typ]+=1;markedFiles.append(dict(blob=oid,container=bool(level),path=name,type=typ,day22=b'2026-12-22'in b,day25=b'2026-12-25'in b,hasHashLink=b'"previousHash"'in b))
 if causes.search(b):
  causeFiles.append(dict(blob=oid,container=bool(level),path=name,possibleDate=bool(dates.search(b))))
 if dates.search(b) and price.search(b):
  found=sorted(set(a.decode()for a in actor.findall(b)))
  if found:issuerFiles.append(dict(blob=oid,container=bool(level),path=name,mentions=found))
 digest=H(b)
 if digest in targets:attempts.append([targets[digest],oid])
 present={t for t in wanted if t in b}
 for t in sorted(present):
  entry={'blob':oid,'container':bool(level),'path':name}
  if re.search(rb'"(hash|signalId)"\s*:\s*"'+t+rb'"',b):entry['identityField']=True
  hits[wanted[t]].append(entry)
 if present and b'"previousHash"'in b and b'"sequence"'in b and b'"recordedAt"'in b:
  priorNames.append([oid,sorted(wanted[t]for t in present)])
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
result={'sha':pin,'scope':'Exact known hash and 64-hex identifier search. Current validation trees and locally available Git history after the cutoff. gzip and zip inspected without extraction. No external folders, credentials, suppliers or production. A text match alone is not a source event.',
 'since':start,'trees':names,'isShallow':git('rev-parse','--is-shallow-repository').strip()==b'true','sources':sources,'targets':len(targets),
 'scanned':dict(seen),'matches':{k:hits[k]for k in sorted(targets.values())},'wholeByteMatches':attempts,
 'candidateEventContainers':priorNames,'typedMarkers':dict(markers),'typedFiles':markedFiles,'skipped':unknown,'causeTerms':{'objects':len(causeFiles),'sameObjectDate':[f for f in causeFiles if f['possibleDate']]},'possiblePriceFiles':issuerFiles}
print(json.dumps(result,ensure_ascii=False,indent=2))

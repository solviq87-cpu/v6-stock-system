"""Read-only SYS44 locator for fixed, already authorized audit/candidate Git objects.
Only object metadata, archive listings, flat table line counts and project control
records are examined. Never unpack or import packages. No network operations.
Optional second path contains CI zip attachments. No filenames from them leave the process.
"""
from pathlib import Path
import re, io, sys, os, hashlib, json, subprocess, tarfile, zipfile, csv, gzip, collections
root=Path(sys.argv[1]).resolve()
tips=['03a940ac93bc3f691942c68c79740bb48f90ef4b','123a2a35e691010ed6e3feca035e82a7ffc73cfe','3e29ad446a3b3f053d8090ed46a85015617723fe','40186199c07e7bcc1f327a894e38e01da410d8e5','9229171ad95990f824326b3784e1895b0d3685aa']
env={k:v for k,v in os.environ.items() if not k.startswith('GIT_')}
env.update(GIT_OPTIONAL_LOCKS='0',GIT_NO_LAZY_FETCH='1',GIT_TERMINAL_PROMPT='0')
def git(*args,input=None):
 return subprocess.check_output(['git','-C',str(root),*args],input=input,env=env)
def H(b):return hashlib.sha256(b).hexdigest()
def count(names):
 return dict(bo149=sum(bool(re.search(r'(?i)(?:^|[/_ -])bo[_ -]?149(?:[. _-]|$)',n)) for n in names),
  bsPath=sum(bool(re.search(r'(?i)(?:^|/)(?:v6[ _-]?)?bs(?:/|[.]|[-_](?:manifest|old|legacy|[0-9]))',n))for n in names),
  seventyMB=sum(bool(re.search(r'(?i)70[_ -]?mb',n))for n in names))
assert git('rev-parse','HEAD').decode().strip()==tips[2]
listing=git('rev-list','--objects',*tips)
size=git('cat-file','--batch-check=%(objectname) %(objecttype) %(objectsize) %(rest)',input=listing)
items=[row.split(' ',3) for row in size.decode().splitlines()]
blobs={i:(int(s),n)for i,t,s,n in items if t=='blob'}
o=dict(tips=tips,scope='Read-only public project manifests, member names, declared sizes and aggregate counts only. No source credential, holding, runtime file or archive member extracted. Local history is shallow. Reachable object enumeration prints one pathname per object. All distinct tree-entry names also checked. Missing archive metadata here does not prove that the package never existed.',
 shallow=git('rev-parse','--is-shallow-repository').decode().strip(),commits=sum(t=='commit'for i,t,s,n in items),objects=len(items),uniqueBlobs=len(blobs),
 largestBlobBytes=max(s for s,n in blobs.values()),names=count([n for s,n in blobs.values()]),containers=[],control={})
# Traverse every distinct reachable tree once to cover renamed and duplicated files.
trees=[(ident,int(sz))for ident,t,sz,n in items if t=='tree']
treeNames=set();treeEntries=0
with subprocess.Popen(['git','-C',str(root),'cat-file','--batch'],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE) as cat:
 for ident,sz in trees:
  cat.stdin.write((ident+'\n').encode());cat.stdin.flush()
  assert cat.stdout.readline().decode().strip()==ident+' tree '+str(sz)
  entry=cat.stdout.read(sz);assert cat.stdout.read(1)==b'\n'
  offset=0
  while offset<len(entry):
   start=entry.index(b' ',offset)+1;stop=entry.index(b'\0',start)
   treeNames.add(entry[start:stop].decode('utf-8','surrogateescape'))
   offset=stop+21;treeEntries+=1
  assert offset==len(entry)
 cat.stdin.close()
o['treeListing']=dict(distinctTrees=len(trees),entries=treeEntries,uniqueNames=len(treeNames),names=count(treeNames))
def info(data,kind):
 if kind=='tar.gz':
  with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as z:rows=[(m.name,m.size)for m in z if m.isfile()]
 else:
  with zipfile.ZipFile(io.BytesIO(data)) as z:rows=[(m.filename,m.file_size)for m in z.infolist() if not m.is_dir()]
 names=[n for n,s in rows]
 return dict(type=kind,sha256=H(data),bytes=len(data),members=len(rows),listedBytes=sum(x[1] for x in rows),largeFiles=sum(s>60_000_000 for n,s in rows),
  names=count(names),nested=sum(bool(re.search(r'(?i)[.](?:zip|7z|rar|tgz|tar[.]gz|tar|bundle|pack|enc)$',n))for n in names),
  listingSHA256=H(json.dumps(sorted(rows),ensure_ascii=False,separators=(',',':')).encode()))
batch=[]
for ident,(s,n) in blobs.items():
 if n.endswith(('.tar.gz','.zip','.xlsx','.docx','.bundle','.csv','.tsv','.csv.gz','.tsv.gz')):batch.append((ident,s,n))
 if n.endswith('.pack'):
  meta=root/n.replace('.pack','.json');x=json.loads(meta.read_bytes())
  assert H((root/n).read_bytes())==x['packSha256']
  paths=[r['path'] or '' for r in x['requiredReadReferences']]
  o['control']['ciEvidence']=dict(metaSHA256=H(meta.read_bytes()),packSHA256=x['packSha256'],references=len(paths),paths=count(paths),completeTree=x['recursiveWholeRepositoryIncluded'])
cnt=collections.Counter()
with subprocess.Popen(['git','-C',str(root),'cat-file','--batch'],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE) as cat:
 for ident,s,n in batch:
  cat.stdin.write((ident+'\n').encode());cat.stdin.flush()
  assert cat.stdout.readline().decode().strip()==ident+' blob '+str(s)
  data=cat.stdout.read(s);assert cat.stdout.read(1)==b'\n'
  if n.endswith(('.csv','.tsv','.csv.gz','.tsv.gz')):
   # Count lines only. Do not print or copy data rows.
   text=gzip.decompress(data) if n.endswith('.gz') else data
   lines=len(text.splitlines());cnt['indexed']+=1
   cnt['possible4354']+=lines in (4354,4355)
   if lines in (4354,4355):cnt['candidateWithDigests']+=len(re.findall(rb'(?i)(?<![a-f0-9])[a-f0-9]{40,64}(?![a-f0-9])',text))>=4354
  elif n.endswith('.bundle'):
   assert data.startswith(b'# v2 git bundle')
   o['control']['integrationBundle']=dict(bytes=len(data),sha256=H(data),incremental=b'\n-'in data.split(b'\n\n',1)[0])
  else:
   v=info(data,'tar.gz' if n.endswith('tar.gz')else n.split('.')[-1]);v['object']=ident
   if n.endswith('/downloads/FAYO.zip'):o['handoff']=v
   o['containers'].append(v)
 cat.stdin.close()
o['flatTables']=dict(cnt)
o['containerStats']={x:sum(r[x]for r in o['containers'])for x in ['members','largeFiles','nested']}
o['containerStats']['types']=dict(collections.Counter(r['type']for r in o['containers']))
p=root/'docs/validation/fayo-168-20261217/items.csv';r=next(r for r in csv.DictReader(p.open(encoding='utf-8-sig')) if r['编号']=='SYS44')
assert all(s in r['证据或现状'] for s in ['bo149.csv','4354','1361','309','2684','2349','289','14','32','e59f7a0','13873c3'])
o['priorSummaryOnly']=dict(sha256=H(p.read_bytes()),same=1361,changed=309,missing=2684,missingHistory=2349,missingGenerated=289,missingSensitive=14,missingOldRootScripts=32,rows=4354)
assert 1361+309+2684==4354 and 2349+289+14+32==2684
if len(sys.argv)>2:
 offered=sorted(Path(sys.argv[2]).rglob('*.zip'))
 grouped=[info(p.read_bytes(),'zip')for p in offered if p.is_file() and not p.is_symlink() and p.stat().st_size<5_000_000]
 o['attachments']=dict(offered=len(offered),listed=len(grouped),members=sum(r['members'] for r in grouped),
  largeFiles=sum(r['largeFiles']for r in grouped),nested=sum(r['nested']for r in grouped),matches=sum(sum(r['names'].values())for r in grouped),
  summarySHA256=H(json.dumps(sorted(r['listingSHA256']for r in grouped)).encode()))
print(json.dumps(o,indent=2))

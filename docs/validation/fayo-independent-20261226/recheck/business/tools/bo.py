"""SYS44. Read only Git blobs bound to the historical BO manifest.
All individual path decisions remain transient. Write aggregates and table digests only.
Positional trees: e59f7a0, 13873c3, 9afcee5 and latest comparison candidate.
"""
from pathlib import Path
from collections import Counter,defaultdict
import os,sys,subprocess,re,json,hashlib,runpy
roots=[Path(s).resolve() for s in sys.argv[1:]]
assert len(roots)==4
env={k:v for k,v in os.environ.items() if not k.startswith('GIT_')};env.update(GIT_OPTIONAL_LOCKS='0',GIT_NO_LAZY_FETCH='1',GIT_TERMINAL_PROMPT='0')
git=lambda root,*args:subprocess.check_output(['git','-C',str(root),*args],env=env)
def H(b):return hashlib.sha256(b).hexdigest()
def digest(x):return H(json.dumps(x,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode())
def pairs(p):
 assert len(dict(p))==len(p)
 return dict(p)
p='V6_BO/integration/PACKAGE_SHA256_20261107bo.json';manifest=git(roots[0],'show','HEAD:'+p)
assert H(manifest)=='33704df0f4d1e090e8b70df2fea46a7e2ec3e8db695bb03197c5b63df1a0f789'
files=json.loads(manifest,object_pairs_hook=pairs);assert len(files)==4354
assert all(re.fullmatch('[a-f0-9]{64}',v) and '\\'not in k and not set(k.split('/'))&{'','.','..'} for k,v in files.items())
control=roots[-1]/'V6_BO/scripts/compare-v6-archive.py'
assert control.read_bytes()==git(roots[-1],'show','HEAD:V6_BO/scripts/compare-v6-archive.py')
classify=runpy.run_path(str(control))['classify']
archive=roots[-1]/'archive/consolidated-20261114/encrypted-bo'
prior=json.loads((archive/'manifest.json').read_bytes());status=json.loads((archive/'STATUS.json').read_bytes())
steps={r['name']:r for r in prior['parts']}
assert len(steps)==68
for row in status['parts']+status['missing']:
 assert all(row[k]==v for k,v in steps[row['name']].items())
assert {s['name']for s in status['parts']+status['missing']}==set(steps)
assert sum(r['size']for r in status['parts'])==status['presentBytes']
historicalNote=(roots[-1]/'V6_BO/docs/V6_1090_ARCHIVE_VS_DEV_20261112.md').read_bytes()
oldBS='cfc96a973b7800d3d197c5d46be0d5b8211fc50dc1808105a2fd830bec07df2e'
assert oldBS.encode()in historicalNote and prior['original_sha256'].encode()in historicalNote
out=dict(scope='Historical BO manifest recreated against four immutable Git trees. No archive restored, no secrets or unredacted file rows output. Original bo149.csv and complete signed BS path inventory unavailable. Missing entries are exact path matches only. No claims of business feature loss from byte differences.',
 manifestPath=p,manifestSHA256=H(manifest),entries=len(files),classifierSHA256=H(control.read_bytes()),
 historicalMetadataOnly=dict(noteSHA256=H(historicalNote),BOBytes=prior['original_bytes'],BOSHA256=prior['original_sha256'],manifestParts=len(steps),
  previouslyListedParts=len(status['parts']),listedBytes=status['presentBytes'],unavailableParts=len(status['missing']),BSBytes=71203740,BSSHA256=oldBS,
  priorBSAddedPaths=21,priorBSMainProjectAdditions=11,priorBSChangedCommon=11,noEncryptedPartRead=True),trees=[],comparisons=[])
stages=[];memo={}
for root,expected in zip(roots,['e59f7a0','13873c3','9afcee5','3e29ad4']):
 commit=git(root,'rev-parse','HEAD').decode().strip();assert commit.startswith(expected)
 assert git(root,'show','HEAD:'+p)==manifest
 allPaths={}
 for row in git(root,'ls-tree','-r','-z','HEAD').split(b'\0'):
  if not row:continue
  header,name=row.split(b'\t',1);mode,kind,blob=header.decode().split()
  if kind=='blob':allPaths[name.decode()]=(mode,blob)
 assert all(allPaths['V6_BO/'+n][0] in ('100644','100755') for n in files if 'V6_BO/'+n in allPaths)
 tracked={n[6:]:v[1]for n,v in allPaths.items()if n.startswith('V6_BO/')}
 common=set(files)&tracked.keys()
 absent=set(files)-common
 assert not any(n.startswith('history/')for n in common)
 assert all(n.endswith('.js') or n=='integration/secret-scan.json' for n in common if classify(n)=='sensitive-review')
 recheck={n for n in absent if classify(n)=='source-or-configuration'}
 assert all('/' not in n and n.endswith(('.py','.js'))for n in recheck)
 source={n:v[1] for n,v in allPaths.items() if n.endswith(('.py','.js')) and v[0]in('100755','100644')}
 wanted=({tracked[n]for n in common}|set(source.values()))-memo.keys()
 with subprocess.Popen(['git','-C',str(root),'cat-file','--batch'],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE)as cat:
  for oid in sorted(wanted):
   cat.stdin.write((oid+'\n').encode());cat.stdin.flush()
   obj,typ,num=cat.stdout.readline().decode().strip().split()
   assert obj==oid and typ=='blob'
   b=cat.stdout.read(int(num));assert len(b)==int(num)and cat.stdout.read(1)==b'\n'
   memo[oid]=H(b)
  cat.stdin.close()
  assert cat.wait()==0
 sourceHashes={memo[v] for v in source.values()}
 dest=Counter();kinds=defaultdict(Counter);rows={};keyareas=defaultdict(Counter)
 for name,known in sorted(files.items()):
  actual=memo[tracked[name]] if name in tracked else None
  state='missing'if not actual else 'same'if actual==known else 'changed'
  kind=classify(name)
  dest[state]+=1;kinds[kind][state]+=1
  area=name.split('/')[0] if '/'in name else 'root'
  if area in ('src','public','tests','config','strategies','scripts','root'):keyareas[area][state]+=1
  rows[name]=(state,kind,actual)
 missing=Counter({k:v['missing']for k,v in kinds.items()if v['missing']})
 out['trees'].append(dict(commit=commit,tree=git(root,'rev-parse','HEAD^{tree}').decode().strip(),tracked=len(tracked),common=len(common),notInOriginalBO=len(tracked.keys()-files.keys()),counts=dest,
  kinds=dict(kinds),areas=dict(keyareas),rootScriptsAbsent=len(recheck),rootScriptExtensions=Counter(Path(n).suffix for n in recheck),
  exactOldScriptsElsewhere=sum(files[n]in sourceHashes for n in recheck),allRowsSHA256=digest(rows),
  matchesOriginalBreakdown=dest=={'same':1361,'changed':309,'missing':2684} and
  missing=={'offline-history-review':2349,'generated-not-runtime':289,'sensitive-review':14,'source-or-configuration':32}))
 stages.append(rows)
for i,j in [(0,1),(0,2),(1,2),(2,3)]:
 x,y=stages[i],stages[j]
 out['comparisons'].append(dict(start=out['trees'][i]['commit'],end=out['trees'][j]['commit'],
  byteDifferences=sum(x[k][2]!=y[k][2] for k in files),changedLabels=Counter(x[k][0]+'-to-'+y[k][0]for k in files if x[k][0]!=y[k][0])))
print(json.dumps(out,indent=2))

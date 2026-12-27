"""Cross-read GitHub metadata, Git object IDs, actual artifact digests, each TAP and runner exit. ZIP files remain private."""
import csv,hashlib,io,json,re,subprocess,sys,zipfile
from collections import Counter
from pathlib import Path
root,src,checkout=map(Path,sys.argv[1:4]);row=json.loads(root.read_bytes())
def git(*a):return subprocess.check_output(['git','-C',str(checkout),*a],text=True).strip()
def digest(b):return hashlib.sha256(b).hexdigest()
def txt(z,path):return z.read(path).decode()
def inspect(a,head,run,tree):
 f=src/(str(a['id'])+'.zip')
 assert f.stat().st_size==a['size_in_bytes'] and 'sha256:'+digest(f.read_bytes())==a['digest']
 z=zipfile.ZipFile(f);assert z.testzip() is None and len(set(z.namelist()))==len(z.namelist())
 proof={'id':a['id'],'name':a['name'],'sha256':a['digest'][7:],'crc':True,'bytes':f.stat().st_size,'entries':len(z.namelist())}
 if 'plan.json' in z.namelist():
  p=json.loads(z.read('plan.json'));proof.update(planLevel=p.get('level'),changedPaths=len(p.get('changed',[])))
 if 'wb129-full-regression-evidence.json' in z.namelist():
  own=json.loads(z.read('commit.json'))
  assert own['sha']==own['candidateSha']==head and own['tree']==tree
  body=json.loads(z.read('wb129-full-regression-evidence.json'))
  assert body['candidateSha']==body['checkedOutSha']==head and str(run)==str(body['runId']) and body['shaMatched']
  logs={s['file']:s for s in body['perTest']}
  picks=json.loads(z.read('selection.json')); expected=set(picks['wb129']+picks['wb126to128']+['V6_BO/tests/fayo-integration-http-1229.test.js'])
  inventory={p for p in git('ls-tree','-r','--name-only',head,'V6_BO/tests').splitlines() if re.fullmatch(r'V6_BO/tests/wb12[6789]-[^/]+\.test\.(js|mjs)',p)}
  assert expected==inventory|{'V6_BO/tests/fayo-integration-http-1229.test.js'}
  assert len(logs)==len(body['perTest'])==len(expected)==len([p for p in z.namelist() if p.endswith('.tap.txt')]) and set(logs)==expected
  flock=json.loads(z.read('flock.json'))
  assert flock['utilLinux'] and not flock['windowsShim'] and flock['exclusiveLockContention']=='real-exclusive-lock-confirmed'
  results={};tot=Counter()
  for path,exit_,ms,log in csv.reader(io.StringIO(txt(z,'results.tsv')),delimiter='\t'):
   assert path not in results
   entry=logs[path];assert entry['exitCode']==int(exit_) and entry['durationMs']==int(ms) and entry['logPath']==log
   b=z.read(Path(log).name);assert digest(b)==entry['logSha256']
   s=b.decode()
   parts={n:int(re.findall('^# '+n+r' (\d+)$',s,re.M)[0]) for n in ['tests','pass','fail','cancelled','skipped','todo']}
   assert all(entry['tap'][key]==count for key,count in parts.items()) and (int(exit_)==0)==(parts['fail']==0)
   assert parts['tests']==sum(parts.values())-parts['tests']
   names=re.findall(r'^not ok \d+ - (.+)$',s,re.M)
   results[path]={**parts,'exit':int(exit_),'sha256':digest(b),'failed':names}
   tot.update(parts)
  assert set(results)==expected
  assert all(body['totals']['tap'+k.capitalize()]==v for k,v in tot.items())
  proof.update(head=head,tree=tree,run=run,observed=dict(tot),files=results,flock=flock['exclusiveLockContention'])
 return proof
head=row['head'];merge=row['provisionalMerge'];tree=git('rev-parse',head+'^{tree}')
assert row['commits'][head]['tree']==tree
if merge and row['commits'].get(merge):assert row['commits'][merge]['parents']==[row['base'],head]
old=json.loads((src/'old.json').read_bytes());oh=old['workflow_run']['head_sha']
out={'head':head,'tree':tree,'merge':merge,'mergeTree':row['commits'].get(merge,{}).get('tree'),'source':root.name,'history':inspect(old,oh,old['workflow_run']['id'],git('rev-parse',oh+'^{tree}')),'artifacts':[]}
for r in row['runs']:
 for a in r['artifacts']:
  if (src/(str(a['id'])+'.zip')).exists():out['artifacts'].append(inspect(a,head,r['id'],tree))
out['matchingTrees']=out['tree']==out['mergeTree']
(root.parent/('artifacts-'+head[:8]+'.json')).write_text(json.dumps(out,indent=1,ensure_ascii=False)+'\n')
print(out['history']['observed'],[(x['id'],x.get('observed',x.get('planLevel'))) for x in out['artifacts']])

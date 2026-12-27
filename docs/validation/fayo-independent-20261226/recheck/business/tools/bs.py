"""SYS44. Match the engineering revision named in the historical BS zip, then run
the original unit tests on disposable trees. No package extraction or installation.
Arguments: e8541a8 tree, historical development e59f7a0, 13873c3, dev 9afcee5, candidate 3e29ad4.
"""
from pathlib import Path
from collections import Counter
import os,sys,json,hashlib,re,subprocess,shutil,tempfile
roots=[Path(a).resolve() for a in sys.argv[1:]];assert len(roots)==5
env={k:v for k,v in os.environ.items() if not k.startswith('GIT_')};env.update(GIT_OPTIONAL_LOCKS='0',GIT_NO_LAZY_FETCH='1',GIT_TERMINAL_PROMPT='0')
def git(root,*args):return subprocess.check_output(['git','-C',str(root),*args],env=env)
def H(b):return hashlib.sha256(b).hexdigest()
def digest(x):return H(json.dumps(x,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode())
def tree(root):
 rows={}
 for r in git(root,'ls-tree','-r','-z','HEAD','--','V6_BO').split(b'\0'):
  if not r:continue
  header,name=r.split(b'\t',1);mode,kind,blob=header.decode().split();assert kind=='blob'
  rows[name.decode()[6:]]=blob
 return rows
m='integration/PACKAGE_SHA256_20261107bo.json'
mbytes=git(roots[0],'show','HEAD:V6_BO/'+m)
assert H(mbytes)=='33704df0f4d1e090e8b70df2fea46a7e2ec3e8db695bb03197c5b63df1a0f789'
bo=json.loads(mbytes);bs=tree(roots[0])
assert len(bo)==4354 and len(bs)==1714
common=set(bs)&set(bo)
added=set(bs)-set(bo)-{m}
hashes={};same=set();changed=set()
with subprocess.Popen(['git','-C',str(roots[0]),'cat-file','--batch'],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE) as cat:
 for name,oid in sorted(bs.items()):
  cat.stdin.write((oid+'\n').encode());cat.stdin.flush()
  obj,kind,n=cat.stdout.readline().decode().strip().split()
  assert kind=='blob'and obj==oid
  b=cat.stdout.read(int(n));assert len(b)==int(n)and cat.stdout.read(1)==b'\n'
  hashes[name]=H(b)
  if name in common:(same if hashes[name]==bo[name]else changed).add(name)
 cat.stdin.close();assert cat.wait()==0
assert len(added)==11 and len(changed)==11 and len(common)==1702 and len(same)==1691
required=added|changed
ag={'root':0,'docs':0,'src':0,'scripts':0,'tests':0,'public':0}
def area(n):return n.split('/')[0] if '/' in n else 'root'
def groups(x):return Counter(area(n)for n in x)
assert all(area(n)in ag for n in required)
out=dict(scope='Source tree named in historical V6_full_20261107_bs_e8541a8.zip. Its main-project changes agree in count with the earlier report. No raw BS ZIP or authenticated full manifest; file-by-file archive equality and extra-package paths remain unverified. No current code changed. Unit tests use only disposable sources and artificial records.',
 manifestSHA256=H(mbytes),sourceInventoryDigest=digest(hashes),files=len(bs),common=len(common),same=len(same),
 newExcludingEmbeddedBOManifest=len(added),mainChanges=len(changed),newByArea=groups(added),changesByArea=groups(changed),
 anchorSHA=git(roots[0],'rev-parse','HEAD').decode().strip(),historicalUnrepresentedAdditions=21-len(added),
 comparisons=[],research=[])
assert out['anchorSHA']=='e8541a86e9d4cd17f1cf3e4271ab127c218f8078'
for root,head in zip(roots[1:],['e59f7a0','13873c3','9afcee5','3e29ad4']):
 z=tree(root);commit=git(root,'rev-parse','HEAD').decode().strip();assert commit.startswith(head)
 states={n:('same'if z.get(n)==oid else 'changed'if n in z else 'missing')for n,oid in bs.items()}
 res=lambda selected:Counter(states[k]for k in selected)
 missing={n for n,t in states.items()if t=='missing'}
 assert all(re.fullmatch('_(?:bump_[a-z]+[0-9]*|d[mn]_html[0-9]*|d[mn]_html_check)[.](?:py|js)',n)for n in missing)
 assert len(missing)==32
 out['comparisons'].append(dict(sha=commit,all=res(bs),bsAdded=res(added),bsChanged=res(changed),missingVersionScripts=sum(n.startswith('_bump_')for n in missing),
  missingHtmlScripts=sum(n.startswith(('_dm_','_dn_'))for n in missing),allRowsSHA256=digest({k:[t,z.get(k)]for k,t in states.items()})))
names=['legacy-ladder-consistency','limit-ladder-reference-price','paper-application-service','paper-original-quote-time','repository-entrypoints']
out['originalTests']={n:hashes['tests/'+n+'.test.js'] for n in names};assert set('tests/'+n+'.test.js' for n in names)<=required
def run(cmd,cwd,environ,timeout=180):
 r=subprocess.run(cmd,cwd=cwd,env=environ,capture_output=True,timeout=timeout)
 return r.returncode,r.stdout.decode(errors='replace'),r.stderr.decode(errors='replace')
for i in [0,3,4]:
 root=roots[i]
 with tempfile.TemporaryDirectory()as d:
  d=Path(d);repo=d/'work';repo.mkdir()
  for sub in ['V6_BO','.github']:
   shutil.copytree(root/sub,repo/sub,symlinks=True)
  if (root/'scripts/ci/browser-suites.json').is_file():
   (repo/'scripts/ci').mkdir(parents=True)
   shutil.copyfile(root/'scripts/ci/browser-suites.json',repo/'scripts/ci/browser-suites.json')
  shutil.copyfile(root/'package.json',repo/'package.json')
  v=repo/'V6_BO';home=d/'home';home.mkdir();tmp=d/'tmp';tmp.mkdir()
  gate=d/'offline.cjs';gate.write_text("require('node:net').Socket.prototype.connect=function(){throw Error('offline unit test')};")
  e=dict(PATH=os.environ['PATH'],HOME=str(home),TMPDIR=str(tmp),TZ='UTC',LANG='C.UTF-8',NODE_OPTIONS='--require='+str(gate),
         npm_config_offline='true',npm_config_update_notifier='false',npm_config_audit='false',npm_config_fund='false')
  record=dict(sha=git(root,'rev-parse','HEAD').decode().strip(),tests=[])
  status,stdout,stderr=run(['node','scripts/audit-market-source-catalog.js'],v,e)
  record['catalog']=dict(exit=status,bodySHA256=H(stdout.encode()),noTransport=True)
  try:
   result=json.loads(stdout)
   for k in ('ok','registered','verifiedLiveFeeds'):
    if type(result.get(k))in (bool,int,type(None)):record['catalog'][k]=result.get(k)
  except ValueError:pass
  if i:
   # The initial reduced checkout omitted this manifest. The native guard must
   # still report it as missing, and accept the actual checkout's complete input.
   f=repo/'scripts/ci/browser-suites.json';source=f.read_bytes();f.unlink()
   ret,partial,_=run(['node','scripts/audit-fayo-integration-gates.js'],v,e)
   assert ret==1 and 'gate-input-unreadable' in partial and 'browser-suites.json' in partial
   f.write_bytes(source)
   ret,complete,_=run(['node','scripts/audit-fayo-integration-gates.js'],v,e)
   assert ret==0 and json.loads(complete)['ok']
   record['isolatedFixtureControl']=dict(manifestSHA=H(source),omittedGuardRejected=True,fullGuardAccepted=True)
  for name in names:
   original=roots[0]/'V6_BO/tests'/(name+'.test.js')
   current=v/'tests'/(name+'.test.js')
   assert H(original.read_bytes())==out['originalTests'][name]
   variants=['original'] if original.read_bytes()==current.read_bytes() else ['original','current']
   if i and name=='paper-original-quote-time':variants.insert(1,'legacyWithLoaderOnly')
   for variant in variants:
    test=current
    if variant=='original':
     test=v/'tests'/('orig-'+name+'.test.js')
     shutil.copyfile(original,test)
    if variant=='legacyWithLoaderOnly':
     # Diagnostic only. Preserve every archived assertion. Add the current test's
     # module loader to the legacy VM so its result is separable from a missing import.
     needle='vm.createContext(c);';prior=original.read_text();assert prior.count(needle)==2
     test=v/'tests'/('bridge-'+name+'.test.js')
     test.write_text(prior.replace(needle,"c.require=c.require||require('node:module').createRequire(require.resolve('../server.js'));"+needle))
    args=['node','--test','--test-concurrency=1','--test-reporter=tap',str(test)]
    code,tap,stderr=run(args,v,e)
    totals={k:int(val)for k,val in re.findall(r'^# (tests|fail|pass|cancelled|skipped|todo) (\d+)$',tap,re.M)}
    assert set(totals)=={'tests','pass','fail','cancelled','skipped','todo'} and totals['tests']>0
    problems=Counter(re.findall(r"^\s*code: '([A-Za-z0-9_]+)'$",tap,re.M))
    diagnostics={msg:tap.count(msg)for msg in ('is not defined','require is not defined','is not a function','Cannot find module','SyntaxError','ERR_ASSERTION','timeout','offline unit test','ETIMEDOUT')if msg in tap}
    failedIndexes=[int(k) for k in re.findall(r'^not ok (\d+) ',tap,re.M)]
    record['tests'].append(dict(test=name,variant=variant,bodySHA256=H(test.read_bytes()),exit=code,**totals,problemTypes=problems,
     diagnostics=diagnostics,failedIndexes=failedIndexes,receipt=H(tap.encode()),stderrBytes=len(stderr.encode())))
  out['research'].append(record)
print(json.dumps(out,indent=2))

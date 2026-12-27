"""Offline check. With authorized original receipts also repeat the late, unadjusted comparison."""
from pathlib import Path
import hashlib,json,os,re,sys,shutil,subprocess,tempfile
assert __debug__
D=Path(__file__).resolve().parent
root=Path(sys.argv[1]).resolve()
web=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
pin='897c017768298a331107ed202c4399db5ee67882'
def digest(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def read(name):return json.loads((D/name).read_bytes())
def run(*args,cwd=None):return subprocess.check_output(list(map(str,args)),cwd=cwd,env=env)
env=dict(PATH=os.environ['PATH'],TZ='UTC',LANG='C.UTF-8',GIT_NO_LAZY_FETCH='1',GIT_OPTIONAL_LOCKS='0')
assert run('git','-C',root,'rev-parse','HEAD').decode().strip()==pin
assert not run('git','-C',root,'status','--porcelain','--','V6_BO','docs/validation')
search=read('search.json')
assert search['sha']==pin and len(search['targets'])==9 and not search['matches'] and not search['skipped']
assert search['scanned']==dict(head=8341,gzip=1094,unpacked=10137,zip=20,members=788,older=1028)
assert set(search['mentions'])==set(search['targets'])
for file,h in search['sources'].items():assert digest(root/file)==h
with tempfile.TemporaryDirectory()as tmp:
 t=Path(tmp);local=t/'copy';dst=local/'V6_BO';baseline=root/'V6_BO'
 env.update(HOME=tmp,TMPDIR=tmp)
 path='public/nova'
 shutil.copytree(baseline/path,dst/path)
 test='test/muse-p1a-medium21.test.mjs'
 (dst/'test').mkdir();shutil.copyfile(baseline/test,dst/test)
 node=['node','--require',D.parent/'head-522f/offline.cjs']
 for mode in ['base','patch']:
  if mode=='patch':
   for name in ['ev06-count.patch','chart-threshold.patch']:
    run('git','apply','--check',D/name,cwd=local);run('git','apply',D/name,cwd=local)
  output=run(*node,'--test',test,cwd=dst)
  assert b'# pass 2' in output and b'# fail 0' in output
  for script in ['compare','cross']:
   report=read(script+'-'+mode+'.json')
   assert report['mode']==mode
   if script=='compare':
    assert len(report['checks'])==16 and report['wrongCounts']==(4 if mode=='base' else 0)
    assert report['refusalStates']==['error','error','rejected']
   else:
    for file,h in report['sources'].items():assert digest(root/file)==h
    assert report['total']==dict(marks=82,nonMarks=98,values=246,subthresholdRejected=0 if mode=='base' else 98)
    assert report['changedThresholds']==(98 if mode=='base' else 0)
    assert [x['matched']for x in report['results']]==[7,47,28]
    assert [x['subthresholdRoundedToFour']for x in report['results']]==[['20261020'],[],[]]
    for x in report['results']:
     assert x['late']['attempts']==1 and x['late']['status']==200
     assert x['late']['sharedStartBudget'] and x['late']['observed']==180
     assert x['late']['knownAtAfterOriginal'] and x['late']['afterCut']==4
     assert x['late']['corporateActions']=='unknown' and x['late']['priceBasis']=='unadjusted'
     assert x['originalHash']==search['targets']['qfq-ths-'+x['code']]
     assert x['alternateHash']==search['targets']['qfq-tx-'+x['code']]
     assert x['late']['sha256'] not in search['targets'].values()
    if web is None:continue
   current=json.loads(run(*node,D/(script+'.mjs'),root,local,mode,*([web]if script=='cross'else []),cwd=local))
   assert report==current,script+'-'+mode
 cross0,cross1=read('cross-base.json'),read('cross-patch.json')
 for x in cross0,cross1:
  for k in ['mode','total','changedThresholds']:del x[k]
  for q in x['results']:del q['subthresholdAccepted']
 assert cross0==cross1
print('EV06',pin,'16 comparisons x 3 paths x 2 versions, 2 native tests each, 82 marks and 98 controls', 'late replayed'if web else 'receipts only')

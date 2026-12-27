"""Independent receipt checks. Use `python3 -B check.py HEAD` or add original local rerun directories."""
from pathlib import Path
from hashlib import sha256
import json, re, subprocess, sys
if not __debug__: raise RuntimeError("Do not disable assertions")
D=Path(__file__).resolve().parent
H=lambda x:sha256(x).hexdigest()
src=Path(sys.argv[1])
anchor='19739e0ab5c7fef6c40ec41002877c2fe1c30e89'
git=lambda *args:subprocess.check_output(['git','-C',src,*args])
def read(k):return json.loads((D/(k+'.json')).read_bytes())
def objectHash(p):return H(git('show',anchor+':V6_BO/'+p))
def verify():
 assert git('rev-parse',anchor+'^{tree}').decode().strip()=='959202feff5ad8ee2c71019341966d14f7a95584'
 for prefix,diary,n,m in [('full',list(range(61)),60,0),('sparse',[0,60],1,59),('mixed',[0,1,5,20,59,60],5,55)]:
  item=read(prefix)
  assert item['head']==anchor and item['node']=='v22.23.4' and item['synthetic'] and item['realForwardAdded']==0
  assert item['scheduleChanged'] is False and item['source']=={} and item['originalFixture']==objectHash('tests/helpers/fayo-forward-fixture.cjs')
  last=item['last']
  assert (last['firstDay'],last['targetDay'],last['elapsed'],last['recorded'],last['missing'])==('2026-11-16','2027-02-17',60,n,m)
  assert last['researchOnly'] and all(last[k] is False for k in ('canTrade','canNotify','autoPromotion','eligibleForPromotion','productionWeightsChanged','prospectiveCertified','verifiedLive'))
  assert len(item['seal'])==3 and [v['k'] for v in item['rows']]==diary
  for idx,r in enumerate(item['rows']):
   assert r['readVerified'] and r['previewReadOnly'] and r['duplicate']=='unchanged'
   assert (r['recorded'],r['missing'])==(idx,r['k']-idx)
   assert sorted(map(int,r['tally']))==[1,5,20,60]
   for k,v in r['tally'].items():assert sum(x for j,x in v.items() if j!='exactZero')==6
  final=item['rows'][-1]['tally']
  assert all(final[k]=={'observed':6} for k in ('1','5','20'))
  assert final['60']==({'missing-or-suspended':1,'corporate-action-unresolved':1,'observed':4,'exactZero':1} if prefix=='mixed' else {'observed':6})
 c=read('cards')
 assert c['liveForwardDaysAdded']==0 and c['synthetic'] and c['revision']==anchor and len(c['cards'])==4
 f=read('forward');w=f['mechanics']
 assert H(git('show',anchor+':docs/validation/fayo-1149-forward-seal.json'))==f['forecast']['archiveSha256']
 assert [w['arithmetic'],w['pending']]==[3792,2064]
 assert [w['currentAsOf'][str(h)].get('observed',0) for h in [1,5,20,60]]==[1416,1320,960,0]
 r=read('risk')
 assert r['writes']==r['externalMessages']==0 and r['controls']==4 and r['reads']==15
 assert len(r['cases'])==11 and all(x['visibleStop'] and not x['invalidOtherStop'] and not x['secondPriceShown'] for x in r['cases'][-3:])
 radar=read('radar');assert radar['pin']==anchor
 html=objectHash('public/nova/tianshu.html')
 q=read('c32');b=read('c32-boundaries')
 assert r['tianshuSHA256']==q['html']==b['html']==html
 assert len(b['checks'])==40 and all(x['ok'] for x in b['checks'])
 assert len(q['observations'])==6 and all(x['shown'] and x['retained'] and x['guarded'] for x in q['observations'])
 for width in (390,1440):
  assert [x['status'] for x in q['observations'] if x['width']==width]==[200,503,200]
 assert len(read('sweep')['views'])==11 and len(read('layout'))==9
def gather(d,b):
 cases={}
 for f in sorted(D.glob('*.json')):
  if f.name=='index.json':continue
  orig=b/f.name if f.stem in ('c32','c32-boundaries','layout','sweep') else d/('risk.log' if f.stem=='risk' else f.name)
  assert json.loads(orig.read_bytes())==read(f.stem),f
  cases[f.stem]=H(f.read_bytes())
 assert (d/'capture.json').read_bytes()==(D.parent/'provenance/original-capture.json').read_bytes()
 for z in [d,b]:assert all(s.endswith(' 0') for s in (z/'status.txt').read_text().splitlines())
 tests={}
 for key,n in [('legacy',75),('selection',136),('radarPrior',228)]:
  log=(d/(key+'.log')).read_bytes()
  nums=dict((k,int(v)) for k,v in re.findall('^# (tests|pass|fail|skipped|cancelled|todo) (\\d+)$',log.decode(),re.M))
  assert nums==dict(tests=n,**{'pass':n},fail=0,skipped=0,cancelled=0,todo=0),nums
  tests[key]=dict(**nums,sha256=H(log),start=(d/(key+'-start')).read_text().strip(),end=(d/(key+'-end')).read_text().strip())
 return dict(head=anchor,runs=tests,outputs=cases)
verify()
if len(sys.argv)==4:
 print(json.dumps(gather(*map(Path,sys.argv[2:])),indent=2))
else:
 receipt=read('index')
 assert receipt['head']==anchor and len(receipt['outputs'])==11
 for key,digest in receipt['outputs'].items():assert H((D/(key+'.json')).read_bytes())==digest,key
 print('19739e0a source objects, 3 trajectories, 2 widths, 40 boundary checks, 11 retained receipts confirmed')

"""Browser readout over the real local state endpoint and controlled field substitutions. No real market claims."""
from pathlib import Path
from datetime import datetime, timezone
import json,sys,shutil
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
cfg=json.load(sys.stdin)
t=cfg['now']
day=cfg['day']
D=Path(__file__).parent
name=sys.argv[1]
base=cfg['base']
out={k:cfg[k] for k in ['sha','hashes','day','now']}
out['checkedAt']=datetime.now(timezone.utc).isoformat()
out['basis']='controlled fields via isolated authenticated HTTP. Asia/Shanghai test clock, no external requests'
out['browsers']=[]
def save():(D/(name+'.json')).write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
def state(d,case):
 dist=dict(kind='market-distribution-intraday',day=day,scope='沪深京 A 股',source='隔离分布',quoteAt=t-1200,knownAt=t-500,adv=3,dec=1,flat=2,upLimit=1,downLimit=0,observed=6,total=9)
 mood=dict(upN=5,downN=1,flatN=0,upRatio=83,ztN=0,dtN=0,verdict='隔离高风险',note='旧批次判据',scope=dict(snapAt=t-500000,sample=6,market='隔离样本'))
 idx=dict(name='上证',code='1.000001',price=3210.55,pct=0,quoteAt=t-1000,tradeDate=day,quoteSource='tencent-index',receivedAt=t-500,mode='index-observation')
 d.update(trading=True,marketClock=dict(day=day,trading=True),snapshotDay=day,closeSession=None,marketRecovery={},closeScan=None,localCloseBreadth=None,closeInputGap=None,marketFrozen=False,isSnapshot=False,sectors=[],mood=None,indices=[])
 dash=d['dashboard']
 dash.update(indices=[idx],sectors=[],mood=None,snapshotDay=day,isSnapshot=False,marketFrozen=False,snapshotRetained=False)
 d['snapshotRetained']=False
 d['marketDistribution']=None
 if case=='distribution':dash['indices']=[];d['marketDistribution']=dist
 if case=='held-stocks':dash['isSnapshot']=True;d['marketDistribution']=dist
 if case=='mismatch':dash['mood']=mood;d['marketDistribution']=dist
 if case=='overcount':dash['mood']={**mood,'scope':{'sample':4,'snapAt':t-900}}
 if case=='future':dash['mood']={**mood,'scope':{'sample':6,'snapAt':t+1}}
 if case=='revise':
  dash['indices']=[];d['marketDistribution']={**dist,'adv':2,'dec':2,'quoteAt':t-900,'knownAt':t-300}
 if case=='withdraw':
  dash['indices']=[];d['marketDistribution']={**dist,'withdrawn':True}
 if case=='late-dist':d['marketDistribution']={**dist,'delayed':True}
 if case=='stale-sample':dash['mood']={**mood,'scope':{'sample':6,'snapAt':t-900001}}
 if case=='valid-zero':dash['mood']={**mood,'upN':0,'flatN':5,'upRatio':0,'scope':{'sample':6,'snapAt':t-900,'market':'隔离样本'}}
 if case.startswith('close-'):
  date='2026-11-13';stamp=int(datetime.fromisoformat(date+'T15:00:01+08:00').timestamp()*1000)
  d.update(trading=False,marketClock=dict(day=day,trading=False),closeSession=dict(day=date),snapshotDay=date)
  dash.update(indices=[],snapshotDay=date)
  r={**dist,'kind':'market-distribution','day':date,'quoteAt':stamp,'knownAt':stamp+5}
  if case=='close-withdrawn':r['withdrawn']=True;dash['indices']=[{**idx,'tradeDate':date,'quoteAt':stamp,'receivedAt':stamp}]
  d['marketRecovery']={'coverage':[r]}
 return d
def exercise(browser,role):
 mobile=role=='view'
 p=browser.new_page(viewport={'width':390 if mobile else 1280,'height':910},is_mobile=mobile,has_touch=mobile,timezone_id='Asia/Shanghai',service_workers='block')
 p.set_default_timeout(9000)
 rec={'role':role,'errors':[],'cases':{},'width':p.viewport_size['width']}
 out['browsers'].append(rec)
 case='distribution'
 raw=[]
 def guard(route):
  r=route.request;u=urlsplit(r.url)
  if r.method!='GET' or not r.url.startswith(base+'/') or u.path in {'/api/source','/api/source-all','/api/test-push','/api/release/publish','/api/release/command'} or 'force=1' in u.query:return route.abort()
  if u.path=='/api/state':
   if not raw:
    res=route.fetch()
    v=res.json()
    rec['baseline']={k:v['dashboard'].get(k) for k in ['isSnapshot','marketFrozen','snapshotDay','snapshotRetained']}
    raw.append(json.dumps(v))
   return route.fulfill(status=200,json=state(json.loads(raw[0]),case))
  return route.continue_()
 p.route('**/*',guard)
 p.on('pageerror',lambda e:rec['errors'].append(e.name))
 p.add_init_script("if(location.pathname==='/'||location.pathname==='/m'){localStorage.setItem('qd_device',"+json.dumps(cfg[role])+");localStorage.setItem('qd_role','"+role+"')}")
 p.clock.set_fixed_time(datetime.fromtimestamp(t/1000,timezone.utc))
 p.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
 expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
 expect(p.locator('#identityName')).to_contain_text('只读' if mobile else '编辑',timeout=15000)
 rec['dom']=p.evaluate("""()=>Object.fromEntries(['sentPct','sentScope','sentCounts','deskStampC02','pulseTime'].map(id=>[id,document.getElementById(id)?.textContent]))""")
 for case in ['distribution','held-stocks','mismatch','overcount','future','late-dist','stale-sample','valid-zero','close-only','close-withdrawn']:
  rec['cases'][case]=p.evaluate("""async()=>{let e=await window.TianShuAPI.card('C02'), d=e.data?.raw, s=d?.sentiment;return {status:e.status,code:e.error?.code,idx:d?.quoteAt,partial:d?.partial,date:d?.tradeDate,up:s?.up??null,flat:s?.flat,pct:s?.pct,risk:s?.risk,judge:s?.judge,sample:s?.scope?.sample,total:s?.scope?.total,asOf:s?.scope?.snapAt}}""")
 rec['updates']=[]
 p.locator('#refreshCapsule').click()
 for case in ['revise','distribution','withdraw','revise']:
  with p.expect_response(lambda r:urlsplit(r.url).path=='/api/state',timeout=15000):
   p.locator('#refreshNow').click()
  expect(p.locator('#refreshNow')).to_be_enabled(timeout=15000)
  rec['updates'].append([case,p.locator('#sentPct').text_content(),p.locator('#pulseTime').text_content()])
 p.clock.set_fixed_time(datetime.fromtimestamp((t+900001)/1000,timezone.utc))
 p.wait_for_timeout(700)
 rec['expired']=p.locator('#sentPct').text_content()
 save()
 p.close()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=shutil.which('chromium'))
 for r in ['edit','view']:exercise(b,r)
 b.close()
for run in out['browsers']:
 rows=run['cases']
 print(run['role'],run['dom']['sentPct'],[(k,v.get('up'),v.get('risk')) for k,v in rows.items()])
 if not name.startswith('before'):
  assert not run['errors']
  assert [x[1] for x in run['updates']]==['33%','33%','未知','33%'],run['updates']
  assert run['expired']=='未知'
  assert run['dom']['sentPct']=='50%' and '3' in run['dom']['sentCounts'] and '6 / 9' in run['dom']['sentScope']
  assert rows['valid-zero']['up']==rows['valid-zero']['pct']==0
  for k in ['overcount','future','late-dist','stale-sample','close-withdrawn']:assert rows[k]['up'] is None,k
  for k in ['distribution','held-stocks','mismatch','close-only']:
   v=rows[k]
   assert v['up']==3 and v['flat']==2 and v['pct']==50 and v['sample']==6 and v['total']==9 and v['risk']=='未判定',k
  assert rows['distribution']['idx'] is None and rows['distribution']['date']==day and rows['distribution']['partial']==True

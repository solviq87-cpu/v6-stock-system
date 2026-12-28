"""Reconcile real 12/25 retained close with current C01/C02/C17/C38 and separate absent live receipt. Read-only owner pages. No qualification as live."""
from pair import *
import datetime
from phoenix_pool_dom import pool_tab
from urllib.parse import urlsplit
assert len(sys.argv)==2 and os.environ.get('ARCHIVE_REPLAY')=='1'
market=Path(sys.argv[1]);raw=(market/'close/2026-12-25.json').read_bytes();bits=json.loads(raw)
s=bits['summary']
out={'sha':sha,'scope':'Historical December 25 replay with controlled server and browser weekend time, existing archive. No live or external call. No physical device.','sha256':hashlib.sha256(raw).hexdigest(),'counts':{k:s[k] for k in ('up','down','flat','observed','universeSize','omittedCount','canTrade','canNotify')},'views':[]}
for width in [1440,390]:
 with owner(width,market) as (p,w):
  p.emulate_media(reduced_motion='reduce')
  writes=[];p.on('request',lambda r:writes.append([r.method,urlsplit(r.url).path]) if r.method!='GET' else None)
  with p.expect_response(lambda r:urlsplit(r.url).path=='/api/state') as first: visit(p)
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=26000)
  state=first.value.json()
  print(width,list(state.get('reviewDashboard') or {}),list(state.get('closeScan') or {}),flush=True)
  discrepancy=p.evaluate("state=>({now:Date.now(),nextOpenAt:state.marketClock.nextOpenAt,receiptAvailable:!!TianShuAPI.closeReceipt(state)})",state)
  print('period',discrepancy,flush=True)
  if discrepancy['now']>=discrepancy['nextOpenAt']:
   assert not discrepancy['receiptAvailable']
  # Align the isolated browser to the server's historical weekend to examine that receipt.
  p.clock.install(time=datetime.datetime.fromtimestamp(state['now']/1000,datetime.timezone.utc))
  with p.expect_response(lambda r:urlsplit(r.url).path=='/api/state') as first: visit(p)
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=26000)
  state=first.value.json()
  d=state['reviewDashboard'];m=d['mood']; live=(state.get('dashboard') or {}).get('mood') or {}
  assert m['adv']==s['up'] and m['observed']==s['observed']==s['up']+s['down']+s['flat'] and m['upRatio']==100*s['up']/s['observed']
  assert live.get('upRatio') is None and not state['trading']
  item={'realClientTimeAgainstExpiredWeekend':discrepancy,'width':width,'route':'/m' if width==390 else '/','status':first.value.status,'snapshot':d['snapshotId'],'observedAt':d['observedAt'],'liveRatio':None,'closeRatio':m['upRatio'],'cards':{},'pools':[]}
  out['views'].append(item)
  for card in ['C01','C02','C38','C17']:
   if card=='C01': click(p,p.locator('#refreshCapsule'))
   if card=='C17': click(p,p.locator('[data-go=opp]:visible').first)
   box=p.locator('[data-state-card="'+card+'"]:visible').first
   expect(box).to_be_visible(timeout=10000)
   if not box.evaluate('b=>b.open'):click(p,box.locator('summary'))
   val={}
   for field in ['dashboard.mood.upRatio','reviewDashboard.mood.upRatio']:
    line=box.locator('[data-state-field="'+field+'"]')
    expect(line).to_be_visible()
    val[field]=line.inner_text().split(' · ',1)[1]
   print(width,card,val)
   assert val['dashboard.mood.upRatio']=='未提供' and val['reviewDashboard.mood.upRatio']==f"{m['upRatio']:.2f}%（上涨 {m['adv']} / 有效 {m['observed']}）"
   item['cards'][card]=val
   if card=='C01':click(p,p.locator('#drawerClose'))
  for key,path in [('quant','quant-picks'),('focused','state'),('pre','state'),('buzhang','state'),('wash','wash-trend')]:
   b=pool_tab(p,key)
   with p.expect_response(lambda r:urlsplit(r.url).path=='/api/'+path and r.request.method=='GET',timeout=21000) as response:click(p,b)
   rr=response.value;res=rr.json()
   expect(p.locator('#poolStamp')).not_to_have_text('读取中',timeout=24000)
   p.wait_for_timeout(160)
   stamp=p.locator('#poolStamp').inner_text()
   body=p.locator('#poolList').inner_text()
   m={'pool':key,'route':'/api/'+path,'http':rr.status,'stamp':stamp,'bodyDigest':hashlib.sha256(rr.body()).hexdigest(),'textDigest':hashlib.sha256(body.encode()).hexdigest()}
   if key in ('quant','wash'):
    m.update({name:res.get(name) for name in ('count','totalScanned','snapshotDay','status','marketFrozen','freezeUnavailable','snapshotRetained','completeForScope')})
    m.update(items=len(res['items']) if type(res.get('items'))==list else None)
   print(width,key,rr.status,stamp,body[:94],m.get('count'),m.get('items'),flush=True)
   if key=='quant' and m['count']:
    assert m['count']>=m['items']>0 and str(m['count']) in body
   if key in ('focused','pre','buzhang','wash') and not m.get('items'):
    assert '0 只命中' not in body and stamp!='0 命中'
   item['pools'].append(m);record('market-read.json',out)
  assert all(path=='/api/lock/pending-list' for _,path in writes),writes
  item['writeCalls']=writes
  record('market-read.json',out)

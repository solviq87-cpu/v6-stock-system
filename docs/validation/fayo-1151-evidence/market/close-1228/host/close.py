from pathlib import Path
from playwright.sync_api import sync_playwright
import secrets,sys,json,time,datetime,hashlib
D=Path(sys.argv[1])
host=Path.home()/'.tian-shu-local'
setup=(host/'run/owner-setup-token').read_text().strip()
pwd=secrets.token_hex(18)
base='http://127.0.0.1:8787'
log=[]
def capture(r):
 url=r.url.split('?')[0].removeprefix(base)
 if url not in ['/api/state','/api/quant-picks','/api/v6/matches','/api/risk-workbench','/api/system/readiness','/api/diag','/api/mobile-digest','/api/auction-resonance','/api/intraday-strong','/api/search','/api/analyze','/api/kline','/api/paper/ledger']:return
 t=int(time.time()*1000)
 row=dict(path=url,method=r.request.method,time=t,http=r.status)
 try:
  raw=r.body()
  row['digest']=hashlib.sha256(raw).hexdigest()
  d=json.loads(raw)
  for k in ['authenticated','sessionRole','snapshotDay','stocksAt','sectorsAt','stockSnapshotAt','stockSnapshotVersion','marketFrozen','snapshotRetained','count','totalScanned','asOf','ok','code','status','marketClock','tradeDate','localMarket']:
   if k in d:row[k]=d[k]
  if isinstance(d.get('items'),list):row['itemRows']=len(d['items'])
  if 'hithinkCandidate' in d:row['hasCandidate']=True
  for k in ['exchangeListing','scanCoverage']:
   view=d.get(k)
   if isinstance(view,dict):
    row[k]={x:view.get(x) for x in ['day','receivedAt','listed','reportedListed','sha256','expectedListed','listedWithoutSource','outsideListing','completeForScope','evaluated','stockSnapshotAt','receivedRows','zeroHitsVerified','missingHistory','invalidQuote','rosterHash'] if x in view}
    row[k]['hasQuotes']=bool(view.get('quotes'))
 except Exception:row['noBody']=True
 log.append(row)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium')
 p=b.new_page(viewport={'width':1440,'height':920})
 p.on('response',capture)
 p.goto(base+'/')
 p.locator('input[name=password]').fill(pwd)
 p.locator('input[name=setupToken]').fill(setup)
 p.get_by_role('button',name='创建口令并进入绯曜').click()
 p.wait_for_url('**/nova/tianshu.html**')
 p.locator('#refreshCapsule').wait_for(state='visible')
 for width,height in [(1440,920),(390,844)]:
  p.set_viewport_size({'width':width,'height':height})
  p.wait_for_timeout(900)
  text=p.locator('body').inner_text()
  assert pwd not in text and setup not in text
  print('probe',width,[s[:126] for s in text.splitlines() if '暂无行情快照' in s],flush=True)
  (D/f'workbench-{width}.txt').write_text(text)
  p.screenshot(path=D/f'workbench-{width}.png')
  assert '所有者' in p.locator('#identityName').inner_text()
 searches=[]
 for width,height in [(390,844),(1440,920)]:
  p.set_viewport_size({'width':width,'height':height})
  p.locator('#searchBtn').click()
  q=p.locator('#searchInput')
  for code in ['000001','600519','920081']:
   with p.expect_response(lambda r:r.url==base+'/api/search?q='+code) as got:q.fill(code)
   j=got.value.json()
   rows=p.locator('#searchResults [data-stock]')
   rows.filter(has_text=code).first.wait_for(state='visible',timeout=5500)
   assert len(j['items'])==1 and j['items'][0]['code']==code
   row=j['items'][0]
   assert row['name'] and row['name'] in rows.first.inner_text()
   assert row['price'] is None and row['pct'] is None and row['currentQuote'] is None
   record={'width':width,'http':got.value.status,'code':code,'name':row['name'],'price':row['price'],'pct':row['pct'],'currentQuote':row['currentQuote'],'ui':rows.first.inner_text()[:125],'overflow':p.evaluate('document.documentElement.scrollWidth>innerWidth+1')}
   assert not record['overflow']
   searches.append(record)
   with p.expect_response('**/api/search?q=*') as named:q.fill(row['name'])
   rows.filter(has_text=code).first.wait_for(state='visible',timeout=5000)
   record['nameRead']=any(x['code']==code for x in named.value.json()['items'])
   assert record['nameRead']
  q.fill('000001');q.fill('600519')
  rows.filter(has_text='600519').first.wait_for(state='visible',timeout=5000)
  p.wait_for_timeout(400)
  assert rows.count()==1 and '000001' not in rows.first.inner_text()
  p.screenshot(path=D/f'search-{width}.png')
  (D/'search.json').write_text(json.dumps(searches,ensure_ascii=False,indent=2))
 report=p.evaluate("""async () => {
  const answer=[];
  for(const [method,path] of [
   ['GET','/api/state'],['GET','/api/mobile-digest'],['GET','/api/quant-picks?board=all&max=50'],
   ['POST','/api/quant-picks?board=all&max=50'],
   ['GET','/api/auction-resonance?board=all&max=50'],['POST','/api/auction-resonance?board=all&max=50'],
   ['GET','/api/intraday-strong?board=all&max=50'],['GET','/api/v6/matches'],
   ['GET','/api/search?q=600519'],['GET','/api/analyze?code=600519'],['GET','/api/kline?code=600519&n=60'],
   ['GET','/api/risk-workbench'],['GET','/api/paper/ledger'],['GET','/api/system/readiness']]){
    const headers={Authorization:'Bearer '+localStorage.getItem('qd_device')};
    const start=Date.now();
    const res=await fetch(path,{method,headers,cache:'no-store',...(method==='POST'?{headers:{...headers,'Content-Type':'application/json'},body:'{}'}:{})});
    const raw=await res.arrayBuffer(),end=Date.now(),j=JSON.parse(new TextDecoder().decode(raw));
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');
    const radar=j.opportunityRadar;
    const display=Array.isArray(j.items)?j.items.filter(x=>x?.currentCardObservation?.quote!=null):[];
    const details={start,end,digest,bytes:raw.byteLength,projectedQuoteCount:display.length,
       radarRows:radar?.items?.length,radarStatus:radar?.status,radarDay:radar?.day,radarAsOf:radar?.asOf,
       scope: j.scope, reasonCode:j.reasonCode,scanAt:j.scanAt,asOf:j.asOf};
    if(path==='/api/paper/ledger'&&j.paper){
      details.ts=j.ts;details.initialAccounts=Object.fromEntries(['pool','pre'].map(id=>{
       const r=j.paper[id],money=r?.accounting||{};
       return [id,{account:r?.accountId,equity:r?.equity,marketValue:r?.marketValue,cash:r?.cash,
          available:money.availableCash,reserved:money.reservedCash,status:money.cashEvidence?.status,version:money.cashEvidence?.revision,trades:r?.tradesTotal}];
      }));
    }
    const listing=j.exchangeListing||{},cov=j.scanCoverage||{};
    answer.push({...details,method,path,http:res.status,auth:j.authenticated,ok:j.ok,sessionRole:j.sessionRole,status:j.status,day:j.snapshotDay,at:j.stocksAt,
      listed:listing.listed,listingDay:listing.day,hasQuotedListing:Boolean(listing.quotes),listingHash:listing.sha256,
      rosterHash:cov.rosterHash,complete:cov.completeForScope,verified:cov.zeroHitsVerified,rows:cov.receivedRows,scanned:cov.evaluated,expected:cov.expectedListed,
      count:j.count,itemCount:j.items?.length,quoteAt:j.quoteAt,quoteStatus:j.quoteStatus,quotePrice:j.price,barCount:j.rows?.length,error:typeof j.error==='string'?j.error.slice(0,130):undefined});
  }return answer;
 }""")
 assert all(pwd not in json.dumps(x) and setup not in json.dumps(x) for x in [report,log])
 (D/'routes.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
 (D/'api.json').write_text(json.dumps({'scope':'original host bundle, temporary local owner, no outbound route; not market data or physical devices','reads':log},ensure_ascii=False,indent=2))
 assert any(x['path']=='/api/state' and x.get('authenticated') and x['sessionRole']=='edit' for x in log)
 assert any(x['path']=='/api/quant-picks' for x in log)
 b.close()

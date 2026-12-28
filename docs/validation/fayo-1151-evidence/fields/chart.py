"""Archived EOD chart checks at controlled weekend clock. No real-time feed."""
from boot import *
from urllib.parse import urlsplit
import re
assert os.environ.get('ARCHIVE_REPLAY')=='1' and len(sys.argv)==2
market=Path(sys.argv[1]).resolve()
code='000837'
raw=(market/'kline'/f'{code}.json').read_bytes()
source=json.loads(raw)
out={'id':'UI03','sha':sha,'scope':'controlled weekend clock, historical 2026-12-25 reviewed archive, no live source or physical device','sourceSha256':hashlib.sha256(raw).hexdigest(),'views':[]}
before=os.environ.get('FIELD_BEFORE')=='1'
out['profile']='unmodified' if before else 'change under review'
out['files']=instrument(['public/nova/tianshu.html','server.js'])
for width in [1440,390]:
 with owner(width,market) as (p,w):
  p.emulate_media(reduced_motion='reduce')
  entry='/' if width==1440 else '/m'
  p.goto(base+entry,wait_until='domcontentloaded')
  expect(p.locator('#identityName')).to_contain_text('所有者',timeout=25000)
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=24000)
  def click(l):l.tap() if width==390 else l.click()
  click(p.locator('#searchBtn'))
  p.locator('#searchInput').fill(code)
  with p.expect_response(lambda r:'/api/kline?' in r.url and code in r.url,timeout=24000) as reply,p.expect_response(lambda r:'/api/analyze?' in r.url and code in r.url,timeout=24000) as quote:
   click(p.locator('#searchResults [data-stock]').filter(has_text=code).first)
  d=reply.value.json();a=quote.value.json()
  print(width,reply.value.status,quote.value.status,d.keys(),d.get('closeSnapshotId'),a.get('closeSnapshotId'),flush=True)
  assert d['code']==a['code']==code and not d.get('closeSnapshotId') and not a.get('closeSnapshotId')
  assert d['historicalOnly'] and a['historicalOnly']
  for r in [d,a]:assert not r['currentQuote'] and r['canTrade'] is False and r['canNotify'] is False
  p.wait_for_timeout(1300)
  detail=p.locator('#stockMeta').inner_text()
  assert p.locator('#stockPrice').inner_text()=='未知'
  assert a['mode']=='historical-bars' and a['priceSource']=='daily-bar' and not a['verifiedLive']
  assert a['historyThrough']==a['priceAsOf']==d['asOf']==d['dataQuality']['tradeDate']
  if before:assert '来源时点 null' in detail and '行情时点随重点行情更新' in detail
  else:assert 'null' not in detail and '行情时点随重点行情更新' not in detail and a['historyThrough'] in detail and '不作为盘中报价' in detail
  bars=d['rows']
  orig=source['rows'][-len(bars):]
  assert len(orig)==len(bars) and all(row[k]==orig[i][k] for i,row in enumerate(bars) for k in ['date','open','high','low','close'])
  assert len(bars)>=60 and bars[-1]['date']=='2026-12-25'
  assert a['price']==bars[-1]['close']==orig[-1]['close']
  records=[]
  item={'entry':entry,'width':width,'symbol':code,'snapshot':None,'meta':detail,'currentQuote':None,'quoteLabel':'未知','klineStatus':reply.value.status,'analysisStatus':quote.value.status,'dailyRowsReconciled':len(bars),'analysisHistoricalPriceMatchesBar':True,'tabs':records}
  tabs=p.locator('#kTabs [data-k]').evaluate_all('els=>els.map(e=>e.dataset.k)')
  print('tabs',tabs,p.locator('#chartReadout').inner_text())
  assert set(tabs)=={'day','week','month','year','5m','15m','30m','60m'}
  for period in [*tabs,'day']:
   if records:click(p.locator(f'#kTabs [data-k="{period}"]'))
   p.wait_for_function("()=>!document.getElementById('chartReadout').textContent.includes('正在读取')",timeout=35000)
   p.wait_for_timeout(110)
   k=p.locator('#kline [data-candle]')
   count=k.count()
   txt=p.locator('#chartReadout').inner_text()
   print(period,count,txt[:132])
   assert '演示' not in txt
   if period.endswith('m'):
    assert not count and txt
   else:
    assert count>0
    if period=='day':
     assert count==60 and '2026-12-25' in txt and ('收 %.2f'%orig[-1]['close']) in txt
     if not records:
      click(k.nth(15))
      selected=p.locator('#chartReadout').inner_text()
      bar=bars[-count+15]
      assert bar['date'] in selected and ('收 %.2f'%bar['close']) in selected
      item['selectedBarMatches']=True
   overflow=p.evaluate("document.documentElement.scrollWidth-innerWidth")
   assert overflow<=1,overflow
   records.append({'period':period,'bars':count,'rootOverflow':overflow,'textSHA256':hashlib.sha256(txt.encode()).hexdigest(),'emptyMessage':txt[:110] if not count else None})
  out['views'].append(item)
  record('ui03-chart-before.json' if before else 'ui03-chart.json',out)

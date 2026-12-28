"""Current close-panel path, distinct from the strategy GET response. No real-time claim."""
from pair import *
from phoenix_pool_dom import pool_tab
import datetime
from decimal import Decimal,ROUND_HALF_UP
assert len(sys.argv)==2 and os.environ.get('ARCHIVE_REPLAY')=='1'
market=Path(sys.argv[1])
out={'sha':sha,'scope':'Retained close and 20 verified stock histories, isolated account and weekend clock. Unpublished intraday pool separate. Not live.','views':[]}
for width in [1440,390]:
 with owner(width,market) as (p,w):
  p.emulate_media(reduced_motion='reduce')
  p.clock.install(time=datetime.datetime.fromisoformat('2026-12-27T21:01:00+08:00'))
  with p.expect_response(lambda r:urlsplit(r.url).path=='/api/state') as first:visit(p)
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=24000)
  state=first.value.json();meta=state['closeScan']
  assert p.evaluate('s=>!!TianShuAPI.closeReceipt(s)',state)
  click(p,p.locator('[data-go=opp]:visible').first)
  tab=pool_tab(p,'quant')
  replies=[]
  p.on('response',lambda r:replies.append(r) if urlsplit(r.url).path=='/api/quant-picks' else None)
  click(p,tab)
  p.wait_for_timeout(1900)
  host=p.locator('#poolClose')
  print(width,meta['counts'],[urlsplit(r.url).query for r in replies],host.inner_text()[:255],flush=True)
  panel=host.locator('[data-close-scan=quant]')
  expect(panel).to_be_visible()
  status=panel.locator('p[role=status]')
  expect(status).to_contain_text('本批复算',timeout=13000)
  strategy,=[r for r in replies if 'scope=close' not in r.url]
  close,=[r for r in replies if 'scope=close' in r.url]
  assert strategy.status==close.status==200
  a=strategy.json();d=close.json()
  print(width,d.keys(),len(d['items']),status.inner_text()[:130],flush=True)
  assert a['freezeUnavailable'] and a.get('count') is None and a['items']==[]
  assert d['snapshotId']==meta['snapshotId'] and d['totalStocks']==meta['counts']['matched'] and d['totalScanned']==meta['counts']['evaluated']
  codes=[x['code'] for x in d['items']]
  assert len(codes)==len(set(codes))==d['totalStocks'] and codes
  assert panel.locator('[data-close-code]').evaluate_all('els=>els.map(e=>e.dataset.closeCode)')==codes
  assert all(x['hit'] and x['canTrade'] is False and x['canNotify'] is False and x['historicalOnly'] for x in d['items'])
  assert '本批复算 '+str(d['totalScanned'])+' 只 · 已知命中 '+str(d['totalStocks'])+' 只' in status.inner_text()
  recordRow=dict(width=width,scopeArchiveStatus=close.status,scopeCurrentStatus=strategy.status,liveCount=a.get('count'),liveFreezeUnavailable=a['freezeUnavailable'],liveStamp=p.locator('#poolStamp').inner_text(),snapshot=d['snapshotId'],knownAt=meta['knownAt'],evaluated=d['totalScanned'],knownMatches=d['totalStocks'],signals=d['totalSignals'],sameOrderedCodes=True,allHaveEvidence=True,canTrade=False,canNotify=False,originalReplySHA256=hashlib.sha256(close.body()).hexdigest(),label=status.inner_text()[:185])
  assert d['count']==d['totalStocks'] and d['completeForScope'] is False and not d['liveCertified']
  quoteMap={r['code']:r for r in json.loads((market/'close/2026-12-25.json').read_bytes())['snapshot']['stocks']}
  details=[]
  for x in d['items']:
   symbol=x['code'];native=panel.locator('[data-close-code="'+symbol+'"]')
   if not native.evaluate('e=>e.open'):click(p,native.locator(':scope > summary'))
   row=native.inner_text();e=x['ruleEvidence'];q=quoteMap[symbol]
   print(width,len(details),len(native.locator('button').all()),list(e.keys())[:12],flush=True)
   assert q['price']==x['price'] and q['quoteAt']==x['quoteAt'] and q['receivedAt']==x['receivedAt']
   assert e['snapshotId']==d['snapshotId'] and e['risk'] in row and all(h['text'] in row for h in x['hit'])
   assert '流通市值 '+format(e['cap']/1e8,'.2f')+' 亿元' in row
   # The signed local TX source only qualifies for a price chart. It is intentionally excluded from reported-amount detail.
   history=json.loads((market/'kline'/f'{symbol}.json').read_bytes())
   assert history['amountMethod']=='close-times-volume-estimate' and x['historyBasis']=='qfq'
   original=history['rows'][-24:]
   assert x['priceHistory']==[{k:r[k] for k in ('date','open','high','low','close')} for r in original]
   assert native.get_by_role('button',name='查看个股',exact=True).count()==0
   chart=native.locator(':scope > details')
   click(p,chart.locator(':scope > summary'))
   expect(chart.locator('svg[role=img]')).to_be_visible(timeout=12000)
   expect(chart).to_contain_text('日线成交额为估算值，不作实报金额或交易依据。')
   assert chart.locator('svg g').count()==24
   click(p,chart.locator('details.fy-candle-data summary'))
   actual=chart.locator('tbody tr').evaluate_all('rows=>rows.map(tr=>Array.from(tr.cells,c=>c.innerText))')
   def price(v):return format(Decimal(str(v)).quantize(Decimal('0.01'),rounding=ROUND_HALF_UP),',.2f')
   assert len(actual)==24 and actual==[[r['date']]+[price(r[k]) for k in ('open','high','low','close')] for r in original]
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
   details.append({'ordinal':len(details)+1,'ruleIds':[h['id'] for h in x['hit']],'priceAndSourceTimeMatch':True,'riskAndRuleTextsMatch':True,'floatingCapInYi':True,'ohlcDatesAndPricesCompared':len(actual),'estimatedAmountLabelVisible':True})
   click(p,native.locator(':scope > summary'))
  recordRow['details']=details
  recordRow['fullReportedAmountDetailAvailable']=False
  out['views'].append(recordRow);record('close-quant-detail.json',out)

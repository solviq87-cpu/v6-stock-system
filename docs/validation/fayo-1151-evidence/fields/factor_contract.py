"""C21 FN093 isolated form regression. Arithmetic fixture is never market acceptance.
The separate private Dec 25 archive is a strict negative example (estimated CNY, lots, QFQ-only).
"""
from pair import *
import datetime,statistics,math
from copy import deepcopy
before=os.environ.get('FIELD_BEFORE')=='1'
market=Path(sys.argv[1]).resolve()
raw=(market/'kline/000837.json').read_bytes()
expected=json.loads((ROOT/'config/close-membership-receipts.json').read_text())['2026-12-25']['history']['000837']
assert hashlib.sha256(raw).hexdigest()==expected
hist=json.loads(raw)
assert hist['amountMethod']=='close-times-volume-estimate' and hist['volumeUnit']=='lots'
histbars=hist['rows'][-21:]
histpayload=dict(schemaVersion=1,asOf=histbars[-1]['date'],observedAt=hist['receivedAt'],tradingDates=[x['date'] for x in histbars],stocks=[dict(symbol=hist['code'],bars=histbars,receivedAt=hist['receivedAt'],factorMetadata=dict(source=hist['src'],datasetVersion=expected,priceAdjustment=hist['adjust'],volumeUnit=hist['volumeUnit'],amountUnit=hist['amountUnit'],amountMethod=hist['amountMethod']))])
# Numeric fixture matches the existing tests/quant-public-factor-evidence.test.js. No financial assertion.
days=[];dt=datetime.date(2025,1,2)
while len(days)<26:
 if dt.weekday()<5:days.append(dt.isoformat())
 dt+=datetime.timedelta(days=1)
t=int(datetime.datetime.fromisoformat(days[20]+'T15:10:00+08:00').timestamp()*1000)
bars=[]
for i,day in enumerate(days):
 c=100+i+(i%3)*2
 bars.append(dict(date=day,open=c-1,high=c+2,low=c-2,close=c,volume=1000+30*i+(i%4)*100,amount=120000+i*500,complete=True,availableAt=day+'T15:05:00+08:00'))
stock=dict(symbol='600001',bars=bars,factorMetadata=dict(source='isolated-quant-fixture',datasetVersion='arithmetic-v1',priceAdjustment='split-dividend-adjusted',volumeAdjustment='split-adjusted',volumeUnit='shares',amountUnit='CNY',amountBasis='actual-unadjusted-turnover',adjustmentAsOf=days[20]+'T15:06:00+08:00'))
fixture=dict(schemaVersion=1,asOf=days[20],observedAt=t,tradingDates=days,stocks=[stock])
def calculate():
 a,b=bars[:20],bars[1:21]
 rates=[n['close']/p['close']-1 for p,n in zip(a,b)]
 lv=[math.log1p(n['volume']/p['volume']) for p,n in zip(a,b)]
 vol=[n['volume']-p['volume'] for p,n in zip(a,b)]
 wt=[abs(r)*n['volume'] for r,n in zip(rates,b)]
 return dict(qlib_cord20=statistics.correlation(rates,lv),qlib_vsumd20=sum(vol)/sum(map(abs,vol)),qlib_wvma20=statistics.stdev(wt)/statistics.mean(wt),amihud_illiq20_rmb=statistics.mean(abs(r)/n['amount'] for r,n in zip(rates,b)))
target=calculate()
scenarios=[('valid',fixture,'available'),('withdrawn',dict(fixture,withdrawn=True),'unavailable'),('futureReceipt',dict(fixture,receivedAt=t+1),'unavailable'),('futureKnowledge',dict(fixture,firstKnownAt=t+1),'unavailable'),('wrongVolume',dict(fixture,volumeUnit='lots'),'unavailable'),('wrongAmount',dict(fixture,amountUnit='wan'),'partial'),('estimatedAmount',dict(fixture,amountMethod='close-times-volume-estimate'),'partial'),('acceptedExtraClock',dict(fixture,receivedAt=t-1),'available'),('historicalNoAdjustment',histpayload,'unavailable')]
out={'sha':sha,'scope':'FN093, C21 authenticated original import. Isolated arithmetic fixtures, not evidence for a real positive case. Retained historical input is refusal-only. No outbound requests.','profile':'baseline' if before else 'isolated repair','archiveSHA256':expected,'files':instrument(['src/server/public-factor-job.js','src/strategy/public-factor-features.js','public/nova/research.js']),'views':[]}
endpoint=base+'/api/research/public-factors'
with pair() as (pc,phone,w,restart,retired):
 for p in [pc,phone]:
  width=p.viewport_size['width'];view={'width':width,'scenarios':[]};out['views'].append(view)
  p.emulate_media(reduced_motion='reduce')
  visit(p);expect(p.locator('#bootStatus')).to_have_count(0,timeout=25000)
  menu(p,'[data-go=more]')
  click(p,p.locator('[data-catalog=C21]'))
  link=p.locator('[href="/nova/index.html#/lab/strategies?focus=factors"]')
  click(p,link)
  bench=p.locator('.fy-signal-research-bench').filter(has=p.get_by_role('heading',name='因子与研究代理',exact=True))
  action=bench.get_by_role('button',name='计算公开因子',exact=True)
  expect(action).to_be_enabled(timeout=25000)
  click(p,bench.get_by_text('补充自己的历史资料（可选）',exact=True))
  click(p,bench.get_by_text('或粘贴完整证据',exact=True))
  upload=bench.locator('textarea')
  output=bench.locator('.fy-signal-research-output')
  denial=p.request.post(endpoint,headers={'Origin':base,'Authorization':'Bearer '+retired},data=fixture)
  assert denial.status==403;view['retiredStatus']=denial.status
  for label,payload,status in scenarios:
   upload.fill(json.dumps(payload))
   with p.expect_response(lambda r:r.url==endpoint,timeout=25000) as reply:click(p,action)
   http=reply.value;assert http.status==200 and 'no-store' in http.headers.get('cache-control','')
   body=http.json();assert body['ok']
   result=body['result'];item,=result['observations'];digest=result['batchSha256']
   if label=='valid':original=digest
   if before and label!='historicalNoAdjustment':assert digest==original and item['status']=='available'
   else:
    assert item['status']==status,(label,item['status'],item['reasons'])
    if label!='valid':assert digest!=original
   assert result['canTrade'] is result['productionWeightsChanged'] is result['autoPromotion'] is False
   if item['status']=='unavailable':assert all(v is None for v in item['values'].values())
   else:
    for k,v in target.items():
     if k=='amihud_illiq20_rmb' and item['status']=='partial':assert item['values'][k] is None
     else:assert math.isclose(v,item['values'][k],rel_tol=1e-12,abs_tol=1e-18)
   expect(output).to_contain_text('因子计算核对',timeout=22000);expect(action).to_be_enabled()
   lines=output.locator('tr').filter(has_text='amihud_illiq20_rmb').all_inner_texts()
   assert lines and any(('未知' if item['values']['amihud_illiq20_rmb'] is None else str(item['values']['amihud_illiq20_rmb'])[:9]) in line for line in lines),lines
   print(width,label,item['status'],item['reasons'],lines[0][:125],flush=True)
   view['scenarios'].append(dict(name=label,http=http.status,status=item['status'],reasons=item['reasons'],values=item['values'],evidenceMatchesDisplay=True,batchSha256=digest,trigger=http.request.method))
   record('fn093-before.json' if before else 'fn093-after.json',out)

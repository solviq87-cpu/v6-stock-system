"""ACT15, FN043 and restart consistency. Original private simulation endpoints.
The two test owners are sessions for the same isolated identity. The controlled
session is the same date in Chromium and on the server. Quotes, orders and settlement
statements here are synthetic. No live quote, broker, user device or notice.
"""
from pair import *
from decimal import Decimal
from datetime import datetime, timezone

clock=1797817800000
day='2026-12-21'
endpoint='/api/research/order-account'
out=dict(sha=sha,source=instrument(['server.js','src/core/paper-application-service.js',
 'src/core/paper-fill-evidence.js','src/core/corporate-settlements.js','public/nova/operations.js']),
 scope='Isolated owner, server session clock controlled, original order-account API and C27 confirmation forms, simulation only.',
 clock=clock,clientClock=clock+15000,books=[],restart=[],issues=[])
def save():record('ab-accounts-'+sha[:8]+'.json',out)
def cents(n):
 x=Decimal(str(n))*100
 assert int(x)==x,x
 return int(x)
def snapshot(path):return hashlib.sha256(path.read_bytes()).hexdigest() if path.exists() else None
def request(p,key,action,**kw):
 return p.evaluate("""async ([url,data])=>{
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',
    Authorization:'Bearer '+localStorage.getItem('qd_device')},body:JSON.stringify(data)});
  return {http:r.status,cache:r.headers.get('cache-control'),...await r.json()};
 }""",[endpoint,dict(accountId=key,action=action,**kw)])
def verify(response,key):
 assert response['http']==200 and response['ok'] and response['paperOnly'] is True and response['verifiedLive'] is response['brokerConnected'] is False
 assert response['accountId']==key and 'no-store' in response['cache']
 return response['result']
def summary(book):
 return dict(revision=book['revision'],fingerprint=book['fingerprint'],cash=book['account']['cash'],
  statuses={k:[x['state']['status'],x['state']['filledQuantity'],x['state']['remainingQuantity']] for k,x in book['orders'].items()},
  events=len(book['account']['events']),corporate=len(book.get('corporateEvents',[])),
  positions={k:[s['quantity'],s['sellable']] for k,s in book['account']['positions'].items()})
def order(name,**kw):
 b=dict(orderId=name,symbol=symbol,tradeDate=day,side='buy',quantity=300,limitPrice=10.10,priceBasis='unadjusted')
 return dict(b,**kw)
def quote(price,volume):
 return dict(symbol=symbol,tradeDate=day,source='simulated',quoteSource='isolated-fixture',priceBasis='unadjusted',
  timestamp=clock-300,quoteAt=clock-300,receivedAt=clock-100,price=price,volume=volume,
  volumeUnit='shares',lowerLimit=9,upperLimit=11,suspended=False,tradable=True)
def settle_form(p,key,event,entry):
 menu(p,'[data-go=more]')
 click(p,p.locator('[data-catalog=C27]'))
 click(p,p.locator('[href="/nova/index.html#/assets/authority?focus=settlement-'+key+'"]:visible').first)
 upload=p.locator('input[name=settlement]')
 expect(upload).to_be_visible(timeout=18000)
 assert p.locator('select[name=accountId]').input_value()==key
 upload.set_input_files(dict(name='synthetic-rights.json',mimeType='application/json',buffer=json.dumps(event).encode()))
 preview=p.get_by_role('button',name='预览权益结算',exact=True)
 box=p.get_by_role('alertdialog',name='导入权益结算',exact=True)
 before=snapshot(path)
 for cancel in [True,False]:
  click(p,preview)
  expect(box).to_be_visible()
  expect(box).to_contain_text(event['sourceRecordId'])
  if cancel:
   click(p,box.get_by_role('button',name='取消',exact=True))
   expect(box).to_have_count(0)
   assert before==snapshot(path)
   entry['cancelPreservedAccount']=True
   continue
  def match(r):
   return r.url==base+endpoint and r.request.method=='POST' and r.request.post_data_json.get('action')=='settle'
  with p.expect_response(match,timeout=14000) as reply:
   click(p,box.get_by_role('button',name='确认执行',exact=True))
  http=reply.value
  assert http.request.post_data_json['accountId']==key and http.request.post_data_json['settlement']==event
  data=http.json()
  assert http.status==200 and data['ok'] and data['paperOnly'] and not data['brokerConnected'],(http.status,data.get('error'))
  version=data['result']['revision']
  entry['confirmation']=dict(http=http.status,ownerWidth=p.viewport_size['width'],revision=version,statement=event)
  try:expect(box).to_have_count(0,timeout=8000)
  except AssertionError:
   message=box.inner_text()[:520]
   print('confirmation still open',message,flush=True)
   out['issues'].append(dict(key=key,phase='settlement-confirmation',message=message))
   save()
   click(p,box.get_by_role('button',name='取消',exact=True))
   return
  expect(p.locator('body')).to_contain_text(key+' · 已回读账户版本 '+str(version))
  expect(p.locator('body')).to_contain_text('权益结算已入账')
def inspect_orders(p,entry,partial=False):
 click(p,p.get_by_role('button',name='读取账户',exact=True))
 expect(p.locator('body')).to_contain_text('主账户已读取')
 rows=p.locator('tr').filter(has_text='act15_').all_inner_texts()
 entry['partialRows' if partial else 'orderRows']=rows
 print('readout',rows,flush=True)
 assert any('act15_buy' in row and 'filled' in row for row in rows)
 assert any('act15_sale' in row and ('partial' if partial else 'canceled') in row and '10.15' in row for row in rows)

with pair(clock) as (pc,phone,w,restart,retired):
 for p in [pc,phone]:
  p.clock.install(time=datetime.fromtimestamp(out['clientClock']/1000,timezone.utc))
  p.emulate_media(reduced_motion='reduce')
  visit(p)
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=24000)
 original={}
 for key,symbol,initial,p,peer in [('pool','600000',100000,pc,phone),('pre','000001',500000,phone,pc)]:
  path=w/'data/order-accounts'/(key+'.json')
  entry=dict(key=key,symbol=symbol,width=p.viewport_size['width'],events=[])
  out['books'].append(entry)
  steps=entry['events']
  def event(name,action,*,owner=None,reject=False,nochange=False,**kw):
   before=snapshot(path)
   who=owner or p
   result=request(who,key,action,**kw)
   print(key,name,result['http'],result.get('error'),flush=True)
   after=snapshot(path)
   line=dict(step=name,action=action,width=who.viewport_size['width'],http=result['http'],input=kw,unchanged=before==after)
   steps.append(line)
   if reject:
    line['reason']=result.get('error')
    save()
    assert result['http']==400 and not result['ok'] and line['reason'] and before==after
    return
   book=verify(result,key)
   line.update(summary(book));save()
   if nochange or action=='read':assert before==after
   else:assert before!=after
   return book
  originalBook=event('initial','read')
  assert originalBook['account']['cash']==initial and not originalBook['account']['positions']
  denied=p.request.post(base+endpoint,headers={'Origin':base,'Authorization':'Bearer '+retired},data=dict(accountId=key,action='submit',order=order('retired')))
  assert denied.status in [401,403]
  entry['retiredSubmit']=denied.status
  buy='act15_buy';hold='act15_hold';sale='act15_sale';last='act15_exit'
  start=event('new buy','submit',order=order(buy))
  assert start['orders'][buy]['state']['status']=='pending'
  event('same buy','submit',order=order(buy),owner=peer,nochange=True)
  event('reject changed limit','submit',order=order(buy,limitPrice=10.12),reject=True)
  event('reject over buy limit','fill',orderId=buy,eventId='over',quote=quote(10.11,10000),reject=True)
  event('reject fractional cent','fill',orderId=buy,eventId='mill',quote=quote(10.002,10000),reject=True)
  part=event('partial buy','fill',orderId=buy,eventId='buy1',quote=quote(10,10000))
  assert summary(part)['statuses'][buy]==['partial',100,200] and part['account']['cash']==initial-1005
  event('idempotent partial','fill',orderId=buy,eventId='buy1',quote=quote(10,10000),nochange=True,owner=peer)
  event('reject capacity','fill',orderId=buy,eventId='cap',quote=quote(10,10000),reject=True)
  done=event('complete buy','fill',orderId=buy,eventId='buy2',quote=quote(10,30000),owner=peer)
  pos=done['account']['positions'][symbol]
  fee=sum(cents(x['fee']) for x in done['account']['events'])
  assert summary(done)['statuses'][buy]==['filled',300,0] and pos['quantity']==300
  assert cents(done['account']['cash'])==initial*100-300000-fee
  event('reject T+1 sale','submit',order=order('day0',side='sell',quantity=100),reject=True)
  event('reject cancel filled','cancel',orderId=buy,eventId='stopDone',reject=True)
  pending=event('pending before settlement','submit',order=order(hold,quantity=100))
  dividend=dict(eventId='cash1',actionId='ann1',source='imported',provider='isolated-fixture',sourceRecordId='original-cash1',
   symbol=symbol,effectiveDate=day,publishedAt=day+'T00:00:00Z',kind='cash-dividend',cashDelta=10,shareDelta=0,basisDelta=0,
   expectedQuantity=300,expectedCostBasis=(300000+fee)/100)
  event('reject rights with pending','settle',settlement=dividend,expectedRevision=pending['revision'],reject=True)
  free=event('cancel before settlement','cancel',orderId=hold,eventId='withdraw')
  event('cancel replay','cancel',orderId=hold,eventId='withdraw',nochange=True)
  event('reject old account version','settle',settlement=dividend,expectedRevision=pending['revision'],reject=True)
  settle_form(p,key,dividend,entry)
  paid=event('receipt other device','read',owner=peer)
  assert cents(paid['account']['cash'])==cents(done['account']['cash'])+1000
  assert len(paid['corporateEvents'])==1 and paid['corporateEvents'][0]['verifiedExternal'] is False
  event('same rights, old revision','settle',settlement=dividend,expectedRevision=free['revision'],owner=peer,nochange=True)
  event('reject renamed rights','settle',settlement=dict(dividend,eventId='cash2'),expectedRevision=paid['revision'],reject=True)
  event('reject same ID changed amount','settle',settlement=dict(dividend,cashDelta=20),expectedRevision=paid['revision'],reject=True)
  shares=dict(dividend,eventId='share1',sourceRecordId='original-share1',kind='share-distribution',cashDelta=0,shareDelta=200)
  distributed=event('separate share distribution','settle',settlement=shares,expectedRevision=paid['revision'],owner=peer)
  assert summary(distributed)['positions'][symbol]==[500,200]
  event('submit sale','submit',order=order(sale,side='sell',quantity=200,limitPrice=10.15))
  event('reject under sale limit','fill',orderId=sale,eventId='under',quote=quote(10.14,40000),reject=True)
  salePart=event('partial sale','fill',orderId=sale,eventId='sell1',quote=quote(10.20,40000))
  assert summary(salePart)['statuses'][sale]==['partial',100,100]
  inspect_orders(p,entry,partial=True)
  canceled=event('cancel remaining','cancel',orderId=sale,eventId='release',owner=peer)
  assert summary(canceled)['statuses'][sale][0]=='canceled'
  event('reject fill after cancellation','fill',orderId=sale,eventId='late',quote=quote(10.20,50000),reject=True)
  event('sell remaining after release','submit',order=order(last,side='sell',quantity=100,limitPrice=10.15))
  closed=event('complete sale','fill',orderId=last,eventId='sell2',quote=quote(10.20,50000),owner=peer)
  assert summary(closed)['statuses'][last]==['filled',100,0] and summary(closed)['positions'][symbol]==[300,0]
  expected=initial*100+1000
  for row in closed['account']['events']:
   assert row['fillEvidence']['mode']=='simulated' and not row['fillEvidence']['canTrade']
   expected += (1 if row['side']=='sell' else -1)*cents(row['price'])*row['quantity']-cents(row['fee'])
  assert cents(closed['account']['cash'])==expected
  recon=verify(request(p,key,'reconcile'),key)
  print('reconcile',key,recon.get('internallyConsistent'),recon.get('accountRevision'),flush=True)
  assert recon['accountRevision']==closed['revision'] and recon['internallyConsistent']
  audit=verify(request(p,key,'audit',pagination=dict(limit=100,afterSequence=0)),key)
  entry['audit']=dict(verified=audit['verified'],count=audit['total'],head=audit['head'])
  assert audit['verified'] and audit['total']==sum(x['http']==400 for x in steps)
  inspect_orders(p,entry)
  original[key]=(snapshot(path),summary(closed),dividend)
  save()
 restart()
 for key,(before,totals,dividend) in original.items():
  path=w/'data/order-accounts'/(key+'.json')
  for p in [pc,phone]:
   book=verify(request(p,key,'read'),key)
   assert summary(book)==totals and snapshot(path)==before
   repeat=request(p,key,'settle',settlement=dict(dividend,eventId='postRestart'),expectedRevision=book['revision'])
   assert repeat['http']==400 and not repeat['ok'] and snapshot(path)==before
   out['restart'].append(dict(key=key,width=p.viewport_size['width'],byteIdentical=True,hash=before,
    revision=book['revision'],readback=summary(book),renamedSettlement=repeat['http'],reason=repeat.get('error')))
   save()
if out['issues']:raise SystemExit(1)

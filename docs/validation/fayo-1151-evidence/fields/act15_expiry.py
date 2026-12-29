"""ACT15 dual view control. Use the existing temporary owner, receipt parser and offline netns.
Two separate simulated books, synthetic quotes, no broker, physical phone or outbound request.
"""
from pair import *
from datetime import datetime,timezone
from urllib.parse import urlsplit
clock=1797817800000
day='2026-12-21'
endpoint='/api/research/order-account'
out=dict(sha=sha,source=instrument(['server.js','src/core/paper-account-readout.js','src/core/paper-order-expiry.js',
 'src/core/paper-application-service.js','src/core/paper-fill-evidence.js','src/core/rejection-audit.js','src/core/risk-action-evidence.js',
 'public/nova/operations.js','public/nova/execution-evidence.mjs','public/nova/risk-workbench-view.mjs','public/nova/risk-workbench-read-scope.mjs']),scope='ACT15 isolated synthetic orders, no physical device or external connectivity',checks=[],views=[])
def save():
 record('act15-expiry-'+sha[:9]+'.json',out)
def check(label,result):
 out['checks'].append([label,bool(result)])
 if not result:print('failed',label,flush=True)
def request(page,key,action,**fields):
 result=page.evaluate("""async ([endpoint,data])=>{
  let r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',
      Authorization:'Bearer '+localStorage.getItem('qd_device')},body:JSON.stringify(data)});
  return {http:r.status,cache:r.headers.get('cache-control'),...await r.json()};
 }""",[endpoint,dict(accountId=key,action=action,**fields)])
 assert 'no-store' in result['cache']
 if result['ok']:assert result['paperOnly'] and result['brokerConnected'] is False
 else:assert result.get('error') and 'result' not in result
 return result
def post(page,key,action,**fields):
 r=request(page,key,action,**fields)
 assert r['http']==200 and r['ok'] and r['accountId']==key and r['verifiedLive'] is False,(key,action,r.get('error'))
 return r['result']
def read_file(key):
 path=w/'data/order-accounts'/(key+'.json')
 return hashlib.sha256(path.read_bytes()).hexdigest()
def visible_text(p,row,index):
 cell=row.locator('td').nth(index)
 cell.scroll_into_view_if_needed()
 geo=cell.evaluate("""c=>{
  const w=c.closest('table').parentElement,r=w.getBoundingClientRect(),v=c.getBoundingClientRect();
  return {visible:v.left>=Math.max(0,r.left)-1&&v.right<=Math.min(innerWidth,r.right)+1,
    pageFits:document.documentElement.scrollWidth<=innerWidth+1,
    parsed:c.innerText,cellWidth:v.width,available:w.clientWidth,
    clips:getComputedStyle(c).overflowX==='hidden'&&c.scrollWidth>c.clientWidth+1};
 }""")
 check('status fits viewport',geo['pageFits'] and geo['visible'] and not geo['clips'])
 return geo
def inspect(page,key,entries):
 width=page.viewport_size['width']
 main=page.locator('main')
 if not main.get_by_role('group',name='模拟盘账户切换').count():
  visit(page)
  click(page,page.locator('[data-go=assets]:visible').first)
  page.locator('#paperChoice').select_option(key)
  click(page,page.locator('[data-sim^=暂停]').first)
 switch=page.get_by_role('group',name='模拟盘账户切换')
 expect(switch).to_be_visible(timeout=19000)
 if switch.locator('button[aria-pressed=true]').get_attribute('data-book')!=key:
  click(page,switch.locator('[data-book='+key+']'))
 host=page.locator('main [data-signal-account-scope='+key+']')
 expect(host).to_be_visible()
 host.locator('[data-paper-evidence-day]').fill(day)
 with page.expect_response(base+'/api/paper/execution-score?date='+day) as response:
  click(page,host.get_by_role('button',name='核对该日执行'))
 score=response.value.json()
 assert score['ok'] and score['evidence'][key]['orders']==len(entries),score.get('error')
 receipt=host.locator('[data-paper-receipt='+key+']')
 expect(receipt).to_have_attribute('data-day',day)
 detail=receipt.locator('summary').filter(has_text='查看原交易日明细').first
 if not detail.evaluate('s=>s.parentElement.open'):click(page,detail)
 def rows(where,limit_index,phase):
  view=dict(key=key,width=width,phase=phase,fragment=urlsplit(page.url).fragment,rows=[])
  out['views'].append(view)
  for name,status,expired in entries:
   row=where.locator('tr').filter(has_text=name).first
   cells=row.locator('td').all_text_contents()
   check(phase+' original limit',cells[limit_index]==('¥ 10.15' if name.endswith('_sell') else '¥ 10.10'))
   check(phase+' retained order state',status in cells[limit_index+1])
   info=visible_text(page,row,limit_index+1)
   check(phase+' '+key+' '+name+' projected expiry',('到期' in info['parsed'])==expired)
   view['rows'].append(dict(name=name,cells=cells,measure=info))
  print(width,key,phase,[(x['name'],x['measure']['parsed'])for x in view['rows']],flush=True)
  save()
 rows(receipt,3,'C10')
 symbol='600000' if key=='pool' else '000001'
 ids=['case_'+key+'_partial']*3+['case_'+key+'_sell']*2
 labels=['成交报价已过期','买入报价高于委托限价','委托已过期','卖出报价低于委托限价','委托已过期']
 r=score['evidence'][key]['rejected']
 assert r['total']==5
 check('C10 dated denials',r['count']==5 and r['undated']==0)
 check('C10 denial order and symbol',[(x['tradeDate'],x['symbol'],x['orderId']) for x in r['rows']]==[(day,symbol,x) for x in ids])
 daily=receipt.locator('table').filter(has=page.locator('th',has_text='原因')).locator('tbody tr').all()
 dailyRows=[row.locator('td').all_inner_texts() for row in daily]
 check('C10 denial details',dailyRows==[[day,str(i+1),symbol,ids[i],label] for i,label in enumerate(labels)])
 out['views'][-1].update(denials=dailyRows,undated=r['undated'])
 print(width,key,'C10 dated and undated',r['count'],r['undated'],flush=True)
 click(page,host.get_by_text('核对完整委托和拒单审计'))
 expect(main).to_contain_text('主账户已读取',timeout=14000)
 assert main.locator('select[name=accountId]').input_value()==key
 rows(main,4,'authority')
 click(page,main.get_by_role('button',name='读取拒单审计',exact=True))
 expect(main).to_contain_text('已读取拒单审计')
 rejects=main.locator('tr').filter(has_text='case_'+key).all()
 check('rejections visible',len(rejects)==5)
 auditRows=[row.locator('td').all_inner_texts()[3:7] for row in rejects]
 check('audit request dates',[row[2] for row in auditRows]==[day]*5)
 check('audit symbols and orders',[row[:2] for row in auditRows]==[[symbol,x] for x in ids])
 check('audit denial reasons',[row[3] for row in auditRows]==labels)
 out['views'][-1].update(auditRows=len(rejects),denials=auditRows)
 print(width,key,'audit visible',auditRows,flush=True)
 save()
def inspect_risk(page,key,symbol,saleId):
 width=page.viewport_size['width']
 if page.url!=base+'/nova/index.html#/assets/risk':
  page.goto(base+'/nova/index.html#/assets/risk',wait_until='domcontentloaded')
 panel=page.locator('[data-risk-workbench]')
 expect(panel).to_be_visible(timeout=12000)
 chooser=panel.locator('select[aria-label=风险账户]')
 if chooser.input_value()!=key:chooser.select_option(key)
 prior=panel.locator('[data-risk-action]').filter(has_text=saleId).first
 expect(prior).to_be_visible()
 # Match the actual click request, not an earlier switch response in flight.
 with page.expect_request(lambda r:r.url==base+'/api/risk-workbench?account='+key) as sent:
  click(page,panel.get_by_role('button',name='刷新风险',exact=True))
 reply=sent.value.response()
 assert reply.status==200 and 'no-store' in reply.headers['cache-control']
 packet=reply.json()
 assert packet.get('ok') and packet['result']['account']['id']==key
 report=packet['result'];actions=report['actions']
 row=next(r for r in actions['items'] if r['code']==symbol)
 sale=next(o for o in row['orders'] if o['orderId']==saleId)
 assert sale['status']=='partial' and sale['expired'] and sale['remainingQuantity']==200
 view=dict(width=width,key=key,phase='risk',order=sale,price=row['constraints']['price'],
    calculated=row['execution']['checkedAt'],actionAt=actions['generatedAt'],at=report['generatedAt'])
 out['views'].append(view);save()
 print(width,key,'risk',sale,view['price'],flush=True)
 details=panel.locator('[data-risk-action="'+row['id']+'"]')
 stamp=page.evaluate('at=>new Date(at).toISOString()',view['calculated'])
 if details.locator('time').count():
  expect(details.locator('time[datetime="'+stamp+'"]')).to_have_count(1)
 if not details.evaluate('s=>s.open'):click(page,details.locator('summary').first)
 order=details.locator('tr').filter(has_text=saleId).first
 status=visible_text(page,order,1)
 check('risk partial sell expired', '到期' in status['parsed'] and 'partial' in status['parsed'])
 observed=details.inner_text()
 labels={d.locator('dt').inner_text():d.locator('dd').inner_text() for d in details.locator('dl>div').all()}
 check('risk quote source not inferred',labels.get('报价来源')=='未取得' and labels.get('当前核验价')=='未知' and labels.get('原始报价')=='未取得' and labels.get('报价接收')=='未取得' and 'isolated-fixture' not in observed)
 check('risk observation time explicit',labels.get('计算时点')==page.evaluate("""at=>new Intl.DateTimeFormat('zh-CN',
   {timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium',hour12:false}).format(at)+'.'+String(at%1000).padStart(3,'0')""",view['calculated']) and details.locator('time[datetime="'+stamp+'"]').count()==1)
 check('risk account bound',view['calculated']==view['actionAt']==view['at'] and actions['accountId']==report['account']['id'] and
       actions['accountRevision']==report['accountRevision'] and actions['accountEpoch']==report['accountEpoch'] and
       actions['authoritySnapshotFingerprint']==report['equity']['source']['snapshotFingerprint'])
 view['status']=status
 view['labelled']=observed[:850]
 print(width,key,'risk labels',status,flush=True)
 save()
with pair(clock) as (pc,phone,w,restart,retired):
 # Chromium must see a network interface as online. This veth remains in the
 # loopback-only network namespace. No link to the host or a default route.
 assert not subprocess.check_output(['ip','route','show','default'])
 for argv in [['link','add','test0','type','veth','peer','name','test1'],['link','set','test1','up'],
              ['addr','add','192.0.2.1/30','dev','test0'],['link','set','test0','up']]:
  subprocess.run(['ip',*argv],check=True)
 assert not subprocess.check_output(['ip','route','show','default'])
 for page in [pc,phone]:
  page.clock.install(time=datetime.fromtimestamp((clock+15000)/1000,timezone.utc))
  page.emulate_media(reduced_motion='reduce')
  visit(page)
  expect(page.locator('#bootStatus')).to_have_count(0,timeout=24000)
 books={}
 for key,symbol,owner,peer in [('pool','600000',pc,phone),('pre','000001',phone,pc)]:
  def call(action,on=owner,**kw):return post(on,key,action,**kw)
  def reject(action,expected,on=peer,**kw):
   before=read_file(key)
   result=request(on,key,action,**kw)
   check('rejected '+expected,result['http']==400 and not result['ok'] and expected in result['error'] and before==read_file(key))
   print(key,action,'rejected',result.get('error'),flush=True)
  prefix='case_'+key+'_'
  def order(label,**extra):
   return dict(orderId=prefix+label,symbol=symbol,tradeDate=day,side='buy',quantity=300,limitPrice=10.10,priceBasis='unadjusted',**extra)
  now=call('reconcile')['checkedAt']
  def quote(at=now,price=10,volume=10000):
   return dict(symbol=symbol,tradeDate=day,source='simulated',quoteSource='isolated-fixture',priceBasis='unadjusted',
    timestamp=at-300,quoteAt=at-300,receivedAt=at-100,price=price,volume=volume,
    volumeUnit='shares',lowerLimit=9,upperLimit=11,suspended=False,tradable=True)
  until=now+1900
  pending=order('pending',expiresAt=until);partial=order('partial',expiresAt=until);gtc=order('perpetual',timeInForce='GTC')
  call('submit',order=pending);call('submit',order=partial)
  reject('fill','行情过期',orderId=partial['orderId'],eventId='old',quote=quote(now-190000))
  reject('fill','委托保护',orderId=partial['orderId'],eventId='high',quote=quote(price=10.11))
  call('fill',orderId=partial['orderId'],eventId='part',quote=quote())
  part=call('read',on=peer)
  assert part['orders'][partial['orderId']]['state']['filledQuantity']==100
  check('pending and partial funds frozen',call('reconcile')['reservedCash']>5050)
  until_time=call('reconcile')['checkedAt']
  assert until_time<until,'fixture setup exceeded controlled expiry'
  peer.wait_for_timeout(until-until_time+90)
  recon=call('reconcile',on=peer)
  assert recon['checkedAt']>=until
  check('expired releases reservation',recon['reservedCash']==0)
  reject('fill','已过期',orderId=partial['orderId'],eventId='late',quote=quote(until,volume=30000))
  held=call('read')
  shares=dict(eventId='grant',actionId='ann',source='imported',provider='isolated-fixture',sourceRecordId='isolated-grant',
    symbol=symbol,effectiveDate=day,publishedAt=day+'T00:00:00Z',kind='share-distribution',cashDelta=0,shareDelta=300,basisDelta=0,expectedQuantity=100,expectedCostBasis=1005)
  settled=call('settle',settlement=shares,expectedRevision=held['revision'])
  assert settled['account']['positions'][symbol]['sellable']==300
  saleNow=call('reconcile')['checkedAt'];saleUntil=saleNow+1600
  sale=dict(order('sell',expiresAt=saleUntil),side='sell',limitPrice=10.15)
  call('submit',order=sale)
  reject('fill','委托保护',orderId=sale['orderId'],eventId='low',quote=quote(saleNow,10.14,20000))
  call('fill',orderId=sale['orderId'],eventId='sell1',quote=quote(saleNow,10.2,20000))
  before=call('reconcile')
  assert before['positionReadout']['positions'][0]['pendingSellQuantity']==200
  peer.wait_for_timeout(saleUntil-before['checkedAt']+100)
  after=call('reconcile',on=peer)
  assert after['checkedAt']>=saleUntil and after['positionReadout']['positions'][0]['pendingSellQuantity']==0
  reject('fill','已过期',orderId=sale['orderId'],eventId='late-sale',quote=quote(saleUntil,10.20,40000))
  call('submit',order=gtc)
  canceled=order('cancel',expiresAt=saleUntil+5000)
  call('submit',order=canceled);call('cancel',on=peer,orderId=canceled['orderId'],eventId='withdraw')
  closed=call('read')
  check('GTC remains reserved',3030<call('reconcile')['reservedCash']<3050)
  denied=owner.request.post(base+endpoint,headers={'Origin':base,'Authorization':'Bearer '+retired},data=dict(accountId=key,action='submit',order=order('retired')))
  check('retired token rejected',denied.status in (401,403))
  entries=[(prefix+'pending','pending',True),(prefix+'partial','partial',True),(prefix+'perpetual','pending',False),(prefix+'cancel','canceled',False)]
  entries.append((sale['orderId'],'partial',True))
  books[key]=(read_file(key),closed['revision'],entries)
 for page in [pc,phone]:
  for key,(before,rev,entries) in books.items():
   inspect(page,key,entries)
   inspect_risk(page,key,'600000' if key=='pool' else '000001','case_'+key+'_sell')
   check('read leaves book unchanged',read_file(key)==before)
 for key,(before,rev,entries) in books.items():
  original=post(pc,key,'read')
  check('book identity after reads',original['revision']==rev and read_file(key)==before)
 save()
failed=[label for label,ok in out['checks'] if not ok]
print('checks',len(out['checks']),'failures',len(failed),flush=True)
if failed:raise SystemExit(1)

"""Current C38 price watch and receiver setting writes over owner HTTP, no sends."""
from pair import *
import datetime as dt
watch='/api/fast-stock-moves/watch'
receiver='/api/opportunity-radar/receiver'
date='2026-12-25'
recpath=receiver+'?day='+date
def request(p,path,body=None,token=None):
 auth=token or p.evaluate("localStorage.getItem('qd_device')")
 r=p.request.fetch(base+path,headers={'Origin':base,'Authorization':'Bearer '+auth},method='GET' if body is None else 'POST',data=body)
 return r.status,r.json()
def open_radar(p):
 visit(p)
 click(p,p.get_by_role('link',name='雷达接收与异动盯盘设置'))
 panel=p.locator('[data-opportunity-radar]').first
 panel.get_by_label('雷达历史日期').fill(date)
 with p.expect_response(base+recpath) as reply:click(p,panel.get_by_role('button',name='查询历史机会'))
 d=reply.value.json()['result']['receiver']
 assert reply.value.ok and d['status']=='available'
 for k in ['desktop','popup','sound']:assert not d['preferences'][k]
 return panel,d
out={'id':'UI13','source':sha,'scope':'disposable owner-only store. Test watch values only, no alert or delivery. Both browsers use same store.','views':[]}
with pair() as (pc,phone,w,restart,retired):
 for i,(p,peer,code,price,priority) in enumerate([(pc,phone,'600884','9.85',1),(phone,pc,'600797','8.51',2)]):
  panel,prev=open_radar(p);other,peerbefore=open_radar(peer)
  assert prev==peerbefore and prev['revision']==i
  print('before',code,prev['revision'])
  view={'width':p.viewport_size['width'],'symbol':code,'initialRevision':i,'watchedPrice':price,'writes':[]}
  losses=[]
  def lose(route):
   req=route.request
   if req.method!='POST' or urlsplit(req.url).path not in [watch,receiver]:route.continue_();return
   r=route.fetch()
   losses.append((req.post_data_json,r.status,r.json()))
   route.abort('connectionreset')
  p.route('**/api/**',lose)
  def drop(control,step):
   expect(control).to_be_enabled(timeout=18000)
   control.evaluate('el=>{el.click();el.click()}')
   for _ in range(60):
    p.wait_for_timeout(100)
    if len(losses)>=step:break
   p.wait_for_timeout(340)
   assert len(losses)==step,(step,len(losses))
   body,status,d=losses[-1]
   assert status==200 and d['ok'],(step,status,d.get('error'))
   path=recpath if step==1 else watch
   denied,blocked=request(peer,path,body,retired)
   assert denied in [401,403] and 'items' not in blocked and 'result' not in blocked
   repeated,replayed=request(p,path,body)
   view['writes'].append({'path':path,'oldRole':denied,'doubleActivationPOST':1,'receiptDropped':True,'status':status,'replayStatus':repeated})
   if step==1:
    assert repeated==409
    return d['result']['receiver']
   assert repeated==200 and replayed['ok']
   return d['items']
  click(p,panel.get_by_text('提醒方式',exact=True))
  panel.get_by_label('机会提醒级别',exact=True).select_option(str(priority))
  saved=drop(panel.get_by_role('button',name='保存机会提醒'),1)
  assert saved['revision']==i+1 and saved['preferences']['minimumPriority']==priority
  click(p,panel.get_by_role('button',name='重新读取提醒设置'))
  expect(panel).to_contain_text('已重新读取提醒设置。',timeout=22000)
  expect(panel.locator('[data-radar-settings]')).to_contain_text('最低优先级 '+str(priority))
  assert request(peer,recpath)[1]['result']['receiver']==saved
  view['finalSettings']=saved
  print('receiver',code,priority)
  click(p,panel.get_by_text('自定义价格观察',exact=True))
  expires=(dt.datetime.now(dt.timezone(dt.timedelta(hours=8)))+dt.timedelta(days=1)).replace(second=0,microsecond=0)
  for name,value in [('条件股票代码',code),('观察价格',price),('接近差值','0.12'),('观察截止时间',expires.strftime('%Y-%m-%dT%H:%M'))]:
   panel.get_by_label(name,exact=True).fill(value)
  panel.get_by_label('价格方向',exact=True).select_option('below')
  def check(saved):
   click(p,panel.get_by_role('button',name='重新读取条件',exact=True))
   expect(panel).to_contain_text('编辑自选 '+str(i+1)+' / 20 只')
   items=request(peer,watch)[1]['items']
   assert len(items)==i+1 and len([x for x in items if x['code']==code])==1
   assert json.loads((w/'data/fast-stock-watch.json').read_text())['items']==items
   return next(x for x in items if x['code']==code)
  saved=drop(panel.get_by_role('button',name='保存观察条件'),2)
  rec=check(saved)
  assert rec['condition']==dict(direction='below',price=float(price),approachDistance=.12,expiresAt=int(expires.timestamp()*1000))
  assert [x['condition'] for x in saved if x['code']==code]==[rec['condition']]
  print('watch',code,rec['condition'])
  removed=drop(panel.get_by_role('button',name='移除条件',exact=True),3)
  assert not check(removed).get('condition') and not any(x.get('condition') for x in removed)
  assert len(losses)==3
  p.unroute('**/api/**',lose)
  view.update(crossDeviceEqual=True,fileEqual=True,retainedOnceWithoutCondition=True)
  out['views'].append(view)
 restart();out['afterRestart']=[]
 for p in [pc,phone]:
  panel,state=open_radar(p)
  assert state==out['views'][-1]['finalSettings']
  current=request(p,watch)[1]['items']
  assert len(current)==2 and sorted(x['code'] for x in current)==['600797','600884'] and not any(x.get('condition') for x in current)
  out['afterRestart'].append({'width':p.viewport_size['width'],'watch':[x['code'] for x in current],'receiverRevision':state['revision']})
record('ui13-watch.json',out)

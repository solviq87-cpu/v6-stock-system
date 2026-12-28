"""C07/C25/C11, temporary owner only. Network namespace, no delivery or secrets."""
from pair import *
out={'ids':['C07','C25','C11'],'sha':sha,'files':instrument(['public/nova/tianshu.html','public/nova/research.js','src/server/public-factor-job.js','src/strategy/public-factor-features.js']),'scope':'Includes independent FN093 changes outside notification paths. Authenticated desktop and mobile browsers, isolated preference store, no external notification or delivery.','views':[],'attempts':[]}
config=base+'/api/config';channel=base+'/api/settings/feishu'
with pair() as (pc,phone,w,restart,retired):
 writes=[]
 def guard(r):
  path=urlsplit(r.request.url).path
  if not r.request.url.startswith(base+'/'):r.abort();return
  if r.request.method!='GET':
   writes.append([r.request.method,path])
   if path not in ['/api/config','/api/lock/pending-list','/api/research/order-account']:r.abort();return
  r.continue_()
 def show(p):
  p.emulate_media(reduced_motion='reduce')
  with p.expect_response(lambda r:r.url==config and r.request.method=='GET') as initial:visit(p)
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=30000)
  menu(p,'[data-go=push]')
  expect(p.locator('#prefCap')).to_be_enabled()
  return initial.value.json()
 def check(p,d,stage):
  prefs=d['investmentAssistant'];n=prefs['maxOrdinaryPerDay']
  assert d['writable'] is True
  width=p.viewport_size['width']
  expect(p.locator('#prefCap')).to_have_value(str(n))
  expect(p.locator('#capUsage')).to_contain_text('普通提醒 '+('上限 '+str(n) if n else '额度 0，已关闭'))
  for k in ['07','25']:
   node=p.locator('[data-policy="'+k+'"]')
   head=node.locator('summary')
   expect(head).to_have_text('设置明细 · 版本 '+str(d['revision'])+' · 可写')
   if node.get_attribute('open') is None:click(p,head)
   body=node.inner_text()
   assert prefs['minimumPriority']+' · 每日 '+str(n)+' 条' in body
   assert '冷却 '+str(prefs['cooldownMinutes'])+' 分钟' in body
   for x in d['cfgSet'].values():
    value=x['value'];assert x['label']+' '+(('开' if value else '关') if type(value)==bool else str(value)) in body
   for x in d['cfgRange'].values():
    assert '生效 '+str(x['using'])+' ['+str(x['min'])+'–'+str(x['max'])+'] '+x['hint'] in body
  notice=p.locator('#pushNotice').inner_text()
  assert '平台受理不代表已送达' in notice and '私密飞书' in notice and '模拟' not in notice
  assert p.locator('#channelCard input,#channelCard textarea').count()==0
  assert p.locator('#channelCard button:not(.fold-toggle)').all_inner_texts()==['重新读取通道状态']
  assert '公共通道' not in p.locator('#view-push').inner_text()
  out['views'].append(dict(width=width,phase=stage,revision=d['revision'],ordinaryDailyLimit=n,configSwitches=len(d['cfgSet']),configRanges=len(d['cfgRange']),privateReadOnly=True,notice=notice))
  print(width,stage,d['revision'],n,flush=True)
  record('owner-prefs.json',out)
 for p in [pc,phone]:p.route('**/*',guard)
 a=show(pc);b=show(phone);assert a['revision']==b['revision']
 check(pc,a,'initial');check(phone,b,'initial')
 def submit(p,value,phase):
  field=p.locator('#prefCap')
  button=p.locator('#prefForm button[type=submit]')
  field.fill(str(value));steps=[]
  def force(r):
   req=r.request
   steps.append([req.method])
   if req.method=='POST' and phase=='lostResponse':
    res=r.fetch(max_retries=0);steps[-1].append(res.status)
    assert res.json()['ok'];r.abort();return
   if req.method=='GET' and phase=='lostReadback':r.abort();return
   r.fallback()
  p.route(config,force)
  p.once('dialog',lambda d:d.dismiss() if phase=='cancel' else d.accept())
  if phase=='cancel':
   click(p,button);p.wait_for_timeout(330);assert steps==[]
   result=None
  elif phase=='lostReadback':
   click(p,button)
   expect(p.locator('#prefStamp')).to_have_text('设置未读取')
   expect(button).to_be_disabled();expect(field).to_have_value('')
   expect(p.locator('[data-policy]:not([hidden])')).to_have_count(0)
   result=None
  else:
   with p.expect_response(lambda r:r.url==config and r.request.method=='GET',timeout=22000) as read:
    if phase!='lostResponse':
     with p.expect_response(lambda r:r.url==config and r.request.method=='POST') as post:click(p,button)
     assert post.value.status==(409 if phase=='conflict' else 200),post.value.status
     steps[0].append(post.value.status)
    else:click(p,button)
   result=read.value.json();expect(button).to_be_enabled()
   check(p,result,phase)
  p.unroute(config,force)
  if phase!='cancel':assert [x[0] for x in steps]==['POST','GET'],steps
  out['attempts'].append(dict(width=p.viewport_size['width'],phase=phase,steps=steps))
  record('owner-prefs.json',out)
  return result
 start=a['revision']
 submit(pc,11,'cancel')
 c=submit(pc,7,'saved')
 d=submit(phone,8,'conflict')
 assert c['revision']==d['revision']==start+1 and c['investmentAssistant']==d['investmentAssistant'] and d['investmentAssistant']['maxOrdinaryPerDay']==7
 e=submit(phone,0,'lostResponse')
 assert e['revision']==start+2 and e['investmentAssistant']['maxOrdinaryPerDay']==0
 submit(phone,9,'lostReadback')
 restart()
 for p in [pc,phone]:
  z=show(p);check(p,z,'restart')
  assert z['revision']==start+3 and z['investmentAssistant']['maxOrdinaryPerDay']==9
  card=p.locator('#channelCard')
  with p.expect_response(channel) as response:click(p,card.locator('#readChannel'))
  assert response.value.request.method=='GET'
  print(p.viewport_size['width'],'channel',response.value.status,card.locator('.stamp').inner_text())
  out['views'][-1].update(channelHTTP=response.value.status,channelStatus=card.locator('.stamp').inner_text())
 assert all(path in ['/api/config','/api/research/order-account','/api/lock/pending-list'] for m,path in writes)
 out['notificationPosts']=0
 record('owner-prefs.json',out)

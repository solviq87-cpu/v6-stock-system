"""Original native shared template save, read and delete, dropped replies, replay and restart."""
from pair import *
url=base+'/api/research/evidence-workbench'
out={'id':'UI13','scope':'isolated service, owner devices, original menus, no notification channels','base':sha,'views':[]}
def opencard(page,card):
 visit(page)
 menu(page,'[data-anchor=card-'+card+']')
 click(page,page.locator('#card-'+card).get_by_role('link',name='共享选股条件模板'))
 panel=page.locator('details.fy-command-selection')
 expect(panel.get_by_label('一句话选股指令',exact=True)).to_be_visible(timeout=22000)
 return panel
def read(p,panel):
 with p.expect_response(lambda r:r.url==url+'?mode=templates' and r.request.method=='GET') as response:
  click(p,panel.get_by_role('button',name='读取共享模板',exact=True))
 d=response.value.json()
 assert response.value.status==200 and d['ok']
 assert isinstance(d['result']['templates'],list)
 return d['result']
def replay(p,body,t=None):
 token=t or p.evaluate('localStorage.getItem("qd_device")')
 res=p.request.post(url,headers={'Origin':base,'Authorization':'Bearer '+token},data=body)
 return res.status,res.json()
with pair() as (desktop,phone,w,restart,retired):
 for page,peer,card,other,raw in [(desktop,phone,'C24','C40','精选评分前3且涨幅小于5%'),(phone,desktop,'C40','C24','精选评分前5且涨幅小于5%')]:
  history=[];reqs=[]
  view={'width':page.viewport_size['width'],'card':card,'peer':other,'writes':[]}
  def lose(r):
   if r.request.method!='POST':r.continue_();return
   res=r.fetch()
   reqs.append(r.request.post_data_json)
   history.append((res.status,res.json()))
   r.abort('connectionreset')
  page.route(url,lose)
  panel=opencard(page,card)
  print('read start',card)
  assert read(page,panel)['templates']==[]
  panel.get_by_label('一句话选股指令',exact=True).fill(raw)
  for ix,title in enumerate(['保存本次条件','删除 '+raw],1):
   control=panel.get_by_role('button',name=title,exact=True)
   expect(control).to_be_enabled(timeout=12000)
   control.evaluate('el=>{el.click();el.click()}')
   expect(panel).to_contain_text('未完成',timeout=20000)
   page.wait_for_timeout(600)
   assert len(history)==len(reqs)==ix,(card,len(history),len(reqs),ix)
   st,d=history[-1]
   assert st==200 and d['ok'] and d['result']['revision']==ix and d['result']['canTrade']==False
   identity=d['result']['id']
   status,repeat=replay(page,reqs[-1])
   assert status==200 and repeat['ok'] and repeat['result']['revision']==ix
   denied,negative=replay(page,reqs[-1],retired)
   assert denied in [401,403] and 'result' not in negative
   panel=opencard(page,card)
   same=read(page,panel)
   otherpanel=opencard(peer,other)
   otherread=read(peer,otherpanel)
   assert same['templates']==otherread['templates']
   if ix==1:
    assert [(x['id'],x['revision'],x['raw']) for x in same['templates']]==[(identity,1,raw)]
    oldchanged,altered=replay(page,dict(reqs[-1],raw='精选评分前7且涨幅小于5%'))
    assert oldchanged==422 and not altered['ok']
   else:
    assert same['templates']==[] and any(x['id']==identity and x['revision']==2 for x in same['removed'])
    oldst,old=replay(page,reqs[0])
    assert oldst==200 and old['ok'] and old['result']['revision']==1
    assert read(page,panel)['templates']==[]
   view['writes'].append(dict(action=reqs[-1]['action'],expectedRevision=reqs[-1]['expectedRevision'],actual=ix,id=identity,serverResponse=st,replyDropped=True,doubleActivationRequests=1,replayRevision=repeat['result']['revision'],otherDeviceEqual=True,active=len(same['templates']),oldRole=denied))
   print(card,title,ix,len(same['templates']),denied)
  page.unroute(url,lose)
  view.update(changedContent=oldchanged,replayedSaveDidNotRestore=True)
  out['views'].append(view)
 restart()
 out['restart']=[]
 for page,card in [(desktop,'C24'),(phone,'C40')]:
  panel=opencard(page,card)
  r=read(page,panel)
  assert not r['templates'] and len(r['removed'])==2
  out['restart'].append({'width':page.viewport_size['width'],'active':len(r['templates']),'removed':[{'id':x['id'],'revision':x['revision']} for x in r['removed']]})
record('ui13-current.json',out)

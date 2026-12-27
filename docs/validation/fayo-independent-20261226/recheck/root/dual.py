"""One confirmed isolated public history collection. No notification or order routes."""
from sweep import prepare,main,expect
from owner import login
import subprocess,verify_brief58
from pathlib import Path
import hashlib,json,os
from urllib.parse import urlsplit
def verify(browser,base,password,root):
 t=login(browser,base,password)
 symbol=os.environ.get('TEST_SYMBOL','000008')
 events=root/'wash-events';events.write_text('')
 def hashes():
  return sorted(hashlib.sha256(f.read_bytes()).hexdigest() for f in (root/'observations').rglob('*.json'))
 src=Path(verify_brief58.__file__).resolve().parents[1]
 seed=json.loads(subprocess.check_output(['node',str(Path(__file__).with_name('sina.cjs').resolve()),os.environ['RAW_FILE'],str(root/'observations'),symbol],cwd=src))
 calls=[];result=[];initial=hashes()
 url='/api/research/observe-stock'
 archive='/api/research/stock-observations'
 for width,key,role in [(390,t,'edit'),(1440,t,'edit')]:
  mobile=width==390
  page=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),is_mobile=mobile,has_touch=mobile)
  page.set_default_timeout(18000)
  def guard(r):
   req=r.request;p=urlsplit(req.url)
   if not req.url.startswith(base+'/'):return r.abort()
   if p.path in [archive,url]:calls.append([role,width,req.method,p.path])
   if req.method=='GET' or p.path.startswith('/api/lock/'):return r.fallback()
   if p.path==url and req.method=='POST' and role=='edit' and width==390:
    data=req.post_data_json
    assert data['symbol']==symbol and data['provider']=='tencent' and data['includeContext']==False
    return r.fallback()
   return r.abort()
  page.route('**/*',guard)
  page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
  page.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
  expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=20000)
  if mobile:page.locator('#bottomMore').click()
  target=page.locator(('#sideDrawer' if mobile else '.desk-groups')+' [data-go="research"]').first
  group=target.locator('xpath=../..')
  if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
  target.click()
  panel=page.locator('#cardData-C26')
  load=page.locator('[data-card-load=C26]')
  rec=dict(role=role,width=width)
  load.click()
  code=panel.locator('input[placeholder="六位证券代码"]').first
  code.fill(symbol);p=panel.locator('select:has(option[value=tencent])').first
  p.select_option('tencent')
  collect=panel.get_by_role('button',name='采集并研究',exact=True)
  read=panel.get_by_role('button',name='核对原始历史',exact=True)
  page.once('dialog',lambda d:d.dismiss())
  previous=len(calls);collect.click();page.wait_for_timeout(180);assert len(calls)==previous
  rec['cancelNoRequest']=True
  if width==390:
   page.once('dialog',lambda d:d.accept())
   with page.expect_response(base+url,timeout=45000) as response:collect.click()
   r=response.value;data=r.json();s=data.get('result',{});h=s.get('history') or {}
   rec['post']={'status':r.status,'ok':data.get('ok'),'error':str(data.get('error',''))[:90],'provider':h.get('provider'),'raw':h.get('rawHash'),'day':h.get('tradeDate'),'retrievedAt':h.get('retrievedAt')}
   print(rec,flush=True);page.wait_for_timeout(1200)
  saved=hashes()
  with page.expect_response(lambda r:r.url.startswith(base+archive+'?symbol='+symbol+'&provider=tencent'),timeout=30000) as rr:read.click()
  obj=rr.value.json();s=obj.get('result',{});stock=s.get('stock') or {};hist=s.get('history') or {};obs=s.get('observation') or {}
  page.wait_for_timeout(500)
  rec['read']={'status':rr.value.status,'bars':len(stock.get('bars',[])),'provider':stock.get('provider'),'observation':obs.get('observationHash'),'raw':hist.get('rawHash'),'keys':list(s.keys())[:12]}
  print(rec['read'],flush=True)
  rec['text']=[line[:130] for line in panel.inner_text().splitlines() if symbol in line or '未复权' in line or '原始响应' in line][:8]
  p.select_option('sina');page.wait_for_timeout(150)
  rec['afterSwitch']=symbol in panel.inner_text()
  assert not rec['afterSwitch']
  previous=len(calls);collect.click()
  expect(panel).to_contain_text('新浪只读')
  assert len(calls)==previous
  rec['sinaBlocked']=True
  with page.expect_response(lambda r:r.url.startswith(base+archive+'?symbol='+symbol+'&provider=sina'),timeout=30000) as rr:read.click()
  old=rr.value.json()['result']
  page.wait_for_timeout(380)
  assert old['observation']['observationHash']==seed['hash']
  assert old['stock']['provider']=='sina' and len(old['stock']['bars'])==180
  assert stock['provider']=='tencent' and len(stock['bars'])==120
  tab={b['date']:b for b in old['stock']['bars']}
  both=[b for b in stock['bars'] if b['date'] in tab]
  mismatch={k:[b['date'] for b in both if b[k]!=tab[b['date']][k]] for k in ('open','high','low','close','volume')}
  rec['cross']={'seed':seed,'sina':len(tab),'dates':len(both),'first':both[0]['date'],'last':both[-1]['date'],'differences':mismatch}
  assert symbol in panel.inner_text()
  code.fill('000009');rec['afterSymbol']=symbol in panel.inner_text()
  assert hashes()==saved
  result.append(rec);page.close()
 assert 'push' not in events.read_text()
 assert result[0]['read']['observation']==result[1]['read']['observation']
 assert result[0]['post']['raw'] in hashes() and seed['raw'] in hashes()
 assert sum(c[2]=='POST' for c in calls)==1
 return dict(symbol=symbol,initial=initial,files=hashes(),calls=calls,views=result)
if __name__=='__main__':main(verify,prepare)

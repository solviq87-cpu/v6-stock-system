"""Observe the real isolated owner interface and route outcomes, empty working data. No remote sends."""
import os,sys,json,hashlib,subprocess
from pathlib import Path
from urllib.parse import urlsplit
import verify_brief58
from verify_phoenix_catalog import audit
from owner import login
from sweep import prepare,main,expect,pool_tab
def verify(browser,base,password,root):
 key=login(browser,base,password)
 events=root/'wash-events';events.write_text('')
 here=Path(verify_brief58.__file__).resolve().parents[1]
 report={'head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=here,text=True).strip(),'chromium':browser.version,
         'mode':'Disposable account, original editor UI. Empty market installation. No physical device or external ownership claim.','runs':[]}
 for width in (390,1440):
  mobile=width<700
  page=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),is_mobile=mobile,has_touch=mobile)
  page.set_default_timeout(6000)
  blocked=[];calls=[];errors=[]
  def guard(route):
   request=route.request;p=urlsplit(request.url).path
   if request.url.startswith(base+'/') and (request.method=='GET' or p=='/api/lock/pending-list'):return route.fallback()
   blocked.append([request.method,p]);return route.abort()
  page.route('**/*',guard)
  page.on('pageerror',lambda e:errors.append(str(e)[:90]))
  page.on('response',lambda r:calls.append([r.request.method,urlsplit(r.url).path,r.status]) if '/api/' in r.url else None)
  page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
  page.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
  expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=20000)
  expect(page.locator('body')).to_have_attribute('data-mode','live')
  def click(b):
   if b.get_attribute('data-catalog'):print(width,b.get_attribute('data-catalog'),flush=True)
   b.click(timeout=6000)
  def inspect(cid,box,text,item):
   item['unknownTokens']=[t for t in ('null','undefined','NaN','[object Object]') if t in text]
   item['viewportOK']=box.evaluate("e=>e.getBoundingClientRect().left>=0&&e.getBoundingClientRect().right<=innerWidth+1")
   item['visibleControls']=box.locator('input:visible,button:visible,select:visible').count()
  result=audit(page,base,click,'edit',extra_reads=[f'C{i:02}' for i in range(1,41)],inspect=inspect)
  assert len(result)==40
  page.locator('[data-go="opp"]:visible').first.click()
  expect(page.locator('#poolTabs .pool-group')).to_have_count(4)
  tabsets=page.locator('#poolTabs .pool-group').evaluate_all('groups=>groups.map(g=>[...g.querySelectorAll("[data-pool-key]")].map(x=>x.dataset.poolKey))')
  assert [len(g) for g in tabsets]==[5,6,6,5]
  tabs=sum(tabsets,[]);assert len(set(tabs))==22
  pools={}
  for tab in tabs:
   b=pool_tab(page,tab);start=len(calls)
   if b.is_disabled():pools[tab]={'state':'disabled'};continue
   b.click();page.wait_for_timeout(210)
   pools[tab]={'state':'clicked','details':[page.locator(s).inner_text()[:120] for s in ['#poolStamp','#poolList','#poolSrc']],'requests':calls[start:]}
  report['runs'].append(dict(width=width,cards=result,groups=tabsets,pools=pools,errors=errors,prevented=blocked,requests=len(calls),uniqueRequests=sorted(set(tuple(c) for c in calls))))
  page.close()
 assert 'push' not in events.read_text()
 report['sendCalls']=0
 return report
if __name__=='__main__':main(verify,prepare)

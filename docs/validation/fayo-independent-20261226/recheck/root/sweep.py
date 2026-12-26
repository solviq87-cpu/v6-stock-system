"""PYTHONPATH=$PWD/V6_BO/scripts python sweep.py new.json ; only a disposable isolated server."""
import json,sys,subprocess,os,hashlib
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit
from verify_brief58 import main,local_pair,expect
from phoenix_pool_dom import pool_tab
def prepare(launch):
 orig=subprocess.Popen
 def guarded(cmd,*args,**kw):
  if cmd==['node','server.js']:
   d=kw['cwd']
   (d/'offline.cjs').write_text("""const net=require('net'),connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){let a=Array.isArray(args[0])?args[0][0]:args[0];let host=typeof a==='object'?a.host:args[1];if(!['localhost','127.0.0.1','::1'].includes(host))throw Error('offline');return connect.apply(this,args)};""")
   kw['env']['NODE_OPTIONS']='--require='+str(d/'offline.cjs')
  return orig(cmd,*args,**kw)
 def safe(*a,**k):
  with patch.object(subprocess,'Popen',guarded):return launch(*a,**k)
 return safe
geom="""() => ({width:innerWidth,scroll:document.documentElement.scrollWidth,clips:[...document.querySelectorAll('body *')].filter(e=>e.getClientRects().length&&e.clientWidth>1&&e.scrollWidth>e.clientWidth+2&&['clip','hidden'].includes(getComputedStyle(e).overflowX)&&e.innerText?.trim()).map(e=>[e.id||e.className,e.clientWidth,e.scrollWidth,e.innerText.slice(0,60)]).slice(0,15)})"""
def verify(browser,base,password,root):
 ed,v,t,u,*_=local_pair(browser,base,password)
 out=[];events=root/'wash-events';events.write_text('')
 for role,key,width in [('edit',t,w) for w in [390,1440,320,360,375,414,768,1024,1280]]+[('view',u,390),('view',u,1440)]:
  print(role,width,flush=True)
  mobile=width<700
  page=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),has_touch=mobile,is_mobile=mobile)
  page.set_default_timeout(5000)
  errors=[];blocked=[];calls=[]
  def guard(r):
   req=r.request;url=urlsplit(req.url)
   if req.url.startswith(base+'/') and (req.method=='GET' or url.path.startswith('/api/lock/')):return r.fallback()
   blocked.append([req.method,url.path]);return r.abort()
  page.route('**/*',guard);page.on('pageerror',lambda e:errors.append(str(e)[:100]))
  page.on('response',lambda r:calls.append([urlsplit(r.url).path,r.status]) if '/api/' in r.url else None)
  page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
  page.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
  expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=20000)
  page.wait_for_timeout(250)
  rec=dict(role=role,width=width,home=page.evaluate(geom),errors=errors,blocked=blocked,calls=calls)
  rec['cards']=page.locator('[id^=card-C]').evaluate_all('a=>a.map(n=>n.id)')
  rec['menu']=page.locator('[data-anchor^=card-C]').evaluate_all('a=>[...new Set(a.map(n=>n.dataset.anchor))]')
  if width in [390,1440]:
   btn=page.locator('#view-home [data-go="push"]:visible').first
   if btn.count():
    btn.click()
    page.wait_for_timeout(300)
    rec['push']=page.locator('#view-push').inner_text()[:720]
    rec['pushGeom']=page.evaluate(geom)
  page.locator('[data-go="opp"]:visible').first.click()
  expect(page.locator('#poolTabs .pool-group')).to_have_count(4)
  rec['opp']=page.evaluate(geom)
  tabs=page.locator('#poolTabs [data-pool-key]').evaluate_all('a=>a.map(n=>n.dataset.poolKey)')
  assert len(set(tabs))==len(tabs)==22,tabs
  rec['tabs']=tabs;rec['read']={}
  if width in [390,1440]:
   for tab in tabs:
    button=pool_tab(page,tab)
    if button.is_disabled():rec['read'][tab]='disabled';continue
    button.click();page.wait_for_timeout(130)
    rec['read'][tab]=[page.locator(q).inner_text()[:110] for q in ['#poolStamp','#poolList','#poolSrc']]
  out.append(rec)
  page.close()
 assert 'push' not in events.read_text()
 return dict(disposable=True,market='empty',events=events.read_text(),views=out)
if __name__=='__main__':main(verify,prepare)

from playwright.sync_api import sync_playwright
from pathlib import Path
import sys,os,secrets,json,time,re,hashlib,subprocess
D=Path(sys.argv[1])
host=Path.home()/'.tian-shu-local'
setup=(host/'run/owner-setup-token').read_text().strip()
pwd=secrets.token_hex(18)
base='http://127.0.0.1:8787'
rows=[]
def observe(r):
 path=r.url.split('?')[0].removeprefix(base)
 if not path.startswith('/api/'):return
 obj={'time':int(time.time()*1000),'path':path,'http':r.status,'method':r.request.method}
 rows.append(obj)
def shot(p,k):
 p.wait_for_timeout(1800)
 t=p.locator('body').inner_text()
 assert pwd not in t and setup not in t
 (D/(k+'.txt')).write_text(t)
 p.screenshot(path=D/(k+'.png'))
 (D/'requests.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
 print(k,p.url.split('?')[0],len(t),p.evaluate('navigator.onLine'),t[:65].replace('\n',' '),flush=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 p=b.new_page(service_workers="block",viewport={'width':1440,'height':920})
 p.set_default_timeout(12000)
 p.on('response',observe)
 p.on('pageerror',lambda e: print('pageerror',e.name))
 held=[]
 def defer(r):
  held.append(r)
 p.route(re.compile('/api/investment-assistant(?:/history)?(?:[?].*)?$'),defer)
 r=p.goto(base+'/')
 print('root',r.status)
 shot(p,'entry')
 p.locator('input[name=password]').fill(pwd)
 p.locator('input[name=setupToken]').fill(setup)
 p.get_by_role('button',name='创建口令并进入绯曜').click()
 t0=time.monotonic()
 try:
  p.wait_for_url('**/nova/tianshu.html**')
 except Exception: pass
 try:
  p.wait_for_url('**/nova/tianshu.html**')
  p.locator('#bootStatus').wait_for(state='detached',timeout=7500)
  ready=True
 except Exception:ready=False
 print('home_ready',ready,round(time.monotonic()-t0,3),[q.request.url.split('?')[0].removeprefix(base) for q in held])

 for h in held:
  try:h.continue_()
  except Exception:pass
 shot(p,'home')
 p.wait_for_timeout(4500)
 shot(p,'later')
 print('probe',p.locator('.side-id .avatar').text_content(),p.locator('#channelCard .stamp').text_content(),[r['path'] for r in rows if r['http']>=400])
 print('probe optional',[r['path'] for r in rows if 'investment-assistant' in r['path'] or 'settings/feishu' in r['path']])
 p.set_viewport_size({'width':390,'height':844})
 shot(p,'mobile')
 print('probe narrow',p.evaluate('document.documentElement.scrollWidth'),p.evaluate('document.documentElement.clientWidth'))
 p.set_viewport_size({'width':1440,'height':920})
 p.unroute_all(behavior='wait')
 print('controls',p.locator('button:visible,a:visible').evaluate_all('els=>els.map(x=>x.innerText).filter(Boolean).slice(0,80)'))
 b.close()

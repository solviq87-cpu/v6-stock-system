from datetime import datetime, timezone
from playwright.sync_api import sync_playwright
import json,sys,shutil
from pathlib import Path
ctx=json.load(sys.stdin)
base=ctx['base']
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=shutil.which("chromium"))
 print('Chromium',browser.version)
 for role,width in [('edit',390),('view',390),('edit',1440),('view',1440)]:
  page=browser.new_page(service_workers='block',viewport={'width':width,'height':910},has_touch=width<500)
  page.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') and r.request.method=='GET' else r.abort())
  page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(ctx[role])+");localStorage.setItem('qd_role','"+role+"');")
  page.clock.set_fixed_time(datetime.fromtimestamp(ctx['now']/1000,tz=timezone.utc))
  errors=[];calls=[]
  page.on('pageerror',lambda e:errors.append(e.name))
  page.on('response',lambda r:calls.append(r.status) if '/api/holdings?' in r.url else None)
  page.goto(base+('/m' if width<500 else '/'),wait_until='domcontentloaded')
  page.locator('#bootStatus').wait_for(state='detached',timeout=35000)
  badge=page.locator('#openingRisk09')
  print("clock", page.evaluate("Date.now()"), ctx["now"],flush=True)
  current=badge.text_content(timeout=10000)
  print(role,width,current,'errors',errors,'holdings',calls,flush=True)
  assert not errors
  if role=='view':
   assert not current and badge.is_hidden() and not calls
  else:
   assert '600000 已低开 -5.00%' in current
   nav=page.locator('[data-go=assets]:visible').first
   if width<500:nav.tap(timeout=6000)
   else:nav.click(timeout=6000)
   badge.wait_for(state='visible',timeout=8000)
   assert badge.evaluate('(el)=>el.scrollWidth<=el.clientWidth+1')
   print('openingRisk09 visible / fits width',flush=True)
   page.clock.set_fixed_time(datetime.fromtimestamp((ctx['now']+13001)/1000,tz=timezone.utc))
   reload=page.locator('#riskReload')
   if width<500:reload.tap(timeout=7000)
   else:reload.click(timeout=7000)
   page.wait_for_function("()=>document.querySelector('#openingRisk09').textContent.includes('已核 0/1')",timeout=12000)
   assert '600000' not in badge.text_content()
   print('older quote rejected on re-read',flush=True)
  page.close()
 browser.close()

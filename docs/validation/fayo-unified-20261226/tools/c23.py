from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
import sys,json,shutil
ctx=json.load(sys.stdin)
base=ctx['base']
with sync_playwright() as py:
 browser=py.chromium.launch(executable_path=shutil.which('chromium'))
 print('Chromium',browser.version)
 page=browser.new_page(service_workers='block',viewport={'width':1440,'height':910})
 page.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') and r.request.method=='GET' else r.abort())
 page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(ctx['edit'])+");localStorage.setItem('qd_role','edit');")
 errors=[];calls=[]
 page.on('pageerror',lambda e:errors.append(e.name))
 page.on('response',lambda r:calls.append([urlsplit(r.url).path,r.status]) if '/api/learn' in r.url else None)
 page.goto(base+'/',wait_until='domcontentloaded')
 page.locator('#bootStatus').wait_for(state='detached',timeout=30000)
 print('visible',page.locator('[data-go]:visible').evaluate_all('(els)=>els.map(x=>[x.dataset.go,x.dataset.anchor]).slice(0,25)'),flush=True)
 print('title',page.title(),flush=True)
 print('errors',errors,flush=True)
 group=page.locator('.dgroup:visible').filter(has_text='研究工具').first
 if group.count() and 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click(timeout=4000)
 page.locator('[data-go=research]:visible').first.click(timeout=4000)
 btn=page.locator('[data-card-load=C23]')
 btn.wait_for(state='visible',timeout=8000)
 if btn.is_enabled():btn.click()
 page.wait_for_function("""()=>!!document.querySelector('#cardData-C23')?.innerText.includes('学习完成时间')""",timeout=18000)
 body=page.locator('#cardData-C23').inner_text()
 print('calls',calls,'errors',errors)
 print([s for s in body.splitlines() if '学习完成时间' in s or '最近一次学习' in s])
 assert '处理失败 · 学习完成时间未判定' in body
 assert ['/api/learn-status',200] in calls and not errors
 page.close()
 browser.close()

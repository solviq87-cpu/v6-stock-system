"""Run from V6_BO with the original, temporary session and all outbound writes blocked."""
from pathlib import Path
import json,sys,subprocess
from urllib.parse import urlsplit
sys.path.insert(0,str(Path.cwd()/'scripts'))
from verify_brief58 import main,local_pair,expect
def verify(browser,base,password,root):
 editor,viewer,key,visitor,origin,headers=local_pair(browser,base,password)
 (root/'wash-events').write_text('')
 report=[]
 for width,tok,role in [(390,key,'edit'),(1440,key,'edit'),(390,visitor,'view')]:
  p=browser.new_page(service_workers='block',viewport={'width':width,'height':900},has_touch=width<500,is_mobile=width<500)
  p.set_default_timeout(8000)
  p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(tok)+");localStorage.setItem('qd_role','"+role+"')")
  writes=[]
  def guard(route):
   r=route.request
   if not r.url.startswith(base+'/'):return route.abort()
   if r.method!='GET':
    writes.append(urlsplit(r.url).path)
    return route.abort()
   return route.fallback()
  p.route('**/*',guard)
  p.goto(base+('/m' if width<500 else '/'),wait_until='domcontentloaded')
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
  side=p.locator('.desk-side')
  if not side.is_visible():
   p.locator('#menuBtn').click()
   side=p.locator('#sideDrawer')
   p.wait_for_timeout(450)
  go=side.locator('[data-go=push]').first
  head=side.locator('.dgroup').filter(has=p.locator('[data-go=push]')).first.locator('.dgroup-head')
  if head.get_attribute('aria-expanded')!='true':head.click()
  p.wait_for_timeout(450)
  go.click()
  p.wait_for_timeout(500)
  notice=p.locator('#view-push > .notice.red').first
  expect(notice).to_be_visible()
  b=p.locator('#testPush')
  row=dict(width=width,role=role,banner=notice.inner_text(),visible=b.is_visible(),enabled=b.is_enabled() if b.count() else False,
           label=b.inner_text() if b.is_visible() else None)
  if role=='edit':
   b.click()
   expect(p.locator('#modalCancel')).to_be_visible()
   row['message']=p.locator('#modalBody').inner_text()
   row['action']=p.locator('#modalOk').inner_text()
   p.locator('#modalCancel').click()
   expect(p.locator('#modalBack')).not_to_be_visible()
  row['writes']=writes
  row['cancelledWithoutWrite']=not writes
  report.append(row)
  p.close()
 print(json.dumps(report,ensure_ascii=False),flush=True)
 assert all(x['cancelledWithoutWrite'] for x in report)
 assert not report[-1]['enabled']
 assert all('不会真的' not in x['banner'] and '模拟链路' not in x['banner'] and '未接真实' not in x['banner'] for x in report)
 assert all('实发' in x['action'] and '私密' in x['message'] and '取消' in x['message'] for x in report[:2])
 return report
orig=subprocess.Popen
def launch(*args,**kw):
 if args and args[0]==['node','server.js']:
  block=kw['cwd']/'no-external.cjs'
  block.write_text("require('node:net').Socket.prototype.connect=function(){throw Error('Isolated cancel test')}")
  kw['env']['NODE_OPTIONS']='--require='+str(block)
 return orig(*args,**kw)
subprocess.Popen=launch
main(verify)

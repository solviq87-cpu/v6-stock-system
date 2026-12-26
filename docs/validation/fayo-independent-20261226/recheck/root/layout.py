from owner import login
from sweep import prepare,local_pair,main,expect
import json,os
def verify(browser,base,password,root):
 t=login(browser,base,password)
 out=[];events=root/'wash-events';events.write_text('')
 for width in [390,320,360,375,414,768,1024,1280,1440]:
  page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900),is_mobile=width<700,has_touch=width<700)
  page.set_default_timeout(5500)
  page.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') and (r.request.method=='GET' or '/api/lock/' in r.request.url) else r.abort())
  page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(t)+");localStorage.setItem('qd_role','edit')")
  page.goto(base+('/m' if width<700 else '/'),wait_until='domcontentloaded')
  expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=20000)
  page.wait_for_timeout(330)
  item=page.evaluate("""()=>({width:innerWidth,mode:document.body.className,
   boxes:[...document.querySelectorAll('.brandrow > *,#refreshCapsule > *')].filter(e=>e.getClientRects().length).map(e=>{const {x,y,width,height}=e.getBoundingClientRect();return [e.id||e.className,[x,y,width,height].map(Math.round),e.scrollWidth,e.innerText.trim().slice(0,35)]})})""")
  print(width,item['mode'],item['boxes'],flush=True)
  page.locator('#refreshCapsule').click()
  expect(page.locator('#refreshCapsule')).to_have_attribute('aria-expanded','true')
  item['section']=[page.locator('#'+i).inner_text()[:230] for i in ('sectorSub','marketSub')]
  page.locator('#drawerClose').click()
  if width in (390,1440):
   mobile=width==390
   if mobile:page.locator('#bottomMore').click()
   btn=page.locator(('#sideDrawer' if mobile else '.desk-groups')+' [data-go="push"]').first
   group=btn.locator('xpath=../..')
   if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
   btn.click()
   expect(page.locator('#pushNotice')).to_be_visible()
   item['notice']=page.locator('#pushNotice').inner_text()
  page.close()
  out.append(item)
 assert not events.read_text()
 return out
if __name__=='__main__':main(verify,prepare)

"""Run inside detached V6_BO. Existing test server and temporary identities only."""
from pathlib import Path
import sys,json,time,hashlib
from urllib.parse import urlsplit
sys.path.insert(0,str(Path.cwd()/'scripts'))
from verify_brief58 import main,local_pair,expect
def run(browser,base,password,root):
 _,_,edit,view,origin,headers=local_pair(browser,base,password)
 (root/'wash-events').write_text('')
 out={'browser':browser.version,'screens':[]}
 for width in (390,1440):
  for role,key in (('edit',edit),('view',view)):
   p=browser.new_page(service_workers='block',viewport={'width':width,'height':910},has_touch=width<500)
   p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') and r.request.method=='GET' else r.abort())
   p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
   raw=[];errors=[]
   p.on('pageerror',lambda e:errors.append(e.name))
   p.goto(base+('/m' if width<500 else '/'),wait_until='domcontentloaded')
   expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
   p.on('response',lambda r:raw.append(r) if urlsplit(r.url).path.startswith('/api/') else None)
   if width<500:
    p.locator('#bottomMore').tap()
    target=p.locator('#sideDrawer [data-anchor=card-C20]').first
    group=target.locator('xpath=../..')
    if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.tap()
    target.tap()
   else:p.locator('#deskDash button[data-anchor=card-C20]').first.click()
   btn=p.locator('[data-card-load=C20]');expect(btn).to_be_visible(timeout=12000)
   if btn.is_enabled():btn.click()
   card=p.locator('#cardData-C20')
   p.wait_for_function("""()=>{const t=document.querySelector('#cardData-C20')?.innerText||'';return t.includes('影子候选权重')||t.includes('策略评价读取失败')}""",timeout=26000)
   rows=card.locator('h3').filter(has_text='策略与因子评价').locator('xpath=following-sibling::*[1]')
   content=rows.inner_text()
   received=[]
   for resp in raw:
    try:
     bi=resp.body();v=json.loads(bi);x=v.get('result') or v
     if not isinstance(x,dict):continue
     g=(x.get('producerStrategyEvaluation') or x.get('strategyEvaluation') or {}).get('groups')
     received.append(dict(path=urlsplit(resp.url).path,http=resp.status,ok=v.get('ok'),sha256=hashlib.sha256(bi).hexdigest(),groups=len(g) if isinstance(g,list) else None))
    except Exception:continue
   passed='影子候选权重' in content and '正式权重' in content and '策略评价读取失败' not in content
   row=dict(width=width,role=role,text=content[:720],api=received,errors=errors,passed=passed)
   out['screens'].append(row);print(width,role,passed,content[:75],flush=True);p.close()
 out['dispatch']=(root/'wash-events').read_text();assert not out['dispatch'];return out
main(run)

import json,shutil,sys
from datetime import datetime,timezone
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlsplit
ctx=json.load(sys.stdin);base=ctx['base'];results=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=shutil.which('chromium'))
 for width in [390,1280]:
  p=b.new_page(viewport={'width':width,'height':890},has_touch=width<500,is_mobile=width<500,timezone_id='Asia/Shanghai',service_workers='block')
  p.set_default_timeout(14000)
  p.clock.set_fixed_time(datetime.fromtimestamp(ctx['now']/1000,timezone.utc))
  p.add_init_script("if(location.pathname==='/'||location.pathname==='/m'){localStorage.setItem('qd_device',"+json.dumps(ctx['edit'])+");localStorage.setItem('qd_role','edit')}")
  errs=[]
  p.on('pageerror',lambda e:errs.append(e.name))
  p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') and r.request.method=='GET' and 'force=1' not in r.request.url else r.abort())
  p.goto(base+('/m' if width<500 else '/'),wait_until='domcontentloaded')
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
  expect(p.locator('#identityName')).to_contain_text('编辑')
  for cid,where in [('C21','research'),('C32','advanced')]:
   # Use the original navigation and the card's own manual read handler.
   side=p.locator('.desk-side')
   if not side.is_visible():
    p.locator('#menuBtn').click()
    side=p.locator('#sideDrawer')
    p.wait_for_timeout(450)
   target='[data-go="'+where+'"][data-anchor="card-'+cid+'"]'
   header=side.locator('.dgroup').filter(has=p.locator(target)).first.locator('.dgroup-head')
   if header.get_attribute('aria-expanded')!='true':header.click()
   p.wait_for_timeout(450)
   side.locator(target).first.click()
   p.wait_for_timeout(600)
   button=p.locator('[data-card-load="'+cid+'"]').first
   with p.expect_response(lambda r:urlsplit(r.url).path=='/api/research/learning-runtime') as resp:
    button.click()
   assert resp.value.status==200
   box=p.locator('#cardData-'+cid)
   expect(box).to_contain_text('逐日归档 4 天，缺 56 天')
   lines=[s for s in box.inner_text().splitlines() if '首批' in s or '真实前向' in s or '五交易日学习' in s]
   assert '可核价格 6 条' in ' '.join(lines) and '禁止自动晋级' in ' '.join(lines) and '五交易日学习' in ' '.join(lines)
   results.append(dict(width=width,card=cid,lines=lines,browser=b.version))
  assert not errs
  p.close()
 b.close()
print(json.dumps(results,ensure_ascii=False))

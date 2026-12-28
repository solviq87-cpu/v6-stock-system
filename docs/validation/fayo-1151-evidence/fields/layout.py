"""Original refresh status control, navigation and folding memory. Offline, two owner devices."""
from pair import *
out={'id':'UI03','sha':sha,'source':instrument(['public/nova/tianshu.html']),'scope':'Private isolated owner store. Real browser gesture, viewport and safe-inset CSS checks only. No claim of physical devices or external services.','devices':[]}
with pair() as (pc,phone,w,restart,retired):
 for p,widths in [(phone,[390,375,402,430]),(pc,[1440,1024,1280])]:
  p.emulate_media(reduced_motion='reduce')
  visit(p)
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=24000)
  checks=[];device={'entry':'/m' if p is phone else '/','viewports':checks}
  out['devices'].append(device)
  for width in widths:
   p.set_viewport_size(dict(width=width,height=840))
   p.wait_for_timeout(365)
   item=p.evaluate("""()=>{
   const cap=document.querySelector('#refreshCapsule'),r=cap.getBoundingClientRect(),state=document.querySelector('#capMarketState');
   const nav=document.querySelector('.bottomnav'),nr=nav.getBoundingClientRect();
   const statuses=[...cap.children].flatMap(e=>{let a=e.getBoundingClientRect();if(!a.width||!e.innerText.trim())return [];
    const range=new Range();range.selectNodeContents(e);const q=range.getBoundingClientRect();
    return [{id:e.id||e.className,text:e.innerText,rect:[q.left,q.right,q.top,q.bottom],inside:q.left>=r.left-1&&q.right<=r.right+1&&q.top>=r.top-1&&q.bottom<=r.bottom+1,clip:!!e.clientWidth&&e.scrollWidth>e.clientWidth+1}];});
   return {width:innerWidth,height:innerHeight,mode:document.body.classList.contains('mobi')?'mobile':'desktop',
   rootOverflow:document.documentElement.scrollWidth-innerWidth,cap:[r.left,r.right,r.top,r.bottom],statuses,
   bottomGap:nr.height?innerHeight-nr.bottom:null,bottomHeight:nr.height,shellBottom:parseFloat(getComputedStyle(document.querySelector('.shell')).paddingBottom),
   bottomActions:[...nav.querySelectorAll('button')].filter(e=>e.getClientRects().length).map(b=>({name:b.dataset.go||b.id,height:b.getBoundingClientRect().height,reachable:b.getBoundingClientRect().right<=innerWidth+1}))}
   }""")
   checks.append(item)
   print(width,item['mode'],item['rootOverflow'],item['cap'],item['bottomGap'],item['bottomHeight'],item['shellBottom'],[(x['id'],x['text'],x['inside'],x['clip']) for x in item['statuses']],flush=True)
   activate=lambda loc:loc.tap() if p is phone else loc.click()
   activate(p.locator('#refreshCapsule'))
   expect(p.locator('#refreshDrawer')).to_be_visible()
   expect(p.locator('#refreshCapsule')).to_have_attribute('aria-expanded','true')
   activate(p.locator('#drawerClose'))
   expect(p.locator('#refreshCapsule')).to_have_attribute('aria-expanded','false')
   item['drawerStateRestored']=True
   if p is phone:
    p.evaluate("document.documentElement.style.setProperty('--bottom-padding','34px')")
    p.wait_for_timeout(90)
    item['inset34']=p.evaluate("()=>({gap:innerHeight-document.querySelector('.bottomnav').getBoundingClientRect().bottom,padding:parseFloat(getComputedStyle(document.querySelector('.shell')).paddingBottom)})")
    p.evaluate("document.documentElement.style.removeProperty('--bottom-padding')")
   record('ui03-layout.json',out)
  p.set_viewport_size(dict(width=widths[0],height=840))
  p.wait_for_timeout(300)
  button=p.locator('#view-home article.card[id] .fold-toggle[aria-expanded=true]:visible').first
  card=button.evaluate('e=>e.closest("article").id')
  button=p.locator('#'+card+' .fold-toggle').first
  click(p,button);expect(button).to_have_attribute('aria-expanded','false')
  p.reload(wait_until='domcontentloaded')
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=24000)
  expect(button).to_have_attribute('aria-expanded','false')
  click(p,button);expect(button).to_have_attribute('aria-expanded','true')
  device['fold']={'id':card,'persistedAcrossReload':True,'restored':True}
  record('ui03-layout.json',out)

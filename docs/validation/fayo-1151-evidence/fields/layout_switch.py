"""UI03 transition recheck. Existing owner fixture, no pushes or external network."""
from pair import *

def state(p):
 return p.evaluate("""()=>{
 const g=s=>document.querySelector(s), rect=e=>{let r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round)};
 const visible=e=>e&&!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
 const switches=[...document.querySelectorAll('[data-mode="mobile"],[data-mode="desktop"],[data-mode="auto"]')];
 const cap=g('#refreshCapsule'),r=cap.getBoundingClientRect();
 const clips=[...cap.children].filter(el=>{
    if(!visible(el)||!el.innerText.trim())return false;
    const range=new Range();range.selectNodeContents(el);const q=range.getBoundingClientRect();
    return q.left<r.left-1||q.right>r.right+1||q.top<r.top-1||q.bottom>r.bottom+1;
 }).map(el=>el.id||el.className);
 const view=g('.view.active'), bottom=g('.bottomnav');
 const cuts=[...view.querySelectorAll('button,input,select')].filter(e=>visible(e)&&
  !e.closest('[hidden],[inert]')&&(e.getBoundingClientRect().left<0||e.getBoundingClientRect().right>innerWidth+1)).map(e=>e.id||e.className);
 return {width:innerWidth,client:document.documentElement.clientWidth,
    visual:visualViewport?.width,screen:screen.width,scale:visualViewport?.scale,
    mediaDesk:matchMedia('(min-width:1024px)').matches,mode:document.body.classList.contains('mobi')?'mobile':'desktop',
    live:document.body.dataset.mode,view:view.id,viewRect:rect(view),clipped:clips,overflow:document.documentElement.scrollWidth-innerWidth,
    cap:rect(cap),bottom:rect(bottom),nav:[...bottom.querySelectorAll('button')].filter(visible).length,
    topControlCount:switches.length,switches:switches.filter(visible).map(e=>e.dataset.mode),offScreen:cuts.slice(0,6)};
 }""")

out=dict(sha=sha,source=instrument(['public/nova/tianshu.html']),scope='UI03 supplement, desktop and touch contexts in isolated Chromium. No production or physical-device claim.',views=[])
with pair() as (pc,phone,w,restart,retired):
 for p in [pc,phone]:
  touch=p is phone
  p.emulate_media(reduced_motion='reduce')
  visit(p)
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=30000)
  view=dict(entry='/m' if touch else '/',actual=[])
  out['views'].append(view)
  def inspect(label):
   p.wait_for_timeout(450)
   details=state(p)
   view['actual'].append(dict(step=label,requested=p.viewport_size['width'],**details))
   print(view['entry'],label,details,flush=True)
   record('layout-switch.json',out)
  inspect('initial')
  for width in [1440,390,1440]:
   p.set_viewport_size({'width':width,'height':900})
   inspect('resize')
   if width==390 and touch:
    p.wait_for_timeout(2600)
    inspect('narrow-after-3s')
  button=p.locator('.mode-switch button[data-mode=mobile]')
  if touch:button.tap()
  else:button.click()
  inspect('force-phone')
  p.set_viewport_size({'width':390,'height':844})
  inspect('phone-narrow')
  p.set_viewport_size({'width':1440,'height':900})
  inspect('phone-return-wide')
  auto=p.locator('.mode-switch button[data-mode=auto]:visible').first
  if auto.is_visible():
   auto.click()
   inspect('back-to-auto')
  else:
   p.reload(wait_until='domcontentloaded')
   expect(p.locator('#bootStatus')).to_have_count(0,timeout=30000)
   inspect('reload-required')

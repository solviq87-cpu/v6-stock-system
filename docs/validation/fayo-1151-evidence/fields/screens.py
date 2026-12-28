"""Two authorized original Phoenix paths, all visible workspaces and catalog. No mutation controls clicked."""
from pair import *
from verify_phoenix_catalog import audit
from phoenix_pool_dom import pool_tab
import re
bad=re.compile(r'演示(股份 A|科技 B|能源 C|医药 D|制造 E|消费 F)|上证指数（演示）|3412\.58|10984\.21|2241\.73|986\.40|18\.4%|12-14 收盘|不会真的发到你的飞书|未接真实飞书通道|完整模拟链路|自动发送链路（实时演示）|演示快照|ready · 演示|演示判断|演示价|演示 · 放量|演示 · 净申购|实际回报|封板前哨触发|近20日1\.184|\b(?:null|undefined|NaN)\b')
def flags(text):
 return sorted(set(tok.group() for tok in bad.finditer(text)))
def state(p):
 return p.evaluate("""()=>{
 let rect=document.querySelector('.view.active').getBoundingClientRect();
 let title=document.querySelector('.view.active h2,.view.active h1');
 return {id:document.querySelector('.view.active').id,title:title?.textContent,mode:document.body.dataset.mode,rootOverflow:document.documentElement.scrollWidth-innerWidth,viewLeft:Math.round(rect.x),viewRight:Math.round(rect.right),
 hiddenFocusable:[...document.querySelectorAll('.dgroup:not(.open) .dgroup-body button')].filter(e=>e.tabIndex>=0&&!e.closest('[inert]')&&e.getClientRects().length).length,
 modeAria:document.getElementById('modePill').getAttribute('aria-label')};
}""")
def examine(cid,box,text,row):
 row['flags']=flags(text)
 row['stateExamples']=[v[:80] for v in text.splitlines() if re.search('未接通|未提供|暂无|无数据|缺失|未配置|未判定|未核|读取失败|不可用|不适用',v)][:2]
out={'sha':sha,'source':instrument(['public/nova/tianshu.html']),'scope':'isolated fresh owner. Authenticated reads only. Real browser widths, no physical phone, no live upstream','views':[]}
with pair() as (pc,phone,w,restart,retired):
 for p in [pc,phone]:
  width=p.viewport_size['width']
  post=[];blocked=[]
  def guard(route):
   req=route.request;path=urlsplit(req.url).path
   if not req.url.startswith(base+'/'):blocked.append('nonlocal');route.abort();return
   if req.method=='GET' or req.method=='POST' and path=='/api/lock/pending-list':route.continue_();return
   if req.method=='POST' and path=='/api/research/order-account' and req.post_data_json.get('action')=='risk-evidence-status':post.append(['read',path]);route.continue_();return
   blocked.append(path);route.abort()
  p.route('**/*',guard)
  p.emulate_media(reduced_motion='reduce')
  visit(p)
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=30000)
  v={'width':width,'apiReadPosts':post,'blocked':blocked,'pages':{},'pools':[]}
  out['views'].append(v)
  pages=p.locator('section.view').evaluate_all("els=>els.map(e=>e.id.replace('view-',''))")
  print(width,pages,flush=True)
  for page in pages:
   if page in ['home','opp','review','stock','assets']:
    sel=p.locator(('.desk-nav' if width==1440 else '.bottomnav')+' [data-go='+page+']').first
    if not sel.is_visible():sel=p.locator('[data-go='+page+']:visible').first
    click(p,sel)
   elif page=='api':
    sel=p.locator('#modePill')
    if not sel.is_visible():
     v['pages'][page]={'visible':False}
     print(width,'api not visible')
     continue
    click(p,sel)
   else:menu(p,'[data-go='+page+']')
   view=p.locator('#view-'+page)
   expect(view).to_be_visible()
   p.wait_for_timeout(390)
   info=state(p);t=view.inner_text()
   info.update(flags=flags(t),visible=True,textDigest=hashlib.sha256(t.encode()).hexdigest(),length=len(t),
      status=[v[:85] for v in t.splitlines() if re.search('未接通|未提供|暂无|无数据|缺失|未配置|未判定|未核|读取失败|不可用|不适用|未取得|正式通知|请先',v)][:5])
   assert info['mode']=='live'
   if page in ['push','detect','account','research','advanced','more','api'] and p.locator('#backBtn').is_visible():
    click(p,p.locator('#backBtn'))
    expect(p.locator('#view-home')).to_be_visible()
    info['returnHome']=True
   v['pages'][page]=info
   print(width,page,info['flags'],info['rootOverflow'],info['hiddenFocusable'],info['modeAria'],flush=True)
   if info['flags']:
    print([x[:150] for x in t.splitlines() if flags(x)][:8])
   record('screens.json',out)
  click(p,p.locator('[data-go="opp"]:visible').first)
  keys=p.locator('#poolTabs [data-pool-key]').evaluate_all('els=>els.map(e=>e.dataset.poolKey)')
  assert len(set(keys))==len(keys)==22,keys
  for key in keys:
   tab=pool_tab(p,key);click(p,tab)
   expect(p.locator('#poolStamp')).not_to_have_text('读取中',timeout=26000)
   p.wait_for_timeout(100)
   x=state(p);body=p.locator('#poolList').inner_text()
   pool={'key':key,'stamp':p.locator('#poolStamp').inner_text(),'flags':flags(body),'overflow':x['rootOverflow'],'source':p.locator('#poolSrc').inner_text()[:150]}
   v['pools'].append(pool)
   print('pool',width,key,pool['stamp'],pool['flags'])
  record('screens.json',out)
  v['cards']=audit(p,base,lambda el:click(p,el),'edit',extra_reads=[f'C{i:02d}' for i in range(1,41)],inspect=examine)
  assert len(v['cards'])==40
  record('screens.json',out)

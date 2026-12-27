"""Follow the four error states in the empty-installation audit directly. No account reads outside a temporary login."""
import json,os,socket,subprocess,sys
from pathlib import Path
from urllib.parse import urlsplit
import verify_brief58
from verify_phoenix_catalog import audit
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from owner import login
from sweep import prepare,main,expect
assert __debug__ and socket.if_nameindex()==[(1,'lo')]
ids=['C17','C24','C28','C40']
os.environ['FAYO_PHOENIX_ONLY']=','.join(ids)
def verify(browser,base,password,root):
 key=login(browser,base,password)
 events=root/'wash-events';events.write_text('')
 tree=Path(verify_brief58.__file__).resolve().parents[1]
 report={'head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=tree,text=True).strip(),'chromium':browser.version,'mode':'Disposable editor with empty working records. Real local server. GET plus login heartbeat only.','runs':[]}
 for w in [390,1440]:
  p=browser.new_page(service_workers='block',viewport={'width':w,'height':920},is_mobile=w<500,has_touch=w<500)
  blocked=[];errors=[]
  def guard(route):
   req=route.request;path=urlsplit(req.url).path
   if req.url.startswith(base+'/') and (req.method=='GET' or path=='/api/lock/pending-list'):return route.fallback()
   blocked.append([req.method,path]);return route.abort()
  p.route('**/*',guard);p.on('pageerror',lambda e:errors.append(e.name))
  p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
  p.goto(base+('/m' if w==390 else '/'),wait_until='domcontentloaded')
  expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=30000)
  def inspect(cid,box,text,item):
   assert len(text)<260 and not any(k in text for k in ['http','SECRET','token','session','cookie'])
   item['reason']=text
   item['selected']=bool(p.locator('[data-research-target]:visible').count() and '当前个股' in p.locator('[data-research-target]:visible').first.inner_text())
  cards=audit(p,base,lambda b:b.click(timeout=10000),'edit',extra_reads=ids,inspect=inspect)
  assert sorted(cards)==ids and not errors and not blocked
  report['runs'].append(dict(width=w,cards=cards,prevented=blocked,errors=errors))
  p.close()
 assert 'push' not in events.read_text()
 return report
main(verify,prepare)

from pathlib import Path
import json,sys,subprocess,time,hashlib,datetime
from urllib.parse import urlsplit
D=Path(__file__).resolve().parent
sys.path.insert(0,str(Path.cwd()/'scripts'))
from verify_brief58 import main,local_pair,expect
from phoenix_pool_dom import pool_tab
phase=sys.argv[2]
outfile=Path(sys.argv[1])
meta=dict(sha=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),ui=hashlib.sha256(Path('public/nova/tianshu.html').read_bytes()).hexdigest(),utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),phase=phase)
def prepare(launch):
 def init(root,*args,**kwargs):
  if phase=='restore':subprocess.run(['node',str(D/'make.cjs'),str(root)],check=True)
  if phase=='corrupt':
   (root/'data').mkdir(exist_ok=True)
   (root/'data/v6-matches-display-snapshot.json').write_text('{')
  return launch(root,*args,**kwargs)
 return init
def verify(browser,base,password,root):
 editor,viewer,key,visitor,*_=local_pair(browser,base,password)
 out=dict(meta=meta,roles={})
 for page,role,tok in [(editor,'edit',key),(viewer,'view',visitor)]:
  intercepted=[];errors=[]
  def guard(route):
   r=route.request;u=urlsplit(r.url)
   if r.method!='GET' or not r.url.startswith(base+'/'):return route.abort()
   if phase=='restore' and u.path=='/api/v6/matches' and 'cursor=' in u.query:
    # Only for the interrupted second page. Replay the same role's unmodified GET from the failed store.
    target='corrupt' if role=='view' else 'clean'
    receipt=json.loads((D/(sys.argv[3]+'-'+target+'.json')).read_text())['roles'][role]['body']
    intercepted.append(target)
    return route.fulfill(status=200,json=receipt)
   route.fallback()
  page.route('**/*',guard)
  page.on('pageerror',lambda e:errors.append(e.name))
  page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(tok)+");localStorage.setItem('qd_role','"+role+"')")
  page.goto(base+('/m' if role=='view' else '/'),wait_until='domcontentloaded')
  expect(page.locator('#bootStatus')).to_have_count(0,timeout=35000)
  page.locator('[data-go=opp]:visible').first.click()
  with page.expect_response(lambda r:urlsplit(r.url).path=='/api/v6/matches' and 'cursor=' not in r.url,timeout=25000)as resp:
   tab=pool_tab(page,'matches')
   tab.tap() if role=='view' else tab.click()
  assert resp.value.status==200
  data=resp.value.json()
  expect(page.locator('#poolSrc')).to_contain_text("opportunities('matches')",timeout=23000)
  stamp=page.locator('#poolStamp');lst=page.locator('#poolList')
  expect(stamp).not_to_have_text('读取中',timeout=23000)
  observation=dict(status=resp.value.status,body=data if phase!='restore' else {k:data.get(k) for k in ['snapshotId','totalStocks','nextCursor','offset','archiveStatus']},stamp=stamp.inner_text(),hint=lst.inner_text()[:126],errors=errors)
  print(phase,role,observation['stamp'],observation['hint'][:44],flush=True)
  if phase=='restore':
   more=lst.get_by_role('button',name='继续加载 50 / 51')
   expect(more).to_have_count(1)
   with page.expect_response(lambda r:'cursor=' in r.url and '/api/v6/matches' in r.url):
    more.click()
   expect(stamp).to_have_text(__import__('re').compile('读取失败|未发布|原档异常'),timeout=5500)
   assert len(intercepted)==1
   observation['pageTwo']=dict(injected=intercepted[0],stamp=stamp.inner_text(),content=lst.inner_text()[:156],nextButton=more.count(),stockRemains='600001' in lst.inner_text() or '隔离标的' in lst.inner_text())
   print(role,observation['pageTwo']['stamp'],observation['pageTwo']['nextButton'],observation['pageTwo']['stockRemains'],flush=True)
  out['roles'][role]=observation;page.close()
 return out
main(verify,prepare)

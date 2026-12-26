"""Reproduce using the candidate's own synthetic positive fixture. No model or market request."""
from sweep import prepare as offline,main,expect
from owner import login
from pathlib import Path
import json,subprocess,sys,time,hashlib
from unittest.mock import patch
import verify_brief58
src=Path(verify_brief58.__file__).resolve().parents[1]
def prepare(launch):
 def setup(root,*a,**kw):
  old=subprocess.Popen
  script=(src/'tests/learning-runtime-preflight.test.js').read_text()
  js="""const fs=require('node:fs'),os=require('node:os'),path=require('node:path');"""+script[script.index('const now='):script.index("test('unconfigured")]+script[script.index('function readyFixture'):script.index("test('ready preview")]+"""console.log(readyFixture({after(){}}).file)"""
  file=subprocess.check_output(['node','-e',js],env={'PATH':__import__('os').environ['PATH'],'TMPDIR':str(root)},text=True).strip()
  def patch_env(cmd,*args,**kwargs):
   if cmd==['node','server.js']:
    pre=root/'c32.cjs'
    pre.write_text("""const t=require('worker_threads'),fs=require('fs');
if(t.workerData?.kind==='learning-runtime')Date.now=()=>Date.parse('2026-09-21T08:04:00Z');
if(t.isMainThread)setInterval(()=>{const f='./pause';if(fs.existsSync(f)){const v=fs.readFileSync(f,'utf8');
 require('./src/server/worker-admission-budget').setOptionalPausedKinds(v==='1'?['learning-runtime']:[]);fs.renameSync(f,'./ack')}},40);""")
    e=kwargs['env'];e['NODE_OPTIONS']+=' --require='+str(pre);e['V6_FACTOR_AGENT_CONFIG_FILE']=file
   return old(cmd,*args,**kwargs)
  with patch.object(subprocess,'Popen',patch_env):return offline(launch)(root,*a,**kw)
 return setup
def verify(browser,base,password,root):
 token=login(browser,base,password)
 events=root/'wash-events';events.write_text('')
 url=base+'/api/research/learning-runtime'
 out=[]
 for width in [390,1440]:
  page=browser.new_page(viewport=dict(width=width,height=960),service_workers='block')
  page.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') and (r.request.method=='GET' or '/api/lock/' in r.request.url) else r.abort())
  page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
  page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
  if width==390:page.locator('#bottomMore').click()
  target=page.locator(('#sideDrawer' if width==390 else '.desk-groups')+' [data-anchor=card-C32]').first
  group=target.locator('xpath=../..')
  if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
  target.click()
  expect(page.get_by_role('link',name='预检与本地模型摘要')).to_be_visible()
  for pause in [0,1,0]:
   (root/'pause').write_text(str(pause))
   for _ in range(100):
    if not (root/'pause').exists():break
    time.sleep(.04)
   assert not (root/'pause').exists()
   with page.expect_response(url,timeout=15000) as response:page.locator('[data-card-load=C32]').click()
   r=response.value;data=r.json();s=data if pause else data['result']
   print(width,pause,r.status,s.get('overall'),s.get('reason'),s.get('lastSuccessfulCheck'),flush=True)
   assert r.status==(503 if pause else 200)
   if pause:assert s['reason']=='paused' and s['lastSuccessfulCheck']==last
   else:
    assert s['overall']=='ready-for-research' and s['productionReady']==None
    last=s['lastSuccessfulCheck'];assert last['kind']=='research-preflight'
   card=page.locator('#cardData-C32')
   if pause:
    expect(card).to_contain_text(__import__('re').compile('已暂停|服务暂不可用'),timeout=6500)
   else:expect(card).to_contain_text("当前具备研究预检条件",timeout=6500)
   facts=card.inner_text()
   retained="上次通过预检" in facts and "2026/9/21 16:04:00" in facts
   guarded="生产就绪 · 未验证" in facts and "推理验证 · 未验证" in facts
   shown=retained and guarded and ("已暂停" in facts if pause else "当前具备研究预检条件" in facts)
   out.append(dict(width=width,shown=shown,retained=retained,guarded=guarded,status=r.status,overall=s.get('overall'),reason=s.get('reason'),capacity=s['capacity'],last=s['lastSuccessfulCheck'],display=facts[:425]))
  page.close()
 assert not events.read_text()
 return dict(html=hashlib.sha256((src/'public/nova/tianshu.html').read_bytes()).hexdigest(),fixture='synthetic controlled worker clock only 2026-09-21T08:04Z',observations=out)
if __name__=='__main__':main(verify,prepare)

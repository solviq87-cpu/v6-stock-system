"""Controlled refusal branches. No model, remote provider or real session."""
from owner import login
from sweep import prepare,main,expect
from urllib.parse import urlsplit
import json,time,hashlib
from pathlib import Path
import verify_brief58
def verify(browser,base,password,root):
 key=login(browser,base,password)
 sentinel='CONTROL_NOT_FOR_DISPLAY'
 src=Path(verify_brief58.__file__).resolve().parents[1]
 sheet={'html':hashlib.sha256((src/'public/nova/tianshu.html').read_bytes()).hexdigest(),'fixture':True,'checks':[]}
 for width in (390,1440):
  p=browser.new_page(viewport={'width':width,'height':900},service_workers='block',has_touch=width==390,is_mobile=width==390)
  p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
  route='/api/research/learning-runtime'
  p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') and r.request.method=='GET' else r.abort())
  p.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
  expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=15000)
  now=int(time.time()*1000)
  for http,reason,when,tag in [(503,'busy',now-5000,'已有预检'),(503,'paused',now-5000,'已暂停'),(503,'capacity-unavailable',now-5000,'容量暂不可用'),(503,'timeout',now-5000,'超过时限'),(422,'invalid-evidence',now-5000,'无法核对'),(503,'paused',now+86400000,'无记录'),(503,'unknown',now-5000,None),(403,'paused',now-5000,None),(429,'busy',now-5000,None),(500,'paused',now-5000,None)]:
   payload={'ok':False,'httpStatus':http,'error':sentinel,'reason':reason,'lastSuccessfulCheck':{'checkedAt':when,'kind':'model-digest','extra':sentinel},
            'capacity':{'scope':'declared-worker-v8-old-generation-only','active':0,'maxWorkers':2,'declaredOldGenerationSizeMb':192,'paused':reason=='paused','hostCapacityCertified':False,'extra':sentinel}}
   def mock(r):r.fulfill(status=http,json=payload)
   p.route(base+route,mock)
   for card in ('C21','C32'):
    result=p.evaluate("""async id=>{const v=await TianShuAPI.card(id);return {s:v.status,c:v.error?.code,raw:JSON.stringify(v)}}""",card)
    raw=result.pop('raw')
    assert sentinel not in raw
    present=tag in raw if tag else not any(s in raw for s in ('研究运行检查已暂停','已有预检在运行','上次通过预检'))
    sheet['checks'].append(dict(width=width,card=card,http=http,reason=reason,future=when>now,expected=tag,ok=present,**result))
   p.unroute(base+route,mock)
  p.close()
 return sheet
if __name__=='__main__':main(verify,prepare)

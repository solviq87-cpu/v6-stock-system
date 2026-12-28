from pathlib import Path
from playwright.sync_api import sync_playwright
import secrets,sys,json,time,datetime,hashlib
D=Path(sys.argv[1])
host=Path.home()/'.tian-shu-local'
setup=(host/'run/owner-setup-token').read_text().strip()
pwd=secrets.token_hex(18)
base='http://127.0.0.1:8787'
log=[]
def capture(r):
 url=r.url.split('?')[0].removeprefix(base)
 if url not in ['/api/state','/api/quant-picks','/api/v6/matches','/api/risk-workbench','/api/system/readiness','/api/diag']:return
 t=int(time.time()*1000)
 row=dict(path=url,method=r.request.method,time=t,http=r.status)
 try:
  raw=r.body()
  row['digest']=hashlib.sha256(raw).hexdigest()
  d=json.loads(raw)
  for k in ['authenticated','sessionRole','snapshotDay','stocksAt','sectorsAt','stockSnapshotAt','stockSnapshotVersion','marketFrozen','snapshotRetained','count','totalScanned','asOf','ok','code','status','marketClock','tradeDate','localMarket']:
   if k in d:row[k]=d[k]
  if isinstance(d.get('items'),list):row['itemRows']=len(d['items'])
  if 'hithinkCandidate' in d:row['hasCandidate']=True
 except Exception:row['noBody']=True
 log.append(row)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium')
 p=b.new_page(viewport={'width':1440,'height':920})
 p.on('response',capture)
 p.goto(base+'/')
 p.locator('input[name=password]').fill(pwd)
 p.locator('input[name=setupToken]').fill(setup)
 p.get_by_role('button',name='创建口令并进入绯曜').click()
 p.wait_for_url('**/nova/tianshu.html**')
 p.locator('#refreshCapsule').wait_for(state='visible')
 for width,height in [(1440,920),(390,844)]:
  p.set_viewport_size({'width':width,'height':height})
  p.wait_for_timeout(900)
  text=p.locator('body').inner_text()
  assert pwd not in text and setup not in text
  print('probe',width,[s[:126] for s in text.splitlines() if '暂无行情快照' in s],flush=True)
  (D/f'workbench-{width}.txt').write_text(text)
  p.screenshot(path=D/f'workbench-{width}.png')
  assert '所有者' in p.locator('#identityName').inner_text()
 (D/'api.json').write_text(json.dumps({'scope':'original host bundle, temporary local owner, no outbound route; not market data or physical devices','reads':log},ensure_ascii=False,indent=2))
 assert any(x['path']=='/api/state' and x.get('authenticated') and x['sessionRole']=='edit' for x in log)
 assert any(x['path']=='/api/quant-picks' for x in log)
 b.close()

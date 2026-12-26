"""Non-market control. Stock server and browser at a declared historical clock, NO synthetic stock or intercepted responses. Check the actual recompute clicks, roles and business rejection."""
from pathlib import Path
import sys
from common import *
from verify_momentum200 import replay_at
clock=int(datetime.datetime.fromisoformat('2026-12-25T10:06:03+08:00').timestamp()*1000)
origin=int(time.time()*1000)
paths=dict(quant='/api/quant-picks',intraday='/api/intraday-strong',auction='/api/auction-resonance',wash='/api/wash-trend')
o=dict(sha=SHA,at=now(),controlClock=clock,source='V6_BO/scripts/verify_momentum200.py::replay_at',fixtureSHA256=sha((BO/'scripts/verify_momentum200.py').read_bytes()),observations=0,marketData=False,deploy=False,externalSend=False,live=False,physical=False,views=[],before=[],after=[],roleChecks=[],fail=[],archive=[])
def window(name,w):
 r=dict(at=now(),width=w,pool=name,posts=[],blocked=[],errors=[]);o['views'].append(r)
 p=b.new_page(viewport=dict(width=w,height=915),is_mobile=w==390,has_touch=w==390,service_workers='block',timezone_id='Asia/Shanghai')
 p.set_default_timeout(12000)
 p.clock.set_fixed_time((clock+int(time.time()*1000)-origin)/1000)
 p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(edit)+");localStorage.setItem('qd_role','edit')")
 p.on('pageerror',lambda e:r['errors'].append(clean(str(e))[:139]))
 def guard(route):
  q=route.request;u=urlsplit(q.url)
  if q.url.startswith(base+'/'):
   if q.method=='GET' or q.method=='POST'and u.path=='/api/lock/pending-list':return route.continue_()
   if q.method=='POST' and u.path==paths[name]and parse_qs(u.query).get('board')==['main']and q.post_data_json=={}:
    r['posts'].append(dict(at=now(),path=u.path,board='main',max=parse_qs(u.query).get('max')))
    return route.continue_()
  r['blocked'].append([q.method,u.path]);route.abort()
 p.route('**/*',guard)
 try:
  p.goto(base+'/nova/index.html#/opportunities/'+name,wait_until='domcontentloaded')
  btn=p.get_by_role('button',name='盘中重算本池',exact=True)
  expect(btn).to_be_visible(timeout=22000)
  expect(btn).to_be_enabled()
  sel=p.get_by_label('市场范围',exact=True).first
  if sel.input_value()!='main':
   with p.expect_response(lambda q:urlsplit(q.url).path==paths[name]and q.request.method=='GET'and 'board=main'in q.url,timeout=23000)as wait:
    sel.select_option('main')
   r['read']=wait.value.status
  with p.expect_response(lambda q:urlsplit(q.url).path==paths[name]and q.request.method=='POST',timeout=61000)as wait:btn.dblclick()
  q=wait.value;d=q.json();r['response']=brief(q,d)
  expect(btn).to_be_enabled(timeout=14500)
  r['status']=p.locator('.fy-opportunity-toolbar').locator('xpath=..').locator('p.fy-note').all_inner_texts()[-3:]
  r['messages']=[x[:144]for x in p.locator('body').inner_text().splitlines() if any(k in x for k in ['未完成','无符合','无匹配','不可用','未判定','缺少','没有','未取得','尚无','不完整','核验','正常'])][-8:]
  print(name,w,len(r['posts']),r['response'],r['status'][-1:] )
 except Exception as e:
  o['fail'].append([w,name,clean(err(e))]);print(o['fail'][-1])
 finally:p.close();save('empty.json',o)
def brief(q,d):
 return dict(http=q.status,keys=sorted(d),bytes=len(q.body()),sha256=sha(q.body()),rows=len(d['items']) if type(d.get('items'))==list else None,
  fields={k:d[k]for k in ['ok','status','count','note','error','canTrade','canNotify','completeForScope','board','marketFrozen','freezeUnavailable','snapshotRetained','snapshotDay','boardFallback']if k in d and type(d[k])not in [list,dict]})
def wait_ready():
 for i in range(200):
  assert proc.poll()is None
  try:
   with urlopen(base+'/api/lock/status',timeout=1):return
  except OSError:time.sleep(.05)
 raise RuntimeError()
def stop():
 proc.terminate()
 try:proc.wait(timeout=6)
 except subprocess.TimeoutExpired:proc.kill();proc.wait()
def verify_state(stage):
 d,h=request(ep.request,base,edit,'/api/state');o[stage].append(h|dict(trading=d.get('trading'),day=(d.get('marketClock')or{}).get('day'),count=d.get('stockCount')))
 assert d['trading'] and not d.get('stockCount')
 for k,url in paths.items():
  u=url+'?board=main&max='+('30'if k=='wash'else'50')
  d,r=request(ep.request,base,edit,u)
  o[stage].append(r|dict(name=k,length=len(d['items'])if 'items'in d else None,semantics={a:d.get(a)for a in ['status','count','note','error','completeForScope','canTrade','canNotify']}))
  d,r=request(ep.request,base,dev['view'],u,'POST',{})
  o['roleChecks'].append(r|dict(stage=stage,locked=d.get('locked'),role='view',ok=d.get('ok')))
  assert not d.get('ok') and 'items'not in d
 o['archive'].append(dict(stage=stage,files={f.name:sha(f.read_bytes())for f in (root/'data').rglob('*.json') if re.search('snapshot|quant|auction|intraday|wash[-_]?trend',f.name)}))
with tempfile.TemporaryDirectory(dir=TMP)as f,sync_playwright()as pw:
 root=Path(f)
 with socket.socket()as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
 base=f'http://127.0.0.1:{port}'
 proc,password=replay_at(launch,clock,lambda start:start,origin_ms=origin)(root,None,None,None,port)
 b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--disable-background-networking'])
 try:
  wait_ready();dev={};ep,vp,*_=local_pair(b,base,password,devices=dev);edit=dev['edit']
  verify_state('before')
  for w in [1440,390]:
   for k in paths:window(k,w)
  stop()
  env=dict(PATH=os.environ['PATH'],HOME=str(root),HOST='127.0.0.1',PORT=str(port),QD_CLOUD='1',TZ='Asia/Shanghai',V6_ISOLATED_BOOT_SMOKE='1',V6_STOCK_OBSERVATIONS_DIR=str(root/'observations'),V6_ORDER_ACCOUNTS_DIR=str(root/'accounts'))
  proc=subprocess.Popen(['node','--require',str(root/'replay.cjs'),'server.js'],cwd=root,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  wait_ready();verify_state('after');o['finished']=True
 finally:stop();b.close();o['end']=now();save('empty.json',o)

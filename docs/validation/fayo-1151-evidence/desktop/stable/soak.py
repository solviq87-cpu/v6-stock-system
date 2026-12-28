"""Real clock, normal host package, two independent owner contexts, no external route."""
from auth import ui,loaded,fill_reset,issue,host,pwd,setup,D,base,lock_value,events
from playwright.sync_api import sync_playwright
import json,subprocess,time,psutil,hashlib,os,traceback
from pathlib import Path
assert not subprocess.check_output(['ip','route','show','default']).strip()
def proc():
 return psutil.Process(json.loads((host/'run/process.json').read_text())['pid'])
def metrics(s):
 cpu=s.cpu_times()
 disk=s.io_counters()
 return dict(rss=s.memory_info().rss,fd=s.num_fds(),threads=s.num_threads(),cpu=round(cpu.user+cpu.system,3),
    readBytes=disk.read_bytes,writeBytes=disk.write_bytes,diskBytes=int(subprocess.check_output(['du','-sb',host],text=True).split()[0]))
def sample(p):
 return p.evaluate("""async () => {
 const token=localStorage.getItem('qd_device');
 const paths=['/api/state','/api/risk-workbench','/api/quant-picks?board=all&max=50','/api/paper/ledger','/api/system/readiness'];
 const out={online:navigator.onLine,width:innerWidth,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth,owner:document.getElementById('identityName')?.textContent.includes('所有者')||false,reads:[]};
 for(const path of paths){
   const t=performance.now(), line={path};out.reads.push(line);
   try{
    const response=await fetch(path,{headers:{Authorization:'Bearer '+token,'X-QD-Token':token},cache:'no-store',signal:AbortSignal.timeout(12000)});
    line.http=response.status;
    const bytes=await response.arrayBuffer();line.bytes=bytes.byteLength;
    const d=JSON.parse(new TextDecoder().decode(bytes));
    if(path==='/api/state')Object.assign(line,{session:d.sessionRole,authenticated:d.authenticated,day:d.marketClock?.day,trading:d.marketClock?.trading,snapshotDay:d.snapshotDay,stocksAt:d.stocksAt});
    if(path.includes('quant-picks'))Object.assign(line,{count:d.count,items:d.items?.length,complete:d.completeForScope});
    if(path.includes('paper/ledger'))line.digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
   }catch(e){line.failure=e.name;}
   line.ms=+(performance.now()-t).toFixed(2);
 }
 return out;
 }""")
def run():
 s=proc()
 bundle=hashlib.sha256(Path(os.environ['ARTIFACT']).read_bytes()).hexdigest()
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
  p=ui(b,1440)
  p.locator('input[name=password]').fill(pwd)
  p.locator('input[name=setupToken]').fill(setup)
  p.locator('input[name=device-name]').fill('验证端甲')
  p.get_by_role('button',name='创建口令并进入绯曜').click()
  loaded(p)
  q=ui(b,390)
  assert fill_reset(q,issue())['ok']
  loaded(q)
  p.reload();loaded(p)
  assert lock_value(p) and lock_value(q)
  start=time.monotonic()
  print('probe soak-start',bundle,flush=True)
  with (D/'reads.jsonl').open('x',buffering=1) as log:
   for i in range(241):
    a=(p,q)[i%2]
    a.wait_for_timeout(max(0,(start+i*30-time.monotonic())*1000))
    r=dict(i=i,at=int(time.time()*1000),elapsed=round(time.monotonic()-start,3))
    try:
     if i>0 and i%20 in (0,1):a.reload();loaded(a)
     r.update(sample(a))
     if i in [0,1,216,217,239,240]:a.screenshot(path=D/f'view-{i}.png')
    except Exception as e:r['exception']=type(e).__name__
    r['sameServer']=s.is_running() and proc().pid==s.pid
    r['service']=metrics(s);r['events']=len(events)
    log.write(json.dumps(r,ensure_ascii=False)+'\n')
    if i%10==0:print('probe soak',i,r.get('exception'),[x.get('http') for x in r.get('reads',[])],flush=True)
  b.close()
  out=dict(bundle=bundle,status='completed',events=events,elapsed=time.monotonic()-start,final=metrics(s),digest=hashlib.sha256((D/'reads.jsonl').read_bytes()).hexdigest())
  (D/'end.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
try:run()
except Exception as e:
 print('probe exception',type(e).__name__,[f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename.endswith(('/soak.py','/auth.py'))],flush=True)
 raise SystemExit(1)

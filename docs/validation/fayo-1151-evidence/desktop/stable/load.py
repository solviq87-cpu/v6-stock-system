"""SYS31 / REPORT10. Unmodified Git bundle, real clock, two local clients.
Run only in a disposable isolated namespace with no routes but local loopback.
Research preset revisions exercise the original private event store, no trade,
push or market fixture. An external observer reads two exported counters.
"""
import argparse, hashlib, json, os, secrets, socket, subprocess, sys, tempfile, time, traceback, urllib.request, zipfile
from pathlib import Path
import psutil
from playwright.sync_api import sync_playwright, expect

HERE = Path(__file__).resolve().parent
ROOT = next(p for p in HERE.parents if (p/'V6_BO/scripts/verify_wash55.py').is_file())
sys.path.insert(0, str(ROOT/'V6_BO/scripts'))
from verify_wash55 import seed_owner, local_pair

BASE='http://127.0.0.1:4005'
def sha(data):
    return hashlib.sha256(data).hexdigest()

def canonical(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()

def inspect_store(w, revision):
    tab = w/'data/research-workspace'
    paths = sorted(tab.glob('*.json'))
    tip = None
    total = 0
    preset = 0
    for seq, file in enumerate(paths,1):
        assert file.name == '%06d.json'%seq and file.stat().st_mode & 0o077 == 0
        raw = file.read_bytes()
        entry = json.loads(raw)
        total += len(raw)
        digest = entry.pop('hash')
        assert entry['sequence']==seq and entry['previousHash']==tip and digest == sha(canonical(entry))
        assert entry['inputHash'] == sha(canonical({k:entry[k] for k in ['data','kind']}))
        assert entry['researchOnly'] and not entry['canTrade'] and not entry['canNotify'] and not entry['productionWeightsChanged']
        if entry['kind']=='preset':
            preset += 1
            assert entry['revision']==preset and entry['data']['name']=='local-load'
            assert entry['data']['minScore']==preset%101
        tip=digest
    assert revision == preset
    return dict(files=len(paths), bytes=total, revision=preset, tip=tip)

def proc_metrics(proc, root):
    p=psutil.Process(proc.pid)
    assert p.is_running() and proc.poll() is None
    cpu=p.cpu_times()
    io=p.io_counters()
    lo=psutil.net_io_counters(pernic=True)['lo']
    return dict(cpu=round(cpu.user+cpu.system,3), rss=p.memory_info().rss, threads=p.num_threads(),
                handles=p.num_fds(), rx=lo.bytes_recv, tx=lo.bytes_sent, diskWrites=io.write_bytes,
                diskBytes=int(subprocess.check_output(['du','-sb',str(root)],text=True).split()[0]))

def req(page, path, data=None):
    return page.evaluate("""async ([url,data])=>{
      const token=localStorage.getItem('qd_device'),start=performance.now();
      try{
        const reply=await fetch(url,{cache:'no-store',method:data?'POST':'GET',
          headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
          body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(18000)});
        const bytes=await reply.arrayBuffer();
        const d=JSON.parse(new TextDecoder().decode(bytes));
        const r={url,http:reply.status,bytes:bytes.byteLength,ms:+(performance.now()-start).toFixed(2)};
        if (url==='/api/state')Object.assign(r,{auth:d.authenticated,role:d.sessionRole,day:d.marketClock?.day,
          trading:d.marketClock?.trading,snapshotDay:d.snapshotDay,stocksAt:d.stocksAt});
        if(url.startsWith('/api/research/workspace')){
          const v=d.result?.presets?.find(v=>v.name==='local-load');
          Object.assign(r,{ok:d.ok,code:d.code,revision:data?d.revision:v?.revision??0,
             history:v?.history?.length,reused:d.reused,record:d.recordId,researchOnly:d.researchOnly});
        }
        if(url==='/api/research/capabilities')Object.assign(r,{memory:d.memoryKlineCount,disk:d.diskKlineCountAtMost100});
        if(url==='/api/system/readiness')Object.assign(r,{role:d.result?.instanceRole??d.instanceRole});
        if(url==='/api/paper/ledger')Object.assign(r,{ok:d.ok});
        if(d.offline)r.offline=true;
        return r;
      }catch(e){return {url,failure:e.name,ms:+(performance.now()-start).toFixed(2)};}
    }""",[path,data])

def sample_client(p):
    return p.evaluate("""async () => {
       const keys=await caches.keys();let n=0, privateCount=0,bytes=0;
       for(const name of keys){
         const cache=await caches.open(name);
         const requests=await cache.keys();
         for(const r of requests){
           n++;
           if(new URL(r.url).pathname.startsWith('/api/'))privateCount++;
           const reply=await cache.match(r);
           if(reply)bytes+=(await reply.arrayBuffer()).byteLength;
         }
       }
       return {width:innerWidth, online:navigator.onLine,
         owner:document.getElementById('identityName')?.textContent.includes('所有者')||false,
         overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
         cache:{generations:keys.length,items:n,privateCount,bytes},
         sw:!!navigator.serviceWorker?.controller};
    }""")

def burst(p):
    # Concurrent independent GETs. The service itself decides queuing/refusal.
    return p.evaluate("""async () => {
      const token=localStorage.getItem('qd_device');
      return Promise.all([1,2,3,4,5,6].map(async n=>{
        const start=performance.now();
        try{
          const resp=await fetch('/api/research/workspace?limit='+n,{cache:'no-store',
             headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(20000)});
          const d=await resp.json();
          const v=d.result?.presets?.find(p=>p.name==='local-load');
          return {n,http:resp.status,code:d.code,ok:d.ok,revision:v?.revision??0,ms:+(performance.now()-start).toFixed(2)};
        } catch(e){return {n,error:e.name};}
      }));
    }""")

def visit(p):
    p.goto(BASE+('/m' if p.viewport_size['width']==390 else '/'),wait_until='domcontentloaded')
    expect(p.locator('#identityName')).to_contain_text('所有者',timeout=30000)
    assert p.locator('body').get_attribute('data-mode')=='live'

def provision(b, owner, events):
    devices={}
    a,beta,*_=local_pair(b,BASE,owner,devices=devices)
    a.close(); beta.close()
    clients=[]
    for width,token in [(1440,devices['edit']),(390,devices['mobile'])]:
        context=b.new_context(viewport={'width':width,'height':900},has_touch=width==390,is_mobile=width==390)
        p=context.new_page()
        p.on('pageerror',lambda e:events.append([int(time.time()*1000),e.name]))
        p.goto(BASE+'/manifest.json')
        p.evaluate("""v=>{localStorage.setItem('qd_device',v);localStorage.setItem('qd_role','edit')}""",token)
        visit(p)
        clients.append(p)
    return clients

def soak(proc,w,owner,d,cycles,interval,freq,drop,close_at,reopen_at):
    with sync_playwright() as pw,(d/'reads.jsonl').open('x',buffering=1) as log:
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
        events=[]
        pages=provision(browser,owner,events)
        contexts=[p.context for p in pages]
        revision=0
        start=time.monotonic()
        for i in range(cycles+1):
            delay=max(0,start+i*interval-time.monotonic())
            if pages:
                pages[0].wait_for_timeout(delay*1000)
            elif delay:
                time.sleep(delay)
            r=dict(i=i,at=int(time.time()*1000),elapsed=round(time.monotonic()-start,3))
            if i==close_at:
                for p in pages:p.close()
                pages=[]
            if i==reopen_at:
                pages=[context.new_page() for context in contexts]
                for p in pages:
                    p.on('pageerror',lambda e:events.append([int(time.time()*1000),e.name]))
                    visit(p)
                r['reopen']=[req(p,'/api/research/workspace?limit=10') for p in pages]
            if not pages:
                assert not any(context.pages for context in contexts)
                r.update(pages=0,metrics=proc_metrics(proc,w),events=len(events),db=inspect_store(w,revision))
                log.write(json.dumps(r,ensure_ascii=False)+'\n')
                if i%20==0:print('cycle',i,'both pages closed',flush=True)
                continue
            p,peer=pages[i%2],pages[(i+1)%2]
            try:
                if i>0 and i%60 in [0,1]:
                    visit(p)
                r['client']=sample_client(p)
                r['reads']=[req(p,path) for path in ['/api/state','/api/research/capabilities','/api/risk-workbench','/api/quant-picks?board=all&max=50','/api/paper/ledger','/api/system/readiness']]
                if i%freq==0:
                    r['burst']=burst(p)
                    after = req(peer,'/api/research/workspace?limit=10')
                    r['drain']=after
                    assert after.get('ok') and after.get('revision')==revision
                    edit=dict(action='preset',value=dict(name='local-load',minScore=(revision+1)%101),requestId=f'local-load-{revision+1:06d}',expectedRevision=revision)
                    r['write']=req(p,'/api/research/workspace',edit)
                    assert r['write'].get('ok') and r['write'].get('researchOnly') and r['write'].get('revision')==revision+1
                    revision+=1
                    r['peer']=req(peer,'/api/research/workspace?limit=10')
                    assert r['peer'].get('revision')==revision and r['peer'].get('history')==revision
                    r['db']=inspect_store(w,revision)
                    assert r['db']['tip']==r['write']['record']
                if i%drop==1:
                    try:
                        p.context.set_offline(True)
                        p.wait_for_timeout(900)
                        r['disconnected']=req(p,'/api/state')
                        r['other']=req(peer,'/api/state')
                    finally:
                        p.context.set_offline(False)
                    p.wait_for_timeout(1000)
                    r['reconnected']=req(p,'/api/state')
                    r['recovered']=req(p,'/api/research/workspace?limit=10')
                    assert r['disconnected'].get('http')!=200 and r['other'].get('auth') and r['reconnected'].get('auth')
                    assert r['recovered'].get('revision')==revision
            except Exception as e:
                r['exception']=type(e).__name__
                r['trace']=[f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename==__file__]
            r.update(metrics=proc_metrics(proc,w),events=len(events))
            log.write(json.dumps(r,ensure_ascii=False)+'\n')
            if i%10==0 or 'exception' in r:
                print('cycle',i,'revision',revision,'errors',r.get('exception'),r.get('trace'),flush=True)
        browser.close()
        end=dict(elapsed=round(time.monotonic()-start,3),events=events,revision=revision,
                 digest=sha((d/'reads.jsonl').read_bytes()),db=inspect_store(w,revision))
        (d/'end.json').write_text(json.dumps(end,indent=2)+'\n')
        print('done',round(time.monotonic()-start,2),revision,events,flush=True)

def main(args):
    assert __debug__ and set(n for _,n in socket.if_nameindex())=={'lo','test0','test1'} and not subprocess.check_output(['ip','route','show','default']).strip()
    d=args.output.resolve()
    d.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as td,tempfile.TemporaryFile() as log:
        with zipfile.ZipFile(args.input) as bundle:
            bundle.extractall(td)
        w=Path(td)/'tian-shu-windows-host/payload'
        manifest=json.loads((w.parent/'manifest.json').read_text())
        for f in manifest['files']:
            assert sha((w/f['path']).read_bytes())==f['sha256']
        assert not any((w/f).exists() for f in ['access.json','config.json','data','durable','paper.json','holdings.json'])
        owner=seed_owner(w)
        meta={'base':manifest['sourceSha'],'payloadFiles':len(manifest['files']),'bundle':sha(args.input.read_bytes()),
              'observer':sha((HERE/'queue-observer.cjs').read_bytes()),'script':sha(Path(__file__).read_bytes()),
              'scope':'original backend from Git payload, isolated loopback, no external supplier, temporary owner devices, no market samples or host launcher',
              'node':subprocess.check_output(['node','-v'],text=True).strip(),'interval':args.interval,'cycles':args.cycles,'frequency':args.freq,'disconnect':args.drop,'closeAt':args.close_at,'reopenAt':args.reopen_at}
        (d/'meta.json').write_text(json.dumps(meta,indent=2)+'\n')
        env=dict(HOME=td,PATH=os.environ['PATH'],LANG='C.UTF-8',TZ='Asia/Shanghai',HOST='127.0.0.1',PORT='4005',QD_CLOUD='1',
                 QD_PUBLIC_URL=BASE,QD_PUSH_FORCE='0',V6_ENABLE_OFFLINE_ORDER_API='0',V6_AUTO_STOCK_OBSERVATIONS='0',
                 LOCAL_QUEUE_LOG=str(d/'queue.jsonl'))
        proc=subprocess.Popen(['node','--require',str(HERE/'queue-observer.cjs'),'server.js'],cwd=w,env=env,stdout=log,stderr=subprocess.STDOUT)
        try:
            for _ in range(200):
                if proc.poll()!=None:raise RuntimeError('backend exited')
                try:
                    with urllib.request.urlopen(BASE+'/api/lock/status',timeout=1) as res:
                        if json.load(res)['hasPassword']:break
                except OSError:time.sleep(.1)
            else:raise RuntimeError('timeout')
            soak(proc,w,owner,d,args.cycles,args.interval,args.freq,args.drop,args.close_at,args.reopen_at)
        finally:
            proc.terminate()
            proc.wait(timeout=20)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('input',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--cycles',type=int,default=240)
    parser.add_argument('--interval',type=int,default=30)
    parser.add_argument('--freq',type=int,default=10)
    parser.add_argument('--drop',type=int,default=30)
    parser.add_argument('--close-at',type=int,default=60)
    parser.add_argument('--reopen-at',type=int,default=190)
    try:main(parser.parse_args())
    except Exception as e:
        print('stopped',type(e).__name__,[f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename==__file__])
        sys.exit(1)

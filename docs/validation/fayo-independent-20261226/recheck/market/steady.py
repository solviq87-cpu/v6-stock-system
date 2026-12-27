"""SYS11/SYS31 • isolated runtime, no external network or private account. Pass candidate path and output path."""
import sys,os,subprocess,tempfile,time,hashlib,json,socket,shutil,secrets
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from playwright.sync_api import sync_playwright
source=Path(sys.argv[1]).resolve()/'V6_BO'
sys.path.insert(0,str(source/'scripts'))
from verify_wash55 import local_pair
out=Path(sys.argv[2]).resolve()
rounds=int(sys.argv[3]) if len(sys.argv)>3 else 130
assert {p[1] for p in socket.if_nameindex()}=={'lo'},'run in unshare -Urn with loopback only'
def stamp():return time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())
def sha(b):return hashlib.sha256(b).hexdigest()
def log(**row):
    with out.open('a') as f:f.write(json.dumps(dict(utc=stamp(),**row),ensure_ascii=False,separators=(',',':'))+'\n')
def startbrowser(pw,base):
    return pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--disable-background-networking','--disable-sync'])
def pages(b,creds):
    result=[]
    for role,width,path in [('edit',1440,'/'),('view',390,'/m')]:
        p=b.new_page(service_workers='block',viewport={'width':width,'height':915},has_touch=width==390,is_mobile=width==390)
        p.add_init_script("localStorage.qd_device="+json.dumps(creds[role])+";localStorage.qd_role="+json.dumps(role))
        p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') and r.request.method=='GET' else r.abort())
        try:
            with p.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state',timeout=25000) as response:
                p.goto(base+path,wait_until='domcontentloaded')
            raw=response.value.body()
            value=json.loads(raw)
            capsule=p.locator('#refreshCapsule')
            if value.get('sessionRole')==role:capsule.wait_for(timeout=18000)
            result.append(dict(role=role,width=width,route=path,readRole=value.get('sessionRole'),status=response.value.status,locked=value.get('locked'),sha256=sha(raw),capsule=capsule.is_visible()))
        except Exception as e:result.append(dict(role=role,width=width,route=path,error=type(e).__name__))
        finally:p.close()
    return result
def get(path,key):
    req=Request(base+path,headers={'Origin':base,'Authorization':'Bearer '+key})
    start=time.monotonic()
    try:r=urlopen(req,timeout=15)
    except HTTPError as e:r=e
    raw=r.read()
    v=json.loads(raw)
    meta=dict(status=r.status,locked=v.get('locked'),size=len(raw),sha256=sha(raw),ms=round(1000*(time.monotonic()-start)))
    return meta,v
def probe(i,creds,token):
    meta,v=get('/api/system/readiness',creds['edit'])
    x=v.get('result',{})
    t=x.get('scheduleTrace',{})
    meta.update(trace=t.get('status'),total=len(t.get('tasks',[])),jobs=[d for d in t.get('tasks',[]) if d['id'] in ['allstocks','holdings','daily-pick-review','market-tick']],faults=[d['id'] for d in t.get('tasks',[]) if d.get('dropped') or d.get('status')=='callback-rejected'])
    md,diag=get('/api/diag',creds['edit'])
    md.update(clock=diag.get('at'),configured=diag.get('focusRuntime',{}).get('isolated'),archive=diag.get('notificationArchive',{}).get('receiverDeliveryCertified'),closeCoverage=diag.get('closeCoverage',{}).get('observed'))
    short,st=get('/api/system/readiness',token)
    short['readable']=bool(st.get('result',{}))
    return dict(readiness=meta,diag=md,short=short)
def resource(pid,root):
    status=dict(line.split(':',1) for line in Path(f'/proc/{pid}/status').read_text().splitlines() if ':' in line)
    dirs={'public','src','strategies','config','scripts','server'}
    data=[f for f in root.rglob('*') if f.is_file() and f.relative_to(root).parts[0] not in dirs and f.suffix not in ['.js','.mjs','.cjs']]
    return dict(rssKiB=int(status['VmRSS'].split()[0]),fd=len(list(Path(f'/proc/{pid}/fd').iterdir())),dataCount=len(data),dataBytes=sum(f.stat().st_size for f in data if f.exists()))
assert not out.exists()
with tempfile.TemporaryDirectory() as d:
    root=Path(d)/'V6_BO';root.mkdir(mode=0o700)
    for item in ['public','src','config','scripts','strategies','server']:
        shutil.copytree(source/item,root/item)
    for f in [*source.glob('*.js'),source/'package.json',source/'package-lock.json']:
        shutil.copyfile(f,root/f.name)
    shutil.copytree(source.parent/'docs/validation',root.parent/'docs/validation')
    pwd=secrets.token_hex(24);salt=secrets.token_hex(16)
    h=hashlib.scrypt(pwd.encode(),salt=salt.encode(),n=16384,r=8,p=1,dklen=32)
    (root/'access.json').write_text(json.dumps(dict(salt=salt,hash=h.hex(),devices={})))
    with socket.socket() as s:
        s.bind(('127.0.0.1',0));port=s.getsockname()[1]
    base=f'http://127.0.0.1:{port}'
    env=dict(PATH=os.environ['PATH'],HOME=str(root),HOST='127.0.0.1',PORT=str(port),QD_CLOUD='1',TZ='Asia/Shanghai',V6_ORDER_ACCOUNTS_DIR=str(root/'accounts'),TMPDIR=d)
    log(phase='start',minutes=rounds,sha256=sha((root/'server.js').read_bytes()),commit=subprocess.check_output(['git','rev-parse','HEAD'],cwd=source,text=True).strip(),node=subprocess.check_output(['node','-v'],text=True).strip(),network=socket.if_nameindex(),credentials='temporary-local-only',smoke=False)
    child=subprocess.Popen(['node','server.js'],cwd=root,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            assert child.poll() is None
            try:
                with urlopen(base+'/api/lock/status',timeout=1):break
            except OSError:time.sleep(.2)
        creds={}
        with sync_playwright() as pw:
            b=startbrowser(pw,base)
            editor,viewer,token,*_=local_pair(b,base,pwd,devices=creds)
            editor.close();viewer.close()
            initial=pages(b,creds)
            b.close()
        log(phase='before',pages=initial)
        assert all(x.get('readRole')==x['role'] for x in initial)
        first=time.monotonic()
        for i in range(rounds+1):
            time.sleep(max(0,first+i*60-time.monotonic()))
            assert child.poll() is None
            row=dict(minute=i,elapsed=round(time.monotonic()-first,3))
            try:
                row.update(resource(child.pid,root))
                if i%10==0 or i in (1,59,61,65,rounds):row.update(probe(i,creds,token))
            except Exception as e:row['error']=type(e).__name__
            log(phase='closed',**row)
        with sync_playwright() as pw:
            b=startbrowser(pw,base)
            reopened=pages(b,creds)
            b.close()
        log(phase='reopen',pages=reopened)
    finally:
        child.terminate()
        try:child.wait(timeout=10)
        except subprocess.TimeoutExpired:child.kill();child.wait()
        log(phase='end',exit=child.returncode)

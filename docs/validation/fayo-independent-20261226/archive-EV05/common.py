from pathlib import Path
import runpy, os,sys, json, tempfile,time, socket,datetime,hashlib,subprocess,shutil,traceback,contextlib,collections,re
from urllib.parse import urlsplit,parse_qs
from urllib.request import urlopen
from playwright.sync_api import sync_playwright,expect,TimeoutError as PWTimeout
REPO=Path.cwd();BO=REPO/'V6_BO';OUT=Path(__file__).resolve().parent.parent
OUT=Path(os.environ.get('ACCEPT_OUT',OUT))
OUT.mkdir(parents=True,exist_ok=True)
TMP=Path(os.environ.get('TMPDIR',REPO.parent/'tmp'));TMP.mkdir(exist_ok=True,parents=True)
ASSETS=Path(os.environ.get('AUDIT_DATA',REPO.parent/'evidence'));SHA=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
assert SHA=='82203c67b4e1b54c928e968d3b60ff10d089a8cb'
assert set(os.listdir('/sys/class/net'))=={'lo'} or (subprocess.check_output(['ip','-o','link'],text=True).count('\n')==1 and 'lo' in subprocess.check_output(['ip','-o','link'],text=True))
sys.path.insert(0,str(BO/'scripts'))
from verify_wash55 import local_pair
launch=runpy.run_path(str(BO/'scripts'/'check-close-workbench.py'))['launch']
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds')
def sha(data):return hashlib.sha256(data if isinstance(data,bytes) else data.encode()).hexdigest()
def obj(f):return json.loads(Path(f).read_bytes())
def save(name,obj):
    (OUT/name).parent.mkdir(parents=True,exist_ok=True)
    (OUT/name).write_text(json.dumps(obj,ensure_ascii=False,indent=1))
def err(e):return str(e).split('Call log:')[0][:190]
def clean(s):
    s=re.sub(r'(?:Bearer |\b(?:token|key|password|secret|deviceToken)[ =:]+)\S+','[redacted]',s,flags=re.I)
    s=re.sub(r'127\.0\.0\.1:\d+','127.0.0.1',s)
    return s
def report(s):print(s,flush=True)
def metas():
    return dict(sha=SHA,at=now(),platform='Linux isolated network namespace, lo only',entry=['/','/m'],browser='Chromium, Playwright CSS viewports',deployed=False,physicalDevice=False,liveMarket=False,marketSample=None,marketTradeDay='2026-12-25',actualNotifications=False,accounts='temporary local identities only')
@contextlib.contextmanager
def start(mode='retained'):
    with tempfile.TemporaryDirectory(dir=TMP) as name:
        root=Path(name)
        assert mode=='cold'
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
        proc,password=launch(root,None,None,None,port)
        base=f'http://127.0.0.1:{port}'
        try:
            for i in range(80):
                assert proc.poll() is None
                try:
                    with urlopen(base+'/api/lock/status',timeout=1) as r:break
                except OSError:time.sleep(.08)
            else:raise RuntimeError('server failed to start')
            for filename in ['server.js','public/nova/tianshu.html','public/nova/app.js']:
                assert sha((root/filename).read_bytes())==sha((BO/filename).read_bytes())
            with sync_playwright() as pw:
                b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--disable-background-networking'])
                ed,vi,tok,guest,*_=local_pair(b,base,password);ed.close();vi.close()
                try:yield b,base,dict(edit=tok,view=guest),root
                finally:b.close()
        finally:
            proc.terminate()
            try:proc.wait(timeout=5)
            except subprocess.TimeoutExpired:proc.kill();proc.wait()
def request(ctx,base,key,path,method='GET',data=None,timeout=20000):
    h={'Origin':base,**({'Authorization':'Bearer '+key} if key else {})}
    r=ctx.fetch(base+path,method=method,headers=h,data=data,timeout=timeout)
    body=r.body()
    try:d=r.json()
    except Exception:d={}
    desc=dict(at=now(),path=path,status=r.status,method=method,bytes=len(body),digest=sha(body),cache=r.headers.get('cache-control'),fields=list(d) if isinstance(d,dict) else None)
    r.dispose()
    return d,desc
def page_make(b,base,key,width,role,out,entry=None,height=None):
    mobile=width<768
    p=b.new_page(service_workers='block',is_mobile=mobile,has_touch=mobile,viewport={'width':width,'height':height or (844 if mobile else 920)},timezone_id='Asia/Shanghai',locale='zh-CN')
    p.set_default_timeout(7500)
    p.emulate_media(reduced_motion='reduce')
    p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
    out.update(role=role,width=width,entry=entry or ('/m' if mobile else '/'),read=[],blocked=[],errors=[])
    def guard(route):
        req=route.request;u=urlsplit(req.url)
        if req.url.startswith(base+'/') and (req.method=='GET' or (req.method=='POST' and u.path=='/api/lock/pending-list')):
            route.continue_()
        else:
            out['blocked'].append((req.method,u.path));route.abort()
    def response(r):
        u=urlsplit(r.url)
        if u.path.startswith('/api/'):
            out['read'].append({'at':now(),'method':r.request.method,'path':u.path,'status':r.status,'query':{k:v[0] for k,v in parse_qs(u.query).items() if k in {'symbol','code','max','offset','page','period','date','day','snapshot','limit','provider','scope','q','query','klt','focus'}}})
    p.route('**/*',guard);p.on('response',response)
    p.on('pageerror',lambda e:out['errors'].append(clean(str(e))[:260]))
    r=p.goto(base+out['entry'],wait_until='domcontentloaded')
    out['http']=r.status;out['entryDigest']=sha(r.body())
    if out['entry'] in ['/m','/']:
        expect(p.locator('body:not(.booting)')).to_be_visible(timeout=36000)
        expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=15000)
        expect(p.locator('body')).to_have_attribute('data-mode','live')
        assert 'muse-' not in p.url
        out['identity']=p.locator('#identityName').text_content()
    return p
def screenshot(p,name):
    op=OUT/'screens';op.mkdir(exist_ok=True)
    p.screenshot(path=op/(name+'.jpg'),type='jpeg',quality=83,animations='disabled',timeout=15000)

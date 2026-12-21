"""SITE05. Run only on a trusted, locally built candidate ZIP. No production sessions."""
import hashlib,json,os,secrets,shutil,socket,subprocess,sys,tempfile,time,zipfile
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright,expect

def boot(root,port,settings):
    env={k:os.environ[k] for k in ('PATH','QD_PUBLIC_URL','V6_CLOSE_HISTORY_DIR','V6_LOCAL_BREADTH_DIR')}
    env.update(TZ='Asia/Shanghai',HOST='127.0.0.1',PORT=str(port),HOME=str(root),
               QD_CLOUD='1',V6_USER_SETTINGS_DIR=str(settings),V6_ISOLATED_BOOT_SMOKE='1')
    proc=subprocess.Popen(['node','server.js'],cwd=root,env=env,stdout=subprocess.DEVNULL)
    try:
        for _ in range(100):
            assert proc.poll() is None
            try:
                with urlopen(f'http://127.0.0.1:{port}/api/lock/status',timeout=1) as r:
                    status=json.load(r)
                assert not status['local'] and not status['role']
                return proc,status
            except OSError:time.sleep(.15)
        raise TimeoutError('candidate did not start')
    except BaseException:
        proc.terminate();proc.wait(timeout=6)
        raise

def exercise(browser,base,route,width,secret,first):
    p=browser.new_page(service_workers='block',viewport=dict(width=width,height=930),has_touch=width==390)
    p.set_default_timeout(16000)
    p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
    bad=[]
    p.on('pageerror',lambda e:bad.append(str(e)))
    p.goto(base+route,wait_until='domcontentloaded')
    button=p.get_by_role('button',name='创建口令并进入绯曜' if first else '进入绯曜',exact=True)
    expect(button).to_be_visible(timeout=16000)
    p.locator('input[name=password]').fill(secret)
    button.click()
    expect(p.locator('#identityName')).to_contain_text('当前会话 · 编辑身份',timeout=20000)
    print(width,'signed in')
    p.locator('[data-go=opp]:visible').first.click()
    with p.expect_response(lambda r:'/api/v6/matches?' in r.url and 'scope=close' in r.url) as response:
        p.locator('#poolTabs [data-pool="10"]').click()
    data=response.value.json()
    assert data['historicalOnly'] and not data['canTrade'] and not data['canNotify']
    code='600797'
    item=next(r for r in data['items'] if r['code']==code)
    row=p.locator('#poolClose [data-close-code="600797"]')
    row.locator('summary').click()
    text=row.inner_text()
    proof=item['ruleEvidence']
    assert len(proof['reasons'])==6 and all(r['reason'] in text for r in proof['reasons'])
    assert proof['snapshotId']==data['snapshotId'] and item['hit'] and proof['risk'] in text
    assert item['quoteRecordId'] in text
    with p.expect_response(lambda r:'/api/kline?' in r.url and code in r.url) as reply:
        row.get_by_role('button',name='查看个股').click()
    chart=reply.value.json()
    last=chart['rows'][-1]
    assert chart['code']==code and chart['closeSnapshotId']==data['snapshotId']
    assert last['date']==data['snapshotDay'] and last['close']==item['price']
    expect(p.locator('#stockMeta')).to_contain_text(data['snapshotId'])
    expect(p.locator('#chartReadout')).to_contain_text('收 %.2f'%last['close'])
    p.locator('#stockBack').click()
    expect(row).to_be_visible()
    assert not bad,bad
    p.close()
    return dict(entry=route,width=width,firstRun=first,code=code,day=last['date'],price=last['close'],
                snapshot=data['snapshotId'],receipt=item['quoteRecordId'],reasons=proof['reasons'],
                risk=proof['risk'],hits=item['hit'],returned=True)

def check(bundle,tmp,browser):
    settings=tmp/'settings'
    settings.mkdir(mode=0o700)
    secret=secrets.token_hex(20)
    views=[]
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        port=s.getsockname()[1]
    for i,(route,width) in enumerate([('/',1440),('/m',390)]):
        target=tmp/str(i)
        with zipfile.ZipFile(bundle) as z:z.extractall(target)
        app=target/'tian-shu-windows-host'
        subprocess.run(['sha256sum','-c','--quiet','SHA256SUMS.txt'],cwd=app,check=True)
        revision=json.loads((app/'manifest.json').read_text())['sourceSha']
        proc,status=boot(app/'payload',port,settings)
        try:
            assert status['hasPassword']==bool(i)
            time.sleep(2)
            views.append(exercise(browser,f'http://127.0.0.1:{port}',route,width,secret,not i))
            assert (settings/'access.json').is_file() and not (app/'payload/access.json').exists()
        finally:
            proc.terminate();proc.wait(timeout=8)
    return dict(revision=revision,packageHash=hashlib.sha256(bundle.read_bytes()).hexdigest(),views=views,
                scope='isolated package copies, fresh browser per entry, external settings retained',productionTouched=False)

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as temp,sync_playwright() as api:
        browser=api.chromium.launch(executable_path=shutil.which('chromium'))
        result=check(Path(sys.argv[1]),Path(temp),browser)
        browser.close()
    with open(sys.argv[2],'x') as f:json.dump(result,f,indent=2,ensure_ascii=False)

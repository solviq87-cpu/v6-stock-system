"""Private network namespace. Real local owner session, DOM and client; replace only market fields with recorded, explicitly synthetic test frames."""
from datetime import datetime, timezone
import hashlib,sys,socket,pathlib,time,subprocess,tempfile,os,secrets,shutil,json,contextlib,re
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
P=pathlib.Path(os.environ['P']).resolve()
assert {x[1] for x in socket.if_nameindex()}=={'lo'}
day='2026-11-05';label=sys.argv[1]
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def out(event,**kwargs):
    print(json.dumps(dict(event=event,**kwargs),ensure_ascii=False),flush=True)
with tempfile.TemporaryDirectory(dir=P/'tmp') as tmp,contextlib.ExitStack() as stack:
    tmp=pathlib.Path(tmp);app=tmp/'app';orders=tmp/'orders';orders.mkdir()
    shutil.copytree(P/'tree/V6_BO',app,copy_function=os.link)  # same disposable payload, never the source repo
    frames=json.loads((P/'frames.json').read_text())
    if label=='before':
        for f in ('public/nova/market.js','public/nova/tianshu.html','public/sw.js'):
            data=(P/'original/V6_BO'/f).read_bytes()
            (app/f).unlink()
            (app/f).write_bytes(data)
    out('init',source=(P/'baseline.txt').read_text().strip(),scenario=label,
       app={f:digest(app/f) for f in ('server.js','public/nova/tianshu.html','public/nova/market.js','public/sw.js')},
       environment='Offline UI diagnostic with original test quote fixtures. No live source, no natural evidence. Disposable local owner.')
    with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
    origin='http://127.0.0.1:'+str(port)
    password=secrets.token_urlsafe(30);setup=secrets.token_hex(32)
    env=dict(os.environ,HOST='127.0.0.1',PORT=str(port),QD_CLOUD='1',QD_PUBLIC_URL=origin,QD_SETUP_TOKEN=setup,
        QD_PUSH_FORCE='0',V6_ENABLE_OFFLINE_ORDER_API='0',V6_AUTO_STOCK_OBSERVATIONS='0',V6_ISOLATED_BOOT_SMOKE='1',
        V6_ORDER_ACCOUNTS_DIR=str(orders))
    def stop(proc):
        if proc.poll() is None:
            proc.terminate()
            try:proc.wait(timeout=4)
            except subprocess.TimeoutExpired:proc.kill();proc.wait(timeout=4)
    def start():
        proc=subprocess.Popen(['node','server.js'],cwd=app,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        stack.callback(stop,proc)
        for _ in range(180):
            assert proc.poll() is None,'isolated owner service exited before listening'
            try:
                with socket.create_connection(('127.0.0.1',port),timeout=.1):return proc
            except OSError:time.sleep(.1)
        raise TimeoutError('server readiness')
    proc=start()
    w=stack.enter_context(sync_playwright())
    browser=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-background-networking','--disable-sync'])
    stack.callback(browser.close)
    mobile='mobile' in sys.argv
    p=browser.new_page(service_workers='block',viewport=dict(width=390,height=915) if mobile else dict(width=1440,height=960),has_touch=mobile,is_mobile=mobile)
    p.set_default_timeout(11500)
    p.goto(origin+'/nova/index.html',wait_until='domcontentloaded')
    p.locator('input[name=password]').fill(password)
    p.locator('input[name=setupToken]').fill(setup)
    with p.expect_response(lambda r:urlsplit(r.url).path=='/api/lock/setup') as receipt:
        p.get_by_role('button',name='创建口令并进入绯曜').click()
    out('owner-setup',status=receipt.value.status,ok=receipt.value.json().get('ok'),mobile=mobile)
    p.wait_for_function("()=>localStorage.getItem('qd_role')==='edit'||sessionStorage.getItem('qd_role')==='edit'")
    calls=[];phase=0
    def frame(route):
        r=route.fetch()
        body=r.json()
        assert r.ok and body.get('authenticated') is True and body.get('sessionRole')=='edit'
        fields=frames['states'][phase]
        # Retain real authentication and routing. Replace only this test's market projection.
        for k,v in fields.items():
            if k not in ('authenticated','sessionRole'):body[k]=v
        body.update(indices=[],sectors=[],pool=fields['dashboard']['rows'],marketRecovery=None,closeSession=None,
                    closeInputGap=None,marketAcquisition=None)
        calls.append(phase)
        route.fulfill(response=r,json=body)
    p.route(re.compile(r'^'+re.escape(origin)+'/api/state(?:[?].*)?$'),frame)
    p.clock.set_fixed_time(datetime.fromtimestamp(frames['now']/1000,timezone.utc))
    p.goto(origin+('/m' if mobile else '/'),wait_until='domcontentloaded')
    p.locator('[data-go=opp]:visible').first.click(timeout=24000)
    pool=p.locator('#poolList')
    expect(pool).to_contain_text('600000',timeout=14000)
    name='focused' if mobile else 'ranked'
    if mobile:
        p.locator('#poolTabs details summary').filter(has_text='盘中与短线').click()
        p.locator('[data-pool-key=focused]').click()
        expect(pool).to_contain_text('重点跟踪池')
    def observe(step):
        data=pool.inner_text()
        stamp=p.locator('#poolStamp').inner_text()
        out(step,pool=name,showingPriorCode='600000' in data,poolStamp=stamp,preview=data[:90],reads=calls)
    observe('prior')
    def refresh():
        p.locator('#refreshCapsule').click()
        with p.expect_response(lambda r:urlsplit(r.url).path=='/api/state'):
            p.locator('#refreshNow').click()
        expect(p.locator('#refreshNow')).to_be_enabled()
        p.locator('#drawerClose').click()
    phase=1;refresh()
    expect(p.locator('#homeStockList')).not_to_contain_text('600000')
    if label=='after':expect(pool).not_to_contain_text('600000')
    else:expect(pool).to_contain_text('600000')
    observe('pending')
    phase=2;refresh()
    expect(pool).to_contain_text('600000')
    observe('restored')
    assert calls==[0,1,2],calls

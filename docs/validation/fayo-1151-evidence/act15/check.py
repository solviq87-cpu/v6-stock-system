"""Reuses two unmodified ledger fixtures emitted by tests/paper-fill-evidence.test.js.
Never grants live access or sends any orders. Authenticates the disposable owner normally.
Must run under offline.sh (private netns). No network mocks or browser request interception.
"""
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
    kinds={'pool':'automatic-paper','pre':'mixed-history' if 'history' in sys.argv else 'research-manual'}
    for key,kind in kinds.items():
        for src in (P/'data'/kind).iterdir():shutil.copyfile(src,orders/src.name.replace('pool',key))
    before={f.name:digest(f) for f in orders.iterdir()}
    out('init',source=(P/'baseline.txt').read_text().strip(),scenario=label,fixtures=kinds,day=day,hashes=before,
       app={f:digest(app/f) for f in ('server.js','public/nova/operations.js','public/nova/execution-evidence.mjs','public/sw.js')},
       environment='Linux namespace with loopback only, unmodified original test ledgers, disposable owner. No market, live evidence or brokerage.')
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
    recorded=[];accountReads=[]
    def onRequest(r):
        if r.url==origin+'/api/paper':accountReads.append(r.method)
        if r.url.startswith(origin+'/api/research/order-account'):
            body=r.post_data_json or {}
            recorded.append([r.method,urlsplit(r.url).path,body.get('action'),body.get('accountId')])
    p.on('request',onRequest)
    p.goto(origin+'/nova/index.html',wait_until='domcontentloaded')
    p.locator('input[name=password]').fill(password)
    p.locator('input[name=setupToken]').fill(setup)
    with p.expect_response(lambda r:urlsplit(r.url).path=='/api/lock/setup') as receipt:
        p.get_by_role('button',name='创建口令并进入绯曜').click()
    out('owner-setup',status=receipt.value.status,ok=receipt.value.json().get('ok'),mobile=mobile)
    p.wait_for_function("()=>localStorage.getItem('qd_role')==='edit'||sessionStorage.getItem('qd_role')==='edit'")
    p.goto(origin+('/m' if mobile else '/'),wait_until='domcontentloaded')
    p.locator('[data-go=assets]:visible').first.click()
    p.locator('#paperChoice').select_option('pre')
    p.locator('[data-sim^=暂停]').first.click()
    switch=p.get_by_role('group',name='模拟盘账户切换')
    tab=lambda key:switch.locator('[data-book='+key+']')
    selected=lambda:switch.locator('button[aria-pressed=true]').get_attribute('data-book')
    scope=lambda key:p.locator('main [data-signal-account-scope='+key+']')
    expect(scope('pre')).to_be_visible(timeout=17000)
    out('landing',fragment=urlsplit(p.url).fragment,active=selected())
    def check(key):
        host=scope(key);expect(host).to_be_visible()
        host.locator('[data-paper-evidence-day]').fill(day)
        with p.expect_response(origin+'/api/paper/execution-score?date='+day) as r:
            host.get_by_role('button',name='核对该日执行').click()
        obj=r.value.json()
        assert obj.get('ok'),obj.get('error')
        e=obj['evidence'][key];assert len(e['orderRows'])==len(e['fillRows'])==(2 if kinds[key]=='mixed-history' else 1)
        receipt=host.locator('[data-paper-receipt='+key+']')
        expect(receipt).to_have_attribute('data-day',day)
        summary=receipt.locator('summary').filter(has_text='查看原交易日明细').first
        if not summary.evaluate('s=>s.parentElement.open'):summary.click()
        order=e['orderRows'][0];fill=e['fillRows'][0]
        rows=receipt.locator('tr').filter(has_text=order['orderId'])
        order_cells=rows.nth(0).locator('td').all_text_contents()
        fill_cells=rows.nth(1).locator('td').all_text_contents()
        out('execution-score',book=key,revision=e['revision'],fingerprint=e['fingerprint'],order=order,fill=fill,displayOrder=order_cells,displayFill=fill_cells)
        image=P/'logs'/(label+'-'+key+'-limit.png')
        ordertable=rows.nth(0).locator('xpath=ancestor::table[1]')
        out('visible-order',book=key,open=summary.evaluate('s=>s.parentElement.open'),visible=ordertable.is_visible())
        expect(ordertable).to_be_visible()
        if not image.exists():
            ordertable.screenshot(path=str(image))
            if mobile:
                from touch import swipe
                swipe(p,ordertable,P/'logs',label,key,out)
        if kinds[key]=='mixed-history':
            new=e['orderRows'][1]
            assert 'executionKind' not in order and order['orderId']=='research-order' and order_cells[3]=='¥ 11.00'
            assert new['executionKind']=='research-manual' and new['limitPrice']==11
            out('old-and-current',historical=order,newer=new)
        return order['orderId']
    check('pre')
    before_switch=len(accountReads);tab('pool').click();idpool=check('pool')
    out('switch-reads',before=before_switch,after=len(accountReads))
    assert len(accountReads)==before_switch
    out('before-reload',fragment=urlsplit(p.url).fragment,active=selected())
    p.reload(wait_until='domcontentloaded')
    out('after-reload',fragment=urlsplit(p.url).fragment,active=selected())
    if label!='before':assert selected()=='pool'
    if selected()!='pool':tab('pool').click()
    check('pool')
    def checkAuthority(key,orderid,open_link=False):
        if open_link is True:
            scope(key).get_by_text('核对完整委托和拒单审计').click()
        elif open_link is False:
            p.get_by_role('button',name='读取账户',exact=True).click()
        expect(p.locator('main select[name=accountId]')).to_have_value(key)
        main=p.locator('main')
        expect(main).to_contain_text('委托状态')
        row=main.locator('tr').filter(has_text=orderid).first
        expect(row).to_be_visible()
        out('authority',book=key,order=row.locator('td').all_text_contents(),fragment=urlsplit(p.url).fragment)
    checkAuthority('pool',idpool,True)
    account=p.locator('main select[name=accountId]')
    account.select_option('pre');checkAuthority('pre','research-order')
    out('before-restart',fragment=urlsplit(p.url).fragment,active=account.input_value())
    stop(proc);proc=start();p.reload(wait_until='domcontentloaded')
    out('after-restart',fragment=urlsplit(p.url).fragment,active=account.input_value())
    if label!='before':assert account.input_value()=='pre'
    if account.input_value()!='pre':
        account.select_option('pre');checkAuthority('pre','research-order')
    else:
        checkAuthority('pre','research-order',None) # auto-opened by the actual target, no extra read button
    after={f.name:digest(f) for f in orders.iterdir() if f.name in before}
    out('persistence',sameBytes=after==before,hashes=after,orderRequests=recorded)
    assert after==before and all(x[2] in ('read','reconcile') for x in recorded)

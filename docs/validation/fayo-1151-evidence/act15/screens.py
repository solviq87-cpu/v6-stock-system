"""One unmodified automatic fixture. A separate B-account book was produced by the isolated research-manual precision.cjs control.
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
    kinds={'pool':'automatic-paper','pre':'precision'}
    for key,kind in kinds.items():
        for src in (P/'data'/kind).iterdir():shutil.copyfile(src,orders/src.name.replace('pool',key))
    before={f.name:digest(f) for f in orders.iterdir()}
    out('init',source=(P/'baseline.txt').read_text().strip(),scenario=label,fixtures=kinds,day=day,hashes=before,
       app={f:digest(app/f) for f in ('server.js','public/nova/operations.js','public/nova/execution-evidence.mjs','public/sw.js')},
       environment='Linux namespace with loopback only, pool fixture plus isolated precision fixture using the original research-manual service, disposable owner. No market, live evidence or brokerage.')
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
    def capture(name,table,index):
        outpath=P/'evidence'/(label+'-'+name+'.png')
        table.scroll_into_view_if_needed()
        cell=table.locator('tbody tr').first.locator('td').nth(index)
        cell.scroll_into_view_if_needed()
        wrap=table.locator('xpath=..')
        where=cell.evaluate('''c=>{const w=c.closest('table').parentElement,r=w.getBoundingClientRect(),v=c.getBoundingClientRect();
          return {text:c.innerText,visible:v.left>=Math.max(0,r.left)-1&&v.right<=Math.min(innerWidth,r.right)+1,offset:Math.round(w.scrollLeft)};}''')
        wrap.screenshot(path=str(outpath))
        out('capture',book='pre',image=outpath.name,**where)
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

        capture('c10-limit',rows.nth(0).locator('xpath=ancestor::table[1]'),3)
        capture('c10-fill',rows.nth(1).locator('xpath=ancestor::table[1]'),4)
        recent=host.locator('h3').filter(has_text='最近成交').first
        if recent.count():
            recenttable=recent.locator('xpath=following-sibling::*[contains(@class,"table")][1]').locator('table').first
            if recenttable.count():
                cells=recenttable.locator('tbody tr').first.locator('td').all_text_contents()
                out('recent',book='pre',values=cells)
                if len(cells)>4:capture('c10-recent',recenttable,4)
        return order['orderId']
    raw=json.loads((orders/'pre.json').read_text())
    event=raw['account']['events'][0]
    order=raw['orders']['research-order']['order']
    out('input',limit=order['limitPrice'],price=event['price'],fee=event['fee'],gross=event['gross'])
    check('pre')
    scope('pre').get_by_text('核对完整委托和拒单审计').click()
    main=p.locator('main');expect(main).to_contain_text('委托状态')
    expect(main.locator('select[name=accountId]')).to_have_value('pre')
    oc=main.locator('tr').filter(has_text='research-order').first.locator('td').all_text_contents()
    fc=main.locator('h3').filter(has_text='账户事件').first.locator('xpath=following-sibling::*[1]').locator('tbody tr').first.locator('td').all_text_contents()
    out('authority',book='pre',limit=oc[4],price=fc[5],fee=fc[6],fragment=urlsplit(p.url).fragment)
    capture('authority-limit',main.locator('tr').filter(has_text='research-order').first.locator('xpath=ancestor::table[1]'),4)
    ft=main.locator('h3').filter(has_text='账户事件').first.locator('xpath=following-sibling::*[1]').locator('table').first
    capture('authority-fill',ft,5)
    after={f.name:digest(f) for f in orders.iterdir() if f.name in before}
    assert after==before
    assert all(r[2] in ['read','reconcile'] for r in recorded)
    out('persistence',sameBytes=after==before,reads=recorded)

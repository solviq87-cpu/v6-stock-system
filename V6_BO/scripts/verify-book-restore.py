"""Original history/holdings screens on a disposable book, no broker or upstream."""
import hashlib,json,runpy,shutil,socket,sys,tempfile,time
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    page,peer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    sample=Path(sys.argv[2]).read_bytes()
    snapshot=json.loads(sample)['snapshot']
    q=next(r for r in snapshot['stocks'] if r['code']=='600000')
    assert q['quoteSource']=='tencent' and q['priceBasis']=='unadjusted' and q['price']>0
    api=base+'/api/holdings'
    def read(path='?view=declared'):
        r=page.request.get(api+path,headers=headers)
        assert r.status==200 and r.json()['ok'] and 'no-store' in r.headers['cache-control']
        return r.json()
    def btn(p,label):
        return p.get_by_role('button',name=label,exact=True).first
    def post(p,label,route=''):
        with p.expect_response(lambda r:r.url==api+route and r.request.method=='POST') as response:
            btn(p,label).click()
        return response.value
    def open_book(p,url):
        p.set_default_timeout(9500)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        p.goto(base+'/nova/index.html#/assets/'+url,wait_until='domcontentloaded')
    def persisted():
        return [(root/f).read_bytes() for f in ('holdings.json','.holdings_ops.json')]
    open_book(page,'holdings')
    btn(page,'记录持仓').click()
    form=page.locator('form').filter(has_text='记录一笔持仓')
    for k,v in dict(code=q['code'],name=q['name'],cost=q['price'],shares=100).items():
        form.locator('[name='+k+']').fill(str(v))
    assert post(page,'加入资产簿').json()['ok']
    expect(form).to_have_count(0)
    assert post(page,'暂停提醒').json()['muted']
    expect(btn(page,'恢复提醒')).to_be_visible()
    assert post(page,'锁定仓位').json()['ok']
    expect(btn(page,'解除锁定')).to_be_visible()
    before=read()
    page.locator('[data-holdings-maintenance] summary').first.click()
    btn(page,'清空资产簿').click()
    assert post(page,'确认执行').json()['ok'] and not read()['items']
    assert events.read_text()=='push;' and not (root/'config.json').exists()  # private clear hook, no channel
    events.write_text('')
    history=read('/ops')
    file=history['snapshots'][0]['file']
    open_book(page,'history')
    btn(page,'恢复这一份').click()
    # Open an independent editing page with the same editor identity.
    peer=browser.new_page(viewport={'width':390,'height':880},service_workers='block',is_mobile=True,has_touch=True)
    open_book(peer,'risk')
    risk=peer.locator('#fy-manual-risk-original')
    risk.locator('summary').first.click()
    for key,value,act in [('capital','10000','capital'),('maxPosPct','75','cfg')]:
        risk.locator('input[name='+key+']').fill(value)
        response=post(peer,'保存边界')
        assert response.json()['ok'] and response.request.post_data_json['action']==act
        expect(risk.locator('input[name='+key+']')).to_have_value(value)
    saved=persisted()
    stale=post(page,'确认执行','/restore')
    assert stale.status==409 and stale.json()['code']=='DECLARATION_CHANGED'
    assert page.request.post(api+'/restore',headers=headers,data=dict(file=file)).status==409
    for auth in (origin,dict(origin,Authorization='Bearer '+visitor)):
        for route in ('?view=declared','/ops'):
            denied=page.request.get(api+route,headers=auth).json()
            assert not denied.get('ok') and not {'ops','items','snapshots','declarationRevision'}.intersection(denied)
        denied=page.request.post(api+'/restore',headers=auth,data=dict(file=file,expectedDeclaration=read()['declarationRevision'])).json()
        assert not denied.get('ok')
    bad=['?view=declared&view=declared','?view=bad','/ops?n=501','/ops?n=2&n=1','/ops?n=2x','/ops?n=0']
    for path in bad:
        assert page.request.get(api+path,headers=headers).status==400
    for path in ('','/ops','/restore'):
        assert page.request.put(api+path,headers=headers,data={}).status==405
    assert saved==persisted() and len(read('/ops?n=1')['ops'])==1
    for path in ('?view=declared','/ops?n=100'):
        route=api+path
        page.route(lambda url:url==route,lambda request:request.abort(),times=1)
        failed=page.evaluate('async url=>fetch(url).then(()=>false,()=>true)',route)
        assert failed and read(path)['declarationRevision']==read()['declarationRevision']
    assert saved==persisted()
    page.reload()
    btn(page,'恢复这一份').click()
    restored=post(page,'确认执行','/restore')
    assert restored.json()['ok']
    expect(page.get_by_text('restore',exact=True).first).to_be_visible()
    expected=read()
    assert expected['declarationRevision']==restored.json()['declarationRevision']
    ops=read('/ops')
    assert [r['act'] for r in ops['ops']]==['add','mute','setlocked','clear','capital','cfg','restore']
    raw=json.loads(persisted()[0])
    assert raw['capital']==10000 and raw['maxPosPct']==75
    row=raw['items'][0]
    assert row['mute'] and row['locked'] and row['cost']==q['price'] and row['shares']==100
    assert before['items'][0]['code']==expected['items'][0]['code']==q['code']
    # Start a second process with only the persisted files, no shared memory.
    launch=runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']
    with tempfile.TemporaryDirectory() as tmp:
        clone=Path(tmp)
        for name in ('access.json','holdings.json','.holdings_ops.json'):
            shutil.copy(root/name,clone)
        if (root/'config.json').exists():shutil.copy(root/'config.json',clone)
        shutil.copytree(root/'.holdings_bak',clone/'.holdings_bak')
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port=sock.getsockname()[1]
        server,_=launch(clone,None,None,None,port,restored=True,measure_wash=True)
        try:
            base=f'http://127.0.0.1:{port}'
            api=base+'/api/holdings'
            for _ in range(100):
                assert server.poll() is None
                try:
                    with socket.create_connection(('127.0.0.1',port),timeout=.3):break
                except OSError:time.sleep(.15)
            fresh=browser.new_page(service_workers='block',viewport={'width':390,'height':880})
            assert not fresh.request.get(api+'/ops',headers=dict(Origin=base,Authorization='Bearer '+token)).json().get('ok')
            login=fresh.request.post(base+'/api/lock/unlock',headers={'Origin':base},
                data=dict(password=password,role='edit',fp='FAYO_WASH_EDITOR')).json()
            token=login['token']
            headers['Authorization']='Bearer '+token
            boot_events=clone/'wash-events'
            login_calls=boot_events.read_text() if boot_events.exists() else ''
            boot_events.write_text('')
            open_book(fresh,'holdings')
            expect(btn(fresh,'恢复提醒')).to_be_visible()
            expect(btn(fresh,'解除锁定')).to_be_visible()
            headers['Origin']=base
            assert read()['declarationRevision']==expected['declarationRevision']
            assert read('/ops')['ops']==ops['ops']
            assert not boot_events.read_text() and not events.read_text(), (login_calls,boot_events.read_text(),events.read_text())
        finally:
            server.terminate()
            server.wait(timeout=10)
    return dict(scope='temporary-declaration-only',sourceSHA256=hashlib.sha256(sample).hexdigest(),
        input={k:q[k] for k in ['code','quoteSource','price','quoteAt','priceBasis']},
        actions=[r['act'] for r in ops['ops']],widths=[1440,390],capital=raw['capital'],maxPosPct=raw['maxPosPct'],
        shares=row['shares'],locked=row['locked'],muted=row['mute'],staleStatus=stale.status,
        missingVersion=409,invalid=bad,methodsRejected=3,denied=['anonymous','viewer'],
        noChangeOnRejection=True,restartedRevision=expected['declarationRevision'],journalMatched=True,expiredSessionDenied=True,readRetry=2,loginHooks=login_calls,clearHookCalls=1,restoreHookCalls=0,channelConfigured=False)
if __name__=='__main__':main(verify)

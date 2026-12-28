"""SYS28. Local declaration, two paper books, read-only switch and release isolation."""
import json
import os
from pathlib import Path
from verify_pages85 import main, prepare, local_pair, wait_for_scan, expect


def verify(browser, base, password, root):
    page, touch, token, visitor, origin, headers = local_pair(browser, base, password)
    events = root/'wash-events'
    events.write_text('')
    meta = wait_for_scan(page, base, token)['closeScan']
    archive = Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(meta['day']+'.json')
    code = '600797'
    quote, = [q for q in json.loads(archive.read_bytes())['snapshot']['stocks'] if q['code']==code]
    viewer = dict(origin, Authorization='Bearer '+visitor)

    def read(path, auth=headers):
        return page.request.get(base+'/api/'+path, headers=auth).json()

    def balances():
        books = read('paper')['paper']
        assert set(books)=={'pool','pre'}
        assert all(not b['positions'] and not b['tradesTotal'] for b in books.values())
        assert read('release/command')==dict(ok=True,pending=False,status='none',queue=0)
        assert read('push-log?n=200')['log']==log
        return {k:[b['cash'],b['initial'],b['realized']] for k,b in books.items()}

    def switch(p, key, role):
        p.evaluate("""([key,role])=>{
            localStorage.setItem('qd_device',key);
            localStorage.setItem('qd_role',role);
        }""", [key, role])

    expect.set_options(timeout=30000)
    log = read('push-log?n=200')['log']
    initial = balances()
    declared = 'holdings?view=declared'
    assert not read(declared)['items']
    for p in (page, touch):
        p.context.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        p.goto(base+'/api/lock/status')
        switch(p, token, 'edit')
    page.goto(base+'/nova/index.html#/assets/holdings')
    page.get_by_role('button',name='记录持仓',exact=True).first.click()
    form = page.locator('form').filter(has_text='记录一笔持仓')
    for name,value in [('code',code),('name',quote['name']),('cost',quote['price']),('shares',100)]:
        form.locator('[name='+name+']').fill(str(value))
    form.locator('[name=mute]').check()
    form.get_by_role('button',name='加入资产簿').click()
    expect(page.locator('[data-holding-code="'+code+'"]').first).to_contain_text('恢复提醒')
    saved = read(declared)
    item, = saved['items']
    assert item['code']==code and item['shares']==100
    denied = []
    for path in (declared,'paper','push-log?n=200','release/command'):
        response = read(path,viewer)
        assert not response.get('ok') and not any(k in response for k in ('items','paper','log','queue')), path
        denied.append(path)

    views = []
    for p,path in [(page,'/'),(touch,'/m')]:
        p.goto(base+path)
        expect(p.locator('#holdingRows')).to_contain_text(code)
        with p.expect_popup() as opened:
            p.evaluate("void window.open('about:blank')")
        peer = opened.value
        peer.goto(base+'/api/lock/status')
        writes = []
        p.on('request',lambda req: writes.append(req.method) if req.method!='GET' else None)
        switch(peer,visitor,'view')
        retry = p.get_by_role('button',name='重新读取',exact=True)
        expect(retry).to_be_visible()
        assert p.locator('body').inner_text()=='当前权限已变化，请重新读取。重新读取'
        assert p.evaluate("localStorage.getItem('qd_device')")==visitor
        with p.expect_navigation():
            retry.click()
        expect(p.locator('#identityName')).to_contain_text('只读')
        expect(p.locator('#holdingRows')).not_to_contain_text(code)
        assert not writes
        views.append(dict(entry=path,width=p.viewport_size['width'],privateRowsRemoved=True,role='view',writes=0))
        peer.close()
        p.goto('about:blank')
    assert initial==balances() and read(declared)['declarationRevision']==saved['declarationRevision']
    assert not events.read_text()
    return dict(day=meta['day'],snapshot=meta['snapshotId'],code=code,price=quote['price'],
                localMutedDeclaration=100,viewerDenied=denied,views=views,unchangedBooks=initial,
                paperTrades=0,pushCalls=0,releaseQueue=0)


if __name__=='__main__':
    main(verify,prepare)

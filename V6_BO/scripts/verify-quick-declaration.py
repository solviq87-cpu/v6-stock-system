"""FN029. One genuine source price, one manual declaration, disposable local book only."""
import json,runpy,time
from pathlib import Path
from verify_brief58 import main,local_pair,expect

session=runpy.run_path(str(Path(__file__).with_name('verify-1149-intraday.py')))['session']


def verify(browser,base,password,root):
    assert base.startswith('http://127.0.0.1:') and not (root/'holdings.json').exists()
    window=session(int(time.time()*1000))
    assert window
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/holdings'
    code='600519'
    def book():
        data=editor.request.get(url+'?view=declared',headers=headers).json()
        assert data['ok'] and data['brokerVerified'] is False and data['canTrade'] is False
        return data
    assert not book()['items']
    results=[]
    errors=[]
    for width,key,role,shares in [(1440,token,'edit',100),(390,token,'edit',300),(390,visitor,'view',None)]:
        mobile=width==390
        p=browser.new_page(viewport=dict(width=width,height=920),is_mobile=mobile,has_touch=mobile,service_workers='block')
        p.set_default_timeout(18000)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        writes=[]
        p.on('request',lambda r:writes.append(r.post_data_json) if r.url==url and r.method=='POST' else None)
        def click(b):b.tap() if mobile else b.click()
        def assets():
            expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=25000)
            click(p.locator('[data-go=assets]:visible').first)
        p.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
        assets()
        button=p.locator('[data-sim^="静默"]')
        if not shares:
            if button.is_visible():
                click(button)
                assert not p.locator('#modalBack.open #quickCode,#modalBack.open #quickLock').count()
            denied=viewer.request.post(url,headers=dict(origin,Authorization='Bearer '+visitor),
                data=dict(action='lock',item=dict(code=code,shares=400)))
            assert not denied.json().get('ok') and not writes and book()['items'][0]['shares']==300
            break
        before=book()
        click(button)
        if before['items']:click(p.locator('#quickLock'))
        p.locator('#quickCode').fill(code)
        p.locator('#quickShares').fill(str(shares))
        click(p.locator('#modalOk'))
        preview=p.locator('#modalBody').inner_text()
        assert code in preview and str(shares)+' 股' in preview and not writes
        with p.expect_response(lambda r:r.url==url and r.request.method=='POST') as ack:
            click(p.locator('#modalOk'))
        receipt=ack.value.json()
        assert receipt.get('ok'),receipt.get('error')
        assert writes==[dict(action='lock',item=dict(code=code,shares=shares),expectedDeclaration=before['declarationRevision'])]
        p.wait_for_event('domcontentloaded')
        assets()
        line=p.locator('#holdingRows tr').filter(has_text=code)
        expect(line).to_contain_text(str(shares)+' 股')
        expect(line).to_contain_text('已锁仓')
        row,=book()['items']
        obs=row['costObservation']
        now=int(time.time()*1000)
        assert row['shares']==shares and row['locked'] and row['code']==obs['code']==code
        assert row['cost']==round(obs['price'],4)>0 and obs['quoteSource'] and obs['priceBasis']=='unadjusted'
        assert obs['quoteAt']<=obs['receivedAt']<=obs['observedAt']<=now and obs['observedAt']-obs['quoteAt']<=15000
        assert session(obs['quoteAt'])==session(now)==window
        assert str(row['cost']) in line.inner_text().replace(',','')
        if results:assert obs==results[0]['observation']
        results.append(dict(width=width,shares=shares,preview=preview,screen=line.inner_text(),observation=obs,readAt=now))
        p.close()
    assert not errors and not events.read_text()
    return dict(scope='temporary-manual-declaration',window=window,rows=results,viewDenied=denied.status,notifications=0)


if __name__=='__main__':main(verify)

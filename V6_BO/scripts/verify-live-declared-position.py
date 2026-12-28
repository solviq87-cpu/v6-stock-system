"""FD104. Read-only market source, disposable local declaration only. Never backdate."""
from decimal import Decimal
from pathlib import Path
import json,runpy,sys,time
from verify_brief58 import main,local_pair,expect

probe=runpy.run_path(str(Path(__file__).with_name('verify-1149-intraday.py')))
clock,session=probe['clock'],probe['session']
code,shares,capital='600519',100,1000000


def check(book,window,at):
    assert window and session(at)==window and book['ok'] and book['valuationStatus']=='valued'
    assert book['brokerVerified'] is book['canTrade'] is False
    row,=book['items']
    q=row['quoteQuality']
    assert row['code']==code and row['shares']==shares and row['valuationOnly'] is False
    assert q['quoteStatus']=='recent-unverified' and q['canNotify'] is True and q['missingReason'] is None
    assert q['quoteSource'] and session(q['quoteAt'])==window
    assert q['quoteAt']<=q['receivedAt']<=at<=q['quoteAt']+15000
    summary=book['summary']
    market=Decimal(str(row['price']))*shares
    assert summary['capital']==capital and market==Decimal(str(summary['market']))>0
    # Match the application's JS Number.toFixed(1), including binary half cases.
    from decimal import ROUND_HALF_UP
    percent=Decimal(float(row['price']*shares/capital*100)).quantize(Decimal('0.1'),rounding=ROUND_HALF_UP)
    assert percent==Decimal(str(summary['positionPct']))>0
    return dict(symbol=code,shares=shares,capital=capital,price=row['price'],market=summary['market'],
                quoteSource=q['quoteSource'],quoteAt=q['quoteAt'],receivedAt=q['receivedAt'],
                pct=summary['positionPct'],revision=book['declarationRevision'])


def verify(browser,base,password,root):
    assert base.startswith('http://127.0.0.1:') and not (root/'holdings.json').exists()
    window=session(clock())
    assert window
    page,viewer,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/holdings'
    def read():return page.request.get(url,headers=headers).json()
    def post(book,action,**fields):
        assert session(clock())==window
        body=dict(action=action,expectedDeclaration=book['declarationRevision'],_noSync=True,**fields)
        assert page.request.post(url,headers=headers,data=body).json()['ok']
    empty=read()
    assert not empty['items'] and empty['canTrade'] is False
    post(empty,'capital',capital=capital)
    post(read(),'lock',item=dict(code=code,shares=shares,mute=True))
    first=read()
    warmed=clock()
    assert first['items'][0]['costObservation']['priceBasis']=='unadjusted'
    assert 'items' not in viewer.request.get(url,headers=dict(origin,Authorization='Bearer '+visitor)).json()
    runs=[]
    for width in [1440,390]:
        if runs:
            # A quote can expire before the account computation cache. Do
            # not invalidate it, update the book or force a supplier refresh.
            time.sleep(max(0,(warmed+20100-clock())/1000))
            assert session(clock())==window
            check(read(),window,clock())
        mobile=width==390
        view=browser.new_page(viewport=dict(width=width,height=920),has_touch=mobile,is_mobile=mobile,service_workers='block')
        view.set_default_timeout(18000)
        view.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        view.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        with view.expect_response(lambda r:r.url==url+'?view=declared') as got:
            view.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
        book=got.value.json()
        assert book['declarationRevision']==first['declarationRevision']
        expect(view.locator('#identityName')).to_contain_text('当前会话')
        item=check(book,window,clock())
        def snapshot():
            return view.evaluate("""()=>({at:Date.now(),cards:Object.fromEntries(
             Array.from(document.querySelectorAll('[data-declared-marks]'),n=>
             [n.dataset.declaredMarks,n.querySelector('summary')?.textContent])),
             exposure:document.querySelector('#riskExposure')?.textContent})""")
        fresh=snapshot()
        assert set(fresh['cards'])=={'07','08','09'}
        assert session(fresh['at'])==window and fresh['at']<=item['quoteAt']+15000
        percent=str(item['pct'])+'%'
        assert all(fresh['cards'][c].endswith('仓位 '+percent) for c in ('07','08','09'))
        assert fresh['exposure']==percent
        view.locator('[data-go=assets]:visible').first.click()
        expect(view.locator('[data-declared-marks="08"] summary')).to_be_visible()
        expect(view.locator('#riskExposure')).to_have_text('报价已过期，仓位未知',timeout=18000)
        expired=snapshot()
        assert expired['at']>item['quoteAt']+15000
        assert all(expired['cards'][c]==fresh['cards'][c][:-len(percent)]+'未知' for c in ('07','08','09'))
        runs.append(dict(width=width,original=item,fresh=fresh,expired=expired))
        view.close()
    assert not events.read_text()
    return dict(window=window,scope='temporary manual declaration, no broker',notifications=0,views=runs)


if __name__=='__main__':
    if not __debug__ or not session(clock()):sys.exit('非连续交易窗口，未启动且不回放')
    if len(sys.argv)!=2 or Path(sys.argv[1]).exists():sys.exit('需要新输出路径')
    main(verify)

"""Original manual holdings API and product cards. Historical prices only."""
from verify_brief58 import main,local_pair,expect
from pathlib import Path
from datetime import datetime,timezone,timedelta
import json,hashlib,os,sys
raw=(Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history/2026-12-21.json').read_bytes()
stocks=json.loads(raw)['snapshot']['stocks']
stock=next(r for r in stocks if r['code']=='600276')
missing=next(r for r in stocks if r['code']=='600884')
def prepare(launch):
    def start(root,*a,**kw):
        # Omit one actual security for the last, negative control only.
        rows=[r for r in stocks if r['code']!=missing['code']]
        (root/'stocks_snapshot.json').write_text(json.dumps(dict(at=max(r['receivedAt'] for r in rows),rows=rows)))
        return launch(root,*a,**kw)
    return start

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/holdings'
    def post(action,**fields):
        assert editor.request.post(url,headers=headers,data=dict(action=action,**fields)).json()['ok']
    def read():
        b=editor.request.get(url,headers=headers,timeout=60000).json()
        assert b['ok'] and not b['canTrade'] and not b['brokerVerified']
        return b
    views=[]
    pages=[(editor,1440,'/'),(browser.new_page(viewport=dict(width=390,height=920),is_mobile=True,has_touch=True,service_workers='block'),390,'/m')]
    errors=[]
    for p,width,entry in pages:
        p.set_default_timeout(14000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        p.on('pageerror',lambda e:errors.append(str(e)))
    def inspect(p,width,entry,status,market,profit):
        if status=='pending':
            with p.expect_response(lambda r:r.url==url+'?view=declared') as got:
                p.goto(base+entry,wait_until='domcontentloaded')
            book=got.value.json()
        else:
            book=read()
        summary=book['summary']
        print(width,status,book['valuationStatus'],summary['market'],summary['profit'],flush=True)
        assert book['valuationStatus']==status and summary['market']==market and summary['profit']==profit
        position=0 if status=='empty' else None
        assert summary['positionPct']==position
        expected={'pending':'估值中 1 只','empty':'空仓 0 只','valued':'申报估值 1 只','incomplete':'估值不完整 2 只'}[status]
        money=lambda n:'未知' if n is None else str(n)+' 元'
        expected+=' · 市值 '+money(market)+' · 浮盈亏 '+money(profit)+' · 仓位 '+('未知' if position is None else '0%')
        if status=='pending':
            assert book['items'][0]['code']=='600276' and not book['items'][0].get('price')
            mark='600276 100 股，成本 45.17 元，估价待核'
        elif status!='empty':
            row=next(r for r in book['items'] if r['code']==stock['code'])
            q=row['quoteQuality']
            assert row['price']==stock['price'] and row['shares']==100 and row['valuationOnly']
            assert q['quoteAt']==stock['quoteAt'] and q['quoteSource']==stock['quoteSource'] and not q['canNotify']
            clock=datetime.fromtimestamp(q['quoteAt']/1000,timezone(timedelta(hours=8))).strftime('%Y-%m-%d %H:%M:%S')
            mark='600276 100 股，成本 '+str(row['cost'])+' 元，估价 45.17 元（tencent '+clock+' 北京时间）'
        if status=='incomplete':
            gap=next(r for r in book['items'] if r['code']==missing['code'])
            assert gap['price'] is None and gap['market'] is None and gap['profitAmt'] is None
        def click(b):b.tap() if width==390 else b.click()
        def check(node):
            heading=node.locator('summary').first
            expect(heading).to_be_visible()
            expect(heading).to_have_text(expected)
            if status!='empty':
                if node.get_attribute('open') is None:click(heading)
                expect(node).to_contain_text(mark)
                if status=='incomplete':
                    expect(node).to_contain_text('600884 100 股')
                    expect(node).to_contain_text('估价待核')
        if status!='pending':
            with p.expect_response(lambda r:r.url==url+'?view=declared') as got:
                p.goto(base+entry,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=21000)
        data=got.value.json()
        assert data['declarationRevision']==book['declarationRevision'] and data['valuationStatus']==status
        click(p.locator('[data-go=assets]:visible').first)
        for card in ['08','09']:check(p.locator('[data-declared-marks="'+card+'"]'))
        exposure='0%' if status=='empty' else '估值不完整，仓位未知'
        expect(p.locator('#riskExposure')).to_have_text(exposure)
        if width==390:
            click(p.locator('#menuBtn'))
            menu=p.locator('#sideDrawer .dgroup').filter(has=p.locator('[data-go=push]'))
            click(menu.locator('.dgroup-head'))
            click(menu.locator('[data-go=push]').first)
        else:
            click(p.locator('[data-go=home]:visible').first)
            click(p.get_by_role('button',name='推送记录与偏好',exact=True).first)
        check(p.locator('[data-declared-marks="07"]'))
        if status=='valued':
            p.goto(base+'/nova/index.html#/assets/risk',wait_until='domcontentloaded')
            box=p.locator('#fy-manual-risk-original')
            expect(box.locator('[data-declared-marks]')).to_be_attached()
            if box.get_attribute('open') is None:click(box.locator('summary').first)
            check(box.locator('[data-declared-marks]'))
            p.evaluate('location.hash="#/assets/holdings"')
            expect(p.locator('#fy-manual-risk-original')).to_have_count(0)
            check(p.locator('[data-declared-marks]').first)
            p.evaluate('location.hash="#/settings/preferences"')
            parent=p.locator('[data-declared-notices]')
            click(parent.locator('summary').first)
            check(parent.locator('[data-declared-marks]'))
        views.append(dict(width=width,status=status,market=market,profit=profit,positionPct=position,display=expected,exposure=exposure,
                          mark=mark if status!='empty' else None,revision=book['declarationRevision']))
    post('capital',capital=10000)

    def add(r,cost):
        post('add',item=dict(code=r['code'],name=r['name'],cost=cost,shares=100,locked=True,mute=True))
    if '--pending' in sys.argv:
        add(stock,stock['price'])
        inspect(*pages[0],'pending',None,None)
        inspect(*pages[0],'valued',4517,0)
        assert views[0]['revision']==views[1]['revision']
    else:
        inspect(*pages[0],'empty',0,0)
        add(stock,stock['preClose'])
        assert stock['preClose']==45.6 and stock['price']==45.17 and stock['priceBasis']=='unadjusted'
        inspect(*pages[0],'valued',4517,-43)
        post('update',code=stock['code'],data=dict(cost=stock['price']))
        inspect(*pages[1],'valued',4517,0)
        add(missing,missing['price'])
        inspect(*pages[1],'incomplete',None,None)
    assert not errors and not events.read_text(),errors
    return dict(inputHash=hashlib.sha256(raw).hexdigest(),quoteAt=stock['quoteAt'],views=views,
                notifications=0,omittedForControl=missing['code'],scope='isolated manual book, historical prices, no live risk confirmation')
if __name__=='__main__':main(verify,prepare)

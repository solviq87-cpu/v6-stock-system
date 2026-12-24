"""Exercise one closed-session stock through the native entry, using only a fresh test tenant."""
import re
import time
from collections import Counter

from playwright.sync_api import expect


def check(browser, base, password):
    page=browser.new_page(service_workers='block',viewport=dict(width=1440,height=940))
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)[:120]))
    page.set_default_timeout(30000)
    def button(label):
        return page.get_by_role('button',name=label,exact=True).first
    def go(route):
        page.goto(base+'/nova/index.html#/'+route)
    go('opportunities/matches')
    page.locator('input[name=password]').first.fill(password)
    with page.expect_response(base+'/api/lock/setup') as auth:
        button('创建口令并进入绯曜').click()
    assert auth.value.json()['ok']
    headers={'Authorization':'Bearer '+auth.value.json()['token']}
    def get(path):
        return page.request.get(base+'/api/'+path,headers=headers).json()
    for _ in range(120):
        state=get('state')
        if state.get('closeScan'):break
        time.sleep(1)
    meta=state['closeScan']
    day,snapshot=meta['day'],meta['snapshotId']
    assert state['authenticated'] and state['marketClock']['trading'] is False
    assert meta['historicalOnly'] and not meta['canTrade'] and not meta['fullMarketVerified']
    report=dict(day=day,snapshotId=snapshot,counts=meta['counts'],chartable=meta['chartable'],paths=[])
    for width,kind,route,api in [(1440,'matches','opportunities/matches','v6/matches'),
                                  (390,'scores','lab/strategies','strategy/dashboard')]:
        page.set_viewport_size(dict(width=width,height=930))
        with page.expect_response(lambda r:'/api/'+api+'?scope=close' in r.url) as loaded:
            if width==1440:page.reload()
            else:go(route)
        payload=loaded.value.json()
        assert payload['snapshotId']==snapshot
        first=payload['items'][0]
        code=first['code']
        panel=page.locator('[data-close-scan="'+kind+'"]').first
        target=panel.locator('details').first
        expect(target.locator('summary')).to_contain_text(code)
        target.locator('summary').click()
        with page.expect_response(lambda r:'/api/analyze?' in r.url and 'snapshot=' in r.url) as analysis:
            target.get_by_text('查看个股',exact=True).click()
        detail=analysis.value.json()
        review=detail['fourteenReview']
        assert detail['code']==code and detail['closeSnapshotId']==snapshot and detail['asOf']==day
        assert detail['currentQuote']['price']==first['price'] and review['canTrade'] is False
        assert len(review['items'])==14 and review['quoteRecordId']==detail['currentQuote']['quoteRecordId']
        expect(page.locator('#metaKline')).to_contain_text('实报成交额')
        expect(page.locator('#outBasis')).to_contain_text('/14')
        with page.expect_response(lambda r:'/api/research/strategy36?' in r.url and 'snapshot=' in r.url) as result:
            page.get_by_text('复核 '+day+' 的 36 条规则',exact=True).click()
        rules=result.value.json()
        assert rules['closeSnapshotId']==snapshot and rules['result']['quoteRecordId']==review['quoteRecordId']
        expect(page.locator('[data-rule]')).to_have_count(36)
        states=Counter(x['status'] for x in rules['result']['evaluations'])
        assert sum(states.values())==36
        report['paths'].append(dict(width=width,pool=kind,code=code,price=first['price'],quoteAt=first['quoteAt'],
            snapshot=detail['closeSnapshotId'],receipt=review['quoteRecordId'],fourteen=len(review['items']),states=states))
    go('pulse/stock')
    button('查找证券').click()
    page.locator('.fy-command-layer input[type=search]').fill(first['name'])
    with page.expect_response(lambda r:'/api/kline?' in r.url and 'snapshot=' in r.url) as chart:
        button(first['name']+' / '+code).click()
    assert chart.value.json()['closeSnapshotId']==snapshot
    page.locator('[data-detail-tab=analysis]').click()
    with page.expect_response(lambda r:'/api/analyze?' in r.url and 'snapshot=' in r.url) as search:
        button('读取分析').click()
    assert search.value.json()['fourteenReview']['quoteRecordId']==review['quoteRecordId']
    expect(page.get_by_text('查看同批策略与证据',exact=True)).to_be_visible()
    page.locator('[data-detail-tab=marks]').click()
    page.get_by_label('标记交易日').fill(day)
    with page.expect_response(lambda r:'/api/kline-marks?' in r.url and 'snapshot=' in r.url) as marked:
        button('读取原始标记').click()
    marks=marked.value.json()
    assert marks['ok'] and marks['code']==code and marks['asOf']==day and marks['closeSnapshotId']==snapshot
    assert marks['canTrade'] is False and marks['historicalOnly'] is True and marks.get('focus')
    report['marks']=dict(code=code,day=day,snapshot=snapshot,historicalOnly=True)
    page.locator('[data-detail-tab=evidence]').click()
    with page.expect_response(lambda r:'/fast-stock-moves/watch' in r.url and r.request.method=='POST') as watch:
        button('加入自选监控').click()
    assert [x['code'] for x in watch.value.json()['items']]==[code]
    go('opportunities/movement')
    page.get_by_text('自选监控',exact=True).first.click()
    expect(page.get_by_role('button',name=re.compile('移除 .*'+code)).first).to_be_visible()
    report['watch']=code
    # A declaration in a blank local book tests persistence, not a transaction.
    go('assets/holdings')
    expect(page.locator('.fy-signal-declared-book').first).to_contain_text('暂无手工申报持仓')
    book=get('holdings?view=declared')
    assert book['items']==[] and book['valuationStatus']=='empty' and book['brokerVerified'] is False
    report['initialBook']=dict(records=0,valuationStatus='empty')
    button('记录持仓').click()
    form=page.locator('form').filter(has_text='记录一笔持仓')
    for field,value in [('code',code),('name',first['name']),('cost',first['price']),('shares',100)]:
        form.locator('[name='+field+']').fill(str(value))
    with page.expect_response(lambda r:r.url==base+'/api/holdings' and r.request.method=='POST') as add:
        button('加入资产簿').click()
    assert add.value.json()['ok']
    with page.expect_response(lambda r:'/api/holdings?view=declared' in r.url) as readback:
        page.reload()
    book=readback.value.json()
    expect(page.locator('.fy-signal-declared-book').first).to_contain_text(code)
    assert book['brokerVerified'] is False and book['canTrade'] is False and len(book['items'])==1
    item=book['items'][0]
    assert item['code']==code and item['shares']==100 and item['cost']==first['price']
    report['book']=dict(code=code,shares=100,cost=item['cost'],brokerVerified=False,temporary=True)
    assert get('state')['closeScan']['snapshotId']==snapshot and not errors,errors
    return report

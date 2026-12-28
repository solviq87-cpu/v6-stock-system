"""MD11, C29. Compare two independent clients with the archived Tencent observation."""
import json
import os
from pathlib import Path
from verify_rules116 import independent, prepare, wait_for_scan, local_pair, main, expect


def verify(browser, base, password, root):
    edit, touch, token, *_ = local_pair(browser,base,password)
    scan = wait_for_scan(edit,base,token)['closeScan']
    day, snapshot = scan['day'], scan['snapshotId']
    data = json.loads((Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(day+'.json')).read_bytes())
    code = '600797'
    q, = [r for r in data['snapshot']['stocks'] if r['code']==code]
    original = {k:q[k] for k in ('code','tradeDate','price','quoteAt','receivedAt')}
    events = root/'wash-events'
    events.write_text('')
    views = []
    expect.set_options(timeout=15000)
    for p,path in [(edit,'/'),(touch,'/m')]:
        errors = []
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        p.goto(base+path,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('编辑身份')
        p.locator('#searchBtn').click()
        p.locator('#searchInput').fill(code)
        with p.expect_response(base+'/api/analyze?*') as a, p.expect_response(base+'/api/kline?*') as k:
            p.locator('#searchResults [data-stock]').filter(has_text=code).first.click()
        analysis, chart = a.value.json(), k.value.json()
        expect(p.locator('#stockMeta')).to_contain_text(snapshot)
        expect(p.locator('#chartReadout')).to_contain_text(day)
        receipt = analysis['quoteRecordId']
        def compare(d):
            assert all(d[key]==value for key,value in original.items())
            assert d['quoteRecordId']==receipt
        for response in [analysis,chart]:
            assert response['closeSnapshotId']==snapshot and response['historicalOnly']
            compare(response['currentQuote'])
        assert chart['rows'][-1]['close']==q['price']
        if p is touch:
            p.locator('#bottomMore').click()
        target = p.locator(('#sideDrawer' if p is touch else '.desk-groups')+' [data-anchor=card-C29]').first
        group = target.locator('xpath=../..')
        if 'open' not in group.get_attribute('class'):
            group.locator('.dgroup-head').first.click()
        target.click()
        box = p.locator('#cardData-C29')
        load = p.locator('[data-card-load=C29]')
        endpoint = base+'/api/research/strategy36?*'
        with p.expect_response(endpoint) as read:
            load.click()
        rules = read.value.json()
        compare(rules['result']['evidence'])
        rows = independent(rules,code,scan)
        expect(box).to_contain_text(receipt)
        expect(box.locator('details[data-rule]')).to_have_count(36)
        field = 'receivedAt' if p is touch else 'price'
        def mismatch(route):
            response = route.fetch()
            changed = response.json()
            changed['result']['evidence'][field] += 1
            route.fulfill(response=response,json=changed)
        p.route(endpoint,mismatch,times=1)
        load.click()
        expect(box).to_contain_text('规则与所选个股的报价凭据不一致')
        expect(box.locator('details[data-rule]')).to_have_count(0)
        load.click()
        expect(box).to_contain_text(receipt)
        expect(box.locator('details[data-rule]')).to_have_count(36)
        assert not errors,errors
        views.append(dict(entry=path,width=p.viewport_size['width'],receipt=receipt,
                          criteria=sum(len(r['checks']) for r in rows.values()),rules=len(rows),
                          rejectedControl=field,restored=True))
    assert views[0]['receipt']==views[1]['receipt'] and not events.read_text()
    return dict(snapshot=snapshot,original=original,views=views,historicalOnly=True,notifications=0)


if __name__=='__main__':
    main(verify,prepare)

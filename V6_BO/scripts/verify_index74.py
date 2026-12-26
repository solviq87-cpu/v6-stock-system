"""MD31. One native Tencent read per role, then local negative controls on the original disclosure."""
from copy import deepcopy
from playwright.sync_api import expect
from verify_brief58 import main, local_pair


def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    url=base+'/api/reference-indexes'
    events=root/'wash-events'
    events.write_text('')
    report={'live':False,'localNegativeControls':[]}
    for role,page in [('edit',editor),('view',viewer)]:
        key=token if role=='edit' else visitor
        page.add_init_script("localStorage.setItem('qd_device','"+key+"');localStorage.setItem('qd_role','"+role+"')")
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.goto(base+'/nova/index.html#/pulse/market-overview',wait_until='domcontentloaded')
        toggle=page.get_by_text('查看四大指数原始回执',exact=True)
        rows=page.locator('.fy-index-receipt-row')
        with page.expect_response(url) as response:
            toggle.click()
        raw=response.value.json()
        assert raw['ok'] and not raw['missing'] and not raw['rejected']
        expect(rows).to_have_count(4)
        text=rows.all_inner_texts()
        assert [r['code'] for r in raw['items'].values()]==['sh000001','sz399001','sz399006','sh000688']
        for row,line in zip(raw['items'].values(),text):
            assert row['name'] in line and format(row['price'],',.2f') in line
            assert row['quoteStatus']=='stale' and '仅作历史参考' in line
        report[role]=dict(response=raw,lines=text)
        toggle.click()
        changed=deepcopy(raw)
        if role=='edit':
            changed['items']['duplicate']=dict(raw['items']['sh'],price=1)
        else:
            changed['items']['sh']['code']='sz000001'
        page.route(url,lambda route:route.fulfill(json=changed),times=1)
        page.wait_for_timeout(5100)
        with page.expect_response(url):
            toggle.click()
        expect(rows).to_have_count(3)
        isolated=rows.all_inner_texts()
        assert isolated==text[1:]
        report['localNegativeControls'].append(dict(role=role,case='duplicate' if role=='edit' else 'wrong-exchange',
                                                   retained=isolated))
        page.close()
    assert not events.read_text()
    return report


if __name__=='__main__':
    main(verify)

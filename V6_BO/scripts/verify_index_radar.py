import json
import secrets


def check(browser,page,base,password,token):
    edit={'Origin':base,'Authorization':'Bearer '+token}
    viewer=secrets.token_hex(18)
    assert page.request.post(base+'/api/lock/setup',headers=edit,
        data=dict(role='view',password=viewer,currentPassword=password)).json()['ok']
    pending=page.request.post(base+'/api/lock/unlock',data=dict(role='view',password=viewer,fp='FAYO_QA_INDEX')).json()
    assert page.request.post(base+'/api/lock/pending-approve',headers=edit,data=dict(req=pending['req'],allow=True)).json()['ok']
    visitor=page.request.get(base+'/api/lock/pending-status?req='+pending['req']).json()['token']
    out={}
    for role,key,width in [('view',visitor,390),('edit',token,1440)]:
        tab=browser.new_page(service_workers='block',viewport=dict(width=width,height=890))
        tab.set_default_timeout(15000)
        tab.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        tab.goto(base+'/nova/index.html#/pulse/sectors')
        toggle=tab.get_by_text('查看四大指数原始回执',exact=True)
        rows=tab.locator('.fy-index-receipt-row')
        toggle.wait_for()
        assert (tab.get_by_text('刷新专项数据',exact=True).count()>0)==(role=='edit')
        def read():
            with tab.expect_response('**/api/reference-indexes') as response:
                toggle.click()
            raw=response.value.json()
            rows.nth(3).wait_for()
            actual=rows.all_inner_texts()
            assert raw['ok'] and not raw['missing'] and len(actual)==4
            for text,row in zip(actual,raw['items'].values()):
                assert row['name'] in text and format(row['price'],'.2f') in text.replace(',','') and '到达时已过期' in text and '昨收' in text,text
            return actual
        first=read()
        toggle.click()
        tab.wait_for_timeout(5100)
        tab.route('**/api/reference-indexes',lambda r:r.abort(),times=1)
        toggle.click()
        tab.get_by_text('本次未取得可核对指数',exact=False).first.wait_for()
        assert not rows.count()
        toggle.click()
        recovered=read()
        assert [t.split('源端')[0] for t in first]==[t.split('源端')[0] for t in recovered]
        out[role]=dict(width=width,cleared=True,recovered=recovered)
        tab.close()
    return out

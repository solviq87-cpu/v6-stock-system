"""Read the original provider once and check only same-snapshot historical evidence on failure."""
import json,sys
from verify_pages85 import prepare,wait_for_scan,main,local_pair,expect


def verify(browser,base,password,root):
    page,view,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    clean='--standalone' in sys.argv
    if not clean:
        state=wait_for_scan(page,base,token)
        meta=state['closeScan']
        breadth=state['localCloseBreadth']
    url=base+'/api/research/eastmoney-breadth'
    assert page.request.post(url,headers=origin,data={}).json()['locked']
    assert page.request.post(url+'?scope=all',headers=headers,data={}).status==400
    assert view.request.post(url,headers=dict(origin,Authorization='Bearer '+visitor),data={}).json()['locked']
    assert page.request.post(url,headers=headers,data={'scores':[]}).status==400
    assert page.request.get(url,headers=headers).status==405
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/lab/desk',wait_until='domcontentloaded')
    button=page.get_by_role('button',name='读取市场宽度',exact=True)
    expect(button).to_be_visible(timeout=15000)
    page.on('dialog',lambda d:d.accept())
    if clean:
        bench=page.locator('.fy-signal-research-bench').filter(has=button)
        scope=bench.locator('[data-research-state]')
        page.route(url,lambda route:route.abort('internetdisconnected'),times=1)
        button.click()
        expect(scope).to_have_attribute('data-research-state','error')
        expect(bench.locator('.fy-signal-research-output > *')).to_have_count(0)
        expect(button).to_be_enabled()
    with page.expect_response(url,timeout=135000) as pending:
        button.click()
    response=pending.value
    result=response.json()
    assert 'no-store' in response.headers['cache-control']
    out=dict(viewerDenied=True,invalidBody=400,method=405,provider=result,notifications=0)
    if clean:
        out.update(anonymousDenied=True,invalidScope=400,interruption='browser injected before transport',
                   retryHttp=response.status,cacheControl=response.headers['cache-control'])
        expect(button).to_be_enabled()
        assert response.status==200 and result['verifiedLive'] is False
        if result.get('sourceFailed')=='eastmoney-breadth':
            assert result['ok'] is False and 'breadth' not in result
            expect(scope).to_have_attribute('data-research-state','error')
            expect(bench.locator('output')).to_have_text(result['error'])
            expect(bench.locator('.fy-signal-research-output > *')).to_have_count(0)
        else:
            assert result['ok'] and result['snapshotMetadata']['verifiedLive'] is False
            expect(bench.locator('.fy-signal-research-output')).not_to_be_empty()
        out['providerAvailable']=result['ok']
    elif result.get('sourceFailed')=='eastmoney-breadth':
        assert result['ok'] is False and result['verifiedLive'] is False
        expect(page.get_by_text('历史收盘宽度 · '+breadth['day'],exact=True)).to_be_visible()
        expect(page.get_by_text(result['error'],exact=True).first).to_be_visible()
        panel=page.get_by_text('历史收盘宽度 · '+breadth['day'],exact=True).locator('..')
        text=panel.inner_text().replace(',','')
        assert all(str(breadth[k]) in text for k in ('adv','flat','dec','observed','total','source')),text
        assert meta['snapshotId'] in text and not meta['decisionUsable']
        out.update(close=breadth,snapshot=meta['snapshotId'],historicalOnly=True)
    else:
        assert result['ok'] and result.get('snapshotMetadata'),result
    assert not events.read_text()
    return out


if __name__=='__main__':
    main(verify,None if '--standalone' in sys.argv else prepare)

"""RT088. Abort before transport, recover the actual pre-existing C26 archive without a POST retry."""
import hashlib,json
from verify_pages85 import main,prepare,wait_for_scan,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    scan=wait_for_scan(editor,base,token)['closeScan']
    events=root/'wash-events'
    events.write_text('')
    dest=root/'observations'
    def hashes():
        return {f.relative_to(dest):hashlib.sha256(f.read_bytes()).hexdigest() for f in dest.rglob('*') if f.is_file()}
    before=hashes()
    record=json.loads(next((dest/'600884').glob('*/000001.json')).read_bytes())
    digest=record['observationHash']
    api=base+'/api/research/strategy36/observe'
    read=base+'/api/research/stock-observations?symbol=600884&provider=tencent'
    denied=[]
    for h in (origin,dict(origin,Authorization='Bearer '+visitor)):
        r=viewer.request.post(api,headers=h,data={'symbol':'600884'})
        assert (r.json().get('locked') or r.status==403) and 'result' not in r.json()
        denied.append('locked')
    for method,suffix,payload,status in [('GET','',None,405),('POST','?symbol=600036',{'symbol':'600884'},400),
                                          ('POST','',{'symbol':'600884','historyDays':0},422)]:
        r=editor.request.fetch(api+suffix,method=method,headers=headers,data=payload)
        assert r.status==status and not r.json()['ok'] and 'result' not in r.json()
        denied.append(status)
    views=[]
    for width in (1440,390):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=910),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/strategies',wait_until='domcontentloaded')
        page.get_by_label('研究股票',exact=True).fill('600884')
        calls=[]
        def stop(route):
            calls.append(route.request.post_data_json['symbol'])
            route.abort('connectionfailed')
        page.route(api,stop)
        capture=page.get_by_role('button',name='采集并检验所选股票',exact=True)
        expect(capture).to_be_enabled()
        capture.click()
        expect(page.get_by_text('600884 采集回执未确认',exact=False).first).to_be_visible()
        expect(capture).to_be_enabled()
        page.goto(base+'/nova/index.html#/lab/sources',wait_until='domcontentloaded')
        button=page.get_by_role('button',name='核对原始历史',exact=True)
        section=page.locator('.fy-signal-research-bench').filter(has=button)
        section.locator('input[placeholder="六位证券代码"]').first.fill('600884',timeout=6000)
        section.locator('select').filter(has=page.locator('option[value="sina"]')).first.select_option('tencent',timeout=6000)
        with page.expect_response(read,timeout=15000) as result:button.click()
        x=result.value.json()['result']
        assert x['observation']['observationHash']==digest and x['history']['archiveReadOnly']
        assert x['stock']['bars']==record['stock']['bars'] and not x['canTrade'] and not x['canNotify']
        expect(section).to_contain_text(digest)
        assert calls==['600884'] and hashes()==before and not events.read_text()
        views.append(dict(width=width,failedPosts=len(calls),readOnly=True,hash=digest,bars=len(x['stock']['bars'])))
        page.close()
    return dict(views=views,snapshot=scan['snapshotId'],denied=denied,unchanged=True,notifications=0,
                scope='transport-aborted-before-dispatch',physicalDevice=False)

if __name__=='__main__':main(verify,prepare)

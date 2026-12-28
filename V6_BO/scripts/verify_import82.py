"""C28. Exercise the sealed industry import with damaged transport controls."""
from verify_brief58 import main,local_pair
from datetime import datetime,timezone,timedelta
from playwright.sync_api import expect
import json,os,hashlib

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    api=base+'/api/research/order-account'
    with open(os.environ['V6_REVIEW_POOL_FILE']) as f:
        report=json.load(f)['result']
    now=datetime.now(timezone.utc)
    assert report['receivedAt']<=now.timestamp()*1000
    sectors={r['symbol']:r['industry'] for r in report['sealed']['records'] if r.get('industry')}
    digest=hashlib.sha256(json.dumps(sectors,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
    stamp=now.isoformat(timespec='milliseconds')
    day=now.astimezone(timezone(timedelta(hours=8))).date().isoformat()
    entry=dict(schemaVersion=1,source='imported',kind='sector',provider='本地东财封板行业摘录',
               version='close-'+report['day'],sourceRecordId=digest,tradeDate=day,publishedAt=stamp,knownAt=stamp,
               classificationAsOf=report['day'],sectors=sectors)
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    writes=[]
    page.on('request',lambda r:writes.append(r.post_data_json['accountId']) if r.url==api and r.method=='POST' and r.post_data_json['action']=='import-risk-evidence-batch' else None)
    url=base+'/nova/index.html#/assets/authority'
    viewer.add_init_script("localStorage.setItem('qd_device',"+json.dumps(visitor)+");localStorage.setItem('qd_role','view')")
    private=[]
    viewer.on('request',lambda r:private.append(r.method) if r.url.startswith(api) else None)
    viewer.goto(url)
    expect(viewer.locator('main')).to_contain_text('这是你的私人工作区')
    expect(viewer.locator('input[name=evidence]')).to_have_count(0)
    page.goto(url)
    page.get_by_text('补充账户结算或风险凭据（可选）',exact=True).click()
    def read(key):
        return page.request.get(api,headers=headers,params=dict(accountId=key,view='read')).json()['result']
    def select(records):
        page.locator('input[name=evidence]').set_input_files(dict(name='sector.json',mimeType='application/json',buffer=json.dumps(records,ensure_ascii=False).encode()))
    def button(name):
        return page.get_by_role('button',name=name,exact=True).first
    upload=button('导入已预检证据')
    check=button('预检文件')
    results=[]
    for key,stage,width in [('pool','import-risk-evidence-batch',1440),('pre','read',390)]:
        page.set_viewport_size(dict(width=width,height=900))
        page.locator('select[name=accountId]').select_option(key)
        initial=read(key)
        select([entry])
        check.click()
        expect(upload).to_be_enabled()
        held=[]
        def hold(route):
            if route.request.post_data_json['action']!='preview-risk-evidence-import':
                return route.continue_()
            held.append((route,route.fetch()))
        page.route(api,hold,times=2)
        check.click()
        for _ in range(100):
            if held:
                break
            page.wait_for_timeout(50)
        route,response=held.pop()
        assert response.json()['result']['imported']==1
        select([dict(entry,tradeDate='bad')])
        expect(upload).to_be_disabled()
        check.click()
        expect(page.locator('main')).to_contain_text('时点无效')
        with page.expect_response(lambda r:r.url==api and r.request.post_data_json['action']=='preview-risk-evidence-import'):
            route.fulfill(response=response)
        page.evaluate("() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))")
        expect(page.locator('main')).to_contain_text('时点无效')
        expect(upload).to_be_disabled()
        assert read(key)['revision']==initial['revision']
        select([entry])
        check.click()
        expect(upload).to_be_enabled()
        upload.click()
        damaged=[]
        def corrupt(route):
            if route.request.post_data_json['action']!=stage:
                return route.continue_()
            response=route.fetch()
            data=response.json()
            assert data['ok'] and data['result']['riskEvidence'][0]==entry
            del data['result']['riskEvidence'][0]['sectors'][next(iter(sectors))]
            damaged.append(stage)
            route.fulfill(response=response,json=data)
        page.route(api,corrupt)
        button('确认执行').click()
        expect(page.locator('main')).to_contain_text('导入结果未确认')
        expect(page.locator('main')).not_to_contain_text('已导入 1 条')
        page.unroute(api,corrupt)
        assert damaged==[stage]
        current=read(key)
        assert current['riskEvidence']==[entry] and current['revision']==initial['revision']+1
        check.click()
        expect(page.locator('main')).to_contain_text('无需重复导入')
        expect(upload).to_be_disabled()
        assert read(key)['fingerprint']==current['fingerprint']
        results.append(dict(account=key,width=width,corrupted=stage,revision=current['revision'],duplicateDisabled=True))
        if key=='pool':
            page.reload()
            page.get_by_text('补充账户结算或风险凭据（可选）',exact=True).click()
    assert not private and writes==['pool','pre'] and not events.read_text()
    return dict(scope='disposable-paper-only',sourceId=digest,sourceDay=report['day'],members=len(sectors),localPublishedAt=stamp,
                rows=results,writes=writes,notifications=0,latePreviewIgnored=True,viewerPrivateRequests=len(private))

if __name__=='__main__':
    main(verify)

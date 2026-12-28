"""FN040, FN041, FN042, FN044–046. Open from the frozen menus, in disposable accounts only."""
from zoneinfo import ZoneInfo
from verify_brief58 import main,local_pair
from datetime import datetime,timezone,timedelta
from playwright.sync_api import expect
import json,os,hashlib
from pathlib import Path

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    api=base+'/api/research/order-account'
    report=json.loads((Path(os.environ['FAYO_DATA_ROOT'])/'review2133/reports/2026-12-21.json').read_bytes())
    now=datetime.now(timezone.utc)
    assert report['receivedAt']<=now.timestamp()*1000
    sectors={r['symbol']:r['industry'] for r in report['sealed']['records'] if r.get('industry')}
    digest=hashlib.sha256(json.dumps(sectors,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
    stamp=now.isoformat(timespec='milliseconds')
    day=now.astimezone(timezone(timedelta(hours=8))).date().isoformat()
    entry=dict(schemaVersion=1,source='imported',kind='sector',provider='本地东财封板行业摘录',
               version='close-'+report['day'],sourceRecordId=digest,tradeDate=day,publishedAt=stamp,knownAt=stamp,
               classificationAsOf=report['day'],sectors=sectors)
    mobile=browser.new_page(has_touch=True,is_mobile=True,service_workers='block')
    for p,key,role in [(viewer,visitor,'view'),(page,token,'edit'),(mobile,token,'edit')]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.set_default_timeout(14000)
    def menu(p,width,id):
        p.set_viewport_size(dict(width=width,height=944))
        p.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
        if width==390:p.locator('#bottomMore').click()
        target=p.locator(('#sideDrawer' if width==390 else '.desk-groups')+' [data-anchor=card-'+id+']').first
        group=target.locator('xpath=../..')
        if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
        target.click()
    def read(key):
        return page.request.get(api,headers=headers,params=dict(accountId=key,view='read')).json()['result']
    private=[]
    viewer.on('request',lambda r:private.append(r.method) if r.url.startswith(api) else None)
    menu(viewer,390,'C27')
    for id in ['C27','C28']:
        expect(viewer.locator('#card-'+id+' a')).to_have_count(0)
        viewer.locator('[data-card-load='+id+']').click()
        expect(viewer.locator('#cardData-'+id)).to_contain_text('仅限编辑身份')
    assert not private
    views=[]
    requests={}
    def observe(request):
        if request.url==api and request.method=='POST':
            body=request.post_data_json
            requests.setdefault(body['action'],body)
    def capture(action):
        return page.expect_response(lambda r:r.url==api and r.request.method=='POST' and r.request.post_data_json.get('action')==action)
    for width in [1440,390]:
        if width==390:page=mobile
        page.on('request',observe)
        menu(page,width,'C27')
        page.get_by_role('link',name='读取主账户与拒单审计').click()
        main=page.locator('main')
        select=main.locator('select[name=accountId]')
        expect(select).to_be_visible()
        for key in ['pool','pre']:
            select.select_option(key)
            before=read(key)
            with capture('read') as book,capture('reconcile') as check:
                main.get_by_role('button',name='读取账户',exact=True).click()
            data=book.value.json()['result']
            rec=check.value.json()['result']
            assert all(r.value.request.post_data_json['accountId']==key for r in (book,check))
            assert data['fingerprint']==before['fingerprint'] and data['revision']==rec['accountRevision']
            cash=main.locator('[data-authority-cash=verified]')
            expect(cash).to_be_visible()
            lines=cash.inner_text().splitlines()
            assert lines[1]==f"¥ {data['account']['cash']:,.2f}" and lines[3]=='¥ 0.00' and lines[5]==lines[1]
            assert lines[7]==str(data['revision']) and rec['internallyConsistent']
            assert not rec['completeExternalReconciliation']
            with capture('audit') as audit:
                main.get_by_role('button',name='读取拒单审计',exact=True).click()
            result=audit.value.json()['result']
            assert result['verified'] and result['total']==0 and result['events']==[]
            assert audit.value.request.post_data_json==dict(action='audit',accountId=key,pagination=dict(limit=100,afterSequence=0))
            expect(main).to_contain_text('审计记录 0 条 · 本页 0 条')
            assert read(key)['fingerprint']==before['fingerprint']
            views.append(dict(width=width,account=key,revision=data['revision'],fingerprint=data['fingerprint'],
                              display=lines,cash=data['account']['cash'],auditTotal=result['total']))
        other=read('pre')
        select.select_option('pool')
        initial=read('pool')
        main.get_by_role('button',name='读取账户',exact=True).click()
        expect(main.locator('[data-authority-cash=verified]')).to_be_visible()
        cap=main.locator('input[name=maxSectorPct]')
        target=25 if width==1440 else 26
        cap.fill(str(target))
        main.get_by_role('button',name='预览风险配置').click()
        dialog=page.get_by_role('alertdialog',name='保存账户风险边界')
        expect(dialog).to_contain_text('目标 pool')
        expect(dialog).to_contain_text('→ '+str(target))
        assert read('pool')['fingerprint']==initial['fingerprint']
        with capture('configure') as change:
            dialog.get_by_role('button',name='确认执行').click()
        expect(main).to_contain_text('已回读账户版本 '+str(initial['revision']+1))
        updated=read('pool')
        assert updated['riskPolicy']['maxSectorPct']==target and updated['revision']==initial['revision']+1
        assert change.value.json()['result']['fingerprint']==updated['fingerprint']
        print(width,'configured',target,flush=True)
        menu(page,width,'C28')
        page.get_by_role('link',name='策略跟踪证据预检').click()
        expect(select).to_have_value('pool')
        def status():
            main.locator('input[name=tradeDate]').fill(day)
            main.locator('input[name=symbol]').fill('000573')
            with capture('risk-evidence-status') as query:
                main.get_by_role('button',name='核对所需证据').click()
            result=query.value.json()['result']
            assert result['paperOnly'] and not result['verifiedLive'] and result['symbol']=='000573' and result['tradeDate']==day
            assert result['accountRevision']==read('pool')['revision']
            expect(main).to_contain_text('当前规则所需证据齐备' if result['evidenceReady'] else '证据不完整')
            expect(main).to_contain_text('pool · 000573 · '+day)
            expect(main).to_contain_text('账户版本 '+str(result['accountRevision']))
            return result['evidenceReady']
        ready=status()
        main.locator('input[name=evidence]').set_input_files(dict(name='industry.json',mimeType='application/json',buffer=json.dumps([entry]).encode()))
        check=main.get_by_role('button',name='预检文件',exact=True)
        upload=main.get_by_role('button',name='导入已预检证据',exact=True)
        with capture('preview-risk-evidence-import') as preview:check.click()
        assert preview.value.json()['result']['previewOnly']
        assert read('pool')['fingerprint']==updated['fingerprint']
        if width==1440:
            assert not ready
            expect(upload).to_be_enabled()
            upload.click()
            with capture('import-risk-evidence-batch') as imported:
                page.get_by_role('button',name='确认执行',exact=True).click()
            expect(main).to_contain_text('已导入 1 条')
            assert imported.value.json()['result']['revision']==updated['revision']+1
            expect(main).not_to_contain_text('pool · 000573 · '+day)
            check.click()
        expect(main).to_contain_text('无需重复导入')
        expect(upload).to_be_disabled()
        after=read('pool')
        assert after['riskEvidence']==[entry] and after['revision']==updated['revision']+int(width==1440)
        assert status() and read('pre')['fingerprint']==other['fingerprint']
        views[-2].update(cap=target,configured=updated['revision'],readyBefore=ready,readyAfter=True,
                         finalRevision=after['revision'],finalHash=after['fingerprint'],duplicateDisabled=True)
    assert set(requests)>={'read','audit','configure','preview-risk-evidence-import','import-risk-evidence-batch','risk-evidence-status','reconcile'}
    denied={}
    def fingerprints():return [read(k)['fingerprint'] for k in ['pool','pre']]
    prior=fingerprints()
    for action,body in requests.items():
        denied[action]=[]
        for auth in [origin,dict(origin,Authorization='Bearer '+visitor)]:
            response=viewer.request.post(api,headers=auth,data=body)
            obj=response.json()
            assert not obj.get('ok') and 'result' not in obj and (obj.get('locked') or response.status in [401,403]),(action,response.status,list(obj))
            denied[action].append(response.status)
    assert prior==fingerprints()
    assert not events.read_text()
    return dict(views=views,denied=denied,unchanged=True,notifications=0,privateRequests=len(private),scope='isolated-paper',
                day=day,sourceId=digest,sourceDay=report['day'],members=len(sectors),symbol='000573')


if __name__=='__main__':main(verify)

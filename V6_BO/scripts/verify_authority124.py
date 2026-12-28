"""C27, C28, FN043. Open from the frozen menus, in disposable accounts only."""
from zoneinfo import ZoneInfo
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
    for p,key,role in [(viewer,visitor,'view'),(page,token,'edit')]:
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
    def check_books():
        page.locator('[data-card-load=C27]').click()
        panel=page.locator('#cardData-C27')
        expect(panel).to_contain_text('个人申报持仓')
        print(panel.inner_text()[:380],flush=True)
        for key in ('pool','pre'):
            book=read(key)
            expect(panel).to_contain_text(book['fingerprint'])
            expect(panel).to_contain_text(key+' 同版模拟投影')
        assert '未连接券商' in panel.inner_text()
    menu(page,1440,'C27')
    check_books()
    pool,pre=read('pool'),read('pre')
    page.get_by_role('link',name='机会预选结算').click()
    main=page.locator('main')
    expect(main.locator('select[name=accountId]')).to_have_value('pre')
    fields=main.locator('input[name=settlement]')
    now=datetime.now(ZoneInfo('Asia/Shanghai'))
    settlement=dict(eventId='local-124',actionId='test-124',sourceRecordId='controlled-124',symbol='600000',
                    kind='cash-dividend',source='imported',provider='isolated-test-not-official',
                    effectiveDate=now.strftime('%Y-%m-%d'),publishedAt=(now-timedelta(days=2)).isoformat(timespec='seconds'),
                    expectedQuantity=0,expectedCostBasis=0,cashDelta=10,shareDelta=0,basisDelta=0)
    history=[]
    for case in ['damaged','repeat']:
        fields.set_input_files(dict(name='control.json',mimeType='application/json',buffer=json.dumps(settlement).encode()))
        main.get_by_role('button',name='预览权益结算').click()
        dialog=page.get_by_role('alertdialog',name='导入权益结算')
        expect(dialog).to_be_visible()
        def damage(route):
            if route.request.post_data_json['action']!='read':return route.continue_()
            response=route.fetch()
            data=response.json()
            data['result']['corporateEvents'][0]['cashDelta']=0
            route.fulfill(response=response,json=data)
        if case=='damaged':page.route(api,damage)
        dialog.get_by_role('button',name='确认执行').click()
        if case=='damaged':
            expect(dialog).to_contain_text('结算回执未匹配')
            expect(main).not_to_contain_text('权益结算已入账')
            page.unroute(api,damage)
            dialog.get_by_role('button',name='取消').click()
        else:
            expect(main).to_contain_text('未重复入账')
        current=read('pre')
        assert len(current['corporateEvents'])==1 and current['account']['cash']==pre['account']['cash']+10
        assert current['revision']==pre['revision']+1 and read('pool')['fingerprint']==pool['fingerprint']
        history.append(current['fingerprint'])
    assert len(set(history))==1
    menu(page,390,'C28')
    page.get_by_role('link',name='策略跟踪证据预检').click()
    expect(main.locator('select[name=accountId]')).to_have_value('pool')
    field=main.locator('input[name=evidence]')
    field.set_input_files(dict(name='industry.json',mimeType='application/json',buffer=json.dumps([entry]).encode()))
    check=main.get_by_role('button',name='预检文件',exact=True)
    upload=main.get_by_role('button',name='导入已预检证据',exact=True)
    check.click()
    expect(upload).to_be_enabled()
    upload.click()
    page.get_by_role('button',name='确认执行',exact=True).click()
    expect(main).to_contain_text('已导入 1 条')
    check.click()
    expect(main).to_contain_text('无需重复导入')
    expect(upload).to_be_disabled()
    after=read('pool')
    assert after['riskEvidence']==[entry] and after['revision']==pool['revision']+1
    assert read('pre')['fingerprint']==history[0]
    menu(page,390,'C27')
    check_books()
    expect(page.locator('#cardData-C27')).to_contain_text('成交 0 · 权益结算 1')
    balances=page.request.get(base+'/api/paper',headers=headers).json()['paper']
    audit=balances['pre']['audit']
    assert audit['ok'] and audit['settlementCount']==1 and audit['trades']==0
    assert audit['dCash']==audit['dRealized']==audit['dPos']==0 and audit['realizedCalc']==10
    page.goto(base+'/nova/muse-live.html',wait_until='domcontentloaded')
    expect(page.locator('#pillRole')).to_contain_text('身份：编辑',timeout=25000)
    page.locator('#inCardId').fill('C27')
    page.locator('#btnCard').click()
    page.locator('#outCard a[data-original-card=C27]').click()
    pre_panel=page.locator('main [data-signal-account-kind=ledger][data-signal-account-scope=pre]')
    expect(pre_panel).to_contain_text('权益结算')
    pre_panel.locator('a[href$="focus=settlement-pre"]').click()
    expect(main.locator('select[name=accountId]')).to_have_value('pre')
    main.get_by_role('button',name='读取账户',exact=True).click()
    expect(main.locator('[data-settlement-history]')).to_contain_text('权益结算凭据 · 1 条')
    main.locator('[data-settlement-history] summary').click()
    expect(main.locator('[data-settlement-history]')).to_contain_text(current['corporateEvents'][0]['requestHash'])
    assert read('pre')['fingerprint']==history[0] and read('pool')['fingerprint']==after['fingerprint']
    assert not events.read_text()
    return dict(scope='temporary paper only',settlementControl=True,corruptReadRejected=True,preFingerprints=history,
        museLedgerReadback=True,separateBooks=True,audit=audit,sourceId=digest,sourceDay=report['day'],members=len(sectors),poolFingerprint=after['fingerprint'],
        duplicateDisabled=True,privateRequests=len(private),notifications=0,ledgerWidths=[1440,390])

if __name__=='__main__':main(verify)

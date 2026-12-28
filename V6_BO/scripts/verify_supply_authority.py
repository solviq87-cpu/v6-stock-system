"""Targeted native reads and risk workflow. Only called inside a disposable paper tenant."""
import hashlib
import json
from datetime import datetime,timezone,timedelta
from playwright.sync_api import expect


def verify(page,base,token,report,snapshot):
    api=base+'/api/research/order-account'
    headers={'Origin':base,'Authorization':'Bearer '+token}
    def post(action,account='pool',**kwargs):
        return page.request.post(api,headers=headers,data=dict(accountId=account,action=action,**kwargs))
    def read(account='pool'):
        raw=post('read',account).json()
        assert raw['ok'] and raw['paperOnly'] and not raw['brokerConnected'] and not raw['verifiedLive']
        return raw['result']
    def click(name):
        page.get_by_role('button',name=name,exact=True).first.click()
    def run(action,label):
        with page.expect_response(lambda r:r.url==api and r.request.method=='POST' and r.request.post_data_json['action']==action) as event:
            click(label)
        d=event.value.json()
        assert d['ok'] and d['accountId']=='pool' and d['paperOnly'] and d['brokerConnected'] is False,d.get('error')
        return d['result']
    def confirm(action):
        with page.expect_response(lambda r:r.url==api and r.request.method=='POST' and r.request.post_data_json['action']=='reconcile') as recon:
            result=run(action,'确认执行')
        assert recon.value.json()['result']['accountRevision']==result['revision']
        expect(page.get_by_text('pool · 已回读账户版本 '+str(result['revision']),exact=True)).to_be_visible()
        return result
    # Publish a derived, private classification extract now. Its trade date is
    # the upcoming session. Never claim the original provider's release time.
    now=datetime.now(timezone.utc)
    china=now.astimezone(timezone(timedelta(hours=8)))
    day=(china.date()+timedelta(days=1)).isoformat()
    records=report['sealed']['records']
    sectors={r['symbol']:r['industry'] for r in records if r.get('industry')}
    assert sectors and report['receivedAt']<=now.timestamp()*1000
    symbol=next(iter(sectors))
    stamp=now.isoformat(timespec='milliseconds')
    digest=hashlib.sha256(json.dumps(sectors,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
    entry=dict(schemaVersion=1,source='imported',kind='sector',provider='本地东财封板行业摘录',
               version='close-'+report['day'],sourceRecordId=digest,tradeDate=day,publishedAt=stamp,knownAt=stamp,
               classificationAsOf=report['day'],sectors=sectors)
    page.set_default_timeout(12000)
    page.goto(base+'/nova/index.html#/assets/authority')
    for suffix in ['?accountId=pre','?token=other','?action=audit']:
        assert page.request.post(api+suffix,headers=headers,data=dict(accountId='pool',action='read')).status==400
    assert post('read',token='other').status==400
    before=read()
    other=read('pre')
    assert not before.get('riskEvidence') and not before.get('riskPolicy')
    with page.expect_response(lambda r:r.url==api and r.request.post_data_json.get('action')=='reconcile'):
        assert run('read','读取账户')['fingerprint']==before['fingerprint']
    audit=run('audit','读取拒单审计')
    assert audit['verified'] and audit['total']==len(audit['events'])
    expect(page.get_by_text('已读取拒单审计',exact=True)).to_be_visible()
    page.locator('input[name=maxSectorPct]').fill('25')
    click('预览风险配置')
    configured=confirm('configure')
    rev=configured['revision']
    assert rev==before['revision']+1 and read()['riskPolicy']['maxSectorPct']==25
    form=page.locator('form').filter(has_text='检查证据覆盖')
    form.locator('[name=tradeDate]').fill(day)
    form.locator('[name=symbol]').fill(symbol)
    def status():
        d=run('risk-evidence-status','核对所需证据')
        assert d['tradeDate']==day and d['symbol']==symbol and d['verifiedLive'] is False
        return d
    assert status()['evidenceReady'] is False
    click_summary=page.get_by_text('补充账户结算或风险凭据（可选）',exact=True)
    click_summary.click()
    file=page.locator('input[name=evidence]')
    def select(items):
        file.set_input_files(dict(name='sector.json',mimeType='application/json',buffer=json.dumps(items,ensure_ascii=False).encode()))
    invalid=[entry,dict(entry,tradeDate='bad')]
    select(invalid)
    with page.expect_response(lambda r:r.url==api and r.request.post_data_json.get('action')=='preview-risk-evidence-import') as bad:
        click('预检文件')
    assert bad.value.status==400 and not bad.value.json()['ok']
    assert read()['revision']==rev
    select([entry])
    preview=run('preview-risk-evidence-import','预检文件')
    assert preview['imported']==1 and preview['unchanged']==0 and read()['revision']==rev
    click('导入已预检证据')
    imported=confirm('import-risk-evidence-batch')
    assert imported['revision']==rev+1 and len(imported['riskEvidence'])==1
    coverage=status()
    assert coverage['evidenceReady'] and coverage['checks'][0]['evidenceRefs']==[dict(preview['evidenceRefs'][0],sourceRecordId=digest)]
    expect(page.get_by_text('当前规则所需证据齐备，仍需通过执行风控。',exact=True)).to_be_visible()
    select([entry])
    replay=run('preview-risk-evidence-import','预检文件')
    assert replay['imported']==0 and replay['unchanged']==1
    expect(page.get_by_role('button',name='导入已预检证据')).to_be_disabled()
    assert post('import-risk-evidence-batch',expectedRevision=rev,evidenceList=[entry]).status==400
    assert post('import-risk-evidence-batch',expectedRevision=rev+1,evidenceList=[entry]).json()['result']['revision']==rev+1
    assert post('settle',settlement={},expectedRevision=rev+1).status==400
    assert read()['fingerprint']==imported['fingerprint'] and read('pre')['fingerprint']==other['fingerprint']
    return dict(scope='disposable-paper-only',day=report['day'],snapshot=snapshot,symbol=symbol,
        publishedAt=stamp,queryDay=day,sourceId=digest,members=len(sectors),auditRows=audit['total'],
        revisions=[before['revision'],rev,imported['revision'],replay['accountRevision']],sectorCap=25,
        ready=[False,True],evidenceId=preview['evidenceRefs'][0]['fingerprint'],
        rejected=['invalid-batch','stale-revision','empty-settlement','mixed-session','query-override'],unchangedOther=True,brokerConnected=False)


def verify_supply(page,base,headers,state):
    snap=state['closeScan']['snapshotId']
    page.goto(base+'/nova/index.html#/settings/diagnostics')
    supply=dict(day=state['closeScan']['day'],snapshot=snap,fields=[],routes={},samples=[])
    for code in ['002077','688049']:
        path='/api/research/automatic-evidence'
        url=base+path+'?view=measurements&symbol='+code+'&date='+supply['day']
        first=page.request.get(url,headers=headers).json()
        again=page.request.get(url,headers=headers).json()
        assert first['ok'] and again['result']==first['result'] and again['reuse']['historyAdapterCalls']==0
        result=first['result']
        st=result['statements'];fields=st['fields']
        assert st['snapshotId']==snap and st['symbol']==code and st['knownAt']<=result['asOf']
        assert all(f['availableAt']<=st['knownAt'] and f['code']==code and f['publicationDate']<=st['day'] for f in fields.values())
        counts={k:len(v) for k,v in result['byRule'].items()}
        assert sum(counts.values())==36
        supply['samples'].append(dict(symbol=code,source=result['provider'],barCount=result['barCount'],inputHash=result['inputHash'],byRule=counts,
            fields={k:fields[k] for k in ['roePct','debtAssetsPct','freeCashflow']},knownAt=st['knownAt'],asOf=result['asOf'],historyCalls=again['reuse']['historyAdapterCalls']))
        cards=page.evaluate("""async ({code,headers})=>{
         const {readCardEvidence}=await import('/nova/card-audit.mjs');
         const api=async url=>{const r=await fetch(url,{headers});const data=await r.json();if(!r.ok||data.ok===false)throw Object.assign(Error(),{status:r.status});return data};
         return (await readCardEvidence({code,api,role:'edit',signal:new AbortController().signal,
           onlyPaths:['/api/investment-assistant','/api/research/automatic-evidence']})).cards}""",dict(code=code,headers=headers))
        for card in cards:
            if card['cardId'] in ['C39','C40']:
                for r in card['routes']:
                    if r['path'] in (path,'/api/investment-assistant'):
                        supply['routes'][r['path']]=r['reason'].split(' · ')[0]
                if card['cardId']=='C40':
                    assert any('自由现金流' in f for f in card['facts'])
                    supply['samples'][-1]['facts']=card['facts']
                else:supply['assistantFacts']=card['facts']
    assert supply["routes"]=={path:"已读取","/api/investment-assistant":"已读取"}
    return supply


def check(browser,base,password,report,authority=False):
    import time
    page=browser.new_page(service_workers='block',viewport=dict(width=1440,height=960))
    tok=page.request.post(base+'/api/lock/unlock',data=dict(password=password,role='edit',fp='FAYO_QA_CLOSE')).json()['token']
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(tok)+");localStorage.setItem('qd_role','edit')")
    headers={'Authorization':'Bearer '+tok,'Origin':base}
    for _ in range(120):
        state=page.request.get(base+'/api/state',headers=headers).json()
        if state.get('closeScan'):
            break
        time.sleep(.5)
    assert state['authenticated'] and state['sessionRole']=='edit' and state['closeScan']['day']==report['day']
    if authority:
        return verify(page,base,tok,report,state['closeScan']['snapshotId'])
    return verify_supply(page,base,headers,state)

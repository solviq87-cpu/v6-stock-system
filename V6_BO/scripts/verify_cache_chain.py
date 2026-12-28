import hashlib
import json
import secrets


def check(page,base,password,token,scratch):
    edit={'Origin':base,'Authorization':'Bearer '+token}
    viewer=secrets.token_hex(18)
    assert page.request.post(base+'/api/lock/setup',headers=edit,data=dict(role='view',password=viewer,currentPassword=password)).json()['ok']
    pending=page.request.post(base+'/api/lock/unlock',data=dict(role='view',password=viewer,fp='FAYO_QA_HISTORY')).json()
    assert page.request.post(base+'/api/lock/pending-approve',headers=edit,data=dict(req=pending['req'],allow=True)).json()['ok']
    visitor=page.request.get(base+'/api/lock/pending-status?req='+pending['req']).json()['token']
    view={'Origin':base,'Authorization':'Bearer '+visitor}
    codes=['000586','002045']
    actions={'cache-scan':'内存形态扫描','cache-ledger':'内存账本实验','disk-save':'保存指定历史到磁盘','disk-scan':'磁盘形态扫描','disk-ledger':'磁盘账本实验'}
    root=base+'/api/research/'
    for path in actions:
        url=root+path
        for auth in [view,{'Origin':base}]:
            res=page.request.post(url,headers=auth,data=dict(codes=codes))
            assert res.json().get('locked') or res.status==403,path
        assert page.request.get(url,headers=edit).status==405,path
        assert page.request.post(url,headers=edit,data=dict(codes=['x'])).json()['ok'] is False
    page.set_viewport_size(dict(width=390,height=860))
    page.goto(base+'/nova/index.html#/lab/backtest')
    bench=page.locator('.fy-signal-research-bench').filter(has_text='服务端历史库').first
    bench.get_by_placeholder('600519,000001',exact=True).fill(','.join(codes),timeout=15000)
    output=bench.locator('.fy-signal-research-output').first
    def run(path,label):
        if path=='disk-save':page.once('dialog',lambda d:d.accept())
        with page.expect_response(root+path,timeout=40000) as reply:
            bench.get_by_role('button',name=label,exact=True).click(timeout=8000)
        data=reply.value.json()
        assert data['ok'] and data['verifiedLive'] is False,path
        assert reply.value.request.post_data_json['codes']==codes
        if path in actions:assert 'no-store' in reply.value.headers['cache-control']
        bench.get_by_role('button',name=label,exact=True).wait_for()
        page.wait_for_function('(el)=>!el.disabled',arg=bench.get_by_role('button',name=label,exact=True).element_handle())
        text=output.inner_text()
        assert all(c in text for c in codes),(path,bench.inner_text()[-310:])
        return data,text
    source,_=run('history-refresh','明确更新历史K线')
    assert len(source['accepted'])==2 and not source['rejected']
    report=dict(accepted=source['accepted'],checks={},denied=['anonymous','viewer','GET','invalid-code'])
    pairs={}
    for path,label in actions.items():
        if path=='disk-save':page.set_viewport_size(dict(width=1440,height=900))
        button=bench.get_by_role('button',name=label,exact=True)
        page.route(root+path,lambda route:route.abort(),times=1)
        with page.expect_event('requestfailed',predicate=lambda request:request.url==root+path):
            button.click()
        bench.locator('[data-research-state=error]').wait_for(timeout=5000)
        data,text=run(path,label)
        report.setdefault('recovered',[]).append(path)
        assert data['skipped']==[]
        if path=='disk-save':
            assert all(r['hash'] in text for r in data['saved'])
            report['saved']=data['saved']
            continue
        inputs=data['cacheEvidence']
        assert data['selected']==data['accepted']==2 and '前复权' in text
        for row,r in zip(inputs,source['accepted']):
            assert row['symbol']==r['code'] and row['provider']==r['provider']=='tx' and row['bars']==r['rows'] and row['observedAt']==r['sourceReceivedAt']
        assert report.setdefault('inputs',inputs)==inputs
        result=data['result']
        if path.endswith('scan'):
            proof=result['screeningFunnel']
            assert '形态筛选' in text and proof['total']==2
            report['funnel']=proof
        else:
            proof=result
            assert '期末研究资产' in text and result['canTrade'] is False and result['researchOnly'] is True
            report['metrics']=result['metrics']
            report['sessions']=len(result['equity'])
        digest=hashlib.sha256(json.dumps(proof,sort_keys=True).encode()).hexdigest()
        assert pairs.setdefault(path.split('-')[1],digest)==digest
        report['checks'][path]=digest
    for receipt,source_row in zip(report['saved'],source['accepted']):
        code=receipt['code']
        raw=(scratch/'data'/'research-kline-cache'/(code+'.json')).read_bytes()
        payload=raw.split(b'"payload":',1)[1][:-1]
        assert hashlib.sha256(payload).hexdigest()==receipt['hash']==json.loads(raw)['hash']
        bars=json.loads(payload)
        dates=[row['date'] for row in bars['rows']]
        assert bars['code']==code==source_row['code'] and bars['receivedAt']==source_row['sourceReceivedAt']
        assert dates==sorted(set(dates)) and len(dates)==source_row['rows'] and dates[-1]==source_row['lastBarDate']
        assert report.setdefault('datesHash',hashlib.sha256(json.dumps(dates).encode()).hexdigest())==hashlib.sha256(json.dumps(dates).encode()).hexdigest()
    return report

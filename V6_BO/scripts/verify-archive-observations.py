"""C30 scan direct from a retained observation. No synthetic timestamp or history upload."""
import json,hashlib
from datetime import datetime,timedelta,timezone
from verify_brief58 import local_pair,main,expect
from verify_pages85 import prepare
from verify_cache58 import open_research_card

def verify(browser,base,password,root):
    edit,_,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    code='600884'
    file,=(root/'observations'/code).glob('*/*.json')
    raw=file.read_bytes()
    record=json.loads(raw)
    stock=record['stock']
    bars=stock['bars']
    assert stock['provider']=='sina' and stock['priceBasis']=='unadjusted'
    def local_day(at):
        return datetime.fromtimestamp(at/1000,timezone(timedelta(hours=8))).date().isoformat()
    same=sum(local_day(b['firstObservedAt'])==b['date'] for b in bars)
    late=sum(local_day(b['firstObservedAt'])>b['date'] for b in bars)
    assert same+late==len(bars) and same and late
    api=base+'/api/research/automatic-evidence?symbol='+code
    original=edit.request.get(api,headers=headers,timeout=55000).json()
    assert original['ok'],original.get('error')
    assert original['result']['stock']['bars']==bars
    assert not original['result'].get('history')
    url=base+'/api/research/scan'
    views=[]
    for width in (390,1440):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=950),
                              has_touch=width==390,is_mobile=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        open_research_card(page,base,width,'C30','原策略同条件回放')
        bench=page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading',name='历史实验',exact=True))
        bench.get_by_text('补充自己的历史资料（可选）',exact=True).click()
        bench.get_by_label('档案证券代码（导入文件优先）').fill(code)
        out=bench.locator('.fy-signal-research-output')
        button=bench.get_by_role('button',name='仅扫描形态与条件',exact=True)
        with page.expect_response(url,timeout=20000) as reply:
            button.click()
        payload=reply.value.request.post_data_json['stocks'][0]
        assert len(payload['bars'])==len(bars)
        for a,b in zip(payload['bars'],bars):
            for key in ['date','close','priceKnownAt','knownAt','firstObservedAt']:
                assert a.get(key)==b[key],key
        data=reply.value.json()
        assert data['ok'] and data['verifiedLive'] is False
        receipt,=data['cacheEvidence']
        assert receipt['firstObservations']==dict(sameDay=same,late=late,missing=0)
        proof=data['result']['items'][0]['patterns']['inputs']
        assert proof['close']==bars[-1]['close']
        for n in (5,20,50):
            assert abs(proof['ma'+str(n)]-sum(r['close'] for r in bars[-n:])/n)<1e-7
        label=f'当日收盘后 {same} 根 · 后补 {late} 根 · 缺失 0 根'
        expect(out).to_contain_text(label)
        def substitute(route):
            copy=json.loads(reply.value.body())
            copy['cacheEvidence'][0]['firstObservations']=dict(sameDay=len(bars),late=0,missing=0)
            route.fulfill(json=copy)
        page.route(url,substitute,times=1)
        button.click()
        expect(bench).to_contain_text('首次观测统计与原始档案不符')
        expect(out).not_to_contain_text(label)
        views.append(dict(width=width,swappedCountsRejected=True,receipt=receipt,label=label,close=proof['close'],ma20=proof['ma20']))
        page.close()
    assert file.read_bytes()==raw and not events.read_text()
    return dict(views=views,archiveHash=hashlib.sha256(raw).hexdigest(),observationHash=record['observationHash'],
                provider=stock['provider'],causalHistory=False,physicalDevice=False,pushCalls=0)

if __name__=='__main__':
    main(verify,prepare)

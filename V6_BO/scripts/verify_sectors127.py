"""C17. Existing retained close batch and offline original Tencent observations."""
from verify_index_order123 import prepare,wait_for_scan,local_pair,main,expect,first,packet
import json

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    (root/'index-packet').write_text(json.dumps(packet(first,'first')))
    scan=wait_for_scan(editor,base,token)['closeScan']
    day=scan['day']
    assert first['closeDay']==day and scan['sectorLeaders']
    print(day,scan['snapshotId'])
    result=[]
    for p,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.set_default_timeout(20000)
        p.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        button=p.locator('[data-card-load=C17]')
        p.locator('[data-go=opp]:visible').first.click()
        expect(button).to_be_visible(timeout=25000)
        out=p.locator('#cardData-C17')
        calls=[]
        context=base+'/api/decision-sector-context?date='+day
        archive=base+'/api/research/public-sectors?scope=close&day='+day
        p.on('request',lambda r:calls.append(r.url) if any(k in r.url for k in ('/decision-sector-context','/public-sectors','/reference-indexes')) else None)
        with p.expect_response(context) as resp:
            if role=='view':button.tap()
            else:button.click()
        body=resp.value.json()
        expect(out).to_contain_text('核验交易日',timeout=25000)
        text=out.inner_text()
        detail=None
        assert calls.count(context)==1 and calls.count(archive)==int(role=='edit')
        assert body['day']==day and not body['rows'] and '无可核验的同日板块主力净额' in text
        assert all(x['sector'] in text for x in scan['sectorLeaders'])
        for x in first['items'].values():
            assert x['name'] in text and str(x['price']) in text
        if role=='edit':
            assert '封板 50 只' in text and '炸板 17 只' in text
            code='300078'
            with p.expect_response(lambda r:'/api/kline?' in r.url and 'snapshot='+scan['snapshotId'] in r.url) as chart:
                out.locator('[data-sector-stock="'+code+'"]').click()
            data=chart.value.json()
            assert data['code']==code and data['closeSnapshotId']==scan['snapshotId'] and data['rows'][-1]['date']==day
            assert data['historicalOnly'] and not data['canTrade'] and not data['canNotify']
            expect(p.locator('#stockMeta')).to_contain_text(scan['snapshotId'])
            expect(p.locator('#kline [data-candle]')).to_have_count(60)
            expect(p.locator('#chartReadout')).to_contain_text(day)
            expect(p.locator('#chartReadout')).to_contain_text('前复权 · ths')
            detail=dict(code=code,source=data['dataQuality'].get('source'),rows=len(data['rows']),
                        readout=p.locator('#chartReadout').inner_text(),last=data['rows'][-1]['close'])
            expect(p.locator('#stockCode')).to_have_text(code,timeout=25000)
            p.locator('#stockBack').click()
            expect(out).not_to_contain_text('摘录范围')
            button.click()
            expect(out).to_contain_text('所选证券 '+code,timeout=15000)
            expect(out).to_contain_text('思创智联 · IT服务Ⅱ · 封板')
            text=out.inner_text()
            def mismatch(route):
                response=route.fetch()
                data=response.json()
                data['snapshotId']='0'*24
                route.fulfill(response=response,json=data)
            p.route(archive,mismatch,times=1)
            button.click()
            expect(out).to_contain_text('成员与批次未核平',timeout=15000)
            expect(out).not_to_contain_text('封板 50 只')
        else:assert '摘录范围' not in text
        assert not errors,errors
        result.append(dict(role=role,width=p.viewport_size['width'],day=day,text=text,detail=detail,wrongSnapshotRejected=role=='edit',
                           calls=[url[len(base):] for url in calls]))
    assert not events.read_text()
    return dict(scope='historical retained observations only',snapshot=scan['snapshotId'],day=day,
                sectorFunds=None,leaders=scan['sectorLeaders'],pages=result,notifications=0)

if __name__=='__main__':
    main(verify,prepare)

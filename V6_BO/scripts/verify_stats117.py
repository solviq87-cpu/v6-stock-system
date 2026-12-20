"""C20 FN011. Separate historical scores from real attribution and unavailable live inputs."""
import json
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def verify(browser,base,password,root):
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(edit,base,token)['closeScan']
    snapshot=scan['snapshotId']
    stats=base+'/api/reference-strategy-stats'
    board=base+'/api/strategy/dashboard'
    page=edit.request.get(base+'/api/myrules',headers=headers,params=dict(scope='close',day=scan['day'],snapshot=snapshot,offset=0)).json()
    assert page['ok'] and len(page['items'])==25
    rows=[]
    errors=[]
    expect.set_options(timeout=15000)
    for p,key,role in [(edit,token,'edit'),(view,visitor,'view')]:
        invalid=[]
        p.on('request',lambda r:invalid.append(r.method) if '/api/reference-strategy-research' in r.url else None)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+('/' if role=='edit' else '/m'))
        if role=='view':
            p.locator('#bottomMore').click()
            target=p.locator('#sideDrawer [data-anchor=card-C20]').first
            group=target.locator('xpath=../..')
            if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
            target.click()
        else:p.locator('#deskDash button[data-anchor=card-C20]').first.click()
        box=p.locator('#cardData-C20')
        load=p.locator('[data-card-load=C20]')
        print(role,flush=True)
        with p.expect_response(stats) as raw,p.expect_response(board) as scoring,p.expect_response(lambda r:r.url.startswith(board+'?scope=close')) as retained:
            load.click()
        data=raw.value.json()
        score=scoring.value.json()
        historic=retained.value.json()
        assert historic['snapshotId']==snapshot and historic['historicalOnly'] and not historic['canTrade']
        print(data.get('candidatePoolSize'),score.get('code'),historic['totalStocks'],flush=True)
        assert data['source']=='candidatePool-explicit-strategy-attribution' and data['explicitUnique'] is None
        expect(box).to_contain_text('暂无四套策略的可核验独立归属')
        assert score['code']=='MARKET_INPUTS_INCOMPLETE' and not score['items']
        expect(box).to_contain_text('市场输入不全，评分未知')
        if role=='edit':
            r=data['closeReview']
            assert r['reviewed']==25 and r['snapshotId']==snapshot
            expect(box).to_contain_text(r['evaluatorVersion'])
        else:
            assert 'closeReview' not in data
            expect(box.locator('[data-reviewed-fourteen]')).to_have_count(0)
        panel=box.locator('[data-close-scan=scores]')
        expect(panel).to_contain_text('已读 50/510')
        version=historic['evidence']['scoreVersion']
        expect(panel).to_contain_text(version)
        items=panel.locator('[data-close-code]')
        expect(items).to_have_count(50)
        first=historic['items'][0]
        assert items.first.get_attribute('data-close-code')==first['code']
        items.first.locator('summary').click()
        expect(items.first).to_contain_text(first['quoteRecordId'])
        expect(items.first).to_contain_text('综合 '+str(round(first['score'],2)).removesuffix('.0'))
        def mismatch(route):
            reply=route.fetch()
            data=reply.json()
            data['evidence']['scoreVersion']='f'*64
            route.fulfill(response=reply,json=data)
        p.route(board+'?*',mismatch,times=1)
        panel.get_by_role('button',name='加载更多').click()
        expect(panel).to_contain_text('已保留前 50 条')
        expect(items).to_have_count(50)
        panel.get_by_role('button',name='重试',exact=True).click()
        expect(panel).to_contain_text('已读 100/510')
        p.route(stats,lambda r:r.abort('connectionreset'),times=1)
        load.click()
        expect(box).to_contain_text('原始归属读取失败')
        expect(box).not_to_contain_text('暂无四套策略的可核验独立归属')
        expect(panel).to_contain_text('已读 50/510')
        load.click()
        expect(box).to_contain_text('暂无四套策略的可核验独立归属')
        expect(panel).to_contain_text('已读 50/510')
        assert not invalid
        rows.append(dict(role=role,width=p.viewport_size['width'],stats=data,missing=score['evidence']['missing'],
                         version=version,conflictIgnored=True,retried=100,first=first,scored=historic['totalStocks'],failedIsolated=True,recovered=True,researchCalls=len(invalid)))
    assert not errors and not events.read_text(),errors
    return dict(snapshot=snapshot,rows=rows,notifications=0)

if __name__=='__main__':main(verify,prepare)

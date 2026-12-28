"""Replay actual partial close scan rows via the existing legacy snapshot reader."""
import hashlib,json,sys,tempfile
from pathlib import Path
from verify_pages85 import main,prepare,wait_for_scan,local_pair,expect


def collect(browser,base,password,root):
    page,_,token,_,_,headers=local_pair(browser,base,password)
    meta=wait_for_scan(page,base,token)['closeScan']
    assert meta['historicalOnly'] and not meta['liveCertified'] and meta['day']=='2026-12-21'
    result=page.request.get(base+'/api/v6/matches?scope=close&day='+meta['day']+'&limit=100',headers=headers).json()
    rows=result['items']
    assert not result['hasMore'] and result['snapshotId']==meta['snapshotId'] and len(rows)==meta['counts']['matched']==13
    return dict(schemaVersion=1,asOf=meta['knownAt'],totalScanned=result['totalScanned'],rows=rows,
                evidence=dict(hotSectorsReady=any(h['id']=='5' for r in rows for h in r['hit'])))


def replay(launch):
    def start(root,*args,**kwargs):
        path=root/'data/v6-matches-display-snapshot.json'
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(archive.read_bytes())
        return launch(root,*args,**kwargs)
    return start


def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    original=json.loads(archive.read_bytes())
    events=root/'wash-events'
    events.write_text('')
    views=[]
    proof=Path(__file__).resolve().parents[2]/'docs/validation/fayo-1149-quant186.json'
    originals=json.loads(proof.read_bytes())['rows']
    for page,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        width=page.viewport_size['width']
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
        page.locator('[data-go=opp]:visible').first.click()
        with page.expect_response(base+'/api/v6/matches?limit=50') as response:
            page.locator('#poolTabs [data-pool="10"]').click()
        data=response.value.json()
        assert data['archiveStatus']=='restored-legacy' and data['liveCertified'] is False
        assert data['asOf']==original['asOf'] and data['snapshotDay'] is None
        rows=page.locator('#poolList .face-quote')
        expect(rows).to_have_count(13)
        stamp=page.locator('#poolStamp').inner_text()
        expect(page.locator('#poolStamp')).to_have_text('历史快照')
        summary=page.locator('[data-pool-receipt="matches"] summary')
        expect(summary).to_be_visible()
        expect(summary).to_contain_text('旧档恢复，未带校验摘要')
        expect(summary).to_contain_text('未取得扫描分母')
        for idx,(row,raw) in enumerate(zip(data['items'],original['rows'],strict=True)):
            assert (row['code'],row['price'])==(raw['code'],raw['price'])
            expect(rows.nth(idx).locator('.cd')).to_have_text(row['code'])
            expect(rows.nth(idx).locator('.pr')).to_have_text(f"{row['price']:.2f}")
            expect(rows.nth(idx)).to_contain_text('历史命中')
        # Replay the existing GET projection only. No new source observations.
        source=originals[0]  # Same retained GET and 50 original rows on both screens.
        assert source['method']=='GET' and not source['data']['sentinel']
        payload=dict(source['data'],items=source['items'])
        until=payload['scanCoverage']['baseResearchUntil']
        page.clock.set_fixed_time(payload["asOf"]/1000)
        page.route(base+'/api/quant-picks?*',lambda route:route.fulfill(json=payload))
        page.locator('#poolTabs [data-pool="1"]').click()
        expect(page.locator('#poolStamp')).to_have_text('研究快照')
        expect(rows).to_have_count(50)
        detail=page.locator('[data-pool-receipt="quant"]')
        detail.locator('summary').click()
        expect(detail).to_contain_text('扫描范围完整 否')
        expect(detail).to_contain_text('不可用于即时确认')
        expect(detail).to_contain_text('接口报告数量 403 只')
        assert rows.locator('.cd').all_text_contents()==[r['code'] for r in source['items']]
        assert rows.locator('.pr').all_text_contents()==[format(r['price'],'.2f') for r in source['items']]
        page.clock.set_fixed_time((until+1)/1000)
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(page.locator('#poolStamp')).to_have_text('已过期')
        expect(rows).to_have_count(0)
        views.append(dict(role=role,width=width,stamp=stamp,quantRows=len(source['items']),until=until,expiredAt=until+1,
                          status=data['archiveStatus'],verified=len(data['items']),liveCertified=False))
    assert not events.read_text()
    return dict(day='2026-12-21',scope='partial close scan replayed in legacy format',views=views,
                asOf=original['asOf'],codes=[r['code'] for r in original['rows']],
                sha256=hashlib.sha256(archive.read_bytes()).hexdigest(),pushCalls=0)


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as temp:
        archive=Path(temp)/'legacy.json'
        target=sys.argv[1]
        sys.argv[1]=str(archive)
        main(collect,prepare)
        sys.argv[1]=target
        main(verify,replay)

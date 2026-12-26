"""SYS42 / FD176. Real close pages replayed through a temporary legacy archive.
Compatibility control only. No live scan or full-scope certification."""
import json,sys,tempfile,time,hashlib
from pathlib import Path
from unittest.mock import patch
from playwright.sync_api import expect
import verify_sector64 as host
from verify_restore61 import local_pair

def read_close(browser,root,base,password):
    page,_,token,_,_,headers=local_pair(browser,base,password)
    for _ in range(120):
        meta=page.request.get(base+'/api/state',headers=headers).json().get('closeScan')
        if meta:break
        time.sleep(1)
    assert meta['historicalOnly'] and not meta['liveCertified'] and meta['day']=='2026-12-18'
    rows=[]
    cursor=''
    while True:
        part=page.request.get(base+'/api/v6/matches?scope=close&day='+meta['day']+'&limit=100'+cursor,headers=headers).json()
        assert part['snapshotId']==meta['snapshotId'] and part['offset']==len(rows)
        rows.extend(part['items'])
        if not part['hasMore']:break
        cursor='&cursor='+part['nextCursor']
    assert len(rows)==meta['counts']['matched']==part['totalStocks']
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/opportunities/matches',wait_until='domcontentloaded')
    panel=page.locator('[data-close-scan="matches"]')
    expect(panel).to_contain_text(meta['snapshotId'])
    visible=panel.locator('[data-close-code]')
    expect(visible).to_have_count(50)
    seen=visible.evaluate_all('nodes=>nodes.map(n=>[n.dataset.closeCode,n.dataset.conditions])')
    assert seen==[[r['code'],','.join(h['id'] for h in r['hit'])] for r in rows[:50]]
    return dict(schemaVersion=1,asOf=meta['knownAt'],totalScanned=part['totalScanned'],rows=rows,
                evidence=dict(hotSectorsReady=any(h['id']=='5' for r in rows for h in r['hit'])))

def check(browser,root,base,password):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    first=page.request.get(base+'/api/v6/matches?limit=100',headers=headers).json()
    assert first.get('matchListComplete') and not first['completeForScope'] and first['scanCoverage'] is None, str(first)[:200]
    assert first['liveCertified'] is False
    for p,key,role,path in [(page,token,'edit','matches'),(viewer,visitor,'view','validation')]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+'/legacy/v6-'+path+'.html',wait_until='domcontentloaded')
        if path=='matches':
            expect(p.locator('#count-matches')).to_have_text(str(first['totalStocks']))
            expect(p.locator('#count-signals')).to_have_text(str(first['totalSignals']))
            expect(p.locator('body')).to_contain_text('未取得扫描分母')
        else:
            expect(p.locator('#verify-source')).to_contain_text('未取得扫描分母')
            expect(p.locator('#verify-stocks')).to_have_text(str(first['totalStocks']))
            expect(p.locator('#verify-signals')).to_have_text(str(first['totalSignals']))
    assert not events.read_text()
    return {k:first[k] for k in ('totalStocks','totalSignals','matchListComplete','completeForScope','liveCertified','scanCoverage')}

if __name__=='__main__':
    data=Path(sys.argv[1]).resolve()
    with tempfile.TemporaryDirectory() as tmp,patch.object(host,'validate',read_close):
        legacy=host.run(data,Path(tmp))
    digest=legacy.pop('closeHash')
    with tempfile.TemporaryDirectory() as tmp,patch.object(host,'validate',check):
        dest=Path(tmp)/'data/v6-matches-display-snapshot.json'
        dest.parent.mkdir()
        dest.write_text(json.dumps(legacy))
        proof=host.run(data,Path(tmp))
        assert proof['closeHash']==digest and proof['totalStocks']==len(legacy['rows'])
        assert proof['totalSignals']==sum(len(r['hit']) for r in legacy['rows'])
        sequence=[[r['code'],','.join(h['id'] for h in r['hit'])] for r in legacy['rows']]
        print(json.dumps(dict(proof,novaFirstPage=50,sequenceHash=hashlib.sha256(json.dumps(sequence).encode()).hexdigest(),control='legacy-format replay of 2026-12-18 close only',
            pages=['legacy/v6-matches','legacy/v6-validation'],rowsHash=hashlib.sha256(json.dumps(legacy['rows']).encode()).hexdigest()),indent=2))

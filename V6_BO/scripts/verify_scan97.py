"""POOL02, POOL11, POOL14. One historical batch in both real application roles."""
import json,hashlib,collections
from pathlib import Path
from playwright.sync_api import expect
from verify_brief58 import local_pair,main
from verify_pages85 import prepare,wait_for_scan
from verify_flow55 import is_close_response

def digest(x):
    return hashlib.sha256(json.dumps(x).encode()).hexdigest()

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(editor,base,token)['closeScan']
    day,snapshot=meta['day'],meta['snapshotId']
    baseline=json.loads((Path(__file__).resolve().parents[2]/'docs/validation/fayo-1149-scan-page-recovery.json').read_text())
    assert meta['ruleEvidenceVersion']==1 and snapshot==baseline['snapshot'] and meta['counts']==baseline['counts']
    entry=base+'/nova/index.html#/'
    roles=[]
    expect.set_options(timeout=16000)
    for page,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(entry+'opportunities/all',wait_until='domcontentloaded')
        def choose(label):
            directory=page.locator('.fy-signal-directory').first
            directory.locator('summary').first.click()
            directory.get_by_role('searchbox').fill(label)
            directory.get_by_role('button',name=label).click()
        choose('全市场扫描')
        scan=page.locator('[data-close-market-batch="'+snapshot+'"]').filter(has_text='同批收盘扫描回执').first
        expect(scan).to_contain_text('按原规则排除 2606')
        expect(scan).to_contain_text('缺有效成交量 5 只')
        sets={}
        for kind,path,total in [('matches','/api/v6/matches',meta['counts']['matched']),
                             ('quant','/api/quant-picks',meta['counts']['matched']),
                             ('scores','/api/strategy/dashboard',meta['counts']['scored'])]:
            def response(r):
                return is_close_response(r,path,day)
            with page.expect_response(response,timeout=30000) as first:
                if kind=='matches':
                    scan.get_by_role('button',name='查看本批六条件与命中').click()
                elif kind=='quant':
                    choose('量化发现')
                else:
                    page.goto(entry+'lab/strategies',wait_until='domcontentloaded')
            panel=page.locator('[data-close-scan="'+kind+'"]').first
            rows=[]
            data=first.value.json()
            while True:
                assert data['snapshotId']==snapshot and data['offset']==len(rows)
                assert data['historicalOnly'] and not any(data[k] for k in ('canTrade','canNotify','decisionUsable','liveCertified'))
                rows.extend(data['items'])
                expect(panel.locator('[data-scan-risk]')).to_have_count(len(rows))
                if not data['hasMore']:break
                with page.expect_response(response) as more:
                    panel.get_by_role('button',name='加载更多',exact=True).click()
                data=more.value.json()
            assert len(rows)==len({x['code'] for x in rows})==total
            texts=panel.locator('[data-close-code]').evaluate_all('nodes=>nodes.map(x=>[x.dataset.closeCode,x.textContent])')
            for (code,text),x in zip(texts,rows,strict=True):
                e=x['ruleEvidence']
                assert e['code']==code==x['code'] and e['snapshotId']==snapshot and e['quoteRecordId']==x['quoteRecordId']
                assert e['risk'] in text and '原始行情、日线或排名依据变更后须重新核对' in text
                assert len(e['reasons'])==6
                for i,r in enumerate(e['reasons'],1):
                    expected='hit' if any(int(h['id'])==i for h in x['hit']) else 'unknown' if i in x['unknown'] else 'miss'
                    assert r['state']==expected and r['id']==i and r['reason'] in text
            detail=panel.locator('[data-close-code]').first
            detail.locator('summary').click()
            expect(detail.locator('[data-scan-risk]')).to_be_visible()
            sets[kind]=rows
            print(role,kind,total,flush=True)
        matches=sets['matches']
        assert matches==sets['quant']
        index={x['code']:x['ruleEvidence'] for x in matches}
        common=[r for r in sets['scores'] if r['code'] in index]
        assert common and all(r['ruleEvidence']==index[r['code']] for r in common)
        verdicts={k:dict(collections.Counter(r['state'] for x in v for r in x['ruleEvidence']['reasons'])) for k,v in sets.items()}
        roles.append(dict(role=role,width=page.viewport_size['width'],verdicts=verdicts,shared=len(common),
            codes=digest([[r['code'],','.join(h['id'] for h in r['hit'])] for r in matches]),
            receipts={k:digest([r['ruleEvidence'] for r in v]) for k,v in sets.items()}))
    assert roles[0]['receipts']==roles[1]['receipts'] and not events.read_text()
    return dict(day=day,snapshot=snapshot,counts=meta['counts'],roles=roles,live=False,pushCalls=0,
        sample=next(x for x in matches if x['unknown']),risk=next((x['ruleEvidence'] for x in matches if x['adjustment']<0),None))

if __name__=='__main__':
    main(verify,prepare)

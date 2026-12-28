"""POOL09 / EV02. Pair original retained sealed positives with the dated scan, never infer absences."""
import collections,json,os
from pathlib import Path
from verify_brief58 import main,local_pair
from verify_pages85 import prepare,wait_for_scan
from playwright.sync_api import expect

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(page,base,token)['closeScan']
    day,snapshot=meta['day'],meta['snapshotId']
    report=json.loads(Path(os.environ['V6_REVIEW_POOL_FILE']).read_text())['result']
    sealed={q['symbol']:q for q in report['sealed']['records']}
    expect.set_options(timeout=20000)
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/opportunities/conditions',wait_until='domcontentloaded')
    pool=page.locator('[data-close-fourteen="'+snapshot+'"]')
    rows=[]
    versions=set()
    for offset in range(0,meta['counts']['scored'],25):
        with page.expect_response(lambda r:'/api/myrules?scope=close' in r.url,timeout=50000) as response:
            pool.get_by_role('button',name='核对十四条件' if offset==0 else '继续核对',exact=True).click()
        data=response.value.json()
        assert data.get('ok') and data['offset']==offset and data['snapshotId']==snapshot,data.get('error')
        assert all(data[k] is False for k in ['canTrade','canNotify','canTrain','decisionUsable'])
        versions.add(data['boardVersion'])
        assert len(versions)==1 and data['boardVersion']
        rows.extend(data['items'])
        print(len(rows),len([r for r in rows if r.get('board')]),flush=True)
        expect(pool.locator('[data-fourteen-code]')).to_have_count(len(rows))
    assert len(rows)==len(set(r['code'] for r in rows))==meta['counts']['scored']
    ready=[]
    for r in rows:
        assert r['status']=='available'
        s=sealed.get(r['code'])
        a,g=r['rules'][8],r['rules'][10]
        if not s:
            assert a['state']==g['state']=='unknown' and r['exclusionPending'] and r['verdict']=='unknown'
            continue
        b=r['board']
        assert b['code']==s['symbol'] and b['price']==s['price']==r['price']
        assert b['limitUpCount']==s['consecutiveLimits'] and b['breakCount']==s['breakCount']
        assert b['amount']==s['amountCny'] and b['sealAmount']==s['sealedFundsCny']
        assert b['receivedAt']==report['poolPair']['originalPairReceivedAt']
        assert g['state']==('hit' if s['consecutiveLimits']<4 else 'miss')
        hard=s['consecutiveLimits']==1 and s['breakCount']==0 and s['sealedFundsCny']/s['amountCny']>=0.3
        assert a['state']==('hit' if hard else 'miss')
        assert a['at']==g['at']==max(b['receivedAt'],r['receivedAt'],r['historyReceivedAt'])
        ready.append(r)
    assert ready
    passing=[r for r in ready if r['verdict']=='pass']
    sample=passing[0] if passing else ready[0]
    print('historical pass',[(r['code'],r['hits']) for r in passing],flush=True)
    line=pool.locator('[data-fourteen-code="'+sample['code']+'"]')
    line.locator('summary').click()
    expect(line).to_contain_text('东方财富封板档案')
    expect(line.locator('[data-fourteen-rule]')).to_have_count(14)
    detail=page.request.get(base+'/api/analyze',headers=headers,params=dict(day=day,snapshot=snapshot,code=sample['code'])).json()
    review=detail['fourteenReview']
    assert review['board']==sample['board'] and review['verdict']==sample['verdict']
    assert review['availableAt']==sample['rules'][10]['at']
    assert all(x['state']==('unknown' if y.get('unknown') is True else 'hit' if y['ok'] else 'miss')
               for x,y in zip(sample['rules'],review['items'],strict=True))
    lines=page.evaluate('''async ({detail,code,date})=>{
        const {closeCardCheck}=await import('/nova/close-card-check.mjs');
        return closeCardCheck('C06',{'/api/analyze':detail},{code,date});
    }''',dict(detail=detail,code=sample['code'],date=day))
    print(lines[0],flush=True)
    assert '十四条件可判' in lines[0],lines[:1]
    assert not events.read_text()
    return dict(day=day,snapshot=snapshot,version=versions.pop(),sealed=len(sealed),scored=len(rows),
                verified=[r['code'] for r in ready],sample=sample,analyzeMatched=True,card=lines[0],
                states=[dict(collections.Counter(r['rules'][i]['state'] for r in rows)) for i in range(14)],
                verdicts=dict(collections.Counter(r['verdict'] for r in rows)),historicalOnly=True,pushCalls=0)

if __name__=='__main__':
    main(verify,prepare)

"""Replay a bounded daily sample against a dated market archive, without changing original clocks."""
from verify_pages85 import prepare,wait_for_scan,main,local_pair
from verify_flow55 import checked_receipt,is_close_response,MATCHES,SCORES
from playwright.sync_api import expect
from pathlib import Path
import hashlib,os,json,re
from decimal import Decimal, ROUND_HALF_UP

def verify(browser,base,password,root,*,role_check=None,history_dir=None):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events' if root else None
    if events:
        events.write_text('')
    history_dir=history_dir or Path(os.environ['V6_CLOSE_HISTORY_DIR'])
    meta=wait_for_scan(editor,base,token)['closeScan']
    day=meta['day']
    raw=(Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(day+'.json')).read_bytes()
    quotes={r['code']:r for r in json.loads(raw)['snapshot']['stocks']}
    results=[]
    for page,key,role in [(editor,token,'edit'),(viewer,visitor,'view')]:
        if role_check:
            role_check(page,base,role,{'Origin':base,'Authorization':'Bearer '+key})
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        for route,path,kind in [('opportunities/matches',MATCHES,'matches'),('lab/strategies',SCORES,'scores')]:
            with page.expect_response(lambda r:is_close_response(r,path,day),timeout=30000) as response:
                page.goto(base+'/nova/index.html#/'+route,wait_until='domcontentloaded')
            receipt=checked_receipt(response.value,meta)
            assert not receipt['hasMore'] and receipt['items']
            panel=page.locator('[data-close-scan="'+kind+'"]').first
            expect(panel).to_contain_text(meta['snapshotId'],timeout=16000)
            for layer in (meta,receipt,receipt['scan']):
                assert layer['completeForScope'] is False and layer['fullMarketVerified'] is False
                assert layer['knownAt' if layer is not receipt else 'asOf']==meta['knownAt']
            c=meta['counts']
            assert c['missingHistory']>0 and c['roster']==c['observed']+c['unobserved']
            facts=panel.locator('p').first
            expect(facts).to_be_visible()
            expect(facts).to_contain_text(f"行情 {c['observed']}/{c['roster']} · 日线通过 {c['evaluated']} · 缺失 {c['missingHistory']}")
            expect(facts).to_contain_text('只读，未完成全市场认证')
            rows=panel.locator('[data-close-code]')
            expect(rows).to_have_count(receipt['count'])
            checked=[]
            for i,row in enumerate(receipt['items']):
                item=rows.nth(i)
                assert item.get_attribute('data-close-code')==row['code']
                item.locator('summary').click()
                text=item.inner_text()
                q=quotes[row['code']]
                bars=(history_dir/(row['code']+'.json')).read_bytes()
                h=json.loads(bars)
                assert h['code']==q['code']==row['code'] and h['rows'][-1]['date']==day
                assert row['price']==q['price']==h['rows'][-1]['close']
                assert row['quoteAt']==q['quoteAt'] and row['historyReceivedAt']==h['receivedAt']
                assert row['historyThrough']==day and row['canTrade'] is False and row['canNotify'] is False
                assert all(x['reason'] in text for x in row['ruleEvidence']['reasons'])
                assert len(row['ruleEvidence']['reasons'])==6
                expected=Decimal.from_float(row['score']).quantize(Decimal('.01'),rounding=ROUND_HALF_UP)
                header=item.locator('summary').first.inner_text()
                label='综合' if kind=='scores' else '命中分'
                value=re.search(label+r' ([-0-9.]+)',header)
                assert row['code'] in header and value and Decimal(value[1])==expected
                assert (row['historySource'],row['historyBasis'],row['barCount'])==(h['src'],h['adjust'],len(h['rows']))
                hits={int(x['id']) for x in row['hit']}
                assert not hits.intersection(row['unknown'])
                for n,proof in enumerate(row['ruleEvidence']['reasons'],1):
                    assert proof['state']==('hit' if n in hits else 'unknown' if n in row['unknown'] else 'miss')
                item.locator('summary').click()
                checked.append(dict(code=row['code'],price=row['price'],score=row['score'],historyHash=hashlib.sha256(bars).hexdigest(),
                                    hit=[int(x['id']) for x in row['hit']],unknown=row['unknown']))
            print(role,kind,len(checked),flush=True)
            results.append(dict(role=role,width=page.viewport_size['width'],kind=kind,rows=checked,scopeText=facts.inner_text(),completeForScope=receipt["completeForScope"],asOf=receipt["asOf"]))
    if events:assert not events.read_text()
    files=sorted(history_dir.glob('*.json'))
    originals={f.stem:hashlib.sha256(f.read_bytes()).hexdigest() for f in files}
    return dict(day=day,historyFiles=originals,rawHash=hashlib.sha256(raw).hexdigest(),snapshot=meta['snapshotId'],counts=meta['counts'],
                rules=meta['ruleCoverage'],views=results,historicalOnly=meta["historicalOnly"],completeForScope=meta["completeForScope"],physicalDevice=False,pushCalls=0 if events else None)

if __name__=='__main__':
    main(verify,prepare)

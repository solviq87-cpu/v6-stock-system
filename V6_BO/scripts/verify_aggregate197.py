"""Check removal of time-limited rank evidence from the actual combined list."""
from verify_quant184 import prepare
from verify_brief58 import main,local_pair,expect
import json,time
def verify(browser,base,password,root):
    edit,view,key,visitor,origin,_=local_pair(browser,base,password)
    raw=json.loads((root/'stocks_snapshot.json').read_bytes())
    events=root/'wash-events'
    events.write_text('')
    data=edit.request.get(base+'/api/quant-picks?board=all&max=50',headers=dict(origin,Authorization='Bearer '+key),timeout=60000).json()
    deadline=data['scanCoverage']['baseResearchUntil']
    assert data['scanCoverage']['stockSnapshotVersion']==raw['snapshotVersion']
    records=[]
    pages=[(edit,'edit',key,'量化发现'),(view,'view',visitor,'全部命中')]
    for page,role,token,label in pages:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/opportunities/all',wait_until='domcontentloaded')
        select=page.locator('select[aria-label="候选来源"]')
        for _ in range(20):
            if label in select.text_content():break
            page.wait_for_timeout(3000)
        select.select_option(label=label,timeout=5000)
        cards=page.locator('.fy-stock-card[data-code]')
        expect(cards.first).to_be_visible()
        facts=[page.locator('[data-aggregate-pool="'+k+'"]').text_content() for k in ['quant','matches']]
        print(role,label,cards.count(),facts)
        assert cards.count()>0 and all('已读取' in t for t in facts)
        records.append(dict(role=role,width=page.viewport_size['width'],label=label,before=cards.count(),seen=int(time.time()*1000),facts=facts))
    for record,(page,role,token,label) in zip(records,pages):
        expect(page.locator('[data-aggregate-pool="matches"]')).to_contain_text('已移出当前汇总',timeout=max(12000,deadline-int(time.time()*1000)+12000))
        expect(page.locator('[data-aggregate-pool="quant"]')).to_contain_text('已移出当前汇总')
        expect(page.locator('select[aria-label="候选来源"]')).to_have_value(label)
        expect(page.locator('.fy-stock-card[data-code]')).to_have_count(0)
        record.update(after=0,seenAfter=int(time.time()*1000),retained=label,
           note=page.locator('[data-aggregate-pool="matches"]').text_content())
    assert not events.read_text()
    return dict(paths=records,deadline=deadline,snapshot=raw['snapshotVersion'],live=False,clockAdjusted=False,pushCalls=0)
if __name__=='__main__':main(verify,prepare)

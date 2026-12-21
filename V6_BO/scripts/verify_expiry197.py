"""Hold the two actual pool pages across the natural end of the captured rank window."""
from verify_quant184 import prepare
from verify_brief58 import main,local_pair,expect
import json,time
def verify(browser,base,password,root):
    edit,view,key,visitor,origin,_=local_pair(browser,base,password)
    raw=json.loads((root/'stocks_snapshot.json').read_bytes())
    events=root/'wash-events'
    events.write_text('')
    records=[]
    pages=[(edit,'edit',key,'quant','/api/quant-picks?'),(view,'view',visitor,'matches','/api/v6/matches?')]
    for page,role,token,pool,url in pages:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        with page.expect_response(lambda r:url in r.url and r.request.method=='GET' and 'scope=close' not in r.url,timeout=60000) as result:
            page.goto(base+'/nova/index.html#/opportunities/'+pool,wait_until='domcontentloaded')
        data=result.value.json()
        c=data['scanCoverage']
        print(role,pool,c.get('baseResearchUntil'),data['asOf'],data.get('totalStocks',data.get('count')))
        assert c['stockSnapshotVersion']==raw['snapshotVersion'] and c['stockSnapshotAt']==raw['at']
        assert c['canTrade'] is c['canNotify'] is False and c['quoteUse']=='base-research-only'
        assert c['completeForScope']==data['completeForScope'] and data['items']
        expect(page.locator('[data-quant-clock="research"]')).to_be_visible(timeout=10000)
        detail=page.locator('[data-quant-coverage="'+pool+'"]')
        if not detail.evaluate('el=>el.open'):detail.locator('summary').click()
        expect(detail).to_contain_text('扫描范围未齐')
        records.append(dict(role=role,pool=pool,width=page.viewport_size['width'],coverage=c,asOf=data['asOf'],
            count=data.get('totalStocks',data.get('count')),seen=int(time.time()*1000),complete=data['completeForScope'],
            first=page.locator('[data-quant-clock]').inner_text(),detail=detail.inner_text()))
    assert records[0]['coverage']==records[1]['coverage'] and records[0]['count']==records[1]['count']
    end=c['baseResearchUntil']
    assert end<=raw['at']+600000 and end>int(time.time()*1000)
    for record,(page,role,token,pool,url) in zip(records,pages):
        note=page.locator('[data-quant-clock="expired"]')
        expect(note).to_be_visible(timeout=max(12000,end-int(time.time()*1000)+12000))
        record.update(after=note.inner_text(),changedAt=int(time.time()*1000))
        assert record['changedAt']>end
    assert not events.read_text()
    return dict(paths=records,live=False,clockAdjusted=False,pushCalls=0)
if __name__=='__main__':main(verify,prepare)

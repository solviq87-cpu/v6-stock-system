"""Compare independently timed original snapshots through the frozen quant pool."""
from verify_quant184 import prepare
from verify_brief58 import main,local_pair,expect
import json,time
def verify(browser,base,password,root):
    edit,view,key,visitor,origin,_=local_pair(browser,base,password)
    raw=json.loads((root/'stocks_snapshot.json').read_bytes())
    events=root/'wash-events'
    events.write_text('')
    paths=[]
    for page,role,token in ((view,'view',visitor),(edit,'edit',key)):
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        with page.expect_response(lambda r:'/api/quant-picks?' in r.url and r.request.method=='GET' and 'scope=close' not in r.url,timeout=60000) as result:
            page.goto(base+'/nova/index.html#/opportunities/quant',wait_until='domcontentloaded')
        data=result.value.json()
        at=data['asOf']
        rows=raw['rows']
        c=data['scanCoverage']
        assert len(rows)==c['receivedRows']==len({x['code'] for x in rows})
        assert c['stockSnapshotVersion']==raw['snapshotVersion'] and c['stockSnapshotAt']==raw['at']
        assert all(0<x['quoteAt']<=x['receivedAt']<=raw['at']<=at for x in rows)
        assert c['invalidBatchClock']==0
        expired=sum(at-x['quoteAt']>600000 for x in rows)
        print(role,at,data.get('count'),expired,c['invalidQuote'],data.get('error'))
        assert expired in (0,len(rows)) and expired<=c['invalidQuote']
        step=dict(role=role,width=page.viewport_size['width'],at=at,count=data['count'],coverage=c,
            oldest=min(r['quoteAt'] for r in rows),newest=max(r['quoteAt'] for r in rows),expired=expired)
        cards=page.locator('.fy-pool-board .fy-stock-card[data-code]')
        if expired:
            assert not data['items'] and data['count'] is None and not data['completeForScope'] and c['evaluated']==0
            expect(page.get_by_text('暂无可判定的量化样本',exact=False).first).to_be_visible(timeout=9000)
            expect(cards).to_have_count(0)
            step['status']=page.get_by_text('暂无可判定的量化样本',exact=False).first.inner_text()
        else:
            assert c['baseResearchUntil']==step['oldest']+600000 and data['count']>0
            assert all(x['canNotify'] is x['canTrade'] is False and x['quoteUse']=='base-research-only' for x in data['items'])
            detail=page.locator('[data-quant-coverage="quant"]')
            if not detail.evaluate('el=>el.open'):detail.locator('summary').click()
            expect(detail).to_contain_text('报价或接收时点与批次不符 0 只')
            expect(cards).to_have_count(len(data['items']))
            step['status']=detail.inner_text()
        paths.append(step)
    assert not events.read_text()
    return dict(paths=paths,clockAdjusted=False,pushCalls=0,live=False)
if __name__=='__main__':main(verify,prepare)

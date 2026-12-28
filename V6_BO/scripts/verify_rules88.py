"""EV03 / C29. Exercise archived turnover disputes through the stock page and card."""
import json
from collections import Counter
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
from verify_pages85 import prepare,wait_for_scan

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(page,base,token)['closeScan']
    day,snapshot=meta['day'],meta['snapshotId']
    checks=meta['turnoverChecks']
    assert len(checks)==21
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    expect.set_options(timeout=15000)
    rows=[]
    for w in checks:
        code=w['code']
        page.goto(base+'/nova/muse-live.html#code='+code+'&scan='+snapshot,wait_until='domcontentloaded')
        with page.expect_response(lambda r:'/api/research/strategy36?' in r.url and 'snapshot=' in r.url) as fired:
            page.get_by_text('复核 '+day+' 的 36 条规则',exact=True).click()
        data=fired.value.json()
        assert data.get('closeSnapshotId')==snapshot,(code,str(data)[:130])
        result=data['result']
        m=result['evidence']
        assert m['turnoverCheck']==w and m['turnoverPct'] is None and m['turnoverStatus']=='different',(code,m)
        assert m['availableAt']==max(w['receivedAt'],m['historyReceivedAt'],m['receivedAt'])
        assert result['retrospective'] and not any(m[k] for k in ['canTrain','canTrade','canNotify'])
        lines=page.evaluate('''async ({data,code,date})=>{
            const {closeCardCheck}=await import('/nova/close-card-check.mjs');
            const read=()=>closeCardCheck('C29',{'/api/research/strategy36':data},{code,date});
            const good=read();
            data.result.evidence.turnoverCheck.code='000000';
            return [good,read()];
        }''',dict(data=data,code=code,date=day))
        assert '策略可判' in lines[0][0] and w['rawHash'] in lines[0][1] and '未采信' in lines[1][0],lines[0][:1]
        expect(page.locator('[data-rule]')).to_have_count(36)
        expect(page.get_by_text(w['rawHash'],exact=False).filter(has_text='策略换手率未判定')).to_be_visible()
        h=result.get('originalHistory')
        assert h and h['priceBasis']=='unadjusted' and h['bars']>=60,(code,h,result.get('excludedHistory'))
        assert h['hash'] in lines[0][2]
        expect(page.get_by_text(h['hash'],exact=False).filter(has_text='未复权日线')).to_be_visible()
        if not rows:
            audit=page.evaluate('''async code=>{
                const {readCardEvidence}=await import('/nova/card-audit.mjs');
                const api=async url=>(await fetch(url,{headers:{Authorization:'Bearer '+localStorage.getItem('qd_device')}})).json();
                const check=await readCardEvidence({api,code,role:'edit',signal:new AbortController().signal,onlyPaths:['/api/research/strategy36']});
                return check.cards.find(c=>c.cardId==='C29').facts;
            }''',code)
            assert lines[0][0] in audit and lines[0][1] in audit,str(audit)[:320]
        states=Counter(x['status'] for x in result['evaluations'])
        rows.append(dict(code=code,history=h,hash=w['rawHash'],quoteRecordId=m['quoteRecordId'],availableAt=m['availableAt'],
                         turnoverPct=m['turnoverPct'],states=states,card=lines[0][0]))
        print(code,states,flush=True)
        page.goto('about:blank')
    assert not events.read_text()
    return dict(day=day,snapshot=snapshot,rows=rows,audit=audit[:3],historicalOnly=True,rejectedCrossCode=len(rows),pushCalls=0)

if __name__=='__main__':
    main(verify,prepare)

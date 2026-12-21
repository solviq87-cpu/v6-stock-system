"""Compare C29 and archived stock views to the same day's original receipts."""
import json,os
from collections import Counter
from pathlib import Path
from verify_pages85 import local_pair,main,prepare,wait_for_scan,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(editor,base,token)['closeScan']
    day,snapshot=meta['day'],meta['snapshotId']
    assert day=='2026-12-21'
    views=[]
    for page,key,role,width,code in [(editor,token,'edit',1440,'600884'),(editor,token,'edit',390,'600884')]:
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_viewport_size(dict(width=width,height=900))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/muse-live.html#code='+code+'&scan='+snapshot,wait_until='domcontentloaded')
        expect(page.locator('#metaStock')).to_contain_text(code,timeout=15000)
        expect(page.locator('#metaStock')).to_contain_text('状态=ok')
        expect(page.locator('#metaStock')).to_contain_text('收盘复盘')
        expect(page.locator('#metaKline')).to_contain_text('同花顺盘后快照')
        expect(page.get_by_text('复核 '+day+' 的 36 条规则',exact=True)).to_be_visible()
        with page.expect_response(lambda r:'/api/research/strategy36?' in r.url and 'snapshot='+snapshot in r.url and 'symbol='+code in r.url) as fired:
            page.get_by_text('复核 '+day+' 的 36 条规则',exact=True).click(timeout=15000)
        data=fired.value.json()
        assert data.get('closeSnapshotId')==snapshot,(code,fired.value.status)
        result=data['result']
        m=result['evidence']
        assert m['code']==result['code']==code and m['receiptBasis']=='same-day-close-archive' and not m['delayedReceipt']
        assert m['availableAt']==max(m['historyReceivedAt'],m['receivedAt'])<=m['checkedAt']<=result['asOf']
        assert result['retrospective'] and not any(m[k] for k in ['canTrain','canTrade','canNotify'])
        expect(page.locator('[data-rule]')).to_have_count(36)
        page.locator('[data-rule=turnover] summary').click()
        expect(page.locator('[data-rule=turnover]')).to_contain_text(m['quoteRecordId'])
        raw=json.loads((Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(day+'.json')).read_bytes())
        q=next(q for q in raw['snapshot']['stocks'] if q['code']==code)
        assert m['quoteAt']==q['quoteAt'] and m['receivedAt']==q['receivedAt'] and m['price']==q['price']
        fields={'dailyReturnPct':100*(q['price']/q['preClose']-1),'turnoverPct':q['turnover'],
                'closeLocation':(q['price']-q['low'])/(q['high']-q['low'])}
        checks=next(e for e in result['evaluations'] if e['id']=='turnover')['checks']
        assert len(checks)==3
        for c in checks:
            assert c['field'] in fields and abs(fields[c['field']]-c['value'])<1e-9
            assert c['evidence']['evidenceId']==m['quoteRecordId']
        original=result.get('originalHistory')
        if os.environ.get('FAYO_OBSERVATIONS'):
            assert original['provider']=='sina' and original['priceBasis']=='unadjusted' and original['bars']==120
            assert original['volumeProof']==dict(source='sina',confirmation='ths',quoteSource='tencent',shares=22578198,lots=225782,historyShares=22578198,historyDifferenceShares=0,quoteDifferenceShares=2,decisionStable=True)
            expect(page.get_by_text('新浪 22578198 股 · 同花顺 22578198 股 · 腾讯 225782 手',exact=False)).to_be_visible()
            assert len(result['evaluations'])==36
            assert all(not e['productionEnabled'] and not e['canTrade'] for e in result['evaluations'])
        audit=page.evaluate("""async ({code,date,data,role})=>{
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const {closeCardCheck}=await import('/nova/close-card-check.mjs');
          const api=async url=>(await fetch(url,{headers:{Authorization:'Bearer '+localStorage.getItem('qd_device')}})).json();
          const path='/api/research/strategy36';
          const check=await readCardEvidence({api,code,role,signal:new AbortController().signal,onlyPaths:[path]});
          const read=()=>closeCardCheck('C29',{[path]:data},{code,date})[0];
          const valid=read();
          if(data.result.originalHistory){
            const proof=data.result.originalHistory.volumeProof;
            ++proof.shares;
            if(!read().includes('未采信'))throw Error('原始成交量冲突未隔离');
            --proof.shares;
            ++proof.historyShares;
            if(!read().includes('未采信'))throw Error('成交量冲突未隔离');
            --proof.historyShares;
          }
          data.result.evidence.historyReceivedAt=Date.parse(date+'T14:58:00+08:00');
          return [valid,read(),check.cards.find(c=>c.cardId==='C29').facts.includes(valid)];
        }""",dict(code=code,date=day,data=data,role=role))
        print(code,audit,errors,flush=True)
        assert '策略可判' in audit[0] and '未采信' in audit[1] and audit[2] and not errors
        views.append(dict(code=code,width=width,role=role,quoteRecordId=m['quoteRecordId'],availableAt=m['availableAt'],
            states=Counter(e['status'] for e in result['evaluations']),card=audit[0],earlyRejected=True,inputs=fields,original=original))
        if width==1440:
            await_stale=base+'/nova/muse-live.html#code=600036&scan='+snapshot
            page.goto(await_stale)
            expect(page.locator('#metaStock')).to_contain_text('业务拒绝')
            expect(page.locator('#metaKline')).to_contain_text('业务拒绝')
            expect(page.locator('[data-rule]')).to_have_count(0)
            expect(page.locator('#outStock')).not_to_contain_text('600884')
    viewer.add_init_script("localStorage.setItem('qd_device',"+json.dumps(visitor)+");localStorage.setItem('qd_role','view')")
    viewer.goto(base+'/nova/muse-live.html#code=600884&scan='+snapshot,wait_until='domcontentloaded')
    expect(viewer.locator('#outBasis')).to_contain_text('证据完整性',timeout=15000)
    expect(viewer.get_by_text('复核 '+day+' 的 36 条规则',exact=True)).to_have_count(0)
    assert not events.read_text()
    return dict(day=day,snapshot=snapshot,views=views,pushCalls=0,physicalDevice=False)

if __name__=='__main__':main(verify,prepare)

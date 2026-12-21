"""FLOW01/02/04/05. Compare one original quote across the real historical screens."""
import json,os
from collections import Counter
from pathlib import Path
from verify_pages85 import main,prepare,local_pair,wait_for_scan,expect
from verify_flow55 import MATCHES,SCORES,is_close_response,checked_receipt,select_row,recheck_stock

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    meta=wait_for_scan(editor,base,token)['closeScan']
    day,snapshot=meta['day'],meta['snapshotId']
    code='600797'
    archive=Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(day+'.json')
    source=json.loads(archive.read_bytes())['snapshot']
    assert source['date']==day and source['source']=='tencent'
    market=meta['market']
    assert len(source['stocks'])==market['observed']==market['adv']+market['dec']+market['flat']
    quote,=[x for x in source['stocks'] if x['code']==code]
    sample={key:quote[key] for key in ('code','tradeDate','price','quoteAt','receivedAt','quoteSource')}
    events=root/'wash-events'
    events.write_text('')
    entry=base+'/nova/index.html#/'
    views=[]
    expect.set_options(timeout=20000)
    for page,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        errors=[]
        ruleRequests=[]
        page.on('request',lambda req:ruleRequests.append(req.url) if '/api/research/strategy36?' in req.url else None)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(entry+'pulse/market-overview',wait_until='domcontentloaded')
        panel=page.locator(f'[data-close-market-batch="{snapshot}"]')
        expect(panel).to_contain_text(f"{market['observed']} / {market['total']} 只")
        panel.get_by_role('link',name='查看同批扫描回执',exact=True).click()
        expect(panel).to_contain_text(f"日线通过 {meta['counts']['evaluated']}")
        for path,kind in [(MATCHES,'matches'),(SCORES,'scores')]:
            with page.expect_response(lambda r:is_close_response(r,path,day)) as response:
                if path==MATCHES:
                    panel.get_by_role('button',name='查看本批六条件与命中',exact=True).click()
                else:
                    page.goto(entry+'lab/strategies')
            data=checked_receipt(response.value,meta)
            target=page.locator(f'[data-close-scan="{kind}"]')
            row,stock,_=select_row(page,target,path,data,code,meta)
            assert all(stock[k]==v for k,v in sample.items())
            identity={k:stock[k] for k in ('quoteRecordId','historyThrough','historyReceivedAt','historySource','barCount','hit','unknown')}
            if path==MATCHES:
                assert stock['hit']
                matched=identity
            else:
                assert identity==matched and data['evidence']['source']=='scoreStock'
                expect(row.locator('summary')).to_contain_text('可用权重 '+str(stock['basis']['avail']))
            with page.expect_response(lambda r:'/api/analyze?' in r.url and 'snapshot=' in r.url) as detail:
                receipt=recheck_stock(page,row,code,meta,stock)
            result=detail.value.json()
            review=result['fourteenReview']
            assert result['currentQuote']['price']==sample['price']
            assert result['currentQuote']['quoteRecordId']==receipt['quoteRecordId'] and len(review['items'])==14
            expect(page.locator('#outBasis')).to_contain_text('/14')
            print(role,kind,receipt['quoteRecordId'],flush=True)
            assert review['code']==code and review['tradeDate']==day
            expect(page.locator('#outBasis')).to_contain_text(f"可判 {review['known']}/14")
            if role=='edit':
                with page.expect_response(lambda r:'/api/research/strategy36?' in r.url and 'snapshot=' in r.url) as reply:
                    page.get_by_text('复核 '+day+' 的 36 条规则',exact=True).click()
                rules=reply.value.json()
                assert rules['closeSnapshotId']==snapshot and rules['result']['quoteRecordId']==receipt['quoteRecordId']
                expect(page.locator('[data-rule]')).to_have_count(36)
                states=Counter(x['status'] for x in rules['result']['evaluations'])
                assert sum(states.values())==36 and not errors,errors
            else:
                expect(page.get_by_text('复核 '+day+' 的 36 条规则',exact=True)).to_have_count(0)
                assert not ruleRequests
                states=None
            assert not errors,errors
            views.append(dict(role=role,width=page.viewport_size['width'],pool=kind,receipt=receipt,identity=identity,
                              fourteen=len(review['items']),known=review['known'],rules=states,ruleReads=len(ruleRequests)))
    assert not events.read_text()
    return dict(day=day,snapshot=snapshot,market=market,sample=sample,views=views,counts=meta['counts'],
                historicalOnly=True,notifications=0)

if __name__=='__main__':main(verify,prepare)

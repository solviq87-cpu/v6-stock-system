"""EV14 and POOL14. Check actual late exclusions without advancing a strategy's clock."""
import json,os
from pathlib import Path
from verify_brief58 import main,local_pair
from verify_pages85 import prepare,wait_for_scan
from playwright.sync_api import expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    state=wait_for_scan(editor,base,token)
    meta=state['closeScan']
    raw=json.loads((Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(meta['day']+'.json')).read_text())
    excluded=raw['excludedQuotes']
    assert all(q['volume']==0 and q['quoteSource']=='tencent' and q['tradeDate']==meta['day'] for q in excluded)
    last=max(q['receivedAt'] for q in excluded)
    assert last>meta['market']['knownAt']
    report=state['localCloseBreadth']['omissionReview']
    assert report==dict(day=meta['day'],scope='close-omissions-only',knownAt=last,total=len(excluded),
                        reasons={'no-volume':len(excluded)},canTrade=False,canNotify=False)
    original=json.loads((Path(__file__).resolve().parents[2]/'docs/validation/fayo-1149-scan-page-recovery.json').read_text())
    assert meta['snapshotId']==original['snapshot'] and meta['counts']==original['counts']
    results=[]
    expect.set_options(timeout=30000)
    for page,key,role in [(editor,token,'edit'),(viewer,visitor,'view')]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/opportunities/scan',wait_until='domcontentloaded')
        panel=page.locator('[data-close-market-batch="'+meta['snapshotId']+'"]').filter(has_text='同批收盘扫描回执').first
        expect(panel).to_contain_text('按原规则排除 2606')
        expect(panel).to_contain_text('缺有效成交量 5 只')
        panel.get_by_role('button',name='查看本批六条件与命中').click()
        receipt=page.locator('[data-close-scan="matches"]').first
        expect(receipt).to_contain_text('已读 50/')
        expect(receipt).to_contain_text('缺有效成交量 5 只')
        expect(receipt).to_contain_text('未满足 21 根日线')
        expect(receipt).to_contain_text('按原规则排除 2606')
        results.append(dict(role=role,width=page.viewport_size['width'],omissions=receipt.locator('[data-close-omissions]').inner_text()))
    assert not events.read_text()
    return dict(day=meta['day'],snapshot=meta['snapshotId'],marketKnownAt=meta['market']['knownAt'],diagnostic=report,
                zeroVolume=sorted(q['code'] for q in excluded),short=meta['shortHistories'],pages=results,pushCalls=0)

if __name__=='__main__':
    main(verify,prepare)

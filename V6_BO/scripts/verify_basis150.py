"""Compare retained Tencent raw and adjusted closes with the live application drawer, offline."""
from verify_continuity144 import prepare
import json,os,re,subprocess
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    original=json.loads((root/'.kline_cache/600519.json').read_text())
    assert original['src']=='tx' and original['adjust']=='qfq' and len(original['rows'])==250
    proof=[]
    for page,key,role in [(edit,token,'edit'),(view,visitor,'view')]:
        page.set_viewport_size({"width":1440 if role=="edit" else 390,"height":950})
        page.set_default_timeout(20000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        packets=[]
        def isbar(r):return '/api/kline?' in r.url and 'code=600519' in r.url and 'minute' not in r.url
        page.on('response',lambda r:packets.append(r) if isbar(r) else None)
        page.goto(base+'/nova/index.html#/pulse/stock')
        page.get_by_role('button',name='查找证券',exact=True).click()
        page.get_by_role('searchbox',name='搜索股票与工作空间').fill('600519')
        page.get_by_role('button',name=re.compile('600519$')).click()
        drawer=page.get_by_role('dialog',name='股票研究面板')
        more=drawer.get_by_role('button',name='加载更早的历史')
        expect(more).to_be_visible(timeout=35000)
        first=packets[-1].json()
        q=first['currentQuote']
        assert q and q.get('closingBasisReview'),(q or {}).get('quoteStatus')
        check=q['closingBasisReview']
        assert check['quoteRecordId']==q['quoteRecordId']
        assert check['historyReceivedAt']==original['receivedAt']
        assert check['status']=='aligned' and check['retrospective'] and check['label']=='XD'
        assert check['preClose']==check['adjustedPrevious']==original['rows'][-2]['close']
        assert check['price']==check['adjustedClose']==original['rows'][-1]['close']
        assert check['reportedPct']==check['changePct']==2.02
        details=drawer.locator('[data-close-basis="aligned"]')
        expect(details).to_be_visible()
        details.locator('summary').click()
        for text in ['XD','报价与前复权日线一致','前复权收盘 1486.4 元','行情前收 1486.4 元','报价 1516.44 元','复算 2.02%','仅供历史核对']:
            expect(details).to_contain_text(text)
        proof.append(dict(role=role,width=page.viewport_size['width'],review=check))
    read="""const {readObservedStock}=require('./src/core/stock-observation-store');
    const result=readObservedStock(process.argv[1],'600519',{provider:'tencent',priceBasis:'unadjusted'});
    if(result.observationCount!==1)throw Error("unexpected archive version"); console.log(JSON.stringify({...result.observations[0],stock:result.stock}));"""
    raw=json.loads(subprocess.check_output(['node','-e',read,Path(os.environ['FAYO_DATA_ROOT'])/'ob36/observations'],
                                          cwd=Path(__file__).resolve().parents[1]))
    stock=raw['stock']
    assert stock['provider']=='tencent' and stock['symbol']=='600519' and stock['priceBasis']=='unadjusted'
    previous,last=stock['bars'][-2:]
    assert previous['date']==check['previousDay'] and previous['close']==1512
    assert last['date']==check['tradeDate'] and last['close']==check['price']
    assert not events.read_text()
    return dict(mode='historical-only',rawHash=raw['observationHash'],previousUnadjusted=previous['close'],
                rawAt=raw['observedAt'],views=proof,notifications=0)
if __name__=='__main__':main(verify,prepare)

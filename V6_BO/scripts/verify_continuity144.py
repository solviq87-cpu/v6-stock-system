"""Verify the first and older chart pages against the same private, dated Tencent cache."""
import json,os,re
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def prepare(launch):
    def run(root,quotes,observations,breadth,*args,**kw):
        return launch(root,Path(os.environ['FAYO_DATA_ROOT'])/'fayo-quotes',Path(os.environ['FAYO_DATA_ROOT'])/'ob36/observations',Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history',*args,**kw)
    return run

def verify(browser,base,password,root):
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    original=json.loads((root/'.kline_cache/600519.json').read_text())
    assert original['src']=='tx' and original['adjust']=='qfq' and len(original['rows'])==250
    proof=[]
    for page,key,role in [(edit,token,'edit'),(view,visitor,'view')]:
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
        print(role,len(first['rows']),first.get('continuity'))
        assert first['hasMore'] and len(first['rows'])==240
        if role=='edit':
            path=re.compile('/api/kline[?].*end=')
            def change(route):
                response=route.fetch()
                body=response.json()
                body['continuity']['through']='0'*64
                route.fulfill(response=response,json=body)
            page.route(path,change)
            more.click()
            expect(drawer).to_contain_text('历史日线版本与当前图表不一致')
            page.unroute(path,change)
            more=drawer.get_by_role('button',name='重试当前周期')
        with page.expect_response(isbar) as prev:
            more.click()
        second=prev.value.json()
        print(role,len(second['rows']),second.get('continuity'))
        assert first['continuity']['preceding']==second['continuity']['through']
        assert not second['hasMore'] and second['continuity']['preceding'] is None
        assert first['rows'][0]['adjustedPreviousClose']==second['rows'][-1]['close']
        assert [(r['date'],r['close']) for r in second['rows']+first['rows']]==[(r['date'],r['close']) for r in original['rows']]
        expect(more).to_have_count(0)
        expect(drawer).not_to_contain_text('历史日线版本与当前图表不一致')
        expect(drawer.locator('[data-stock-chart="600519"][data-chart-period="day"]')).to_be_visible()
        proof.append(dict(role=role,through=first['continuity']['through'],preceding=second['continuity']['through'],
                          pages=[240,10],boundary=second['rows'][-1]['date'],previous=second['rows'][-1]['close'],
                          changedStampRejected=role=='edit'))
    assert not events.read_text()
    return dict(code='600519',source='tx',basis='qfq',receivedAt=original['receivedAt'],proof=proof,notifications=0)
if __name__=='__main__':main(verify,prepare)

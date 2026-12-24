"""FN111. Compare the retained close and an explicit, compact import of the same real observations."""
from pathlib import Path
import hashlib,json,os,sys,math
from verify_distribution import open_observation,reference,verify_distribution
from datetime import datetime
from verify_momentum200 import replay_at

preopen=int(datetime.fromisoformat('2026-12-22T09:05:00+08:00').timestamp()*1000) if '--preopen' in sys.argv else None
from verify_pages85 import prepare,local_pair,main,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/research/observed-regime'
    state=editor.request.get(base+'/api/state',headers=headers).json()
    close=state['localCloseBreadth']
    raw=(Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(close['day']+'.json')).read_bytes()
    source=json.loads(raw)
    snap=source['snapshot']
    stocks=snap['stocks']
    codes={x['code'] for x in source['roster']['entries']}
    observed={x['code'] for x in stocks}
    assert observed<codes and len(observed)==len(stocks)
    assert all(x['tradeDate']==close['day'] and x['quoteSource']=='tencent' and x['quoteAt']<=x['receivedAt']
               and x['pctChange']==x['pct'] and abs((x['price']/x['preClose']-1)*100-x['pct'])<=.02 for x in stocks)
    up=sum(x['pct']>0 for x in stocks)
    down=sum(x['pct']<0 for x in stocks)
    flat=len(stocks)-up-down
    compact=dict(snapshot={**snap,'stocks':[{k:x[k] for k in ['code','pctChange','quoteAt','receivedAt','quoteFreshness']} for x in stocks]})
    upload=json.dumps(compact,separators=(',',':')).encode()
    assert len(upload)<1024*1024
    changes=[x['pct'] for x in stocks]
    expected=reference(changes,len(codes))
    paths=[]
    for width in (1440,390):
        page,bench,button=open_observation(browser,base,token,width,preopen)
        for mode in ('archive','upload'):
            if mode=='upload':
                bench.get_by_label('市场观测证据',exact=True).set_input_files(dict(name='observed.json',mimeType='application/json',buffer=upload))
            with page.expect_response(url,timeout=14000) as res:
                button.tap() if width==390 else button.click()
            resp=res.value
            data=resp.json()
            print(width,mode,resp.status,str(data)[:260],flush=True)
            assert data['ok'] and data['verifiedLive'] is False
            a=data['analysis']
            b=a['breadth']
            assert not a['usable'] and a['regime'] is None and a['weights'] is None
            assert (b['universeSize'],b['observed'],b['up'],b['down'],b['flat'])==(len(codes),len(stocks),up,down,flat)
            assert b['qualifiedObserved']==0 and not b['decisionUsable'] and b['decisionBreadthScore'] is None
            assert b['rejectedDecisionSymbols']==len(stocks) and b['invalid']==0
            if mode=='archive':
                payload=resp.request.post_data_json
                assert set(payload)=={'closeReceipt'} and data['closeReceipt']==payload['closeReceipt']
                assert all(close[k]==v for k,v in data['closeReceipt'].items())
                assert data['historicalOnly'] and not any(data[k] for k in ['canTrade','canNotify','canTrain'])
                assert 'no-store' in resp.headers['cache-control']
                assert max(x['quoteAt'] for x in stocks)+15000<data['asOf']
                dist=b['distribution']
                assert dist.keys()==expected.keys() and all(math.isclose(dist[k],v,abs_tol=1e-10) for k,v in expected.items())
                labels=verify_distribution(bench,expected)
                expect(bench).to_contain_text('不参与盘中判断')
                expect(bench).to_contain_text('腾讯收盘行情 · 新浪名册')
            else:
                assert resp.request.post_data_json==compact and 'distribution' not in b
                expect(bench).not_to_contain_text('同批涨跌分布')
                expect(bench).not_to_contain_text('腾讯收盘行情 · 新浪名册')
            expect(bench).to_contain_text('0 / '+str(len(codes)))
            expect(bench).to_contain_text(f'{up} / {down}')
            for label,value in [('名册未覆盖',len(codes-observed)),('无效记录',0),('平盘',flat)]:
                expect(bench.locator('.fy-metric').filter(has_text=label).locator('strong')).to_have_text(str(value))
            paths.append(dict(width=width,mode=mode,display=labels if mode=="archive" else None,qualified=b['qualifiedObserved'],observed=b['observed'],
                              missing=len(codes-observed),invalid=b['invalid'],decisionUsable=b['decisionUsable'],reason=a['reason']))
        page.close()
    denied=viewer.request.post(url,headers={**origin,'Authorization':'Bearer '+visitor},data=payload)
    assert not denied.json()['ok'] and 'analysis' not in denied.json()
    changed={**payload['closeReceipt'],'knownAt':close['knownAt']-1}
    for bad in [dict(closeReceipt=changed),dict(**payload,snapshot=snap['date'])]:
        r=editor.request.post(url,headers=headers,data=bad)
        assert r.status==409 and 'analysis' not in r.json()
    assert not events.read_text()
    return dict(clockReplay=preopen,distribution=expected,archiveHash=hashlib.sha256(raw).hexdigest(),receipt=payload['closeReceipt'],paths=paths,
                viewerDenied=True,changedDenied=True,mixedDenied=True,physicalDevice=False,notifications=0)
if __name__=='__main__':main(verify,(lambda original:replay_at(original,preopen,prepare)) if preopen else prepare)

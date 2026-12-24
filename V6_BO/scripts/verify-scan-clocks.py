"""Bind the original workbench to retained provider observations, not file clocks."""
import json, sys, math, runpy
from pathlib import Path
from statistics import mean
from verify_brief58 import main, local_pair, expect

workers=runpy.run_path(str(Path(__file__).with_name('verify-cache-workers.py')))
codes=workers['codes']
sha=workers['sha']

def measures(rows):
    closes=[b['close'] for b in rows]
    diffs=[b-a for a,b in zip(closes[-15:],closes[-14:])]
    gain=sum(d for d in diffs if d>0)
    loss=-sum(d for d in diffs if d<0)
    tr=[max(b['high'],a)-min(b['low'],a) for a,b in zip(closes[-15:],rows[-14:])]
    return dict(close=closes[-1],close20=closes[-21],ma5=mean(closes[-5:]),ma20=mean(closes[-20:]),
                ma50=mean(closes[-50:]),ma5Prev=mean(closes[-6:-1]),ma20Prev=mean(closes[-21:-1]),
                vol20=mean(b['volume'] for b in rows[-21:-1]),atr14=mean(tr),
                rsi14=100*gain/(gain+loss) if gain+loss else 50)

def verify(browser,base,password,root):
    editor,_,token,_,_,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/research/'
    originals={}
    for code in codes:
        raw=(Path(sys.argv[2])/(code+'.json')).read_bytes()
        source=json.loads(raw)
        assert source['code']==code and source['adjust']=='qfq' and source['src']=='tx'
        bars=source['rows']
        original=editor.request.get(base+'/api/kline',headers=headers,params=dict(code=code,n=60)).json()
        assert original['dataQuality']['receivedAt']==source['receivedAt']
        originals[code]=dict(hash=sha(raw),receivedAt=source['receivedAt'],to=bars[-1]['date'],
                             bars=len(bars),values=measures(bars))
    assert editor.request.post(url+'disk-save',headers=headers,data=dict(codes=codes)).json()['readbackCount']==2
    views=[]
    for width,kind,label,field in [(390,'cache','内存','observedAt'),(1440,'disk','磁盘','to')]:
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/backtest',wait_until='domcontentloaded')
        panel=page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading',name='服务端历史库',exact=True))
        expect(panel.get_by_role('heading',name='研究容量',exact=True)).to_be_visible()
        panel.get_by_placeholder('600519,000001',exact=True).fill(','.join(codes))
        output=panel.locator('.fy-signal-research-output')
        button=panel.get_by_role('button',name=label+'形态扫描',exact=True)
        endpoint=url+kind+'-scan'
        def read():
            with page.expect_response(endpoint) as receipt:
                button.tap() if width==390 else button.click()
            expect(button).to_be_enabled()
            return receipt.value.json()
        data=read()
        assert data['ok'] and data['selected']==data['accepted']==2 and not data['skipped']
        results=[]
        for row in data['result']['items']:
            code=row['symbol']
            source=originals[code]
            assert row['patternDate']==source['to'] and row['quality']['timestamp']==source['receivedAt']
            assert all(math.isclose(v,row['patterns']['inputs'][k],abs_tol=1e-9) for k,v in source['values'].items())
            title=code+' · '+source['to']+' · 形态与策略依据'
            target=output.get_by_text(title,exact=True)
            target.click()
            details=target.locator('..')
            details.get_by_text('逐项查看形态条件与缺项',exact=True).click()
            lines=details.locator('details').filter(has_text='逐项查看形态条件与缺项').locator('tbody tr').all_inner_texts()
            checks=row['patterns']['checks']
            assert len(checks)==len(lines)==17
            for item,line in zip(checks,lines):
                status=dict(matched='命中',not_matched='未命中',insufficient_data='数据不足')[item['status']]
                assert line.split('\t')==[item['label'],status,item['detail'],str(item['requiredBars'])],line
            assert row['strategy']['configHash'] in details.inner_text()
            results.append(dict(code=code,count=len(lines),digest=sha(json.dumps(lines).encode()),
                            config=row['strategy']['configHash'],observedAt=row['quality']['timestamp']))
        def conflict(route):
            upstream=route.fetch()
            receipt=upstream.json()
            source=receipt['cacheEvidence'][0]
            source[field]=source[field]-1 if field=='observedAt' else source['from']
            route.fulfill(response=upstream,json=receipt)
        page.route(endpoint,conflict,times=1)
        read()
        expect(panel.locator('output')).to_contain_text('接收时间或末日不符')
        expect(output).to_be_empty()
        restored=read()
        assert restored['cacheEvidence']==data['cacheEvidence']
        for code in codes:expect(output).to_contain_text(code+' · '+originals[code]['to']+' · 形态与策略依据')
        views.append(dict(width=width,source=kind,results=results,negativeField=field,cleared=True,recovered=True))
        page.close()
    assert views[0]['results']==views[1]['results'] and not events.read_text()
    return dict(inputs=originals,views=views,notifications=0,scope='original receipt only, no per-session first knowledge or trading; browser-only negative controls')

if __name__=='__main__':main(verify,workers['seed'])

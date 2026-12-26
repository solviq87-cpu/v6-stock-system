"""Exercise the original memory and persisted scans against all provided daily files."""
import json, math, runpy, sys
from pathlib import Path
from verify_brief58 import main, local_pair, expect

helpers=runpy.run_path(str(Path(__file__).with_name('verify-scan-clocks.py')))
workers=helpers['workers']
folder=Path(sys.argv[2])
codes=workers['codes']
codes[:]=sorted(f.stem for f in folder.glob('??????.json'))
assert 0<len(codes)<=100

def verify(browser,base,password,root):
    editor,_,token,_,_,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/research/'
    sources={}
    for code in codes:
        raw=(folder/(code+'.json')).read_bytes()
        k=json.loads(raw)
        assert k['src']=='tx' and k['code']==code and k['adjust']=='qfq'
        bars=k['rows']
        assert all(b.get('firstObservedAt') is None for b in bars)
        assert editor.request.get(base+'/api/kline',headers=headers,params=dict(code=code,n=60)).json()['dataQuality']['receivedAt']==k['receivedAt']
        sources[code]=dict(sha256=workers['sha'](raw),receivedAt=k['receivedAt'],to=bars[-1]['date'],
                           bars=len(bars),inputs=helpers['measures'](bars))
    saved=editor.request.post(url+'disk-save',headers=headers,data=dict(codes=codes)).json()
    print('saved',saved.get('readbackCount'),str(saved.get('skipped'))[:150],flush=True)
    assert saved['readbackCount']==len(codes)
    views=[]
    for width,kind,label in [(390,'cache','内存'),(1440,'disk','磁盘')]:
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/backtest',wait_until='domcontentloaded')
        panel=page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading',name='服务端历史库',exact=True))
        expect(panel.get_by_role('heading',name='研究容量',exact=True)).to_be_visible()
        panel.get_by_placeholder('600519,000001',exact=True).fill(','.join(codes))
        output=panel.locator('.fy-signal-research-output')
        button=panel.get_by_role('button',name=label+'形态扫描',exact=True)
        endpoint=url+kind+'-scan'
        with page.expect_response(endpoint,timeout=60000) as response:
            button.tap() if width==390 else button.click()
        data=response.value.json()
        assert data['ok'] and data['accepted']==len(codes) and not data['skipped'],str(data)[:250]
        inputs={x['symbol']:x for x in data['cacheEvidence']}
        assert sorted(inputs)==codes
        expect(output).to_contain_text('逐日首次观测声明')
        seen=[]
        for row in data['result']['items']:
            code=row['symbol']
            s=sources[code]
            assert s['receivedAt']==inputs[code]['observedAt']==row['quality']['timestamp']
            assert s['to']==row['patternDate'] and s['bars']==inputs[code]['bars']
            assert inputs[code]['firstObservations']==dict(sameDay=0,late=0,missing=s['bars'])
            assert all(math.isclose(v,row['patterns']['inputs'][k],abs_tol=1e-9) for k,v in s['inputs'].items())
            seen.append(code)
        assert sorted(seen)==codes
        displays=output.get_by_text('当日收盘后 0 根 · 后补 0 根 · 缺失 '+str(s['bars'])+' 根',exact=True).count()
        print(kind,len(seen),displays,flush=True)
        assert displays==len(codes)
        views.append(dict(width=width,kind=kind,displayed=displays,firstObservations={k:r['firstObservations'] for k,r in inputs.items()}))
        page.close()
    assert not events.read_text()
    return dict(sources=sources,views=views,notifications=0,scope='original tx qfq local daily files, no historical availability certification')
if __name__=='__main__':
    main(verify,workers['seed'])

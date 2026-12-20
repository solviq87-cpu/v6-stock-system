"""POOL14. Exercise the original trend producer against copied historical inputs."""
import hashlib,json,os,shutil,time
from pathlib import Path
from verify_brief58 import local_pair,main
from playwright.sync_api import expect

def prepare(launch):
    def start(directory,_q,_o,_b,port,**kwargs):
        assets=Path(os.environ['FAYO_DATA_ROOT'])
        stocks=json.loads((assets/'fayo-history/2026-12-18.json').read_text())['snapshot']['stocks']
        assert len(stocks)==len({r['code'] for r in stocks})==5577
        snapshot=directory/'stocks_snapshot.json'
        snapshot.write_text(json.dumps(dict(rows=stocks,at=max(r['receivedAt'] for r in stocks))))
        snapshot.chmod(0o600)
        cache=directory/'.kline_cache'
        cache.mkdir(mode=0o700)
        for row in stocks:
            shutil.copy2(assets/'ths1149'/(row['code']+'.json'),cache)
        shutil.copy2(Path(os.environ['FAYO_TREND_MODEL']),directory/'learnall.json')
        return launch(directory,None,None,None,port,**kwargs)
    return start

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/trend-scan'
    assert not viewer.request.post(url,headers=dict(headers,Authorization='Bearer '+visitor),data={'n':30}).json()['ok']
    assert editor.request.post(url,headers=headers,data={'n':30}).json()['pending']
    for _ in range(480):
        record=editor.request.get(url,headers=headers).json()
        prog=record['prog']
        if prog['t']:break
        time.sleep(.25)
    print(prog,record['basis'],record['items'][:1],flush=True)
    assert prog['ok']
    state=editor.request.get(base+'/api/state',headers=headers).json()
    print(state.get('trendScanBasis'),len(state.get('trendScan',[])),events.read_text(),flush=True)
    proof=record['basis']['publication']
    assert proof['model']==hashlib.sha256(Path(os.environ['FAYO_TREND_MODEL']).read_bytes()).hexdigest()
    assert state['trendScanBasis']==record['basis'] and state['trendScan']==record['items']
    assert proof['scanned']==5577==sum(proof[k] for k in ('screened','unjudged','excluded'))
    assert len(record['items'])==30 and len({r['lift'] for r in record['items']})>1
    assert all(a['lift']>=b['lift'] for a,b in zip(record['items'],record['items'][1:]))
    expect.set_options(timeout=12000)
    paths=[]
    for p,role,key in [(viewer,'view',visitor),(editor,'edit',token)]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+'/nova/index.html#/opportunities/all',wait_until='domcontentloaded')
        directory=p.locator('.fy-signal-directory').first
        directory.locator('summary').first.click()
        directory.get_by_role('searchbox').fill('全市场扫描')
        directory.get_by_role('button',name='全市场扫描').click()
        p.wait_for_url('**#/opportunities/scan')
        panel=p.locator('[data-trend-publication]')
        expect(panel).to_be_visible()
        summary=panel.inner_text()
        for k in ('scanned','unjudged','excluded','screened','n'):assert str(proof[k]) in summary
        for reason in proof['reasons']:assert reason['label'] in summary
        entries=p.locator('[data-trend-evidence]')
        expect(entries).to_have_count(30)
        for row in record['items']:
            detail=p.locator('[data-trend-evidence="'+row['code']+'"]').inner_text()
            for field in ('ztP','upP','baseZt','lift','capYi','amp20','dd60','why'):
                assert str(row[field]) in detail,(field,detail)
            assert '2026-12-18' in detail and 'ths' in detail
        p.go_back()
        p.get_by_text('更多筛选与工具',exact=True).first.click()
        p.locator('select[aria-label="选择股票池"]').select_option('scan')
        expect(panel).to_be_visible()
        expect(entries).to_have_count(30)
        paths.append(dict(role=role,directory=True,aggregate=True,width=p.viewport_size['width'],cards=30))
    assert not events.read_text()
    return dict(record=record,paths=paths,notifications=0,viewerWriteDenied=True,context='2026-12-18 historical observation. Training labels through Dec 17. No live or predictive performance claim.')

if __name__=='__main__':main(verify,prepare)

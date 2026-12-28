"""Reconcile two closed THS pools and the Tencent Shanghai series on the actual pages."""
import base64,hashlib,json,os,shutil,socket,sys,tempfile,time
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright,expect
from verify_restore61 import launch,local_pair


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def reference(data,original):
    state=json.loads(original)['state']
    market={m['date']:m for m in state['market']}
    def pool(date):
        p,=[p for p in market[date]['structurePools'] if p['provider']=='ths-backfill']
        codes={x['code'] for x in p['sealed']}
        assert p['complete'] and p['totalCount']==len(codes)
        return codes
    prior,today=pool('2026-12-17'),pool('2026-12-18')
    common=sorted(prior&today)
    index=json.loads((data/'ths1149/sh000001-2026-12-18.json').read_bytes())
    raw=base64.b64decode(index['data'])
    assert digest(raw)==index['sha256']
    rows=json.loads(raw)['data']['sh000001']['day'][-20:]
    series=[{'tradeDate':r[0],'shanghaiClose':float(r[2])} for r in rows]
    return dict(repeated=common,prior=len(prior),today=len(today),window=series,indexHash=index['sha256'],archiveHash=digest(original))


def check(browser,base,root,password,expected):
    client,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    (root/'wash-events').write_text('')
    for _ in range(150):
        state=client.request.get(base+'/api/state',headers=headers).json()
        if state.get('closeScan'):break
        time.sleep(1)
    meta=state['closeScan']
    path='/api/shortline?scope=close&day='+meta['day']+'&snapshot='
    url=base+path+meta['snapshotId']
    def read(address,auth=headers):
        return client.request.get(address,headers=auth,timeout=35000)
    for auth in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        assert read(url,auth).json().get('locked')
    assert read(url+'&day=2026-12-18').status==400
    assert read(base+path+'0'*24).status==409
    first=read(url)
    r=first.json()
    print('close',first.status,r.get('scope'),r.get('error'),flush=True)
    assert first.ok and r['snapshotDay']=='20261218' and r['snapshotId']==meta['snapshotId']
    assert all(r['evidence'][k]==v for k,v in expected.items())
    assert r['cycle']['stage']=='修复期' and r['strongPositiveRate']==10/47
    values=[x['shanghaiClose'] for x in expected['window']]
    assert r['timing']['ma20']==round(sum(values)/20,2)==3610.03
    assert r['timing']['last']==values[-1]==3619.74 and r['timing']['pass']
    assert r['knownAt']<=r['generatedAt'] and r['historicalOnly']
    assert not any(r[k] for k in ['canTrade','canNotify','decisionUsable','snapshotRetained'])
    assert not r.get('candidates')
    pages=[]
    for width in (1440,390):
        for role,key in [('view',visitor),('edit',token)]:
            page=browser.new_page(service_workers='block',viewport={'width':width,'height':960},is_mobile=width==390,has_touch=width==390)
            page.set_default_timeout(30000)
            page.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base+'/') else route.abort())
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
            requests=[]
            page.on('request',lambda req:requests.append(req.method) if req.url.startswith(base+path) else None)
            for route in (['all','shortline'] if role=='edit' else ['all']):
                print(width,role,route,flush=True)
                page.goto(base+'/nova/index.html#/opportunities/'+route,wait_until='domcontentloaded')
                panel=page.locator('[data-shortline-close]')
                if route=='all':
                    page.get_by_text('数据状态与覆盖范围',exact=True).click()
                    original=page.locator('[data-aggregate-pool="shortline"]')
                    expect(original).to_contain_text('仅编辑身份可读' if role=='view' else '未取得盘中归档')
                if role=='view':
                    expect(panel).to_have_count(0)
                    assert not requests
                    continue
                expect(panel).to_contain_text('修复期')
                panel.locator(':scope > summary').click()
                for text in ['10 / 47','21.28%','3619.74','3610.03',meta['snapshotId'],*expected['repeated']]:
                    expect(panel).to_contain_text(text)
                panel.get_by_text('核对指数与档案',exact=True).click()
                expect(panel.locator('tbody tr')).to_have_count(20)
                expect(panel).to_contain_text(expected['archiveHash'])
                retry=panel.get_by_role('button',name='重读短线收盘依据')
                page.route(url,lambda request:request.abort(),times=1)
                retry.click()
                expect(panel).to_contain_text('待核对')
                expect(panel).not_to_contain_text('3619.74')
                with page.expect_response(lambda response:response.url==url) as reply:retry.click()
                recovered=reply.value.json()
                assert recovered['reviewId']==r['reviewId'] and recovered['evidence']==r['evidence']
                expect(panel).to_contain_text('3619.74')
                pages.append(dict(width=width,route=route,generatedAt=recovered['generatedAt'],cleared=True,recovered=True))
                page.goto('about:blank')
            assert not requests or set(requests)=={'GET'}
            page.close()
    assert not (root/'wash-events').read_text()
    return dict(response=r,pages=pages,denied=['anonymous','viewer'],viewerRequests=0,wrongBatch=409,duplicateDay=400,pushCalls=0)


def run(data,root):
    os.environ['V6_CLOSE_HISTORY_DIR']=os.pathsep.join(str(data/s) for s in ('ths1149','scan1149'))
    file=root/'data/shortline-research/research.json'
    file.parent.mkdir(mode=0o700,parents=True)
    shutil.copy(data/'candidate/data/shortline-research/research.json',file)
    original=file.read_bytes()
    expected=reference(data,original)
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    base=f'http://127.0.0.1:{port}'
    child,password=launch(root,data/'fayo-quotes',data/'ob36',data/'fayo-history',port,measure_wash=True)
    try:
        for _ in range(130):
            assert child.poll() is None
            try:
                with urlopen(base+'/api/lock/status',timeout=1):break
            except OSError:time.sleep(.25)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
            proof=check(browser,base,root,password,expected)
            browser.close()
    finally:
        child.terminate()
        child.wait(timeout=20)
    assert file.read_bytes()==original
    return dict(proof,archiveUnchanged=True)


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as path:
        receipt=run(Path(sys.argv[1]).resolve(),Path(path))
        Path(sys.argv[2]).write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')

"""One editor job shared across two widths, original close archive or an explicit recovered session snapshot."""
from pathlib import Path
import json, os, shutil, socket, subprocess, sys, tempfile, time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect
from verify_restore61 import launch, local_pair, HERE


def exercise(browser,base,password,root,data,snapshot=None):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    (root/'wash-events').write_text('')
    url=base+'/api/backtest'
    if snapshot:
        state=editor.request.get(base+'/api/state',headers=headers).json()
        assert not state.get('closeScan')
        scan=None
    else:
        deadline=time.monotonic()+180
        while time.monotonic()<deadline:
            state=editor.request.get(base+'/api/state',headers=headers).json()
            if state.get('closeScan'):break
            time.sleep(1)
        scan=state['closeScan']
        print(scan['snapshotId'],scan['chartable'],flush=True)
    posts=[]
    def page_for(width,role,key):
        p=browser.new_page(viewport={'width':width,'height':940},has_touch=width==390,is_mobile=width==390,service_workers='block')
        p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        p.on('request',lambda r:posts.append((width,role)) if r.url==url and r.method=='POST' else None)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        p.goto(base+'/nova/index.html#/lab/backtest',wait_until='domcontentloaded')
        box=p.locator('section').filter(has=p.get_by_role('heading',name='全市场历史评分检验',exact=True)).last
        start=box.get_by_role('button',name='启动历史评分检验',exact=True)
        if role=='edit':expect(start).to_be_enabled(timeout=30000)
        else:expect(start).to_be_disabled(timeout=30000)
        return p,box,start
    desk=page_for(1440,'edit',token)
    mobile=page_for(390,'edit',token)
    readOnly=page_for(390,'view',visitor)
    denied=viewer.request.post(url,headers=dict(origin,Authorization='Bearer '+visitor),data={}).json()
    assert denied.get('locked') and not denied.get('pending')
    def submit(entry):
        p,box,button=entry
        with p.expect_response(lambda r:r.url==url and r.request.method=='POST') as rx:button.click()
        return rx.value.json()
    started=time.monotonic()
    first=submit(desk)
    run=first['runId']
    assert first['pending'] and not first['reused']
    desk[1].get_by_role('button',name='停止等待结果').click()
    expect(desk[1]).to_contain_text('已停止本页等待')
    second=submit(mobile)
    assert second['reused'] and second['runId']==run
    print('shared',run,flush=True)
    # Reopen the result from the viewing device while the same worker runs.
    p,box,_=readOnly
    with p.expect_response(lambda r:r.url==url+'/result') as active:
        box.get_by_role('button',name='读取已保存结果',exact=True).click()
    running=active.value.json()
    assert running['pendingRunId']==run and running['runId'] is None and running['empty']
    expect(box).to_contain_text('后台运行中 · '+run)
    assert box.locator('[data-score-samples]').count()==0
    expect(mobile[1]).to_contain_text('已核对任务编号 '+run,timeout=105000)
    elapsed=round(time.monotonic()-started,2)
    results=[]
    for page,box,_ in (desk,readOnly):
        with page.expect_response(lambda r:r.url==url+'/result') as rx:
            box.get_by_role('button',name='读取已保存结果',exact=True).click()
        results.append(rx.value.json())
    r=results[0]
    assert results[1]==r and r['runId']==run and not r['pending']
    a=r['inputQuality'].get('archive')
    if scan:
        assert a['snapshotId']==scan['snapshotId'] and a['verifiedHistories']==scan['chartable']
        assert r['股票数']+a['insufficient']==a['verifiedHistories']
    else:
        assert a is None and 0<r['股票数']<=len(snapshot['rows'])
    print('published',elapsed,a,r['股票数'],r['总样本'],flush=True)
    assert r['股票数']*39==r['总样本']+r['unknownOutcomeCount']
    assert sum(v['样本数'] for v in r['分数段命中率'].values())==r['总样本']
    for page,box,_ in (desk,mobile,readOnly):
        if a:expect(box).to_contain_text(a['snapshotId'])
        expect(box).to_contain_text(r['inputQuality']['scoreVersion'])
        expect(box).to_contain_text(run)
        expect(box).to_contain_text(str(r['总样本']))
        details=box.locator('[data-score-samples]')
        details.locator('summary').first.click()
        entries=details.locator(':scope > details')
        expect(entries).to_have_count(30)
        assert entries.locator(':scope > details').count()==30
        entries.first.locator('summary').first.click()
        expect(entries.first).to_contain_text(r['明细样本'][0]['nextDate'])
        expect(details).to_contain_text(r['明细样本'][0]['code'])
    for x in r['明细样本']:
        raw=json.loads((data/'ths1149'/(x['code']+'.json')).read_text())
        series=raw['rows']
        i=next(i for i,row in enumerate(series) if row['date']==x['date'])
        assert raw['src']==x['source']=='ths' and series[i+1]['date']==x['nextDate']
        assert series[i+1]['pct']==x['nextPct'] and x['hit']==(x['nextPct']>=5)
    # Isolated negative control using the completed receipt. A conflicting
    # pending identity must not expose samples from a prior valid read.
    p,box,_=readOnly
    p.route(url+'/result',lambda route:route.fulfill(json=dict(r,pending=True,pendingRunId=run)),times=1)
    box.get_by_role('button',name='读取已保存结果',exact=True).click()
    expect(box).to_contain_text('结果归属无法核对')
    assert box.locator('[data-score-samples]').count()==0
    assert posts==[(1440,'edit'),(390,'edit')] and not (root/'wash-events').read_text()
    return dict(runId=run,elapsedSeconds=elapsed,archive=a,details=[{k:x[k] for k in ('date','code','score','source','adjust','nextDate','nextPct','hit')} for x in r['明细样本']],posts=posts,viewerDenied=True,desktopWaitStopped=True,mobileReused=True,
                viewerRead=True,pendingRead=running["pendingRunId"],conflictingIdentityRejected=True,detailsChecked=30,eligible=r['股票数'],samples=r['总样本'],unknown=r['unknownOutcomeCount'],
                bands=r['分数段命中率'],historicalUniverseVerified=r['historicalUniverseVerified'],executionSimulated=r['executionSimulated'],
                scoreVersion=r['inputQuality']['scoreVersion'],pushCalls=0)


def verify(data,root,recovered=None):
    os.environ['V6_CLOSE_HISTORY_DIR']=os.pathsep.join(str(data/s) for s in ('ths1149','scan1149'))
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    base=f'http://127.0.0.1:{port}'
    quotes=data/'fayo-quotes'
    snapshot=None
    if recovered:
        snapshot=json.loads(recovered.read_bytes())
        shutil.copyfile(recovered,root/'stocks_snapshot.json')
        quotes=root/'input'
        quotes.mkdir()
        cache=quotes/'.kline_cache'
        cache.mkdir()
        for p in (data/'ths1149').glob('[0-9]'*6+'.json'):
            shutil.copyfile(p,cache/p.name)
    child,password=launch(root,quotes,data/'ob36',data/'fayo-history',port,measure_wash=True)
    try:
        for _ in range(130):
            assert child.poll() is None
            try:
                with urlopen(base+'/api/lock/status',timeout=1):break
            except OSError:time.sleep(.25)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
            proof=exercise(browser,base,password,root,data,snapshot)
            browser.close()
    finally:
        child.terminate()
        child.wait(timeout=20)
    script="console.log(require('../src/server/score-backtest-receipt').restore(process.argv[1]).runId)"
    saved=subprocess.check_output(['node','-e',script,root/'data/score-backtest'],cwd=HERE,text=True).strip()
    assert saved==proof['runId']
    return dict(proof,restored=saved,live=False,recovered=snapshot["snapshotVersion"] if snapshot else None)


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as path:
        receipt=verify(Path(sys.argv[1]).resolve(),Path(path),Path(sys.argv[3]) if len(sys.argv)>3 else None)
        Path(sys.argv[2]).write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')

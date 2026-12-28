"""ACT11/17: pinned historical daily bars in the two actual product entries."""
import time as timer
from datetime import datetime
import hashlib,json,os,re,shutil,sys,tempfile
from pathlib import Path
from playwright.sync_api import expect
from verify_bundle164 import HERE,REPO,smoke,extract
from verify_pages85 import local_pair,wait_for_scan

assets=Path(os.environ['FAYO_DATA_ROOT'])
proof=json.loads((REPO/'docs/validation/fayo-1149-close-partial.json').read_text())
code='600797'
clock='2026-12-22T09:05:00+08:00'


def replay(browser,base,password,breadth,role_check):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    meta=wait_for_scan(editor,base,token)['closeScan']
    snapshot=meta['snapshotId']
    raw=(assets/'ths-close'/f'{code}.json').read_bytes()
    quotes=(breadth/(meta['day']+'.json')).read_bytes()
    assert hashlib.sha256(quotes).hexdigest()==proof['rawHash']
    q=next(x for x in json.loads(quotes)['snapshot']['stocks'] if x['code']==code)
    bars=json.loads(raw)['history']['rows']+[dict(date=meta['day'],open=q['open'],high=q['high'],low=q['low'],close=q['price'])]
    result=[]
    expect.set_options(timeout=10000)
    for page,key,role in [(editor,token,'edit'),(viewer,visitor,'view')]:
        role_check(page,base,role,{'Origin':base,'Authorization':'Bearer '+key})
        # Align both browser clocks to the start of the same isolated replay.
        page.clock.set_system_time(datetime.fromisoformat(clock).timestamp()+timer.monotonic()-started)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.set_default_timeout(14000)
        with page.expect_response(lambda r:'/api/kline?' in r.url and code in r.url) as response:
            page.goto(base+'/nova/muse-live.html#code='+code+'&scan='+snapshot,wait_until='domcontentloaded')
        daily=response.value.json()
        assert daily['code']==code and daily['closeSnapshotId']==snapshot
        source=bars[-len(daily['rows']):]
        assert len(source)>=10 and all(row[k]==orig[k] for row,orig in zip(daily['rows'],source,strict=True)
            for k in ('date','open','high','low','close'))
        expect(page.locator('#metaKline')).to_contain_text('周期=day')
        viewports=[(1440,900)] if role=='edit' else [(320,568),(568,320),(375,845),(845,375)]
        cdp=page.context.new_cdp_session(page)
        for w,h in viewports:
            page.set_viewport_size(dict(width=w,height=h))
            print(role,w,flush=True)
            page.locator('#btnKFull').click()
            close=page.locator('#kFullClose')
            expect(close).to_be_in_viewport()
            rotate=page.locator('#orient')
            if w<h:
                rotate.tap()
                expect(page.locator('#kFull')).to_have_class(re.compile(r'\brot\b'))
            else:
                expect(rotate).to_be_disabled()
            canvas=page.locator('#fullChart')
            expect(canvas).to_be_in_viewport(ratio=.99)
            box=canvas.bounding_box()
            assert box['width']>90 and box['height']>90
            reads=[]
            for fraction in (.24,.72):
                x=box['x']+box['width']*(fraction if w>=h else .5)
                y=box['y']+box['height']*(.5 if w>=h else fraction)
                if role=='edit':
                    page.mouse.move(x,y)
                else:
                    cdp.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[dict(x=x,y=y)]))
                    page.wait_for_timeout(410)
                    cdp.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
                shown=source[-100:]
                bar=shown[int(fraction*len(shown))]
                label=page.locator('#fullBar').inner_text()
                print(label,bar['date'],flush=True)
                assert label.startswith(bar['date']) and [float(v) for v in label.split()[3::2]]==[bar[k] for k in ('open','high','low','close')]
                reads.append(label)
            if w<h:
                page.set_viewport_size(dict(width=h,height=w))
                expect(rotate).to_be_disabled()
                expect(page.locator('#kFull')).not_to_have_class(re.compile(r'\brot\b'))
            close.click()
            expect(canvas).to_have_count(0)
            page.locator('#btnKFull').click()
            expect(close).to_be_in_viewport()
            page.keyboard.press('Escape')
            expect(canvas).to_have_count(0)
            result.append(dict(width=w,height=h,role=role,readouts=reads,closed=True,escape=True))
        if role=='view':page.set_viewport_size(dict(width=390,height=900))
        page.goto(base+'/nova/index.html#/pulse/stock')
        page.get_by_role('button',name='查找证券',exact=True).click()
        dlg=page.get_by_role('dialog',name='全局搜索')
        dlg.get_by_role('searchbox').fill(code)
        dlg.get_by_role('button',name=re.compile(code+'$')).click()
        drawer=page.get_by_role('dialog',name='股票研究面板')
        drawer.locator('[data-detail-tab="marks"]').click()
        date=drawer.get_by_label('标记交易日')
        assert date.get_attribute('type')=='date'
        marks=[]
        for bar in source[-2:][::-1]:
            date.fill(bar['date'])
            with page.expect_response(lambda r:'/api/kline-marks?' in r.url) as reply:
                drawer.get_by_role('button',name='读取原始标记').click()
            r=reply.value.json()
            assert r['code']==code and r['closeSnapshotId']==snapshot and r['asOf']==r['focusBar']['date']==bar['date']
            assert r['focusBar']['close']==bar['close'] and r['canSeePaper']==('paper' in r)==(role=='edit')
            message=bar['date']+' · 收盘 '+str(bar['close'])
            expect(drawer).to_contain_text(message)
            marks.append(message)
        date.fill('2026-12-22')
        drawer.get_by_role('button',name='读取原始标记').click()
        expect(page.get_by_text('标记日期超过所选收盘批次',exact=True)).to_be_visible()
        expect(drawer).not_to_contain_text(marks[-1])
        result[-1]['native']=dict(width=page.viewport_size['width'],dates=marks,beyondRejected=True)
    return dict(code=code,history=hashlib.sha256(raw).hexdigest(),snapshot=snapshot,day=meta['day'],views=result,
                clock=clock,live=False,physicalDevice=False)


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder:
        root=Path(folder)
        app=root/'app'
        ref=extract(Path(sys.argv[1]),app,revision='671f8aa9d39693de12c9a4edfa896b0053eaa172')
        for name in ['muse-live.html','muse-candidate.html','muse-center-shell.mjs']:
            shutil.copyfile(HERE.parent/'public/nova'/name,app/'public/nova'/name)
        daily=root/'daily'
        daily.mkdir()
        for symbol,digest in proof['historyFiles'].items():
            path=assets/'tx'/(symbol+'.json')
            assert hashlib.sha256(path.read_bytes()).hexdigest()==digest
            shutil.copyfile(path,daily/path.name)
        shutil.copyfile(assets/'ths-close'/f'{code}.json',daily/f'{code}.json')
        started=timer.monotonic()
        report,roles=smoke(app,assets,replay=replay,histories=daily,replay_at=clock)
        report.update(packageBase=ref['sha'],roles=roles)
    with open(sys.argv[2],'x') as f:json.dump(report,f,ensure_ascii=False,indent=2)

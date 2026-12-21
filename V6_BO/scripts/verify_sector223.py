"""C26 editor and viewer, with the retained original directory-only failure archive."""
import hashlib,json,os,shutil
from pathlib import Path
from urllib.parse import urlsplit
from verify_brief58 import main,local_pair,expect
from verify_refresh222 import archive,replay_at,wait_for_scan

AT=1797813600000

def stage(root):
    source=Path(os.environ['FAYO_DATA_ROOT'])/'check/data/close-review-reports/2026-12-18.json'
    assert json.loads(source.read_text())['receivedAt']<AT
    folder=root/'data/close-review-reports'
    folder.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(source,folder/source.name)


def prepare(original):
    def launch(root,*a,**kw):
        stage(root)
        return replay_at(original,AT,archive)(root,*a,**kw)
    return launch


def verify(browser,base,password,root):
    editor,viewer,key,visitor,_,_=local_pair(browser,base,password)
    scan=wait_for_scan(editor,base,key)['closeScan']
    assert scan['sectorLeaders'] and scan['day']=='2026-12-18'
    events=root/'wash-events'
    events.write_text('')
    source=Path(os.environ['FAYO_SECTOR_ARCHIVE'])
    store=root/'data/public-sector-research'
    archive=json.loads((source/'snapshots/000001.json').read_text())
    digest=archive['snapshotHash']
    assert archive['directoryOnly'] and archive['snapshot']['catalogue']['complete'] is False
    assert not archive['snapshot']['catalogue']['records'] and archive['recordedAt']<AT
    def tree(path):
        return {f.relative_to(path):hashlib.sha256(f.read_bytes()).hexdigest() for f in path.rglob('*') if f.is_file()}
    initial=tree(source)
    paths=[]
    for p,token,role in [(viewer,visitor,'view'),(editor,key,'edit'),(browser.new_page(
        service_workers='block',viewport={'width':390,'height':900},has_touch=True,is_mobile=True),key,'edit')]:
        mobile=p.viewport_size['width']==390
        p.clock.set_fixed_time((AT+60000)/1000)
        p.set_default_timeout(18000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        calls,errors=[],[]
        p.on('pageerror',lambda err:errors.append(str(err)))
        def receive(r):
            path=urlsplit(r.url).path
            if path.startswith('/api/research/'):
                calls.append([path.split('/')[-1],r.request.method,r.status])
        p.on('response',receive)
        p.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
        if mobile:
            p.locator('#bottomMore').tap()
            target=p.locator('#sideDrawer [data-anchor=card-C26]').first
            group=target.locator('xpath=../..')
            if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.tap()
            target.tap()
        else:p.locator('#deskDash button[data-anchor=card-C20]').first.click()
        button=p.locator('[data-card-load=C26]')
        box=p.locator('#cardData-C26')
        def load():
            calls.clear()
            button.tap() if mobile else button.click()
        if role=='view':
            load()
            expect(box).to_contain_text('仅限编辑身份')
            assert not box.locator('input,a').count() and not any(c[0]=='public-sectors' for c in calls)
            p.close()
            continue
        if not mobile:
            load()
            expect(box).to_contain_text('本机尚未保存东方财富行业或概念目录')
            expect(box.locator('.fy-signal-research-bench').first).to_be_visible()
            assert not store.exists()
            shutil.copytree(source,store)
        load()
        expect(box).to_contain_text(digest)
        expect(box).to_contain_text('行业目录 · HTTP 503')
        expect(box).to_contain_text('概念目录 · HTTP 503')
        expect(box).not_to_contain_text('本机尚未保存')
        expect(box).not_to_contain_text('部分子接口未接通')
        expect(box.get_by_role('link',name='市场宽度与决策链')).to_have_attribute('href','/nova/index.html#/lab/desk')
        expect(p.locator('#stamp-C26')).to_contain_text('数据不完整')
        assert calls.count(['public-sectors','GET',200])==1 and ['stock-observation-status','GET',200] in calls
        assert all(m=='GET' and status==200 for _,m,status in calls)
        paths.append(dict(width=p.viewport_size['width'],calls=sorted(calls),emptyFirst=not mobile))
        with p.expect_response(base+'/api/research/public-sectors?scope=close&day=2026-12-18') as rx:
            box.get_by_role('button',name='读取收盘行业摘录').click()
        payload=rx.value.json()
        close=payload['result']
        assert payload['snapshotId']==scan['snapshotId'] and close['historicalOnly'] and close['source']=='eastmoney+tencent'
        members=close['members']
        assert len(members)==len({m['code'] for m in members})==67
        expect(box).to_contain_text('当前摘录 67 / 67 只')
        expect(box).to_contain_text(digest)
        text=box.inner_text()
        assert all(m['code'] in text and m['name'] in text and m['sector'] in text for m in members)
        paths[-1].update(closeCount=len(members),snapshot=payload['snapshotId'])
        box.get_by_role('link',name='板块目录与关联采集').click()
        p.wait_for_url('**#/lab/sources')
        expect(p.locator('[data-directory-failure]')).to_contain_text('行业目录 · HTTP 503')
        assert not errors and tree(store)==initial and all(m=='GET' for _,m,_ in calls)
        p.close()
    assert not events.read_text()
    return dict(paths=paths,viewerDenied=True,pushCalls=0,archiveUnchanged=True,version=digest,
                failures=[503,503],live=False,records=0)


if __name__=='__main__':
    main(verify,prepare)

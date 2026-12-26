"""FD046: compare the frozen analysis reason and original daily source, without inferring zero."""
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
    assert q['price']==9.45
    result=[]
    expect.set_options(timeout=10000)
    for page,key,role in [(editor,token,'edit'),(viewer,visitor,'view')]:
        role_check(page,base,role,{'Origin':base,'Authorization':'Bearer '+key})
        # Align both browser clocks to the start of the same isolated replay.
        page.clock.set_system_time(datetime.fromisoformat(clock).timestamp()+timer.monotonic()-started)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.set_default_timeout(14000)
        page.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('当前会话')
        def click(node):
            node.tap() if role=='view' else node.click()
        click(page.locator('#searchBtn'))
        page.locator('#searchInput').fill(code)
        with page.expect_response(lambda r:'/api/analyze?' in r.url and code in r.url) as response:
            click(page.locator('#searchResults [data-stock]').filter(has_text=code).first)
        d=response.value.json()
        fields={k:d.get(k) for k in ['code','flowWhy','historySource','historyThrough','asOf','closeSnapshotId','canTrade','canNotify']}
        print(fields,flush=True)
        expect(page.locator('#stockCode')).to_have_text(code)
        line=page.locator('#stockRiskLine')
        expect(line).to_be_visible()
        expect(line).to_contain_text(d['flowWhy'])
        assert d['code']==code and d['flow'] is None and d['flowWhy'] and d['historySource'] and d['historyThrough']
        label='资金流（日线 '+d['historySource']+' · '+d['historyThrough']+'）：'+d['flowWhy']
        expect(line).to_contain_text(label)
        expect(page.locator('#diagCounter')).to_contain_text(label)
        result.append(dict(width=page.viewport_size['width'],role=role,fields=fields,label=label))
    return dict(code=code,day=meta['day'],snapshot=snapshot,history=hashlib.sha256(raw).hexdigest(),
                views=result,live=False,physicalDevice=False)

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder:
        root=Path(folder)
        app=root/'app'
        ref=extract(Path(sys.argv[1]),app,revision='2512dbfe4ee2c558870389e222832df07b754aba')
        for name in ['tianshu.html']:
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

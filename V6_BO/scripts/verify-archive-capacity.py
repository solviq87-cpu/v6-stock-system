"""SYS17: cumulative cap on a disposable copy, plus an unchanged real Tencent archive on C26."""
import json,sys,runpy,hashlib,subprocess,tempfile
from pathlib import Path

here=Path(__file__).resolve().parent
if __name__=='__main__' and sys.argv[1]=='--extract':
    import duckdb
    sha=runpy.run_path(str(here/'verify-holding-history.py'))['SHA']
    with open(sys.argv[2],'rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()==sha
    with duckdb.connect(sys.argv[2],read_only=True,config={'enable_external_access':False}) as db:
        rows=db.sql("""select trade_date,open,high,low,close,volume,amount
            from bars where security_id='CN:SSE:600884' and adjustflag='3' and tradestatus=1 and volume>0
            order by trade_date desc limit 501""").fetchall()
    bars=[dict(date=str(d),open=o,high=h,low=l,close=c,volume=v,amount=a) for d,o,h,l,c,v,a in reversed(rows)]
    assert len(bars)==len({b['date'] for b in bars})==501
    print(json.dumps(dict(symbol='600884',source='FREE_DATA_v0',provider='FREE_DATA_v0',priceBasis='unadjusted',bars=bars)))
    sys.exit()

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    original,=(root/'observations/600884').glob('*/*.json')
    raw=original.read_bytes()
    archive=json.loads(raw)
    views=[]
    for width in (1440,390):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=940),is_mobile=width==390,has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
        if width==390:
            page.locator('#bottomMore').click()
            target=page.locator('#sideDrawer [data-anchor=card-C26]').first
            group=target.locator('xpath=../..')
            if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
            target.click()
        else:page.locator('#deskDash button[data-anchor=card-C20]').first.click()
        page.locator('[data-card-load=C26]').click()
        panel=page.locator('#cardData-C26 .fy-signal-research-bench').first
        panel.get_by_label('证券代码').fill('600884')
        panel.locator('select').first.select_option('tencent')
        with page.expect_response(lambda r:'/api/research/stock-observations?' in r.url) as pending:
            panel.get_by_role('button',name='核对原始历史').click()
        r=pending.value.json()['result']
        assert r['stock']['bars']==archive['stock']['bars'] and r['observation']['observationHash']==archive['observationHash']
        usage='120 / 500 根 · 1 / 500 版'
        expect(panel).to_contain_text(usage,timeout=15000)
        expect(panel).to_contain_text(archive['observationHash'])
        views.append(dict(width=width,usage=usage,hash=archive['observationHash']))
        page.close()
    assert not events.read_text() and original.read_bytes()==raw
    with tempfile.TemporaryDirectory() as path:
        def check(mode):
            return json.loads(subprocess.check_output(['node',here/'verify-archive-capacity.cjs',sys.argv[2],path,mode]))
        first=check('create')
        restarted=check('reopen')
        assert first==restarted
    return dict(views=views,controlledStorage=first,independentProcessRead=True,notifications=0,physicalDevice=False)

if __name__=='__main__':
    from verify_pages85 import prepare,main,local_pair,expect
    main(verify,prepare)

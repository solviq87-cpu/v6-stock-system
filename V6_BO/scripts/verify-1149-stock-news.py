"""Verify C06 news coverage, transport failures and expiry on a disposable server."""
from verify_brief58 import local_pair,expect,main
from pathlib import Path
import json,os,shutil,time

assets=Path(os.environ['FAYO_DATA_ROOT'])
symbols=('603069','002617')
def prepare(launch):
    def start(root,*a,**kw):
        daily=root/'.kline_cache'
        daily.mkdir()
        shutil.copyfile(assets/'opening140-1797921626966.json',root/'stocks_snapshot.json')
        for code in symbols:
            shutil.copyfile(assets/'auction152'/(code+'.json'),daily/(code+'.json'))
        return launch(root,*a,**kw)
    return start

def verify(browser,base,password,root):
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    path=base+'/api/stock-news-risk?code='
    rows=[]
    for code in symbols:
        result=edit.request.get(base+'/api/search?q='+code,headers=headers).json()
        assert any(row['code']==code and not row.get('closeSnapshotId') for row in result['items']),code
    refresh=edit.request.post(base+'/api/refresh',headers=headers,data={'module':'news'},timeout=45000)
    assert refresh.json()['ok']
    for _ in range(50):
        data=edit.request.get(path+symbols[0],headers=headers).json()
        if data['coverage']['checkedAt']:break
        time.sleep(.3)
    print(data.get('status'),data.get('coverage'),flush=True)
    for p,role,key in ((edit,'edit',token),(view,'view',visitor)):
        p.clock.install()
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.set_default_timeout(13000)
        p.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话')
        def hit(locator):locator.tap() if role=='view' else locator.click()
        note=p.locator('#diagAnnouncement')
        def select(code,offline=False):
            hit(p.locator('#searchBtn'))
            p.locator('#searchInput').fill(code)
            url=path+code
            if offline:p.route(url,lambda r:r.abort(),times=1)
            with p.expect_event('requestfailed' if offline else 'response',predicate=lambda r:r.url==url) as res:
                hit(p.locator('#searchResults [data-stock]').filter(has_text=code).first)
            expect(p.locator('#stockCode')).to_have_text(code,timeout=23000)
            expect(note).to_contain_text(code)
            if not offline:return res.value.json()
        def check(code,r):
            assert r['code']==code and r['status'] in ('available','blocked')
            expect(note).to_contain_text('东方财富两栏快讯')
            summary='暂停推荐' if r['matches'] else '不能据此判定安全'
            for sel in ('#stockRiskLine','#diagCounter','#diagAnnouncement'):
                expect(p.locator(sel)).to_contain_text(summary)
            assert r['canRecommend']==(not r['matches'])
            return note.inner_text()
        code,other=symbols
        r=select(code)
        text=check(code,r)
        select(other,True)
        expect(note).to_contain_text('快讯覆盖或证据不足')
        expect(note).not_to_contain_text(code)
        again=select(code)
        assert check(code,again)==text
        p.clock.fast_forward(301000)
        for sel in ('#stockRiskLine','#diagCounter','#diagAnnouncement'):
            expect(p.locator(sel)).to_contain_text('快讯已过期')
            expect(p.locator(sel)).not_to_contain_text('两栏中未匹配')
        rows.append(dict(role=role,width=p.viewport_size['width'],source=r['coverage'],code=code,text=text,offline=other,recovered=True,expired=True))
    assert not events.read_text()
    return dict(rows=rows,notifications=0,physicalDevice=False,simulatedExpiryClock=True)

if __name__=='__main__':main(verify,prepare)

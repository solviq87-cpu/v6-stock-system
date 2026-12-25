"""Delay original archive replies in the frozen desktop and mobile entries."""
import json,re,os
from urllib.parse import parse_qs,urlsplit
from verify_pages85 import main,prepare,local_pair,wait_for_scan,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    meta=wait_for_scan(editor,base,token)['closeScan']
    print(meta['day'],meta['snapshotId'])
    events=root/'wash-events'
    events.write_text('')
    views=[]
    for width,entry in [(1440,'/'),(390,'/m')]:
        for role,key in [('edit',token),('view',visitor)]:
            profile=os.getenv('FAYO_PHOENIX_PROFILE')
            if os.getenv('FAYO_PHOENIX_CATALOG')=='1' and profile and f'{width}-{role}' not in profile.split(','):continue
            p=browser.new_page(service_workers='block',viewport=dict(width=width,height=930),has_touch=width==390)
            p.set_default_timeout(16000)
            if (root/'replay.cjs').is_file():
                clock=(root/'replay.cjs').read_text()
                p.add_init_script('(()=>{'+clock.replace('global.Date','globalThis.Date')+'})();')
            p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
            p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
            errors=[]
            p.on('pageerror',lambda e:errors.append(str(e)))
            p.goto(base+entry,wait_until='domcontentloaded')
            expect(p.locator('#identityName')).to_contain_text('当前会话')
            expect(p.locator("body")).not_to_have_class(re.compile(r"\bbooting\b"))
            expect(p.locator("#bootStatus")).to_have_count(0)
            def click(node):
                node.tap() if width==390 else node.click()
            if os.environ.get('FAYO_PHOENIX_CATALOG')=='1':
                from verify_phoenix_catalog import audit
                cards=audit(p,base,click,role)
                assert not errors,errors
                views.append(dict(width=width,entry=entry,role=role,cards=cards))
                from pathlib import Path
                import sys
                with Path(sys.argv[1]+f'.{width}-{role}.partial').open('x') as fp:
                    json.dump(dict(snapshot=meta['snapshotId'],live=False,view=views[-1]),fp,ensure_ascii=False)
                print(width,role,len(cards))
                p.close()
                continue
            if p.locator('#searchBtn').is_visible():
                click(p.locator('#searchBtn'))
            else:
                click(p.locator('[data-go=stock]:visible').first)
            def select(code):
                if not p.locator('#searchInput').is_visible():
                    click(p.locator('#searchFold > summary'))
                p.locator('#searchInput').fill(code)
                click(p.locator('#searchResults [data-stock]').filter(has_text=code).first)
                expect(p.locator('#stockCode')).to_have_text(code,timeout=15000)
                expect(p.locator('#stockMeta')).to_contain_text(meta['snapshotId'])
            held={}
            def hold(r):
                code=parse_qs(urlsplit(r.request.url).query)['code'][0]
                res=r.fetch()
                d=res.json()
                assert d['code']==code and d['closeSnapshotId']==meta['snapshotId']
                assert d['historicalOnly'] and not d['canTrade'] and not d['canNotify']
                assert d['rows'][-1]['date']==meta['day']
                held[code]=(r,res,d['rows'][-1]['close'])
            p.route(re.compile(r'/api/kline\?'),hold)
            codes=['600276','600410','600797']
            for i,code in enumerate(codes):
                select(code)
                for _ in range(100):
                    if code in held:break
                    p.wait_for_timeout(50)
                assert code in held
                expect(p.locator('#kline [data-candle]')).to_have_count(0)
                expect(p.locator('#chartReadout')).to_contain_text('正在读取 '+code)
                expect(p.locator('#kMeta')).to_have_text('')
                if i!=1:
                    route,res,price=held[code]
                    route.fulfill(response=res)
                    expect(p.locator('#chartReadout')).to_contain_text('收 %.2f'%price)
                    expect(p.locator('#kline [data-candle]').first).to_be_visible()
            before=p.locator('#chartReadout').inner_text()
            late=held[codes[1]]
            with p.expect_response(late[1].url):
                late[0].fulfill(response=late[1])
            p.wait_for_load_state('domcontentloaded')
            p.wait_for_timeout(250)
            assert not errors,errors
            assert p.locator('#chartReadout').inner_text()==before
            expect(p.locator('#stockCode')).to_have_text(codes[-1])
            views.append(dict(width=width,entry=entry,role=role,close={k:v[2] for k,v in held.items()},
                               cleared=3,late=codes[1],selected=codes[-1],readout=before))
            print(views[-1])
            p.close()
    assert views and 'push' not in events.read_text()
    return dict(snapshot=meta['snapshotId'],day=meta['day'],views=views,notifications=0,
                mode='catalog' if os.environ.get('FAYO_PHOENIX_CATALOG')=='1' else 'delayed-kline',
                scope='Original close archive, two browser widths only')

if __name__=='__main__':
    import datetime,os,time
    if iso:=os.environ.get('FAYO_MATRIX_REPLAY_AT'):
        from verify_momentum200 import replay_at
        start=datetime.datetime.fromisoformat(iso)
        at=int(start.timestamp()*1000)
        origin=time.time_ns()//1000000
        assert start.utcoffset()==datetime.timedelta(hours=8) and start.hour>=15 and at<origin
        def archive(browser,base,password,root):
            result=verify(browser,base,password,root)
            assert result['day']==start.date().isoformat()
            return dict(result,archiveReplay=iso,live=False,physicalDevice=False)
        main(archive,lambda launch:replay_at(launch,at,prepare,origin_ms=origin))
    else:main(verify,prepare)

"""EV06 and ACT13. Compare the frozen chart and original daily marks across selections."""
import hashlib, json, os
from pathlib import Path
from urllib.parse import urlsplit
from verify_pages85 import main, prepare, local_pair, wait_for_scan, expect


def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    meta=wait_for_scan(editor,base,token)['closeScan']
    events=root/'wash-events'
    events.write_text('')
    views=[]
    for width,entry,role,key in [(1440,'/','edit',token),(390,'/m','view',visitor)]:
        touch=width==390
        p=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),has_touch=touch,is_mobile=touch)
        p.set_default_timeout(12000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base+entry,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话')
        def click(node):
            node.tap() if touch else node.click()
        click(p.locator('#searchBtn'))
        cases=[]
        for code in ['600276','600410','600797']:
            p.locator('#searchInput').fill(code)
            with p.expect_response(lambda r:urlsplit(r.url).path=='/api/kline-marks') as m, p.expect_response(lambda r:urlsplit(r.url).path=='/api/kline') as k:
                click(p.locator('#searchResults [data-stock]').filter(has_text=code).first)
            marks=m.value.json()
            chart=k.value.json()
            assert marks['code']==chart['code']==code
            assert marks['closeSnapshotId']==chart['closeSnapshotId']==meta['snapshotId']
            assert marks['canSeePaper']==(role=='edit')
            assert role=='edit' or 'paper' not in marks
            assert marks['asOf']==chart['rows'][-1]['date']==meta['day']
            source=chart['dataQuality']['source']
            assert source==marks['historySource']=='ths'
            history=Path(os.environ['FAYO_DATA_ROOT'])/'ths-close'/(code+'.json')
            raw=history.read_bytes()
            original=json.loads(raw)
            assert original['code']==code
            if 'head' in original:
                wire=original['head']['raw']
                x=json.loads(wire[wire.index('(')+1:wire.rindex(')')])['items']
                assert x['5']==code and x['stockStatus']=='闭市' and original['day']==meta['day']
                rows=original['history']['rows'][-59:]+[dict(date=original['day'],open=float(x['7']),
                    high=float(x['8']),low=float(x['9']),close=float(x['10']))]
            else:
                rows=original['rows'][-60:]
            assert len(rows)==60
            for a,b in zip(rows,chart['rows'][-60:],strict=True):
                assert all(a[f]==b[f] for f in ('date','open','high','low','close'))
            expect(p.locator('#stockCode')).to_have_text(code)
            expect(p.locator('#kline [data-candle]')).to_have_count(60)
            signals=marks['algo']
            assert not signals['buy'] and not signals['lock']
            by_date={r['date']:r for r in signals['t']}
            expected={str(i):row for i,row in enumerate(rows) if row['date'].replace('-','') in by_date}
            dots=p.locator('#kline [data-mark]')
            assert set(by_date)=={r['date'].replace('-','') for r in rows if (r['high']-r['low'])/r['close']>=.04}
            assert len(expected)==len(by_date)>0
            assert dots.evaluate_all('(els)=>els.map(e=>e.dataset.mark)')==list(expected)
            for i,row in expected.items():
                mark=by_date[row['date'].replace('-','')]
                assert mark['high']==row['high'] and mark['low']==row['low']
                assert abs(mark['amp']-(row['high']-row['low'])/row['close']*100)<=.050001
                click(p.locator('#kline [data-mark="'+i+'"]'))
                text=p.locator('#chartReadout').inner_text()
                assert '做T区间' in text and row['date'] in text and '收 %.2f'%row['close'] in text,text
                assert '振幅 %g%%'%mark['amp'] in text,text
            cases.append(dict(code=code,sha256=hashlib.sha256(raw).hexdigest(),bars=len(rows),checked=signals['t']))
            print(width,code,len(expected),flush=True)
        assert not errors,errors
        views.append(dict(width=width,entry=entry,role=role,cases=cases))
        p.close()
    assert 'push' not in events.read_text()
    return dict(day=meta['day'],snapshot=meta['snapshotId'],views=views,live=False,notifications=0)


if __name__=='__main__':main(verify,prepare)

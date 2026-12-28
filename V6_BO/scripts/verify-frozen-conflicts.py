"""MD12. Genuine closed quotes with a separate, explicitly altered same-tick control."""
from pathlib import Path
import hashlib
import json
import shutil
import sys
import subprocess
from unittest.mock import patch
from verify_brief58 import main, local_pair, expect


def prepare(launch):
    def start(root,*args,**options):
        assets=Path(sys.argv[2])
        raw=(assets/'fayo-history/2026-12-21.json').read_bytes()
        original=json.loads(raw)['snapshot']['stocks']
        cache=root/'.kline_cache'
        cache.mkdir()
        rows=[]
        for code,source in [('000586','tx'),('600036','c06-54')]:
            q,=[r for r in original if r['code']==code]
            assert q['quoteSource']=='tencent' and not q['canTrade'] and not q['canNotify']
            shutil.copyfile(assets/source/(code+'.json'),cache/(code+'.json'))
            rows.extend([q,dict(q)])
            if code=='000586':
                rows.append(dict(q,price=q['price']+1))
        original_launch=subprocess.Popen
        def isolated(cmd,*a,**kw):
            if cmd==['node','server.js']:
                assert Path(kw['cwd'])==root and kw['env']['V6_ISOLATED_BOOT_SMOKE']=='1'
                # Deliver the raw repeated batch after the persisted snapshot validator.
                with (root/'server.js').open('a') as file:
                    file.write('\n;S.stocks='+json.dumps(rows)+';\n')
            return original_launch(cmd,*a,**kw)
        with patch('subprocess.Popen',isolated):
            return launch(root,*args,**options)
    return start


def verify(browser,base,password,root):
    src=Path(sys.argv[2])/'fayo-history/2026-12-21.json'
    raw=src.read_bytes()
    quotes={q['code']:q for q in json.loads(raw)['snapshot']['stocks']}
    desktop,touch,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    views=[]
    expect.set_options(timeout=15000)
    for p,path,role,key in [(desktop,'/','edit',token),(touch,'/m','view',visitor)]:
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+path,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话')
        for code in ('000586','600036'):
            q=quotes[code]
            p.locator('#searchBtn').click()
            with p.expect_response(base+'/api/search?*') as found:
                p.locator('#searchInput').fill(code)
            assert found.value.json()['items'][0]['code']==code
            with p.expect_response(base+'/api/analyze?*') as a,p.expect_response(base+'/api/kline?*') as k:
                p.locator('#searchResults [data-stock]').filter(has_text=code).first.click(timeout=6000)
            analysis,chart=a.value.json(),k.value.json()
            expect(p.locator('#stockCode')).to_have_text(code)
            box=p.locator('#stockQuoteConflict')
            price=p.locator('#stockPrice')
            checks=[]
            if code=='000586':
                for d in [analysis,chart]:
                    review=d['quoteReview']
                    assert not d.get('currentQuote') and review['status']=='conflict'
                    assert review['quoteAt']==q['quoteAt'] and 'price' in review['conflictFields']
                    assert sorted(v['price'] for v in review['observations'])==[q['price'],q['price']+1]
                expect(price).to_have_text('—')
                expect(box).to_be_visible()
                for v in review['observations']:
                    expect(box).to_contain_text('价格（元） '+str(v['price']))
                expect(p.locator('#kline [data-candle]').first).to_be_visible()
                # Isolated response copies. Neither a delayed clean tick nor a
                # replay of one side can clear the dispute. A later tick can.
                for delta,dated in [(-1000,True),(0,True),(1000,False),(1000,True)]:
                    packet=dict(q,quoteAt=q['quoteAt']+delta)
                    if not dated:
                        del packet['receivedAt']
                    def inject(route):
                        route.fulfill(json=dict(ok=True,items=[packet]))
                    p.route(base+'/api/search?*',inject,times=1)
                    state=p.evaluate('''async code=>{
                        const hit=(await TianShuAPI.search(code)).data.hits[0].stock;
                        return [hit.quoteAt,hit.price,hit.quoteConflict];
                    }''',code)
                    accepted=dated and delta>0
                    assert state==[q['quoteAt']+(delta if accepted else 0),q['price'] if accepted else None,not accepted],state
                    checks.append(dict(deltaMs=delta,dated=dated,quarantined=state[2]))
            else:
                for d in [analysis,chart]:
                    assert d['currentQuote']['price']==q['price']
                    assert d['currentQuote']['quoteAt']==q['quoteAt']
                expect(box).to_be_hidden()
                expect(price).to_have_text(format(q['price'],'.2f'))
            assert not errors,errors
            views.append(dict(entry=path,role=role,code=code,original=q['price'],quoteAt=q['quoteAt'],
                              displayed=price.inner_text(),isolated=box.is_visible(),timingControls=checks))
    assert src.read_bytes()==raw and not events.read_text()
    return dict(views=views,sourceSHA256=hashlib.sha256(raw).hexdigest(),historicalOnly=True,
                control='000586 duplicate price +1 and timestamp offsets in isolated controls only',pushCalls=0)


if __name__=='__main__':
    main(verify,prepare)

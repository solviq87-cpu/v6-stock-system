"""C26 read-only control, real retained bars and negative scope probes."""
import json
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
from verify_pages85 import main,prepare,local_pair,wait_for_scan,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    meta=wait_for_scan(editor,base,token)['closeScan']
    events=root/'wash-events'
    events.write_text('')
    code='600884'
    files=list((root/'observations'/code).glob('*/*.json'))
    assert len(files)==1
    before=files[0].read_bytes()
    expect.set_options(timeout=14000)
    views=[]
    for width,entry in [(1440,'/'),(390,'/m')]:
        for role,key in [('edit',token),('view',visitor)]:
            p=browser.new_page(service_workers='block',viewport=dict(width=width,height=930),has_touch=width==390)
            p.set_default_timeout(13000)
            p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
            p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
            p.goto(base+entry,wait_until='domcontentloaded')
            expect(p.locator('#identityName')).to_contain_text('当前会话')
            def click(node):
                node.tap() if width==390 else node.click()
            errors=[]
            p.on("pageerror",lambda err:errors.append(str(err)))
            click(p.locator('#searchBtn'))
            p.locator('#searchInput').fill(code)
            click(p.locator('#searchResults [data-stock]').filter(has_text=code).first)
            expect(p.locator('#stockCode')).to_have_text(code)
            if width==390:click(p.locator('#menuBtn'))
            menu=p.locator('#sideDrawer' if width==390 else '.desk-groups')
            group=menu.locator('.dgroup').filter(has=p.locator('[data-go="research"]')).first
            if 'open' not in group.get_attribute('class'):click(group.locator('.dgroup-head'))
            click(group.locator('[data-go="research"]').first)
            button=p.locator('[data-card-load="C26"]')
            box=p.locator('#cardData-C26')
            reads=[]
            p.on('request',lambda r:reads.append((r.method,urlsplit(r.url))) if '/api/research/' in r.url else None)
            click(button)
            row=dict(width=width,role=role)
            if role=='view':
                expect(box).to_contain_text('编辑身份')
                assert not reads and not box.locator('a').count()
                row.update(privateReads=0)
            else:
                expect(box).to_contain_text(code+' · 0 版')
                expect(box).to_contain_text(code+' · 暂无记录')
                assert [parse_qs(u.query) for _,u in reads if u.path.endswith('/stock-memory')]==[dict(symbol=[code])]
                bench=box.locator('.fy-signal-research-bench').first
                provider=bench.locator('select').first
                provider.select_option('sina')
                read=bench.get_by_role('button',name='核对原始历史')
                with p.expect_response(lambda r:'/api/research/stock-observations?' in r.url) as res:
                    click(read)
                data=res.value.json()['result']
                bars=data['stock']['bars']
                assert len(bars)==120 and data['stock']['symbol']==code and data['history']['provider']=='sina'
                assert bars[-1]['close']==9.84 and bars[-1]['date']==meta['day']
                digest=data['observation']['observationHash']
                expect(bench).to_contain_text(digest)
                expect(bench).to_contain_text('9.84')
                provider.select_option('eastmoney')
                expect(bench).not_to_contain_text(digest)
                def mismatch(route):
                    response=route.fetch()
                    raw=response.json()
                    if '/stock-memory?' in route.request.url:
                        raw['result']['symbol']='600519'
                    else:
                        raw['result']['history']['provider']='sina'
                    route.fulfill(response=response,json=raw)
                for route in ['stock-memory','stock-observations']:
                    p.route('**/api/research/'+route+'?*',mismatch,times=1)
                click(button)
                expect(box).to_contain_text('股票记忆的证券')
                expect(box).to_contain_text('观察档案的证券')
                expect(box).not_to_contain_text(code+' · 0 版')
                expect(box).not_to_contain_text('该股暂无东方财富观察档案')
                click(button)
                expect(box).to_contain_text(code+' · 0 版')
                expect(box).to_contain_text(code+' · 暂无记录')
                assert all(m=='GET' for m,_ in reads)
                row.update(symbol=code,provider='sina',bars=len(bars),day=meta['day'],close=bars[-1]['close'],
                           observationHash=digest,wrongSymbolRejected=True,wrongProviderRejected=True,
                           providerCleared=True,recovered=True,writes=0)
            assert not errors,errors
            views.append(row)
            p.close()
    assert files[0].read_bytes()==before and not events.read_text()
    return dict(snapshot=meta['snapshotId'],views=views,pushCalls=0,scope='实际新浪未复权原档，东方财富及记忆为空。错股与混源仅负控，未触发采集。')

if __name__=='__main__':main(verify,prepare)

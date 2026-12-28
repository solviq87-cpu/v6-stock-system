"""C07/C08/C09. Edit the original private risk form on a disposable isolated manual declaration only."""
import json,os,hashlib
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    edit,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/holdings'
    read=url+'?view=declared'
    archive=(Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history/2026-12-21.json').read_bytes()
    stock=next(x for x in json.loads(archive)['snapshot']['stocks'] if x['code']=='600276')
    assert stock['tradeDate']=='2026-12-21' and stock['priceBasis']=='unadjusted' and stock['price']==45.17
    populated=False
    def receipt():
        result=edit.request.get(read,headers=headers)
        assert result.status==200 and 'no-store' in result.headers['cache-control']
        data=result.json()
        assert data['ok']
        if populated:
            assert len(data['items'])==1 and data['items'][0]['code']==stock['code'] and data['items'][0]['cost']==stock['price']
        else:assert data['items']==[] and data['valuationStatus']=='empty'
        assert data['brokerVerified'] is False and data['canTrade'] is False
        return dict(data['cfg'],capital=data['summary']['capital']),data['declarationRevision']
    initial,version=receipt()
    assert initial['capital']==0
    checks=[]
    errors=[]
    posts=[]
    def setup(p,key,role):
        p.set_default_timeout(12000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('request',lambda r:posts.append(r.post_data_json['action']) if r.url==url and r.method=='POST' else None)
    def check(node,values):
        expect(node).to_be_visible()
        for field,label in [('capital','总资金'),('maxPosPct','总仓位上限'),('stopPct','止损'),('reducePct','减仓预警'),('takePct','止盈')]:
            suffix=' 元' if field=='capital' else '%'
            expect(node).to_contain_text(label+' '+str(values[field])+suffix)
        expect(node).to_contain_text('未经券商核验 · 不可交易')
        return node.inner_text()
    for width,entry,values in [(1440,'/',dict(capital=9876.54,maxPosPct=67.5,stopPct=-7.5,reducePct=-3.5,takePct=16.5)),
                               (390,'/m',dict(capital=0,maxPosPct=0,stopPct=0,reducePct=0,takePct=0))]:
        p=edit if width==1440 else browser.new_page(viewport=dict(width=390,height=920),is_mobile=True,has_touch=True,service_workers='block')
        setup(p,token,'edit')
        if width==390:
            assert receipt()==(initial,version)
            put=edit.request.post(url,headers=headers,data=dict(action='add',expectedDeclaration=version,
                item=dict(code=stock['code'],name=stock['name'],cost=stock['price'],shares=100,locked=True,mute=True)))
            assert put.json()['ok']
            populated=True
            after,version=receipt()
            assert after==initial
        def click(b):b.tap() if width==390 else b.click()
        p.goto(base+'/nova/index.html#/assets/risk',wait_until='domcontentloaded')
        box=p.locator('#fy-manual-risk-original')
        form=box.locator('form').filter(has=p.locator('[name=maxPosPct]'))
        expect(form).to_be_attached(timeout=20000)
        if box.get_attribute('open') is None:click(box.locator('summary').first)
        check(box.locator('[data-declaration-terms]'),initial)
        for field,val in values.items():
            form.locator('[name='+field+']').fill(str(abs(val)))
        with p.expect_response(lambda r:r.url==read) as again:
            with p.expect_response(lambda r:r.url==url and r.request.method=='POST') as saved:
                click(form.get_by_role('button',name='保存边界'))
        assert saved.value.json()['ok'] and saved.value.request.post_data_json['expectedDeclaration']==version
        raw=again.value.json()
        assert dict(raw['cfg'],capital=raw['summary']['capital'])==values
        initial,new_version=receipt()
        assert initial==values and new_version==raw['declarationRevision']!=version
        version=new_version
        line=check(box.locator('[data-declaration-terms]'),values)
        for route in ['assets/holdings','settings/preferences']:
            p.evaluate('route=>location.hash="#/"+route',route)
            if route.startswith('settings'):
                click(p.locator('[data-declared-notices] summary').first)
            assert check(p.locator('[data-declaration-terms]').first,values)==line
        def frozen():
            p.goto(base+entry,wait_until='domcontentloaded')
            expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=20000)
            click(p.locator('[data-go=assets]:visible').first)
        frozen()
        for card in ['08','09']:
            assert check(p.locator('[data-declaration-terms="'+card+'"]'),values)==line
        if width==390:
            click(p.locator('#menuBtn'))
            menu=p.locator('#sideDrawer .dgroup').filter(has=p.locator('[data-go=push]'))
            click(menu.locator('.dgroup-head'))
            click(menu.locator('[data-go=push]').first)
        else:
            click(p.locator('[data-go=home]:visible').first)
            click(p.get_by_role('button',name='推送记录与偏好',exact=True).first)
        assert check(p.locator('[data-declaration-terms="07"]'),values)==line
        def missing(route):
            response=route.fetch()
            data=response.json()
            data['cfg']={}
            data['summary'].pop('capital')
            route.fulfill(response=response,json=data)
        p.route(read,missing)
        frozen()
        for card in ('07','08','09'):
            node=p.locator('[data-declaration-terms="'+card+'"]')
            expect(node).to_contain_text('总资金 未知 · 总仓位上限 未知 · 止损 未知 · 减仓预警 未知 · 止盈 未知')
        p.unroute(read,missing)
        flag='brokerVerified' if width==1440 else 'canTrade'
        def without_flag(route):
            response=route.fetch()
            data=response.json()
            del data[flag]
            route.fulfill(response=response,json=data)
        p.route(read,without_flag)
        frozen()
        for card in ('07','08','09'):
            node=p.locator('[data-declaration-terms="'+card+'"]')
            expect(node).to_contain_text('交易权限待核验')
            expect(node).not_to_contain_text('不可交易')
        p.unroute(read,without_flag)
        assert receipt()==(values,version)
        checks.append(dict(populated=populated,width=width,entry=entry,values=values,display=line,revision=version,cards=['C07','C08','C09'],missingCleared=True,missingAuthority=flag))
        print(width,line,flush=True)
    setup(viewer,visitor,'view')
    viewer.goto(base+'/m',wait_until='domcontentloaded')
    expect(viewer.locator('#identityName')).to_contain_text('只读',timeout=20000)
    assert not any(viewer.locator('[data-declaration-terms]').all_text_contents())
    denied=viewer.request.get(read,headers=dict(origin,Authorization='Bearer '+visitor)).json()
    assert not denied.get('ok') and 'cfg' not in denied and 'summary' not in denied
    assert posts==['cfg','cfg'] and not events.read_text() and not errors,(posts,errors)
    return dict(inputHash=hashlib.sha256(archive).hexdigest(),declaredCode=stock['code'],declaredCost=stock['price'],checks=checks,pagePosts=posts,isolatedSetup=['add'],viewerDenied=True,brokerVerified=False,canTrade=False,notifications=0,
                scope='isolated manual declaration, no broker or simulated book changes')
if __name__=='__main__':main(verify)

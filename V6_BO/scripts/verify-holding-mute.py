"""FD113. Same isolated manual position on C07, C08 and C09, no channel."""
from verify_brief58 import main,local_pair,expect
import os,json,hashlib
from pathlib import Path

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/holdings'
    read=url+'?view=declared'
    raw=(Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history/2026-12-21.json').read_bytes()
    row=next(x for x in json.loads(raw)['snapshot']['stocks'] if x['code']=='600276')
    code=row['code']
    assert row['price']==45.17 and row['priceBasis']=='unadjusted'
    def book():
        data=edit.request.get(read,headers=headers).json()
        assert data['ok'] and data['brokerVerified'] is False and data['canTrade'] is False
        return data
    first=book()
    assert not first['items']
    put=edit.request.post(url,headers=headers,data=dict(action='add',expectedDeclaration=first['declarationRevision'],
        item=dict(code=code,name=row['name'],cost=row['price'],shares=100,locked=True,mute=False)))
    assert put.json()['ok']
    checks=[]
    errors=[]
    for width,entry in [(1440,'/'),(390,'/m')]:
        p=edit if width==1440 else browser.new_page(viewport=dict(width=390,height=920),is_mobile=True,has_touch=True,service_workers='block')
        p.set_default_timeout(10000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        p.on('pageerror',lambda e:errors.append(str(e)))
        def click(b):b.tap() if width==390 else b.click()
        def open_card():
            p.goto(base+entry,wait_until='domcontentloaded')
            expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=18000)
            if width==390:
                click(p.locator('#menuBtn'))
                menu=p.locator('#sideDrawer .dgroup').filter(has=p.locator('[data-go=push]'))
                click(menu.locator('.dgroup-head'))
                click(menu.locator('[data-go=push]').first)
            else:click(p.get_by_role('button',name='推送记录与偏好',exact=True).first)
            expect(p.locator('#exceptionCard')).to_be_visible()
        def change(on):
            if on:
                p.locator('#excStock').select_option(label=row['name']+' '+code)
                click(p.locator('#excMute'))
            else:click(p.locator('#exceptionList [data-exc-remove^="mute:"]'))
        open_card()
        status=p.locator('#muteStatus')
        for on in [True,False]:
            previous=book()
            assert previous['items'][0]['muted'] is not on
            with p.expect_response(lambda r:r.url==read) as after:
                with p.expect_response(lambda r:r.url==url and r.request.method=='POST') as reply:
                    change(on)
            ack=reply.value.json()
            assert ack['ok'] and ack['muted'] is on
            assert reply.value.request.post_data_json==dict(action='mute',code=code,muted=on,expectedDeclaration=previous['declarationRevision'])
            data=after.value.json()
            assert data['items'][0]['muted'] is on and data['declarationRevision']==book()['declarationRevision']!=previous['declarationRevision']
            expect(status).to_contain_text('已暂停申报持仓提醒' if on else '已取消静音')
            expect(p.locator('#exceptionList [data-exc-remove^="mute:"]')).to_have_count(int(on))
            click(p.locator('[data-go=assets]:visible').first)
            for k in ('08','09'):
                line=p.locator('#holdingMute'+k)
                expect(line).to_be_visible()
                expect(line).to_contain_text(code+(' 已暂停申报持仓提醒' if on else ' 未单独静音'))
            stale=edit.request.post(url,headers=headers,data=dict(action='mute',code=code,muted=not on,
                expectedDeclaration=previous['declarationRevision'])).json()
            assert not stale['ok'] and stale['code']=='DECLARATION_CHANGED'
            assert book()['declarationRevision']==data['declarationRevision']
            checks.append(dict(staleRejected=True,width=width,entry=entry,muted=on,revision=data['declarationRevision'],cards=['C07','C08','C09']))
            print(width,on,flush=True)
            open_card()
        def fault(route):
            route.fulfill(json={'ok':True,'muted':'true'} if width==1440 else {'ok':True})
        p.route(url,fault)
        change(True)
        expect(status).to_contain_text('静音状态待核验')
        expect(p.locator('#exceptionList')).not_to_contain_text(code)
        assert book()['items'][0]['muted'] is False
        p.unroute(url,fault)
        open_card()
        expect(p.locator('#exceptionList')).not_to_contain_text(code)
    assert not events.read_text() and not errors,errors
    return dict(inputHash=hashlib.sha256(raw).hexdigest(),code=code,cost=row['price'],checks=checks,
                rejected=['string','missing'],notifications=0,scope='isolated manual declaration only')
if __name__=='__main__':main(verify)

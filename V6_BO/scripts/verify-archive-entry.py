"""C24 frozen route. Keep historical receipt replay separate from server reads."""
import json
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
from verify_pages85 import main,prepare,local_pair,wait_for_scan,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    meta=wait_for_scan(editor,base,token)['closeScan']
    events=root/'wash-events'
    events.write_text('')
    original=json.loads((Path(__file__).resolve().parents[2]/'docs/validation/fayo-1149-workspace.json').read_bytes())['card']
    receipt=original['receipt']
    code='600276'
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
            button=p.locator('[data-card-load="C24"]')
            box=p.locator('#cardData-C24')
            reads=[]
            p.on('request',lambda r:reads.append((r.method,urlsplit(r.url))) if '/api/research/' in r.url else None)
            click(button)
            row=dict(width=width,role=role)
            if role=='view':
                expect(box).to_contain_text('编辑身份')
                assert not reads and not box.locator('a').count()
                row.update(privateReads=0)
            else:
                expect(box).to_contain_text('暂无已封存')
                assert [parse_qs(u.query) for _,u in reads if u.path=='/api/research/workspace']==[dict(view=['archive'],symbol=[code])]
                row.update(nativeEmpty=True)
                pattern='**/api/research/workspace?*'
                def replay(route):
                    route.fulfill(json=dict(ok=True,result=payload))
                payload=receipt
                p.route(pattern,replay)
                click(button)
                expect(box).to_contain_text('未通过核对')
                expect(box).not_to_contain_text('14.63')
                projected=p.evaluate("""async result=>{
                    const {reviewCardFacts}=await import('/nova/review-card-facts.mjs');
                    return reviewCardFacts('C24',{'/api/research/workspace':{ok:true,result}}, {}, {code:result.symbol});
                }""",receipt)
                assert projected==original['facts']
                p.unroute(pattern)
                click(button)
                expect(box).to_contain_text('暂无已封存')
                p.route('**/api/research/evidence-workbench?*',lambda route:route.fulfill(
                    json=dict(ok=True,result=dict(symbol=code,evidenceContext=dict(symbol=code,runId=receipt['runId'])))))
                click(button)
                expect(box).to_contain_text('证据与档案版本不一致')
                expect(box).not_to_contain_text(receipt['runId'])
                click(box.locator('a'))
                expect(p.get_by_role('searchbox',name='股票',exact=True)).to_have_value(code)
                assert all(m=='GET' for m,_ in reads)
                row.update(originalReplay=receipt['runId'],wrongSymbolRejected=True,versionMismatchIsolated=True,
                           cleared=True,recordsSymbol=code,cardWrites=0)
                read=p.get_by_role('button',name='读取研究档案',exact=True)
                period=p.locator('details').filter(has=p.locator('summary').filter(has_text='研究偏好与版本')).locator('select').first
                def load():
                    with p.expect_response(lambda r:'/api/research/workspace?' in r.url) as result:
                        click(read)
                    data=result.value.json()['result']
                    assert data['selectedRun'] is None
                    click(p.locator('summary').filter(has_text='研究偏好与版本').first)
                    return data['preferences']
                before=load()
                days=20 if width==1440 else 5
                period.select_option(str(days))
                expect(period).to_have_value(str(days))
                writes=[]
                def received(r):
                    if r.request.method=='POST' and '/api/research/workspace' in r.url:writes.append(r)
                p.on('response',received)
                with p.expect_response(lambda r:r.request.method=='POST' and '/api/research/workspace' in r.url) as write:
                    with p.expect_response(lambda r:bool(writes) and r.request.method=='GET' and '/api/research/workspace?' in r.url) as saved:
                        click(p.get_by_role('button',name='保存偏好',exact=True))
                pref=saved.value.json()['result']['preferences']
                body=write.value.request.post_data_json
                assert body['action']=='preferences' and body['value']['horizonDays']==days,body['value']['horizonDays']
                assert write.value.json()['ok'] and len(writes)==1
                assert pref['revision']==before['revision']+1 and pref['value']['horizonDays']==days,(width,pref['revision'],pref['value']['horizonDays'])
                p.reload(wait_until='domcontentloaded')
                assert load()==pref
                expect(period).to_have_value(str(days))
                row.update(preferenceRevision=pref['revision'],reloadedDays=days)
            assert not errors,errors
            views.append(row)
            p.close()
    assert not events.read_text()
    return dict(snapshot=meta['snapshotId'],views=views,pushCalls=0,scope='实际空档及导航，非空仅在浏览器调用共享投影回放既存原件，错股为负控，浏览器双宽度')

if __name__=='__main__':main(verify,prepare)

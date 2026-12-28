"""C21/C30. Exercise frozen read-only menus without any external services."""
import json
from urllib.parse import urlsplit
from verify_brief58 import expect,main,local_pair


def verify(browser,base,password,root):
    desktop,touch,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    views=[]
    for p,path in [(desktop,'/'),(touch,'/m')]:
        calls=[]
        p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        p.goto(base+'/api/lock/status')
        p.evaluate("key=>{localStorage.setItem('qd_device',key);localStorage.setItem('qd_role','view')}",visitor)
        p.on('request',lambda r:calls.append((r.method,urlsplit(r.url).path)) if '/api/' in r.url else None)
        p.goto(base+path,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('只读身份',timeout=25000)
        for card in ('C21','C30'):
            if p is touch:
                p.locator('#bottomMore').click()
            target=p.locator(('#sideDrawer' if p is touch else '.desk-groups')+' [data-anchor=card-'+card+']').first
            group=target.locator('xpath=../..')
            if 'open' not in group.get_attribute('class'):
                group.locator('.dgroup-head').first.click()
            target.click()
            button=p.locator('[data-card-load='+card+']')
            calls.clear()
            button.click()
            expect(button).to_be_enabled()
            box=p.locator('#cardData-'+card)
            expect(box).not_to_be_empty()
            expect(box).to_contain_text('需要编辑权限')
            expect(p.locator('#stamp-'+card)).to_have_text('需要编辑权限')
            assert not [url for _,url in calls if url.startswith('/api/research/')]
            assert p.locator('#experimentTasks, a[href*="focus=factors"]').count()==0
            assert not p.locator('#card-'+card+' a[href*="/lab/"]').count()
            assert all(method=='GET' for method,_ in calls)
            views.append(dict(entry=path,card=card,editorActions=0,writes=0,privateReads=0,permissionLabel=True))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        p.reload(wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('编辑身份',timeout=25000)
        for card in ('C21','C30'):
            if p is touch:
                p.locator('#bottomMore').click()
            target=p.locator(('#sideDrawer' if p is touch else '.desk-groups')+' [data-anchor=card-'+card+']').first
            group=target.locator('xpath=../..')
            if 'open' not in group.get_attribute('class'):
                group.locator('.dgroup-head').first.click()
            target.click()
            endpoint='learning-runtime' if card=='C21' else 'adaptive-latest'
            with p.expect_response(base+'/api/research/'+endpoint) as response:
                p.locator('[data-card-load='+card+']').click()
            assert response.value.json()['ok']
            if card=='C21':
                expect(p.locator('#cardData-C21')).to_contain_text('本地模型 · 未启用')
            else:
                expect(p.locator('#experimentTasks [data-research-run]')).to_have_count(2)
            assert all(method=='GET' for method,_ in calls)
    assert not events.read_text()
    return dict(views=views,pushCalls=0,editorModelDisabled=True,editorMonitors=2)


if __name__=='__main__':
    main(verify)

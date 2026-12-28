"""C33/C34: frozen menus. Fail closed before any source request leaves the page."""
import json
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    results=[]
    for width in (1440,390):
        for role,key in [('edit',token),('view',visitor)]:
            mobile=width==390
            page=browser.new_page(service_workers='block',viewport=dict(width=width,height=980),is_mobile=mobile,has_touch=mobile)
            blocked=[]
            def reject(route):
                blocked.append(route.request.method)
                route.abort()
            page.route('**/api/source*',reject)
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
            page.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
            def press(el):
                el.tap() if mobile else el.click()
            for card in ('C33','C34'):
                if mobile:press(page.locator('#bottomMore'))
                target=page.locator(('#sideDrawer' if mobile else '.desk-groups')+' [data-anchor=card-'+card+']').first
                group=target.locator('xpath=../..')
                if 'open' not in group.get_attribute('class'):press(group.locator('.dgroup-head').first)
                press(target)
                with page.expect_response(base+'/api/lock/status',timeout=12000) as res:
                    press(page.locator('[data-card-load='+card+']'))
                status=res.value.json()
                assert status['role']==role
                panel=page.locator('#cardData-'+card)
                if card=='C33':
                    version=page.locator('meta[name=application-version]').get_attribute('content')
                    assert version and status['appVer'] and not status.get('installedSource')
                    expected=['页面版本',version,'服务端版本',status['appVer'],'部署提交','未知' if role=='edit' else '仅编辑可见']
                    expect(panel).not_to_contain_text('已更新')
                else:
                    files=status.get('editableFiles',[])
                    assert len(set(files))==len(files)==(20 if role=='edit' else 0)
                    expected=['编辑可选 20 个文件' if role=='edit' else '只读身份受限','未读取文件内容']
                for text in expected:expect(panel).to_contain_text(text,timeout=8000)
                print(width,role,card,expected,flush=True)
                results.append(dict(width=width,role=role,card=card,shown=expected))
            link=page.locator('#card-C34 a[href="/nova/index.html#/settings/source"]')
            if role=='edit':
                press(link)
                menu=page.locator('[name=source-file]')
                expect(menu).to_be_visible()
                assert sorted(menu.locator('option').evaluate_all('opts=>opts.map(o=>o.value)'))==sorted(files)
                expect(page.get_by_label('源文件内容')).to_have_value('')
            else:
                expect(link).to_have_count(0)
                assert 'editableFiles' not in status and 'installedSource' not in status
            assert not blocked
            page.close()
    return dict(results=results,sourceRequests=0,editorMenuMatched=True,viewerLink=False,physicalDevice=False)

if __name__=='__main__':main(verify)

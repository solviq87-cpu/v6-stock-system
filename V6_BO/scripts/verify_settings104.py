"""C14, C33, C34. No controlled file reads, no credentials in the receipt."""
import json,secrets
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    result=[]
    expect.set_options(timeout=18000)
    for page,key,role in [(edit,token,'edit'),(view,visitor,'view')]:
        reads=[]
        page.on('request',lambda r:reads.append(r.method) if r.url.startswith(base+'/api/source') else None)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        with page.expect_response('**/api/lock/status*') as resp:
            page.goto(base+'/nova/index.html#/settings/source')
        data=resp.value.json()
        assert data['role']==role and 'no-store' in resp.value.headers['cache-control']
        menu=page.locator('[name="source-file"]')
        if role=='view':
            assert 'editableFiles' not in data and 'installedSource' not in data
            expect(page.locator('main')).to_be_visible()
            expect(menu).to_have_count(0)
            assert not reads
            result.append(dict(role=role,files=0,sourceReads=0))
            continue
        expect(menu).to_be_visible()
        names=menu.locator('option').evaluate_all('opts=>opts.map(o=>o.value)')
        assert len(names)==len(set(names))==20 and sorted(names)==sorted(data['editableFiles'])
        menu.select_option(names[-1])
        expect(page.get_by_label('源文件内容')).to_have_value('')
        assert not reads
        page.goto(base+'/nova/index.html#/settings/diagnostics')
        main_panel=page.locator('main')
        page_label=page.locator('meta[name=application-version]').get_attribute('content')
        version=data['appVer']
        expect(main_panel).to_contain_text('页面版本 '+page_label+' · 后端版本 '+version)
        expect(main_panel).to_contain_text('部署提交 未知')
        expect(main_panel).not_to_contain_text('已更新')
        page.goto(base+'/nova/index.html#/settings/security')
        changes=[]
        page.on('request',lambda r:changes.append(r.method) if '/api/lock/change' in r.url else None)
        for label in ('编辑','只读'):
            form=page.locator('form').filter(has=page.get_by_role('heading',name='更换'+label+'口令'))
            fields=form.locator('input[type=password]')
            for i in range(3):
                fields.nth(i).fill(secrets.token_hex(16))
            form.get_by_role('button',name='保存',exact=True).click()
            form.get_by_role('button',name='确认保存').click()
            expect(form).to_contain_text('两次输入的新口令不一致')
            form.get_by_role('button',name='取消修改').click()
            for i in range(3):
                expect(fields.nth(i)).to_have_value('')
            expect(form).not_to_contain_text('已更新')
        assert not changes and not reads
        result.append(dict(role=role,files=len(names),sourceReads=0,frontend=page_label,backend=version,
                           installed='unknown',mismatchBlocked=2,changes=changes))
    assert not events.read_text()
    return result

if __name__=='__main__':main(verify)

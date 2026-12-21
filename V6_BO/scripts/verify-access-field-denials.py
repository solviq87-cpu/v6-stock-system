"""Complement real access-workflow and device-grant receipts with UI rejection checks.
Only disposable loopback accounts. Intercept the negative POSTs before sending.
"""
import json,secrets
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    checks=[]
    change='/api/lock/change'
    issue='/api/auth/code'
    revoke='/api/lock/revoke'
    def identities():
        return sorted((r['id'],r['role']) for r in editor.request.get(base+'/api/lock/devices',headers=headers).json()['items'])
    before=identities()
    assert len(before)==2
    for width in (1440,390):
        p=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),has_touch=width==390)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        p.set_default_timeout(7000)
        replies=[]
        def intercept(route):
            assert route.request.method=='POST'
            replies.append(route.request.url)
            route.fulfill(status=200,json=bad)
        for path in [change,issue,revoke]:
            p.route(base+path,intercept)
        for field,path,role,key,value in [
            ('FD054',change,'view','ok',None),('FD055',change,'view','role','edit'),
            ('FD056',change,'view','unchanged',None),('FD057',change,'edit','token',None),
            ('FD058',change,'view','purpose','new-device'),('FD088',issue,'view','role','edit'),
            ('FD089',issue,'view','expMin',None),('FD089',issue,'view','expMin',0),
            ('FD086',revoke,'edit','revoked',None),('FD086',revoke,'edit','revoked',0)]:
            print(width,field,flush=True)
            p.goto(base+'/nova/index.html#/settings/'+('devices' if path==revoke else 'security'))
            p.reload(wait_until='domcontentloaded')
            button=lambda scope,name:scope.get_by_role('button',name=name,exact=True)
            if path==change:
                bad=dict(ok=True,role=role,purpose='change-password',unchanged=False)
                title='更换'+('只读' if role=='view' else '编辑')+'口令'
                form=p.locator('form').filter(has=p.get_by_role('heading',name=title))
                fields=form.locator('input[type="password"]')
                new=secrets.token_hex(18)
                for j,v in enumerate((password,new,new)):
                    fields.nth(j).fill(v)
                button(form,'保存').click()
                confirm=button(form,'确认保存')
                error='口令更新回执无法核验'
            else:
                if path==issue:
                    bad=dict(ok=True,role='view',code='123456',expMin=5)
                    p.get_by_label('授权身份',exact=True).select_option('view')
                    button(p,'生成一次性授权码').click()
                    error='设备授权码回执无法核验'
                else:
                    bad=dict(ok=True,revoked=1)
                    table=p.locator('table.fy-table').filter(has_text='设备标识')
                    button(table.locator('tr').filter(has_text='只读'),'撤销').click()
                    error='未确认唯一设备撤销' if value==0 else '设备撤销回执无法核验'
                confirm=button(p.get_by_role('alertdialog'),'确认执行')
            if value is None:
                bad.pop(key,None)
            else:
                bad[key]=value
            with p.expect_response(lambda r:r.url==base+path):
                confirm.tap() if width==390 else confirm.click()
            expect(p.get_by_text(error,exact=False).first).to_be_visible()
            if path==issue:
                expect(p.locator('[data-device-grant]')).to_be_empty()
            checks.append(dict(width=width,id=field,case='missing' if value is None else 'zero' if value==0 else 'mismatch',rejected=True))
        assert len(replies)==10
        p.close()
    assert before==identities() and not events.read_text()
    return dict(scope='isolated native security and device pages, intercepted negative POST responses only',
                checks=checks,devicesUnchanged=True,pushCalls=0)

if __name__=='__main__':
    main(verify)

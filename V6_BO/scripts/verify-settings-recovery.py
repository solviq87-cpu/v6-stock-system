"""Only a disposable settings instance. No valid release selection or exported content."""
import hashlib,json
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/settings/release')
    expect(page.locator('main')).to_contain_text('尚无收件箱同步记录',timeout=25000)
    checks={}
    for name in ('command','update','publish'):
        path=base+'/api/release/'+name
        method='GET' if name=='command' else 'POST'
        def check(query='',body=None,auth=headers):
            response=page.request.fetch(path+query,method=method,data=body,headers=auth)
            result=response.json()
            assert not any(k in result for k in ('queued','files','requests','pending'))
            assert result.get('locked') is True if auth is origin else result.get('ok') is False
        check(auth=origin)
        for query in ('?force=1','?_=1','?_=1797854507253&_=1797854507253'):
            check(query)
        if method=='POST':
            for bad in ('null','{','[]',{'token':visitor},{'unexpected':True}):
                check(body=bad)
        checks[name]=dict(anonymousDenied=True,queryRejected=3,bodyRejected=5 if method=='POST' else 0)
    assert page.request.get(base+'/api/release/command',headers=headers).json()==dict(ok=True,pending=False,status='none',queue=0)
    selected='themeMap.json'
    target=root/selected
    before=target.read_bytes()
    backup=root/(selected+'.bak')
    url=base+'/api/source'
    page.goto(base+'/nova/index.html#/settings/source')
    page.locator('[name=source-file]').select_option(selected)
    field=page.get_by_label('源文件内容',exact=True)
    def button(name):
        return page.get_by_role('button',name=name,exact=True)
    def read():
        with page.expect_response(lambda r:r.url.startswith(url+'?file=')) as info:
            button('读取文件').click()
        row=info.value.json()
        assert row['ok'] and row['file']==selected and row['revision']==hashlib.sha256(target.read_bytes()).hexdigest()
        expect(field).to_have_value(row['content'])
    read()
    draft=before.decode()+' '
    field.fill(draft)
    button('预览保存').click()
    def lose_ack(route):
        assert route.request.method=='POST'
        saved=route.fetch()
        assert saved.json()['ok']
        route.abort('connectionreset')
    page.route(url,lose_ack,times=1)
    with page.expect_event('requestfailed',predicate=lambda req:req.url==url):
        button('确认执行').click()
    expect(button('确认执行')).to_be_enabled()
    assert target.read_bytes()==draft.encode() and backup.read_bytes()==before and field.input_value()==draft
    with page.expect_response(lambda r:r.url==url and r.request.method=='POST') as retry:
        button('确认执行').click()
    assert retry.value.json()['code']=='SOURCE_CHANGED'
    expect(page.get_by_role('alertdialog')).to_contain_text('重新读取')
    assert target.read_bytes()==draft.encode() and backup.read_bytes()==before
    button('取消').click()
    read()
    assert field.input_value()==draft and not events.read_text()
    assert not any((root/name).exists() for name in ['release_command.d','release_box_sync.json'])
    return dict(scope='isolated themeMap.json whitespace only',release=checks,emptyCommand=True,queueCreated=False,
                lostAck=True,retry='SOURCE_CHANGED',backupPreserved=True,reloadedRevisionMatches=True,notifications=0)

if __name__=='__main__':
    main(verify)

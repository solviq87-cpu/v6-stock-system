"""Verify release access and recovery on a disposable server without executing any release."""
import json
from verify_brief58 import local_pair,main,expect

def verify(browser,base,password,root):
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    inbox=root/'release_box_sync.json'
    queue=root/'release_command.d'
    assert not inbox.exists() and not queue.exists()
    url=base+'/api/release/'
    auth=dict(origin,Authorization='Bearer '+token)
    watch=dict(origin,Authorization='Bearer '+visitor)
    checks=[]
    for name in ('requests','command','update','publish'):
        read=name in ('requests','command')
        correct=edit.request.get if read else edit.request.post
        wrong=edit.request.post if read else edit.request.get
        denied=correct(url+name,headers=watch).json()
        assert not denied['ok'] and not {'files','requests','pending','queued'}.intersection(denied)
        assert correct(url+name+'?token='+visitor,headers=auth).json()['ok'] is False
        assert wrong(url+name,headers=auth).status==405
        assert correct(url+name+'?token=x&token=x',headers=auth).json()['ok'] is False
        checks.append(name)
    assert not edit.request.post(url+'publish',headers=auth,data={'files':[]}).json()['ok']
    assert not edit.request.post(url+'update',headers=auth,data={'stage':'invalid'}).json()['ok']
    def command():
        return edit.request.get(url+'command',headers=auth).json()
    assert command()==dict(ok=True,pending=False,status='none',queue=0)
    queue.write_text('unavailable')
    assert command()['ok'] is False and queue.read_text()=='unavailable'
    queue.unlink()
    assert command()['queue']==0
    writes=[]
    for width in (390,1440):
        p=browser.new_page(viewport=dict(width=width,height=900),service_workers='block')
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        p.on('request',lambda r:writes.append(r.method) if r.url.startswith(url) and r.method!='GET' else None)
        with p.expect_response(url+'requests*') as response:
            p.goto(base+'/nova/index.html#/settings/release')
        data=response.value.json()
        assert data['source']=='unconfigured' and 'no-store' in response.value.headers['cache-control']
        expect(p.get_by_text('尚无收件箱同步记录',exact=False).first).to_be_visible()
        saved=edit.request.post(url+'sync-box',headers=auth,data={'requests':[]}).json()
        assert saved['ok'] and saved['count']==0
        original=inbox.read_bytes()
        invalid={'file':'invalid.md','status':'pending'}
        for body in [{},{'requests':None},{'requests':[invalid,invalid]},{'requests':[{'file':'invalid.md'}]}]:
            assert not edit.request.post(url+'sync-box',headers=auth,data=body).json()['ok']
            assert inbox.read_bytes()==original
        p.reload()
        expect(p.get_by_text('本次已读取，暂无发布请求。',exact=True)).to_be_visible()
        inbox.write_text('{')
        p.reload()
        expect(p.get_by_text('发布请求档案不可核对',exact=False).first).to_be_visible()
        inbox.write_bytes(original)
        p.reload()
        expect(p.get_by_text('本次已读取，暂无发布请求。',exact=True)).to_be_visible()
        assert inbox.read_bytes()==original and not queue.exists() and not writes
        inbox.unlink()
        p.close()
    return dict(queueRead=['empty','unreadable','empty'],invalidWritesDenied=['publish','update'],widths=[390,1440],denied=checks,invalidSnapshots=4,states=['unconfigured','empty','corrupt','restored'],commandCreated=False,pageWrites=writes)

if __name__=='__main__':main(verify)

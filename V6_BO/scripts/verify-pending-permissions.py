"""Verify the authorization matrix against a live request in a disposable instance."""
import secrets
from verify_brief58 import main


def verify(browser,base,password,root):
    api=browser.new_page().request
    url=base+'/api/lock/'
    origin={'Origin':base}
    def post(action,data,headers=origin):
        return api.post(url+action,headers=headers,data=data).json()

    admin=post('unlock',dict(role='edit',password=password,fp='isolated-admin'))
    headers=dict(origin,Authorization='Bearer '+admin['token'])
    secret=secrets.token_hex(24)
    assert post('setup',dict(role='view',password=secret,currentPassword=password),headers)['ok']
    def apply(name):
        result=post('unlock',dict(role='view',password=secret,fp=secrets.token_hex(16),name=name))
        assert result['pending']
        return result['req']
    def status(req):
        return api.get(url+'pending-status',params={'req':req},headers=origin).json()
    first=apply('隔离只读')
    assert post('pending-approve',dict(req=first,allow=True),headers)['ok']
    viewer=dict(origin,Authorization='Bearer '+status(first)['token'])
    second=apply('隔离待处理')
    def read():
        result=post('pending-list',{},headers)
        assert result['ok'] and result['stats']['pending']==len(result['list'])
        return result
    before=read()
    row,=before['list']
    assert row['req']==second
    decision=dict(req=second,allow=False,expectedName=row['name'],expectedTs=row['ts'])
    events=root/'wash-events'
    setup=events.read_text()
    events.write_text('')
    denied=[]
    for role,auth in [('anonymous',origin),('view',viewer)]:
        for endpoint,body in [('pending-list',{}),('pending-approve',decision)]:
            error=post(endpoint,body,auth)
            assert not error.get('ok') and not set(error).intersection({'list','recent','stats','name','token','state'})
            assert read()==before
            denied.append([role,endpoint])
    for wrong in [dict(req=second),dict(decision,expectedTs=row['ts']-1),dict(decision,allow=1)]:
        assert post('pending-approve',wrong,headers)['ok'] is False and read()==before
    result=post('pending-approve',decision,headers)
    assert result['ok'] and result['state']=='denied' and result['name']==row['name']
    after=read()
    assert not after['list'] and after['stats']['denied']==1
    assert not post('pending-approve',dict(decision,allow=True),headers)['ok'] and read()==after
    applicant=status(second)
    assert applicant.get('state')=='denied' and not applicant.get('token')
    assert not events.read_text()
    return dict(temporary=True,setupEvents=setup,denied=denied,unchanged=True,
                invalid=['missing-decision','stale','non-boolean'],retry='denied',
                pending=[1,0],applicant='denied',reversalRejected=True,notifications=0)


if __name__=='__main__':main(verify)

"""Compare the private inbox with an anonymous read on the same isolated server."""
from verify_brief58 import main,local_pair

def verify(browser,base,password,root):
    page,_,_,_,origin,headers=local_pair(browser,base,password)
    path=base+'/api/release/requests'
    def anonymous():
        data=page.request.get(path,headers=origin).json()
        assert data.get('locked') is True and not set(data).intersection(('requests','count','lastRelease','onlineVer','source'))
    anonymous()
    result=page.request.get(path,headers=headers)
    data=result.json()
    assert 'no-store' in result.headers['cache-control']
    assert data['ok'] and data['source']=='unconfigured' and not data['requests']
    anonymous()
    return dict(anonymousLockedBeforeAndAfter=True,editor='unconfigured',privateFieldsLeaked=False,noStore=True)

if __name__=='__main__':
    main(verify)

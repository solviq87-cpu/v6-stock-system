"""FN038 / FN039. Denial checks only, in the disposable local paper server."""
import json
from verify_brief58 import main,local_pair,expect
from verify_paper62 import ACTIONS
from verify_paper50 import NOVA,PAPER


def verify(browser,base,password,root):
    editor,viewer,key,visitor,origin,headers=local_pair(browser,base,password)
    url=base+PAPER
    events=root/'wash-events'
    events.write_text('')
    def read():
        response=editor.request.get(url,headers=headers)
        assert response.ok
        books=response.json()['paper']
        assert set(books)=={'pre','pool'}
        return {k:{name:b[name] for name in ('trackingRevision','trackingFingerprint','enabled','initial','cash','realized','positions','tradesTotal')}
                for k,b in books.items()}
    before=read()
    denials=[]
    for account,book in before.items():
        assert len(book['trackingFingerprint'])==64 and book['trackingRevision']>=1
        for action in ACTIONS:
            payload=dict(action=action,account=account,expectedRevision=book['trackingRevision'],
                         expectedFingerprint=book['trackingFingerprint'],expectedEnabled=book['enabled'])
            for role,h in [('view',dict(origin,Authorization='Bearer '+visitor)),('anonymous',origin)]:
                reply=viewer.request.post(url,headers=h,data=payload)
                data=reply.json()
                print(role,action,reply.status,data.get('ok'),data.get('locked'),data.get('readOnly'),flush=True)
                assert reply.status==200 and data.get('locked') is True
                if role=='view':
                    assert data.get('ok') is False and data.get('readOnly') is True
                else:
                    assert 'ok' not in data and data.get('needPassword') is True
                assert not set(data).intersection({'paper','positions','trades','trackingFingerprint','changed'})
                assert read()==before
                denials.append(dict(account=account,action=action,role=role,status=reply.status,locked=data['locked'],ok=data.get('ok'),needPassword=data.get('needPassword'),readOnly=data.get('readOnly')))
    screens=[]
    for width in (1440,390):
        page=viewer if width==390 else browser.new_page(service_workers='block',viewport=dict(width=1440,height=900))
        private=[]
        page.on('request',lambda r:private.append(r.method) if r.url.startswith(url) else None)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(visitor)+");localStorage.setItem('qd_role','view')")
        for account in before:
            page.goto(base+NOVA+'paper?focus=maintenance-'+account,wait_until='domcontentloaded')
            expect(page.locator('main')).to_contain_text('这是你的私人工作区',timeout=18000)
            expect(page.locator('[data-paper-maintenance]')).to_have_count(0)
            for label in ACTIONS.values():
                expect(page.get_by_role('button',name=label,include_hidden=True)).to_have_count(0)
        page.close()
        assert not private
        screens.append(dict(width=width,requests=0,controls=0))
    assert read()==before and not events.read_text()
    return dict(denials=denials,views=screens,booksUnchanged=True,isolated=True,realAnomaly=False,pushCalls=0)


if __name__=='__main__':
    main(verify)

"""Original pool screens on an isolated installation outside the trading session."""
from verify_brief58 import main,local_pair,expect
import json,hashlib,sys

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    def archives():
        return {name:hashlib.sha256((root/'data'/name).read_bytes()).hexdigest()
                for name in ('market-response-snapshots.json','closing-card-snapshots.json')
                if (root/'data'/name).exists()}
    assert editor.request.get(base+'/api/state',headers=headers).json()['marketClock']['trading'] is False
    before=archives()
    rows=[]
    for page,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        page.locator('[data-go=opp]:visible').first.click()
        if sys.argv[2:]==['wash']:
            if role=='view':
                for method in ('GET','POST'):
                    for auth in (origin,dict(origin,Authorization='Bearer '+visitor)):
                        denied=page.request.fetch(base+'/api/wash-trend',method=method,headers=auth)
                        assert denied.json().get('locked')
                rows.append(dict(role=role,anonymousAndViewerDenied=['GET','POST']))
                continue
            pools=[(19,'wash-trend')]
        else:
            pools=enumerate(('quant-picks','auction-resonance','intraday-strong'),1)
        for index,name in pools:
            url=base+'/api/'+name
            tab=page.locator(f'#poolTabs [data-pool="{index}"]')
            def click():
                tab.tap() if role=='view' else tab.click()
            page.route(url+'?*',lambda route:route.abort('internetdisconnected'),times=1)
            with page.expect_event('requestfailed',predicate=lambda req:req.url.startswith(url+'?'),timeout=8000) as failed:
                click()
            expect(page.locator('#poolStamp')).to_have_text('读取失败')
            with page.expect_response(lambda r:r.url.startswith(url+'?'),timeout=8000) as retry:
                click()
            r=retry.value
            assert r.url==failed.value.url and r.request.method=='GET' and 'no-store' in r.headers['cache-control']
            body=r.json()
            assert body['marketFrozen'] and body['freezeUnavailable'] and not body['items'] and body.get('count') is None
            expect(page.locator('#poolStamp')).to_have_text('未判定')
            expect(page.locator('#poolList')).to_contain_text('尚无该日策略归档')
            post=url+'?board=all&max=50'
            if role=='edit':
                for bad in [{'board':'gem'},{'force':1},'null','[1]','{']:
                    response=page.request.post(post,data=bad,headers=headers)
                    assert response.status==400 and response.json()['ok'] is False
                back=page.request.post(post,data={},headers=headers).json()
                assert back['freezeUnavailable'] and not back['items'] and back.get('count') is None
            else:
                assert page.request.post(post,data={'force':1},headers=dict(origin,Authorization='Bearer '+visitor)).json().get('locked')
            rows.append(dict(role=role,name=name,width=page.viewport_size['width'],offline=True,sameQuery=True,
                             noStore=True,state='未判定',post='rejected-5-and-recovered' if role=='edit' else 'locked'))
    assert before==archives() and not events.read_text()
    return dict(rows=rows,archivesUnchanged=True,pushCalls=0,live=False,physicalDevice=False)

if __name__=='__main__':
    main(verify)

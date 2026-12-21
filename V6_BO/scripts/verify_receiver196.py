"""Original public signal records with disposable role-local read marks only."""
from verify_radar191 import prepare,local_pair,expect,main
import hashlib,json
def verify(browser,base,password,root):
    edit,view,key,visitor,origin,_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    path=root/'data/signal-evidence'
    def files():
        return {p:hashlib.sha256(p.read_bytes()).hexdigest() for p in path.glob('*/*/*.json')}
    before=files()
    endpoint='/api/opportunity-radar/receiver'
    paths=[]
    def read(page,token):
        return page.request.get(base+endpoint,headers=dict(origin,Authorization='Bearer '+token)).json()['result']
    for i,(page,role,token,other) in enumerate([(view,'view',visitor,key),(edit,'edit',key,visitor)]):
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/opportunities/intraday',wait_until='domcontentloaded')
        panel=page.locator('[data-opportunity-radar]').first
        data=read(page,token)
        rows=data['items']
        n=len(rows)
        print(role,n,data['receiver']['revision'])
        assert n>1 and data['receiver']['revision']==i and data['system']['unreadCount']==n
        row=rows[i]
        code=row['code']
        card=panel.locator('[data-radar-code="'+code+'"]')
        expect(card).to_be_visible(timeout=15000)
        with page.expect_response(lambda r:endpoint in r.url and r.request.method=='POST',timeout=9000) as post:
            card.get_by_role('button',name='标为已读',exact=True).click(timeout=5000)
        r=post.value
        print(r.status,r.json().get('error'),panel.locator('[role=status]').all_inner_texts()[:1])
        assert r.ok
        payload=r.request.post_data_json
        assert payload['items']==[dict(id=row['rootSignalId'],version=row['readVersion'])]
        expect(panel).to_contain_text('已保存并读取权威接收状态。',timeout=8000)
        expect(card.get_by_role('button',name='已读',exact=True)).to_be_visible()
        page.reload(wait_until='domcontentloaded')
        expect(card.get_by_role('button',name='已读',exact=True)).to_be_visible(timeout=10000)
        def marked(result):
            return [x['code'] for x in result['items'] if not x['unread']]
        reply=r.json()['result']
        saved=read(page,token)
        separate=read(page,other)
        assert marked(saved)==marked(reply)==[code] and marked(separate)==[x['code'] for x in paths]
        stale=page.request.post(base+endpoint,headers=dict(origin,Authorization='Bearer '+token),data=payload)
        assert stale.status==409 and read(page,token)['receiver']['revision']==i+1
        store=path/'receiver-preferences.json'
        assert store.stat().st_mode&0o077==0
        disk=json.loads(store.read_text())
        assert disk['revision']==i+1 and disk['actors'][role]['read']=={row['rootSignalId']:row['readVersion']}
        paths.append(dict(code=code,day=data['day'],role=role,width=page.viewport_size['width'],total=n,
            mark=payload['items'][0],unread=saved['system']['unreadCount'],separate=marked(separate),
            revision=disk['revision'],conflict=stale.status,readAfterReload=True))
    assert files()==before and not events.read_text()
    return dict(paths=paths,publicRecords=len(before),unchanged=True,pushCalls=0)
if __name__=='__main__':main(verify,prepare)

"""RT078. Private paper endpoint only, on a fresh local service without broker integration."""
from verify_brief58 import local_pair,main
import hashlib,json
from playwright.sync_api import expect


def verify(browser,base,password,root):
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/research/order-account'
    def hashes():
        return {str(p.relative_to(root)):hashlib.sha256(p.read_bytes()).hexdigest()
                for p in (root/'accounts').rglob('*') if p.is_file()}
    def read():
        r=edit.request.post(url,headers=headers,data=dict(action='read',accountId='pool'))
        data=r.json()
        assert r.status==200 and data['paperOnly'] and data['ok'] and not data['brokerConnected'] and not data['verifiedLive']
        assert r.headers['cache-control']=='no-store'
        return data['result']
    book=read()
    baseline=hashes()
    assert baseline
    actions=['initialize','submit','fill','risk-evidence-status','preview-risk-evidence-import',
             'import-risk-evidence-batch','import-risk-evidence','configure','settle','audit','reconcile',
             'set-defense','cancel','read']
    denied={}
    for action in actions:
        statuses=[]
        for auth in (origin,dict(origin,Authorization='Bearer '+visitor)):
            r=view.request.post(url,headers=auth,data=dict(action=action,accountId='pool'))
            data=r.json()
            assert not data.get('ok') and 'result' not in data and (data.get('locked') or r.status==403)
            statuses.append(dict(http=r.status,locked=bool(data.get('locked'))))
        denied[action]=statuses
    assert baseline==hashes()
    rejected=[]
    for reason,path,body in [
        ('query',url+'?accountId=pre',dict(action='read')),
        ('unknown',url,dict(action='unrecognized')),
        ('session',url,dict(action='read',token=visitor)),
        ('stale',url,dict(action='configure',configuration=dict(expectedRevision=0,riskPolicy=dict(maxSectorPct=25,version='test')))),
        ('settlement',url,dict(action='settle',expectedRevision=book['revision'],settlement={})),
        ('empty',url,dict(action='import-risk-evidence-batch',expectedRevision=book['revision'],evidenceList=[]))]:
        r=edit.request.post(path,headers=headers,data=dict(accountId='pool',**body))
        assert r.status==400 and not r.json()['ok'] and 'result' not in r.json(),(reason,r.status)
        assert all(hashes().get(k)==v for k,v in baseline.items()) and read()['fingerprint']==book['fingerprint']
        rejected.append(reason)
    audit=edit.request.post(url,headers=headers,data=dict(accountId='pool',action='audit',pagination=dict(afterSequence=0,limit=100))).json()['result']
    assert audit['verified'] and audit['total']==len(audit['events'])==1
    event=audit['events'][0]
    assert event['action']=='settle' and event['reasonCodes'] and event['accountRevision']==book['revision']
    final=hashes()
    assert set(final)-set(baseline)=={'accounts/pool.json.audit.json','accounts/pool.json.audit.json.guard'}
    views=[]
    for width in (1440,390):
        page=browser.new_page(viewport=dict(width=width,height=944),is_mobile=width==390,has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
        if width==390:page.locator('#bottomMore').click()
        target=page.locator(('#sideDrawer' if width==390 else '.desk-groups')+' [data-anchor=card-C27]').first
        group=target.locator('xpath=../..')
        if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
        target.click()
        page.get_by_role('link',name='读取主账户与拒单审计').click()
        panel=page.locator('main')
        with page.expect_response(lambda r:r.url==url and r.request.method=='POST' and r.request.post_data_json.get('action')=='audit') as res:
            panel.get_by_role('button',name='读取拒单审计').click()
        assert res.value.json()['result']['events']==[event]
        expect(panel).to_contain_text('审计记录 1 条 · 本页 1 条')
        row=panel.locator('tr').filter(has_text=event['fingerprint'])
        expect(row).to_contain_text('权益结算')
        for reason in event['reasonCodes']:expect(row).to_contain_text(reason)
        views.append(dict(width=width,text=row.inner_text()))
        page.close()
    assert final==hashes() and not events.read_text()
    return dict(denied=denied,rejected=rejected,recovered=len(rejected),accountFilesUnchanged=True,
                audit=event,views=views,fingerprint=book['fingerprint'],notifications=0,brokerConnected=False)


if __name__=='__main__':main(verify)

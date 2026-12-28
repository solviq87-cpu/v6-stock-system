"""SYS38 MD30. Run just before a real market open using a private historical tenant."""
import time,json
from verify_flow55 import SCORES
from urllib.parse import urlencode
from verify_pages85 import main,prepare,local_pair,wait_for_scan,checked_receipt,is_close_response,MATCHES,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    return observe_open(editor,viewer,token,visitor,base,events)


def observe_open(editor,viewer,token,visitor,base,events):
    def get(p,key,path):
        return p.request.get(base+path,headers={'Authorization':'Bearer '+key}).json()
    state=wait_for_scan(editor,base,token)
    scan=state['closeScan']
    when=state['marketClock']['nextOpenAt']
    assert 0<when-time.time()*1000<400000,when
    day=scan['day']
    # A small positive set may have no cursor. Use the same batch's real
    # scored page for the cursor check, never invent a next page.
    route,leaf,kind=(MATCHES,'opportunities/matches','matches') if scan['counts']['matched']>50 else (SCORES,'lab/strategies','scores')
    roles=[]
    for p,role,key,width in [(editor,'edit',token,1440),(viewer,'view',visitor,390)]:
        p.set_viewport_size(dict(width=width,height=900))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        with p.expect_response(lambda r:is_close_response(r,route,day)) as first:
            p.goto(base+'/nova/index.html#/'+leaf,wait_until='domcontentloaded')
        data=checked_receipt(first.value,scan)
        panel=p.locator(f'[data-close-scan="{kind}"]').first
        expect(panel).to_contain_text('已读 50/',timeout=20000)
        roles.append(dict(role=role,width=width,priorRows=len(data['items'])))
        print(role,scan['snapshotId'],when,flush=True)
    cursor=data['nextCursor']
    assert cursor
    query=route+'?'+urlencode(dict(scope='close',day=day,cursor=cursor,limit=50))
    assert get(editor,token,query)['snapshotId']==scan['snapshotId']
    observed=time.time()
    editor.wait_for_timeout(max(0,when-time.time()*1000+800))
    for p,key,row in [(editor,token,roles[0]),(viewer,visitor,roles[1])]:
        after=get(p,key,'/api/state')
        rejected=get(p,key,query)
        row.update(at=int(time.time()*1000),clock=after['marketClock'],expired=not after.get('closeScan'),
                   cursorRejected=rejected.get('ok') is False and 'items' not in rejected)
        panel=p.locator(f'[data-close-scan="{kind}"]').first
        row['stillVisible']=panel.is_visible()
        print(row,flush=True)
        p.reload(wait_until='domcontentloaded')
        expect(p.locator('body')).not_to_contain_text(scan['snapshotId'])
        p.wait_for_timeout(3000)
        row['afterReload']=panel.is_visible()
        assert row['clock']['trading'] and row['expired'] and row['cursorRejected'] and not row['stillVisible'] and not row['afterReload']
    assert not events.read_text()
    return dict(prior=day,cursorRoute=route,openAt=when,observed=observed,roles=roles,snapshot=scan['snapshotId'],notifications=0,
                scope='natural session boundary, isolated historical tenant, no live prices')
if __name__=='__main__':main(verify,prepare)

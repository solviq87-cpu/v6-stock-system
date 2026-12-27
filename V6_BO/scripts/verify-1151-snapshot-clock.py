"""C01. Restore an original retained batch without claiming an index quote or a live scan."""
from verify_wash55 import owner_pair
from verify_brief58 import main, expect
from pathlib import Path
import json,sys,datetime,hashlib
raw=Path(sys.argv[2]).read_bytes()
snap=json.loads(raw)
def prepare(launch):
    def run(root,*args,**kw):
        (root/'stocks_snapshot.json').write_bytes(raw)
        return launch(root,*args,**kw)
    return run
def verify(browser,base,password,root):
    edit,phone,key,mobile_token,*_=owner_pair(browser,base,password)
    log=root/'wash-events'
    log.write_text('')
    at=snap['at']
    text=datetime.datetime.fromtimestamp(at/1000,datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y-%m-%d %H:%M:%S')
    results=[]
    for p,role,token,path,w in [(edit,'edit',key,'/',1440),(phone,'edit',mobile_token,'/m',390)]:
        p.set_viewport_size(dict(width=w,height=910))
        p.add_init_script("localStorage.qd_device="+json.dumps(token)+";localStorage.qd_role="+json.dumps(role))
        p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') and r.request.method=='GET' else r.abort())
        with p.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state') as response:
            p.goto(base+path,wait_until='domcontentloaded')
        state=response.value.json()
        assert state['sessionRole']==role
        assert state.get('stocksAt')==at,(role,state.get('stocksAt'),at)
        p.locator('#refreshCapsule').click()
        receipt=p.locator('#keySub')
        expect(receipt).to_contain_text('全市场快照时点 '+text+' 北京时间')
        assert '全市场上次成功' not in receipt.inner_text()
        p.locator('#pauseBtn').click()
        refresh=p.locator('#refreshNow')
        p.route('**/api/state',lambda r:r.fulfill(status=503,json={'ok':False}))
        refresh.click()
        expect(refresh).to_be_enabled(timeout=15000)
        expect(receipt).not_to_contain_text('全市场快照时点')
        p.unroute('**/api/state')
        refresh.click()
        expect(receipt).to_contain_text('全市场快照时点 '+text+' 北京时间',timeout=15000)
        assert '全市场上次成功' not in receipt.inner_text()
        results.append(dict(width=w,role=role,stocksAt=at,display=text,clearedOn503=True,restored=True,live=False))
    assert (root/'stocks_snapshot.json').read_bytes()==raw and not log.read_text()
    return dict(sha256=hashlib.sha256(raw).hexdigest(),snapshotVersion=snap['snapshotVersion'],count=len(snap['rows']),views=results,notifications=0)
main(verify,prepare)

"""C01. Original historical data with controlled page visibility transitions."""
import json
from datetime import datetime,timedelta,timezone
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def verify(browser,base,password,root):
    edit,view,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(edit,base,token)['closeScan']
    rows=[]
    for p,key,role in [(edit,token,'edit'),(view,visitor,'view')]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        calls=[]
        url=base+'/api/state'
        p.on('request',lambda r:calls.append(r.method) if r.url==url else None)
        with p.expect_response(url) as first:p.goto(base+('/' if role=='edit' else '/m'))
        state=first.value.json()
        assert state['closeScan']['snapshotId']==scan['snapshotId']
        p.locator('#refreshCapsule').click(timeout=14000)
        sub=p.locator('#keySub')
        expect(sub).to_contain_text('页面收件时间')
        before=sub.inner_text()
        print(role,before,flush=True)
        at=state['localCloseBreadth']['quoteAt']
        stamp=datetime.fromtimestamp(at/1000,timezone(timedelta(hours=8))).strftime('%Y-%m-%d %H:%M:%S')
        assert '收盘宽度时点 '+stamp in before and '交易日 '+scan['day'] in before
        p.evaluate("""()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))}""")
        calls.clear()
        interval=int(p.locator('#keyPeriod').text_content())
        assert 5<=interval<=10
        p.wait_for_timeout(1000*interval+500)
        assert not calls,calls
        with p.expect_response(url,timeout=7000) as reread:
            p.evaluate("""()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}""")
        assert reread.value.json()['localCloseBreadth']['quoteAt']==at
        expect(sub).not_to_contain_text('拉取中')
        after=sub.inner_text()
        print(role,after,flush=True)
        assert calls==['GET'] and before.split('页面收件时间')[0]==after.split('页面收件时间')[0]
        assert '拉取失败' not in after and '指数行情时点 未核实' in after and after!=before
        assert after.split('页面收件时间')[1]>before.split('页面收件时间')[1]
        expect(p.locator('#capState')).to_contain_text('休市快照')
        rows.append(dict(role=role,width=p.viewport_size['width'],before=before,after=after,quoteAt=at,
                         interval=interval,hiddenRequests=0,resumeRequests=len(calls)))
        p.close()
    assert not events.read_text()
    return dict(snapshot=scan['snapshotId'],day=scan['day'],controlledVisibility=True,rows=rows)

if __name__=='__main__':main(verify,prepare)

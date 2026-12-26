"""C12. Compare one serialized diagnostic read with the rendered evidence."""
import json
from datetime import datetime,timezone
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def stamp(ms):
    return datetime.fromtimestamp(ms/1000,timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z') if ms else '未记录'

def verify(browser,base,password,root):
    edit,view,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(edit,base,token)['closeScan']
    rows=[]
    errors=[]
    paths=['/api/diag','/api/system/readiness','/api/research/capabilities','/api/research/agent-status','/api/research/learning-runtime']
    for p,role,key in [(edit,'edit',token),(view,'view',visitor)]:
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+('/' if role=='edit' else '/m'))
        if role=='view':
            p.locator('#bottomMore').click()
            p.locator('#sideDrawer .dgroup-head').filter(has_text='检测中心').first.click()
        p.locator('#deskDash button[data-go=detect]' if role=='edit' else '#sideDrawer .dgroup.open button[data-go=detect]').first.click()
        run=p.locator('#runAllDetect')
        panel=p.locator('#detectList')
        calls=[]
        p.on('request',lambda r:calls.append(r.url[len(base):]) if r.url[len(base):] in paths else None)
        def check(button):
            calls.clear()
            with p.expect_response(base+paths[0]) as resp:button.click()
            expect(run).to_be_enabled(timeout=22000)
            assert sorted(calls)==sorted(paths if role=='edit' else paths[:1]),calls
            d=resp.value.json()
            a=d['notificationArchive']
            coverage=d['closeCoverage']
            assert coverage['snapshotId']==scan['snapshotId'] and coverage['observed']==scan['market']['observed']
            text=panel.inner_text()
            assert '已观察 5577/5582 · 未判定 5' in text and coverage['snapshotId'] in text
            assert '上次成功 UTC '+stamp(a['lastSuccessAt']) in text
            state={}
            for x in d['backoff']['marketRequests']:
                name=x['provider']
                entry=panel.locator('.detect-item').filter(has_text='行情源退避 · '+name)
                expect(entry).to_contain_text('冷却 '+str(x['cooldownLeftMs'])+' 毫秒 · 排队 '+str(x['queued']))
                rec=x['measurement']['recent']
                expect(entry).to_contain_text(f"近期传输完成 {rec['completed']}/{rec['count']} · 连续失败 {rec['consecutiveFailures']}")
                state[name]=dict(cooldown=x['cooldownLeftMs'],queued=x['queued'],samples=rec['count'])
            return dict(role=role,width=p.viewport_size['width'],calls=list(calls),at=d['at'],coverage=coverage,archive=a,providers=state)
        print('reading',role,flush=True)
        row=check(run)
        p.route(base+paths[0],lambda r:r.abort('connectionreset'),times=1)
        panel.locator('[data-detect]').first.click()
        expect(panel).to_contain_text('快照读取失败',timeout=18000)
        expect(panel).not_to_contain_text(scan['snapshotId'])
        row['recoveredAt']=check(panel.locator('[data-detect]').first)['at']
        rows.append(row)
    assert not errors and not events.read_text(),errors
    return dict(rows=rows,notifications=0)

if __name__=='__main__':main(verify,prepare)

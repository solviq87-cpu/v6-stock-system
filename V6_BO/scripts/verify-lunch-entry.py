"""Observe a natural trading/lunch boundary on the same authenticated pages."""
from datetime import datetime,timezone,timedelta
import json,time
from verify_pages85 import main,prepare,local_pair,expect

zone=timezone(timedelta(hours=8))


def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    opened=[]
    errors=[]
    boundary=datetime.now(zone).replace(hour=11,minute=31,second=0,microsecond=0)
    assert 25<(boundary-datetime.now(zone)).total_seconds()<180
    for page,token,role,route in [(editor,token,'edit','/'),(viewer,visitor,'view','/m')]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.on('pageerror',lambda exc:errors.append(str(exc)))
        replies=[]
        def capture(response,log=replies):
            if response.url.split('?')[0]!=base+'/api/state' or response.status!=200:return
            data=response.json()
            m=data['marketClock']
            log.append(dict(readAt=datetime.now(zone).isoformat(timespec='milliseconds'),day=m['day'],
                trading=m['trading'],openDay=m['openDay'],sessionRole=data['sessionRole'],
                schema=data['snapshotSchemaVersion'],snapshotDay=data['snapshotDay'],
                observedAt=(data.get('dashboard') or {}).get('observedAt')))
        page.on('response',capture)
        page.goto(base+route,wait_until='domcontentloaded')
        page.locator('#identityName').filter(has_text='当前会话').wait_for()
        opened.append((page,role,route,replies))

    def readings(trading):
        views=[]
        for page,role,route,replies in opened:
            page.locator('[data-go="home"]:visible').first.click()
            page.locator('#refreshCapsule').click()
            if not trading:
                deadline=time.monotonic()+65
                while not any(x['trading'] is False for x in replies) and time.monotonic()<deadline:
                    page.wait_for_timeout(500)
            raw=replies[-1]
            assert raw['sessionRole']==role and raw['schema']==1 and raw['day']==boundary.date().isoformat()
            assert raw['trading'] is trading and raw['openDay'] and (datetime.fromisoformat(raw['readAt'])<boundary)==trading
            cards={}
            for card in ('C01','C02','C38','C17'):
                if card=='C17':page.locator('[data-go="opp"]:visible').first.click()
                box=page.locator('[data-state-card="'+card+'"]:visible')
                expect(box).to_be_visible()
                if not box.evaluate('n=>n.open'):box.locator('summary').click()
                expect(box.locator('[data-state-field="marketClock.trading"]')).to_have_text('交易时段 · '+('是' if trading else '否'))
                lines=box.locator('[data-state-field]').evaluate_all('els=>Object.fromEntries(els.map(e=>[e.dataset.stateField,e.innerText.split(" · ")[1]]))')
                assert lines['sessionRole']==('编辑' if role=='edit' else '只读') and lines['snapshotSchemaVersion']=='1'
                assert lines['marketClock.day']==raw['day']
                assert lines['snapshotDay'].split('（')[0]==(raw['snapshotDay'] or '未提供')
                at=raw['observedAt']
                stamp=datetime.fromtimestamp(at/1000,zone).isoformat(' ',timespec='milliseconds')[:23]+' 北京时间' if at else '未提供'
                assert stamp==lines['dashboard.observedAt']
                assert ('configRevisionHint' in lines)==(role=='edit')
                cards[card]=lines
                if card=='C01':page.locator('#drawerClose').click()
            views.append(dict(route=route,role=role,width=page.viewport_size['width'],raw=raw,cards=cards))
        print(trading,[v['raw'] for v in views],flush=True)
        return views
    before=readings(True)
    assert datetime.now(zone)<boundary
    editor.wait_for_timeout((boundary.timestamp()-time.time()+1)*1000)
    after=readings(False)
    assert not errors and not events.read_text()
    return dict(before=before,after=after,boundary=boundary.isoformat(),physicalDevice=False,
                notifications=0,isolated=True,naturalClock=True)


if __name__=='__main__':main(verify,prepare)

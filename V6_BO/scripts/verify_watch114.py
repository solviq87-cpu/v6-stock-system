"""C38. Exercise real persisted price watches in an isolated account. No sends."""
import json
from datetime import datetime, timedelta, timezone
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def verify(browser,base,password,root):
    edit,view,token,visitor,origin,_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    state=wait_for_scan(edit,base,token)
    endpoint=base+'/api/fast-stock-moves/watch'
    def read(key,path=endpoint):
        return edit.request.get(path,headers=dict(origin,Authorization='Bearer '+key))
    def receiver():
        return read(token,base+'/api/opportunity-radar/receiver').json()['result']['receiver']
    before=receiver()
    rows=[]
    errors=[]
    expect.set_options(timeout=15000)
    for p,role,key in [(edit,'edit',token),(view,'view',visitor)]:
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+('/' if role=='edit' else '/m'))
        p.get_by_role('link',name='雷达接收与异动盯盘设置').click()
        panel=p.locator('[data-opportunity-radar]').first
        label=panel.locator('[data-radar-settings]')
        expect(label).to_contain_text(('编辑' if role=='edit' else '观看')+' · 雷达接收设置 · 页面关')
        rows.append(dict(role=role,width=p.viewport_size['width'],receiver=label.inner_text()))
        toggle=panel.get_by_text('自定义价格观察',exact=True)
        if role=='view':
            expect(toggle).to_have_count(0)
            denied=read(key)
            assert denied.status==403 and denied.json()['readOnly'] and 'items' not in denied.json()
            assert denied.headers['cache-control']=='no-store'
            denied_write=p.request.post(endpoint,headers=dict(origin,Authorization='Bearer '+key),data=dict(code='002077',enabled=False))
            assert denied_write.status==403 and read(token).json()['items']==remaining
            continue
        toggle.click()
        expect(panel).to_contain_text('暂无自选监控')
        expires=(datetime.now(timezone(timedelta(hours=8)))+timedelta(days=1)).replace(second=0,microsecond=0)
        for name,value in [('条件股票代码','002077'),('观察价格','12.34'),('接近差值','0.12'),('观察截止时间',expires.strftime('%Y-%m-%dT%H:%M'))]:
            panel.get_by_label(name,exact=True).fill(value)
        panel.get_by_label('价格方向',exact=True).select_option('below')
        panel.get_by_role('button',name='保存观察条件').click()
        expect(panel).to_contain_text('已保存并读回价格条件')
        saved=read(token).json()['items']
        assert len(saved)==1 and saved[0]['code']=='002077' and saved[0]['condition']==dict(
            direction='below',price=12.34,approachDistance=0.12,expiresAt=int(expires.timestamp()*1000))
        p.reload()
        toggle.click()
        expect(panel).to_contain_text('条件启用 · 不高于 12.34 元 · 接近差值 0.12 元')
        def invalid(route):
            r=route.fetch()
            data=r.json()
            data['items'][0]['condition']['direction']='invalid'
            route.fulfill(response=r,json=data)
        p.route(endpoint,invalid,times=1)
        reread=panel.get_by_role('button',name='重新读取条件')
        reread.click()
        expect(panel).to_contain_text('自选监控回执不完整')
        expect(panel).not_to_contain_text('条件启用')
        reread.click()
        expect(panel).to_contain_text('条件启用')
        panel.get_by_role('button',name='移除条件').click()
        expect(panel).to_contain_text('仅自选，未设价格条件')
        remaining=read(token).json()['items']
        assert remaining==[dict(code='002077',name=saved[0]['name'])] and before==receiver()
    assert not errors and not events.read_text(),errors
    return dict(snapshot=state['closeScan']['snapshotId'],paths=rows,saved=saved,remaining=remaining,
                invalidCleared=True,recovered=True,receiverUnchanged=True,viewerStatus=403,notifications=0)

if __name__=='__main__':main(verify,prepare)

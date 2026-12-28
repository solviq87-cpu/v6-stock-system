"""C05/06. Delay a real search response, compare an earlier mark with its bound daily bar."""
import json,re
from urllib.parse import parse_qs,urlparse
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    state=wait_for_scan(editor,base,token)
    meta=state['closeScan']
    code='000887'
    paths=[]
    expect.set_options(timeout=18000)
    for p,role,key in [(viewer,'view',visitor),(editor,'edit',token)]:
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("if(location.protocol==='http:'){localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')}")
        p.goto(base+'/nova/index.html#/pulse/stock')
        p.get_by_role('button',name='查找证券',exact=True).click(timeout=45000)
        dlg=p.get_by_role('dialog',name='全局搜索')
        search=dlg.get_by_role('searchbox')
        held=[]
        p.route('**/api/search?q=002467',lambda route:held.append((route,route.fetch())))
        search.fill('002467')
        for _ in range(100):
            if held:break
            p.wait_for_timeout(75)
        assert len(held)==1 and held[0][1].json()['items'][0]['code']=='002467'
        search.fill(code)
        hit=dlg.get_by_role('button',name=re.compile(code+'$'))
        expect(hit).to_be_visible()
        held[0][0].fulfill(response=held[0][1])
        p.wait_for_timeout(350)
        expect(dlg.locator('.fy-list button')).to_have_count(1)
        with p.expect_response(lambda r:'/api/kline?' in r.url and code in r.url and 'snapshot=' in r.url) as read:
            hit.click()
        daily=read.value.json()
        assert daily['code']==code and daily['closeSnapshotId']==meta['snapshotId']
        drawer=p.get_by_role('dialog',name='股票研究面板')
        expect(drawer.get_by_role('heading',name=re.compile(code+'$'))).to_be_visible()
        drawer.locator('[data-detail-tab="marks"]').click()
        marks=[]
        for bar in daily['rows'][-2:]:
            day=bar['date']
            drawer.get_by_label('标记交易日').fill(day)
            with p.expect_response(lambda r:'/api/kline-marks?' in r.url) as response:
                drawer.get_by_role('button',name='读取原始标记').click()
            params=parse_qs(urlparse(response.value.url).query)
            data=response.value.json()
            print(role,day,list(data),flush=True)
            assert params['snapshot']==[meta['snapshotId']] and params['date']==[day]
            assert data['asOf']==data['focusBar']['date']==day and data['focusBar']['close']==bar['close']
            assert data['code']==code and data['closeSnapshotId']==daily['closeSnapshotId']
            assert data['flow'] is None and data['flowWhy'] and 'algo' in data
            assert data['canSeePaper']==('paper' in data)==(role=='edit')
            message=day+' · 收盘 '+str(bar['close'])+' · '+data['flowWhy']
            expect(drawer.get_by_text(message,exact=True)).to_be_visible()
            marks.append(dict(day=day,close=bar['close'],snapshot=data['closeSnapshotId'],paper=data['canSeePaper'],readout=message))
        assert len(marks)==2 and not errors,errors
        paths.append(dict(role=role,width=p.viewport_size['width'],late='002467',opened=code,marks=marks))
    assert not events.read_text()
    return dict(paths=paths,notifications=0)

if __name__=='__main__':main(verify,prepare)

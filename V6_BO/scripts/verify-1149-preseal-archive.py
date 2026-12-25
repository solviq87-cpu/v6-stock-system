"""Pass original retained HTTP response through local archive and frozen page."""
import json,subprocess,hashlib,sys
from pathlib import Path
from verify_brief58 import main,local_pair,expect
from verify_momentum200 import replay_at
here=Path(__file__).resolve().parents[1]
source=here.parent/'docs/validation/fayo-1149-preseal182.json'
packet=json.loads(source.read_bytes())['response']
empty='--no-archive' in sys.argv
clock=1797837600000 # after close, 2026-12-21

def prepare(original):
    def start(root,*args,**kw):
        if not empty:
            (root/'data').mkdir(exist_ok=True)
            subprocess.run(['node','-e',"""
const response=require(process.argv[1]).response,day=response.day;
const store=require('./src/core/closing-card-snapshot').createClosingCardSnapshot({
 file:process.argv[2],clock:()=>response.asOf});
if(!store.remember('preseal:all',response,{session:{trading:true,day},sourceDay:day}))throw Error('not eligible');
store.flush(true);
""",str(source),str(root/'data/closing-card-snapshots.json')],cwd=here,check=True)
        return replay_at(original,clock,lambda v:v)(root,*args,**kw)
    return start

def verify(browser,base,password,root):
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/preseal'
    assert view.request.get(url,headers=dict(origin,Authorization='Bearer '+visitor)).json()['locked']
    views=[]
    for width in (1440,390):
        mobile=width==390
        page=browser.new_page(service_workers='block',viewport={'width':width,'height':900},is_mobile=mobile,has_touch=mobile)
        page.clock.set_fixed_time((clock+60000)/1000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
        page.locator('[data-go="opp"]:visible').first.click()
        from phoenix_pool_dom import pool_tab
        tab=pool_tab(page,'preseal')
        def hit(button):button.tap() if mobile else button.click()
        def read():
            with page.expect_response(lambda r:r.url.startswith(url+'?') and 'scope=close' not in r.url) as response:hit(tab)
            data=response.value.json()
            flags={k:data.get(k) for k in ('marketFrozen','freezeUnavailable','snapshotRetained')}
            assert list(flags.values())==[True,empty,not empty],flags
            assert data['items']==([] if empty else packet['items'])
            if not empty:assert data['snapshotDay']==packet['day'] and data['asOf']==packet['asOf']
            details=page.locator('[data-pool-receipt=preseal]')
            hit(details.locator('summary'))
            line='收盘冻结 是 · 归档缺失 '+('是 · 保留快照 否' if empty else '否 · 保留快照 是')
            expect(details).to_contain_text(line)
            return dict(flags=flags,day=data['snapshotDay'],count=len(data['items']),text=details.inner_text())
        first=read()
        pattern='**/api/preseal**'
        page.route(pattern,lambda r:r.fulfill(status=503,body='offline'))
        with page.expect_response(lambda r:r.url.startswith(url),timeout=7000) as failure:hit(tab)
        assert failure.value.status==503,failure.value.url
        expect(page.locator('#poolStamp')).to_have_text('读取失败',timeout=16000)
        page.unroute(pattern)
        expect(page.locator('[data-pool-receipt=preseal]')).to_have_count(0)
        assert read()==first and not errors,errors
        views.append(dict(width=width,receipt=first,cleared503=True,recovered=True))
    assert not events.read_text()
    return dict(views=views,locked=True,source=None if empty else hashlib.sha256(source.read_bytes()).hexdigest(),
                replayAt=clock,live=False,physicalDevice=False,notifications=0)
if __name__=='__main__':main(verify,prepare)

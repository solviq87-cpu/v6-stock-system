"""UI13 / STATE07. Two route contexts share an editor lifetime in a private browser."""
from verify_brief58 import main,local_pair,expect
import json,runpy,hashlib
from pathlib import Path

source=runpy.run_path(str(Path(__file__).with_name('verify-watch-capacity.py')))
endpoint='/api/fast-stock-moves/watch'


def verify(browser,base,password,root):
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    output=[]
    for width,code,entry in [(1440,'600884','/'),(390,'600276','/m')]:
        assert any(r['code']==code for r in source['stocks'])
        page=edit if width==1440 else browser.new_page(service_workers='block',viewport=dict(width=390,height=910),is_mobile=True,has_touch=True)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+entry,wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=18000)
        # Hold an actual POST response in the caller, never fabricate a business reply.
        trace=page.evaluate("""async code=>{
          const {writeWatch}=await import('/nova/account-write.mjs');
          const session=new AbortController(),calls=[],held=Promise.withResolvers(),release=Promise.withResolvers();
          const api=async (path,{method,body,signal})=>{
            calls.push(method);
            const res=await fetch(path,{method,body:JSON.stringify(body),signal,
              headers:{'Content-Type':'application/json',Authorization:'Bearer '+localStorage.getItem('qd_device')}});
            const data=await res.json();
            if(method==='POST'&&calls.length===1){held.resolve();await release.promise;}
            return data;
          };
          const page=()=>({role:'edit',api,sessionSignal:session.signal,signal:new AbortController().signal});
          const attempt=enabled=>writeWatch(page(),{code,enabled}).then(()=>true,e=>e.message);
          const first=attempt(true);
          await Promise.race([held.promise,first]);
          const duplicate=await attempt(false);
          release.resolve();
          const saved=await first;
          session.abort();
          const expired=await attempt(false);
          return {calls,saved,duplicate,expired};
        }""",code)
        assert trace['calls']==['POST','GET'] and trace['saved'] is True,trace
        assert '请勿重复' in trace['duplicate'] and '会话已失效' in trace['expired']
        # The original page was already mounted before the external module wrote.
        if width==390:
            page.locator('#menuBtn').tap()
            menu=page.locator('#sideDrawer .dgroup').filter(has=page.locator('[data-go=push]'))
            menu.locator('.dgroup-head').tap()
            menu.locator('[data-go=push]').first.tap()
        else:
            page.get_by_role('button',name='推送记录与偏好',exact=True).first.click()
        refresh=page.get_by_role('button',name='重新读取自选',exact=True)
        with page.expect_response(lambda r:r.url==base+endpoint and r.request.method=='GET') as read:
            refresh.tap() if width==390 else refresh.click()
        assert read.value.ok and any(r['code']==code for r in read.value.json()['items'])
        expect(page.locator('#selfSubList')).to_contain_text(code,timeout=15000)
        page.locator('#selfSubPreviewBox a').click()
        panel=page.locator('[data-opportunity-radar]').first
        panel.get_by_text('自定义价格观察',exact=True).click()
        expect(panel).to_contain_text(code)
        disk=json.loads((root/'data/fast-stock-watch.json').read_bytes())['items']
        assert disk==edit.request.get(base+endpoint,headers=headers).json()['items']
        assert len(disk)==len(output)+1 and sum(x['code']==code for x in disk)==1
        output.append(dict(width=width,code=code,items=len(disk),manualReread=True,**trace))
    assert not events.read_text()
    return dict(views=output,isolated=True,sessionAbortControl=True,externalDelivery=False,
                historicalSha256=hashlib.sha256(source['raw']).hexdigest())


if __name__=='__main__':
    main(verify,source['prepare'])

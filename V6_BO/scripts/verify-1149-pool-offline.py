"""Exercise the real editor page on a temporary local replay, without injecting responses."""
import hashlib,json,runpy
from pathlib import Path
from verify_brief58 import main,local_pair,expect

archive=runpy.run_path(str(Path(__file__).with_name('verify-1149-pools-core.py')))

def verify(browser,base,password,root):
    _,_,token,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    evidence=[]
    for width in (1440,390):
        page=browser.new_page(viewport=dict(width=width,height=900),service_workers='block',
                              is_mobile=width==390,has_touch=width==390)
        page.clock.set_fixed_time((archive['clock']+30000)/1000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        errors,posts=[],[]
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.on('request',lambda req:posts.append(req.method) if req.method=='POST' and '/api/quant-picks?' in req.url else None)
        with page.expect_response(lambda r:'/api/quant-picks?' in r.url) as initial:
            page.goto(base+'/nova/index.html#/opportunities/quant',wait_until='domcontentloaded')
        assert initial.value.ok
        button=page.get_by_role('button',name='盘中重算本池',exact=True)
        expect(button).to_be_enabled()
        page.context.set_offline(True)
        expect(page.locator('.fy-status[data-offline=true]').first).to_be_visible()
        expect(button).to_be_disabled()
        button.evaluate("el=>el.click()")
        with page.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state' and r.ok) as recovery:
            page.context.set_offline(False)
        state=recovery.value.json()
        assert state['trading'] is True
        expect(button).to_be_enabled()
        assert not posts and not errors,(posts,errors)
        with page.expect_response(lambda r:'/api/quant-picks?' in r.url and r.request.method=='POST',timeout=60000) as reply:
            button.click()
        data=reply.value.json()
        assert reply.value.ok and data['stockSnapshotVersion']==json.loads(archive['source'].read_bytes())['snapshotVersion']
        expect(page.locator('[data-pool-receipt="quant"]')).to_contain_text('主动重算')
        assert posts==['POST'] and not errors
        evidence.append(dict(width=width,offlineDisabled=True,recovery=recovery.value.status,
                             automaticPosts=0,manualPosts=len(posts),returned=len(data['items']),reported=data['count']))
        page.close()
    assert not events.read_text()
    return dict(live=False,physicalDevice=False,views=evidence,
                sourceSha256=hashlib.sha256(archive['source'].read_bytes()).hexdigest())

if __name__=='__main__':main(verify,archive['prepare'])

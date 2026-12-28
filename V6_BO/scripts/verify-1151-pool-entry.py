"""Check Phoenix C03 native links without sending a recompute request."""
import json
import runpy
from pathlib import Path
from urllib.parse import urlsplit

from verify_wash55 import owner_pair
from verify_brief58 import main, expect

original=runpy.run_path(str(Path(__file__).with_name('verify-1149-pools-core.py')))


def verify(browser,base,password,root):
    editor,phone,token,mobile_token,*_=owner_pair(browser,base,password)
    out=[]
    for page,role,key in [(editor,'edit',token),(phone,'edit',mobile_token)]:
        errors,posts=[],[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        def guard(r):
            url=r.request.url
            if not url.startswith(base+'/'):return r.abort()
            if r.request.method!='GET' and '/api/lock/' not in url:
                posts.append(urlsplit(url).path)
                return r.abort()
            r.fallback()
        page.route('**/*',guard)
        page.clock.set_fixed_time((original['clock']+30000)/1000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+('/m' if page is phone else '/'),wait_until='domcontentloaded')
        expect(page.locator('#bootStatus')).to_have_count(0,timeout=30000)
        page.locator('[data-go="opp"]:visible').first.click()
        links={}
        for name in ['auction','intraday','wash','shortline','quant']:
            from phoenix_pool_dom import pool_tab
            tab=pool_tab(page,name)
            tab.click()
            expect(page.locator('#poolSrc')).to_contain_text("opportunities('"+name+"')",timeout=16000)
            link=page.locator('#poolDetailEntry a')
            if name=='shortline':
                expect(link).to_have_count(0)
                links[name]=None
            else:
                expect(link).to_have_attribute('href','/nova/index.html#/opportunities/'+name)
                links[name]=link.get_attribute('href')
            print(role,name,links[name])
        if role=='edit':
            with page.expect_response(lambda r:urlsplit(r.url).path=='/api/quant-picks' and r.request.method=='GET') as response:
                link.click()
            assert response.value.status==200
            expect(page.get_by_role('button',name='盘中重算本池',exact=True)).to_be_visible()
        assert not errors and not posts,(errors,posts)
        out.append(dict(role=role,width=page.viewport_size['width'],links=links,mutations=posts,nativeRead=role=='edit'))
        page.close()
    return dict(archiveTime=original['clock'],live=False,physicalDevice=False,views=out)


if __name__=='__main__':
    main(verify,original['prepare'])

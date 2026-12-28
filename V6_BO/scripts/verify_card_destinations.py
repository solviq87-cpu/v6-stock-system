"""Open original Muse card links in a new temporary instance. Never submit a business action."""
from pathlib import Path
import argparse
import json
import runpy
import shutil
import socket
import tempfile
import time
from playwright.sync_api import sync_playwright, expect


def verify(browser,base,password,width):
    page=browser.new_page(viewport=dict(width=width,height=910),has_touch=width<500,service_workers='block')
    page.set_default_timeout(45000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)[:150]))
    for _ in range(120):
        try:
            if page.request.get(base+'/api/lock/status').ok:break
        except Exception:time.sleep(.25)
    session=page.request.post(base+'/api/lock/unlock',data=dict(password=password,role='edit',fp='FAYO_LINK_'+str(width))).json()
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(session['token'])+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/muse-live.html')
    expect(page.locator('#pillRole')).to_contain_text('身份：编辑',timeout=45000)
    page.locator('#btnCardAll').click()
    links=page.locator('#outCard a[data-original-card]')
    expect(links).to_have_count(40,timeout=45000)
    destinations=links.evaluate_all("nodes=>Object.fromEntries(nodes.map(n=>[n.dataset.originalCard,n.getAttribute('href')]))")
    assert len(destinations)==40 and all(s.startswith('/nova/index.html#/') for s in destinations.values())
    targets={'C10':'assets/paper','C27':'assets/ledger','C28':'assets/authority','C30':'lab/experiments','C24':'lab/records'}
    page.locator('#inCardId').fill('C10')
    page.locator('#btnCard').click()
    first=page.locator('#outCard a[data-original-card=C10]')
    expect(first).to_have_attribute('href',destinations['C10'])

    for card,route in targets.items():
        assert destinations[card]=='/nova/index.html#/'+route
        if card=='C10':
            first.click()
        else:
            page.goto(base+destinations[card])
        expect(page.locator('main')).to_have_attribute('data-fy-current-route',route,timeout=40000)
        sub=route.split('/')[1]
        selector='[data-research-workspace="'+sub+'"]' if route.startswith('lab/') else '[data-operations-sub="'+sub+'"]'
        expect(page.locator('main '+selector)).to_be_visible(timeout=40000)
        print(width,card,route,flush=True)
    page.close()
    assert not errors,errors
    return dict(width=width,links=len(destinations),rendered=targets)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    assert not args.output.exists()
    launch=runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']
    with tempfile.TemporaryDirectory() as tmp,socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
        sock.close()
        server,password=launch(Path(tmp),None,None,None,port)
        try:
            with sync_playwright() as pl:
                browser=pl.chromium.launch(executable_path=shutil.which('chromium'))
                data=[verify(browser,'http://127.0.0.1:'+str(port),password,w) for w in (1440,390)]
                browser.close()
                args.output.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
        finally:
            server.terminate()
            server.wait(timeout=10)

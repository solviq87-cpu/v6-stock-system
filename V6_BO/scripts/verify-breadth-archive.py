"""Read archived observations without a strategy scan or a second upstream query."""
import hashlib,json,os,subprocess
from pathlib import Path
from unittest.mock import patch
from verify_brief58 import main,local_pair,expect

def prepare(launch):
    directory=Path(os.environ['FAYO_DATA_ROOT']).resolve()/'fayo-history'
    governor=os.environ.get('V6_MARKET_REQUEST_STATE_DIR') or str(Path.home()/'.v6-private'/'market-requests')
    def start(root,*args,**kwargs):
        spawn=subprocess.Popen
        def configured(*a,**kw):
            kw['env'].update(V6_LOCAL_BREADTH_DIR=str(directory),V6_MARKET_REQUEST_STATE_DIR=governor)
            return spawn(*a,**kw)
        with patch.object(subprocess,'Popen',configured):
            return launch(root,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    state=page.request.get(base+'/api/state',headers=headers).json()
    assert state.get('closeScan') is None and state['closeSession']['archiveOnlyRead']
    b=state['localCloseBreadth']
    packet=(Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(b['day']+'.json')).read_bytes()
    rows=json.loads(packet)['snapshot']['stocks']
    assert [sum(1 for x in rows if (x['pct']>0)-(x['pct']<0)==n) for n in (1,0,-1)]==[b[k] for k in ('adv','flat','dec')]
    url=base+'/api/research/eastmoney-breadth'
    assert not viewer.request.post(url,headers=dict(origin,Authorization='Bearer '+visitor),data={}).json()['ok']
    views=[]
    failure=None
    for width in (1440,390):
        p=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),is_mobile=width==390,has_touch=width==390)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        p.goto(base+'/nova/index.html#/lab/desk',wait_until='domcontentloaded')
        p.on('dialog',lambda d:d.accept())
        button=p.get_by_role('button',name='读取市场宽度',exact=True)
        bench=p.locator('.fy-signal-research-bench').filter(has=button)
        output=bench.locator('.fy-signal-research-output')
        if failure:
            p.route(url,lambda route:route.fulfill(status=200,json=failure),times=1)
        with p.expect_response(url,timeout=135000) as response:
            button.tap() if width==390 else button.click()
        body=response.value.json()
        assert body.get('sourceFailed')=='eastmoney-breadth' and body['ok'] is False and body['verifiedLive'] is False
        failure=body
        expect(output).to_contain_text('历史收盘宽度 · '+b['day'])
        expect(bench).to_contain_text(body['error'])
        expect(output).to_contain_text('尚无策略扫描批次')
        text=output.inner_text().replace(',','')
        assert all(str(b[k]) in text for k in ('adv','flat','dec','observed','total','source'))
        assert '不参与盘中判断' in text
        p.route(url,lambda route:route.abort('internetdisconnected'),times=1)
        button.click()
        expect(output).to_be_empty()
        expect(bench.locator('[data-research-state]')).to_have_attribute('data-research-state','error')
        views.append(dict(width=width,providerReplyReplayed=width==390,transportErrorClears=True))
        p.close()
    assert not events.read_text()
    return dict(archiveSHA256=hashlib.sha256(packet).hexdigest(),breadth=b,views=views,scan=None,
                primary=failure,viewerDenied=True,notifications=0)
if __name__=='__main__':main(verify,prepare)

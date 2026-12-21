"""Observe concurrent editor actions on three original workbench pages. No response substitution."""
import json,os,subprocess,sys
from pathlib import Path
from unittest.mock import patch
from contextlib import ExitStack
from verify_brief58 import main,local_pair,expect

OBSERVE="""
const originalFetch=globalThis.fetch;
globalThis.fetch=async function(target,...args){
 if(!String(target).startsWith('https://push2.eastmoney.com/api/qt/clist/get?'))return originalFetch(target,...args);
 const pn=new URL(target).searchParams.get('pn');
 const at=Date.now();
 const response=await originalFetch(target,...args);
 require('node:fs').appendFileSync('pages.ndjson',JSON.stringify({pn,at,status:response.status,end:Date.now()})+'\\n');
 return response;
};
"""
def prepare(launch):
    spawn=subprocess.Popen
    governor=os.environ.get('V6_MARKET_REQUEST_STATE_DIR') or str(Path.home()/'.v6-private'/'market-requests')
    def start(root,*args,**kwargs):
        def configured(cmd,*a,**kw):
            if cmd==['node','server.js']:
                kw['env'].update(V6_LOCAL_BREADTH_DIR=str(Path(os.environ['FAYO_DATA_ROOT']).resolve()/'fayo-history'),
                                 V6_MARKET_REQUEST_STATE_DIR=governor)
                with (root/'server.js').open('a') as f:
                    f.write('\n;(()=>{'+OBSERVE+'})();\n')
            return spawn(cmd,*a,**kw)
        with patch.object(subprocess,'Popen',configured):
            return launch(root,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    _,_,token,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    tabs=[]
    for endpoint,label,width in [('decision-pipeline','运行决策链',1440),('live-market','只看公开市场交集',390),
                                 ('eastmoney-breadth','读取市场宽度',1440)]:
        p=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),is_mobile=width==390,has_touch=width==390)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        p.goto(base+'/nova/index.html#/lab/desk',wait_until='domcontentloaded')
        p.on('dialog',lambda d:d.accept())
        button=p.get_by_role('button',name=label,exact=True)
        bench=p.locator('.fy-signal-research-bench').filter(has=button)
        expect(button).to_be_enabled(timeout=15000)
        button.scroll_into_view_if_needed()
        tabs.append((endpoint,p,button,bench,width))
    with ExitStack() as stack:
        results=[stack.enter_context(p.expect_response(base+'/api/research/'+ep,timeout=135000)) for ep,p,*_ in tabs]
        for _,p,button,_,width in tabs:
            button.tap() if width==390 else button.click()
    rows=[]
    for (ep,p,button,bench,width),receipt in zip(tabs,results):
        resp=receipt.value
        data=resp.json()
        expect(button).to_be_enabled()
        print(ep,resp.status,data.get('error'),flush=True)
        assert 'no-store' in resp.headers['cache-control']
        row=dict(endpoint=ep,width=width,status=resp.status,ok=data['ok'])
        if not data['ok']:
            assert data['verifiedLive'] is False and 'ranked' not in data and 'candidateInputScope' not in data
            row.update(sourceFailed=data['sourceFailed'],error=data['error'])
            expect(bench).to_contain_text('历史收盘宽度')
            expect(bench).to_contain_text('不参与盘中判断')
            receipt=bench.locator('.fy-research-facts').first
            row['archive']=receipt.evaluate('dl=>Object.fromEntries([...dl.querySelectorAll("dt")].map(x=>[x.textContent,x.nextElementSibling.textContent]))')
            assert int(row['archive']['名册'])==int(row['archive']['有量样本'])+int(row['archive']['名册未覆盖'])
            if ep=='eastmoney-breadth':
                row['historicalOnly']=True
            else:
                expect(bench).to_contain_text('当前决策未判定')
                row['undetermined']=True
        else:
            row['metadata']=data.get('market',data)['snapshotMetadata']
            assert row['metadata']['verifiedLive'] is False
        rows.append(row)
    if '--check-fallback' in sys.argv:
        assert all('archive' in r and not r['ok'] for r in rows)
        assert rows[0]['archive']==rows[1]['archive']==rows[2]['archive']
        assert not events.read_text()
        return dict(views=rows,notifications=0,scope='authenticated historical fallback only, no supplier call count inferred')
    pages=[json.loads(line) for line in (root/'pages.ndjson').read_text().splitlines()]
    print(pages,flush=True)
    assert pages and [int(r['pn']) for r in pages]==list(range(1,len(pages)+1))
    assert not events.read_text()
    return dict(views=rows,pages=pages,notifications=0,scope='concurrent /lab/desk editor tabs, observed fetch responses')
if __name__=='__main__':
    main(verify,prepare)

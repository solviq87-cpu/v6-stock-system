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
 const save=extra=>require('node:fs').appendFileSync('pages.ndjson',JSON.stringify({pn,at,end:Date.now(),...extra})+'\\n');
 let response;
 try{response=await originalFetch(target,...args);}
 catch(error){save({transport:error.name});throw error;}
 const status=response.status;
 if(status!==200)save({status});
 else {
  // Observe the single JSON parse performed by the production reader.
  const read=response.json.bind(response);
  response.json=async()=>{
   let payload;
   try{payload=await read();}
   catch(error){save({status,parse:error.name});throw error;}
   save({status,total:payload?.data?.total,rows:payload?.data?.diff?.length,
    decodedSha256:require('node:crypto').createHash('sha256').update(JSON.stringify(payload)).digest('hex')});
   return payload;
  };
 }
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

def check_publication(rows,pages):
    """Provider absence is a gap, never evidence of a successful publication."""
    if not any(row['ok'] for row in rows):return False
    assert all(row['ok'] for row in rows)
    first=rows[0]['metadata']
    assert all(r['metadata']==first and r['counts']==rows[0]['counts'] for r in rows)
    assert first['pages']==len(pages) and first['universeSize']>0 and first['verifiedLive'] is False
    assert [int(p['pn']) for p in pages]==list(range(1,len(pages)+1))
    assert all(page['status']==200 and page['total']==first['universeSize']
               and page['rows']>0 and len(page['decodedSha256'])==64 for page in pages)
    assert len({p['decodedSha256'] for p in pages})==len(pages)
    assert sum(page['rows'] for page in pages)==first['universeSize']
    return True


def check_display(bench,data,ep):
    market=data.get('market',data)
    meta=market['snapshotMetadata']
    b=market['breadth']
    assert meta['verifiedLive'] is False and meta['universeSize']==b['universeSize']
    assert b['usable'] is True and b['observed']==b['up']+b['flat']+b['down']
    panel=bench.locator('.fy-signal-research-output')
    expect(panel).to_contain_text('上涨 / 下跌')
    metrics=panel.locator('.fy-metric').evaluate_all("""els=>Object.fromEntries(els.map(e=>
        [e.querySelector('small').innerText,e.querySelector('strong').innerText]))""")
    assert metrics['上涨 / 下跌']==f"{b['up']} / {b['down']}" and metrics['平盘']==str(b['flat'])
    assert metrics['名册未覆盖']==str(b['universeSize']-b['observed'])
    result=dict(metadata=meta,counts={k:b[k] for k in ('up','flat','down','observed')})
    if ep=='decision-pipeline':
        expect(panel).to_contain_text('研究门禁')
        scope=data['candidateInputScope']
        assert len(data['ranked'])==scope['selected']==scope['provided']-scope['omitted']
        assert data['canTrade'] is False and data['releaseGate']['eligible'] is False
        assert data['productionRankingModified'] is False
        result.update(candidateCount=scope['selected'],regimeUsable=market['regime']['usable'])
    return result


def verify(browser,base,password,root):
    editor,_,token,_,_,headers=local_pair(browser,base,password)
    state=editor.request.get(base+'/api/state',headers=headers).json()
    archive=state.get('localCloseBreadth')
    if '--check-fallback' in sys.argv:assert archive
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
    # A fast upstream failure can settle before the next tab's click. Align
    # browser dispatch only. Never substitute bodies or cache a settled failure.
    waiting={}
    def align(route):
        assert route.request.method=='POST'
        key=route.request.url
        assert key not in waiting
        waiting[key]=route
        if len(waiting)==len(tabs):
            for pending in waiting.values():
                pending.continue_()
    for ep,p,*_ in tabs:
        p.route(base+'/api/research/'+ep,align,times=1)
    with ExitStack() as stack:
        results=[stack.enter_context(p.expect_response(base+'/api/research/'+ep,timeout=135000)) for ep,p,*_ in tabs]
        for _,p,button,_,width in tabs:
            button.tap() if width==390 else button.click()
    assert len(waiting)==len(tabs)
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
            if not archive:
                # A previous trading day's file is not today's usable archive.
                display=bench.locator('output[role=status]').inner_text()
                invalid=bench.locator('[data-research-state=invalid]').count()>0
                if invalid:
                    assert '证据或权威状态已变化' in display
                else:
                    assert data['error'] in display
                expect(bench.locator('.fy-signal-research-output > *')).to_have_count(0)
                expect(bench).not_to_contain_text('历史收盘宽度')
                row.update(noCurrentArchive=True,outputCleared=True,sourceErrorVisible=not invalid,invalidated=invalid)
                rows.append(row)
                continue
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
            row.update(check_display(bench,data,ep))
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
    return dict(views=rows,pages=pages,samePublication=check_publication(rows,pages),notifications=0,scope='concurrent /lab/desk editor tabs, aligned browser dispatch, observed fetch responses')
if __name__=='__main__':
    main(verify,prepare)

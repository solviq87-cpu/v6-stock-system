"""FN111: isolated as-of replay of the archived 09:40 partial publication."""
import hashlib,json,os,runpy,subprocess
from pathlib import Path
from unittest.mock import patch
from verify_brief58 import main,local_pair,expect

here=Path(__file__).resolve()
proof=json.loads((here.parents[2]/'docs/validation/fayo-1149-market-priority.json').read_text())
a=proof['receipt']
source=Path(os.environ['FAYO_DATA_ROOT'])
receipt={k:a[k] for k in ('snapshotVersion','rosterSha256','publishedAt')}
seed=runpy.run_path(str(here.with_name('verify-1149-intraday.py')))['seed_roster']

def prepare(launch,a=a,sha=proof['rawSha256'],file_name='opening108-second.json'):
    original=subprocess.Popen
    def start(cmd,*args,**kwargs):
        if cmd==['node','server.js']:
            root=Path(kwargs['cwd'])
            seed(source/'roster',root,a['listings']['day'])
            raw=(source/file_name).read_bytes()
            assert hashlib.sha256(raw).hexdigest()==sha
            (root/'replay.json').write_bytes(raw)
            # The slim archive omitted the constant no-authority flags.
            (root/'publication.json').write_text(json.dumps(dict(a,fullMarketCertified=False,canNotify=False,canTrade=False)))
            with (root/'server.js').open('a') as file:
                file.write("""
{
 const raw=require('./replay.json'),a=require('./publication.json');
 const version=require('./src/server/market-snapshot-runtime').snapshotVersionOf(raw);
 if(version!==a.snapshotVersion||raw.at!==a.stockSnapshotAt)throw Error('publication mismatch');
 Object.assign(S,{stocks:raw.rows,stocksAt:raw.at,stocksVersion:version,marketAcquisition:a});
}
""")
            (root/'clock.cjs').write_text("Date.now=()=>require('./publication.json').publishedAt;")
            cmd=['node','-r','./clock.cjs','server.js']
        return original(cmd,*args,**kwargs)
    def wrapped(*args,**kwargs):
        with patch.object(subprocess,'Popen',start):return launch(*args,**kwargs)
    return wrapped

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    url=base+'/api/research/observed-regime'
    state=editor.request.get(base+'/api/state',headers=headers).json()
    print(state['marketClock'],state.get('closeSession') is None,state.get('dashboard',{}).get('snapshotVersion'),bool(state.get('marketAcquisition')),flush=True)
    payload=dict(marketReceipt=receipt)
    for invalid in [dict(payload,scores={}),dict(marketReceipt=dict(receipt,rosterSha256='0'*64)),dict(marketReceipt=dict(receipt,publishedAt=a['publishedAt']-1))]:
        assert editor.request.post(url,data=invalid,headers=headers).status==409
    denied=viewer.request.post(url,data=payload,headers=dict(origin,Authorization='Bearer '+visitor))
    assert denied.json()['ok'] is False and denied.json()['readOnly'] and 'analysis' not in denied.json()
    screens=[]
    for width in (1440,390):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=940),is_mobile=width==390,has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/desk',wait_until='domcontentloaded')
        page.on('dialog',lambda d:d.accept())
        button=page.get_by_role('button',name='验证市场观测',exact=True)
        bench=page.locator('.fy-signal-research-bench').filter(has=button)
        expect(button).to_be_enabled(timeout=15000)
        with page.expect_response(url,timeout=9000) as res:
            button.tap() if width==390 else button.click()
        resp=res.value
        data=resp.json()
        print(width,resp.status,str(data)[:220],flush=True)
        assert resp.request.post_data_json==payload and resp.status==200 and data['marketReceipt']==receipt
        assert all(data[k] is False for k in ['canTrade','canNotify','canTrain','verifiedLive'])
        assert data['analysis']['usable'] is False and data['analysis']['regime'] is None
        assert data['analysis']['breadth']['observed']==2316 and data['asOf']==a['publishedAt']
        assert data["analysis"]["breadth"]["qualifiedObserved"]==2316 and data["analysis"]["breadth"]["decisionUsable"] is False
        expect(bench).to_contain_text('当时 15 秒内有效观测 2316 家')
        expect(bench).to_contain_text('市场覆盖率不足')
        label=next(x for x in bench.inner_text().splitlines() if '盘中批次' in x)
        assert '名册 5582 家 · 收到 2400 家 · 缺失 3182 家' in label
        screens.append(dict(width=width,label=label))
        page.close()
    return dict(task='FN111',mode='isolated Date.now replay at original publication, no live certification',
                rawSha256=proof['rawSha256'],viewerReadOnly=denied.json()['readOnly'],mixedOrStaleRejected=3,screens=screens,response=data)

if __name__=='__main__':
    main(verify,prepare)

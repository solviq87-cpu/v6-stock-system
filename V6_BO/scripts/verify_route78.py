"""MD06. Replay a dated Tencent archive with an offline primary in a temporary
copy. No upstream requests, clock overrides, priority forcing or signal writes."""
import hashlib,json,subprocess,sys,time
from pathlib import Path
from unittest.mock import patch
from playwright.sync_api import expect
from verify_brief58 import main,local_pair

def prepare(launch):
    original=subprocess.Popen
    def start(cmd,*args,**kwargs):
        if cmd==['node','server.js']:
            root=Path(kwargs['cwd'])
            rows=[q for q in json.loads(Path(sys.argv[2]).read_text()) if q['code'] in ('000001','600519','600000')]
            assert len(rows)==len(set(q['code'] for q in rows))==3
            assert all(q['quoteSource']=='tencent' and q['tradeDate']=='2026-12-18' and
                       q['quoteAt']<=q['receivedAt'] and not q['canNotify'] and not q['canTrade'] for q in rows)
            (root/'archive78.json').write_text(json.dumps(rows))
            source=root/'em.js'
            source.write_text(source.read_text()+"""
const order78=[];
fetchBatchSnapshotEM=async()=>{order78.push('eastmoney');throw Error('offline control')};
fetchBatchSnapshotTx=async ids=>{order78.push('tencent');return require('./archive78.json').filter(r=>ids.includes(r.code))};
setImmediate(async()=>{
 const fs=require('fs'),ids=require('./archive78.json').map(r=>r.code);
 let status='returned';
 try{await fetchBatchSnapshot(ids,{monitor:true});}catch{status='failed'}
 fs.writeFileSync('order78.tmp',JSON.stringify({order78,status}));
 fs.renameSync('order78.tmp','order78.json');
});
""")
        return original(cmd,*args,**kwargs)
    def wrapped(*args,**kwargs):
        with patch.object(subprocess,'Popen',start):return launch(*args,**kwargs)
    return wrapped

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    for _ in range(50):
        if (root/'order78.json').exists():break
        time.sleep(.2)
    control=json.loads((root/'order78.json').read_text())
    assert control==dict(order78=['eastmoney','tencent'],status='failed')
    rows=[]
    for width in (390,1440):
        page=browser.new_page(service_workers='block',viewport={'width':width,'height':940})
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        with page.expect_response(base+'/api/diag') as response:
            page.goto(base+'/nova/index.html#/settings/diagnostics',wait_until='domcontentloaded')
        d=response.value.json()
        assert d['focusRuntime']['isolated']
        focus=d['backoff']['focusQuotes']
        assert focus['eastmoney']['unavailable']==3 and focus['tencent']['staleAtReceipt']==3
        assert focus['eastmoney']['lastRoute']==focus['tencent']['lastRoute']
        for name in control['order78']:
            q=focus[name]
            r=q['lastRoute']
            assert r['selectedAt']<=r['publishedAt']==q['asOf']<=d['at'] and r['samePublicSample']
            assert r['first']==control['order78'][0] and r['reason']=='insufficient-history'
            page.locator('[data-transport-source='+name+'] summary').first.click()
            panel=page.locator('[data-focus-source='+name+']')
            for label,value in [('最近一批首选','东方财富'),('读取时建议首选','东方财富'),
                ('本批主备公开样本相同','是'),('选择依据','主备任一路不足三批'),
                ('过期占比','100%' if name=='tencent' else '未知')]:
                field=panel.get_by_text(label,exact=True).locator('..').locator('strong')
                expect(field).to_be_visible()
                expect(field).to_have_text(value)
            rows.append(dict(width=width,provider=name,trace=r))
        page.close()
    assert not events.read_text()
    return dict(control=control,rows=rows,live=False,sourceDay='2026-12-18',
                sha256=hashlib.sha256((root/'archive78.json').read_bytes()).hexdigest())

if __name__=='__main__':main(verify,prepare)

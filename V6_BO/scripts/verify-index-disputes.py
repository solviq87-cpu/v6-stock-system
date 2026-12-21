"""MD31. Re-encode historical Tencent rows offline. Explicit controls are not quotes."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch
from verify_brief58 import main, local_pair, expect
from verify_index_order123 import packet, first


def prepare(launch):
    original=subprocess.Popen
    def isolated(cmd,*args,**kw):
        if cmd==['node','server.js']:
            root=Path(kw['cwd'])
            assert kw['env']['V6_ISOLATED_BOOT_SMOKE']=='1'
            with (root/'em.js').open('a') as f:
                f.write("""
;requestQuoteBytes=module.exports.requestQuoteBytes=async(url,opts)=>{
 if(!url.endsWith('/q=sh000001,sz399001,sz399006,sh000688')||!opts?.withReceipt)throw Error('offline');
 const p=JSON.parse(require('fs').readFileSync('index-packet'));
 return {bytes:Buffer.from(p.hex,'hex'),receivedAt:p.receivedAt};
};
""")
            # Replay the dated batch into the normal state projection without
            # turning back the server clock or publishing it as a current tick.
            path=root/'server.js'
            anchor="  if (p === '/api/state') {"
            source=path.read_text()
            assert source.count(anchor)==1
            path.write_text(source.replace(anchor,anchor+"""
    return em.fetchIdxRt().then(items=>{
    S.idxRt={items,at:items[0]?.receivedAt};
""").replace("  if (p === '/api/decision-center/pick-review'", "    );\n  }\n  if (p === '/api/decision-center/pick-review'"))
        return original(cmd,*args,**kw)
    def wrapped(*args,**kw):
        with patch.object(subprocess,'Popen',isolated):
            return launch(*args,**kw)
    return wrapped


def replay(root,case):
    raw=packet(first,'first')
    lines=[]
    for line,q in zip(raw['text'].split(';'),first['items'].values()):
        fields=line.split('~')
        fields[1]=q['name']
        fields[32]=str(q['changePct'])
        lines.append('~'.join(fields)+';')
        if q['code']=='sh000001' and case!='original':
            if case=='wrongLabel':fields[1]='平安银行'
            if case=='wrongCode':fields[2]='399006'
            lines.append('~'.join(fields)+';')
    (root/'index-packet').write_text(json.dumps(dict(hex=''.join(lines).encode('gbk').hex(),receivedAt=raw['receivedAt'])))


def verify(browser,base,password,root,case):
    desktop,touch,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    views=[]
    expect.set_options(timeout=14000)
    for p,path,role,key in [(desktop,'/','edit',token),(touch,'/m','view',visitor)]:
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        replay(root,case)
        expected={k:q for k,q in first['items'].items() if case=='original' or k!='sh'}
        with p.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state') as response:
            p.goto(base+path,wait_until='domcontentloaded')
        rows=response.value.json()['dashboard']['indices']
        print(role,case,[x['code'] for x in rows])
        assert len(rows)==len(expected)
        cells=p.locator('#indexRow .index-cell')
        expect(cells).to_have_count(len(rows))
        for i,(x,q) in enumerate(zip(rows,expected.values())):
            assert x['code']==('1.' if q['code'].startswith('sh') else '0.')+q['code'][2:]
            assert all(x[k]==q[k] for k in ['price','quoteAt','receivedAt','quoteSource'])
            assert not x['canTrade'] and not x['canNotify']
            expect(cells.nth(i)).to_contain_text(q['tradeDate'])
            expect(cells.nth(i).locator('.vl')).to_have_text(format(q['price'],'.2f'))
        home=cells.all_inner_texts()
        p.goto(base+'/nova/index.html#/pulse/sectors',wait_until='domcontentloaded')
        with p.expect_response(base+'/api/reference-indexes') as response:
            p.get_by_text('查看四大指数原始回执',exact=True).click(timeout=14000)
        body=response.value.json()
        receipt=p.locator('.fy-index-receipt-row')
        expect(receipt).to_have_count(len(expected))
        assert set(body['items'])==set(expected)
        for k,q in expected.items():
            assert all(body['items'][k][a]==q[a] for a in ('code','price','quoteAt','receivedAt'))
        assert not errors,errors
        views.append(dict(role=role,case=case,home=home,card=receipt.all_inner_texts(),
                          codes=[x['code'] for x in rows],rejected=body['rejected']))
    assert not events.read_text()
    return dict(views=views,live=False,pushCalls=0,source='transport-clocks.index',
                scope='离线重编码历史回执，临时测试服务注入原时点指数批次。后两组追加内码错配和错名反例。')


if __name__=='__main__':
    # A retained close on a prior run is valid history. Start each negative
    # control with an empty snapshot so it measures just the disputed batch.
    target=Path(sys.argv[1])
    views=[]
    with tempfile.TemporaryDirectory() as tmp:
        for case in ('original','wrongCode','wrongLabel'):
            output=Path(tmp)/case
            sys.argv[1]=str(output)
            main(lambda *a:verify(*a,case),prepare)
            report=json.loads(output.read_text())
            views.extend(report['views'])
    report['views']=views
    with target.open('x') as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
        f.write('\n')

"""Run in the isolated local product. Modify only a disposable negative control."""
import hashlib,json,sys
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    editor,_,token,_,_,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    folder=root/'.kline_cache'
    folder.mkdir(exist_ok=True)
    codes=['600036','600410']
    raw={c:(Path(sys.argv[2])/(c+'.json')).read_bytes() for c in codes}
    for c,data in raw.items():
        (folder/(c+'.json')).write_bytes(data)
    url=base+'/api/research/history-refresh'
    denied=[]
    for query in ['?codes=600519','?token=a&token=b','?provider=tx']:
        r=editor.request.post(url+query,headers=headers,data=dict(codes=codes))
        assert r.status in (400,401,403) and not r.json().get('accepted'),r.status
        denied.append(r.status)
    page=browser.new_page(service_workers='block')
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/lab/backtest')
    bench=page.locator('.fy-signal-research-bench').filter(has_text='服务端历史库').first
    bench.get_by_placeholder('600519,000001',exact=True).fill(','.join(codes))
    def refresh(expected,promote):
        with page.expect_response(url,timeout=25000) as receipt:
            bench.get_by_role('button',name='明确更新历史K线',exact=True).click()
        res=receipt.value.json()
        assert res['source']=='existing-history-cache' and res['success']==0 and res['reused']==len(expected),res.get('rejected')
        assert [r['code'] for r in res['accepted']]==expected
        assert all(r['promotedFromDisk']==promote and r['sourceReceivedAt']==json.loads(raw[r['code']])['receivedAt'] for r in res['accepted'])
        return res['rejected']
    assert not refresh(codes,True)
    file=folder/'600036.json'
    negative=json.loads(raw['600036'])
    negative['rows'][-1]['open']=42.89
    control=json.dumps(negative).encode()
    file.write_bytes(control)
    rejection,=refresh(['600410'],False)
    reason='同一接收时点的历史缓存不一致，未覆盖原缓存'
    assert rejection==dict(code='600036',reason=reason) and file.read_bytes()==control
    expect(bench).to_contain_text(reason)
    file.write_bytes(raw['600036'])
    assert not refresh(codes,False)
    expect(bench).not_to_contain_text(reason)
    expect(bench).to_contain_text('内存历史可供扫描')
    assert all((folder/(c+'.json')).read_bytes()==data for c,data in raw.items()) and not events.read_text()
    return dict(inputs={c:hashlib.sha256(d).hexdigest() for c,d in raw.items()},denied=denied,
                negativeControl='600036 temporary open=42.89',rejection=rejection,unaffected='600410',
                recovered=codes,republished=False,externalFetches=0,pushCalls=0)

if __name__=='__main__':
    main(verify)

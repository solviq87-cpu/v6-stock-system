"""Use two clients and successively wider slices of the same retained daily receipt."""
import hashlib,json,sys
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    editor,_,token,_,_,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    raw=Path(sys.argv[2]).read_bytes()
    original=json.loads(raw)
    code=original['code']
    assert original['src']=='ths' and original['adjust']=='qfq' and len(original['rows'])==140
    file=root/'.kline_cache'/(code+'.json')
    file.parent.mkdir(exist_ok=True)
    def install(data):
        tmp=file.with_suffix('.tmp')
        tmp.write_bytes(data)
        tmp.replace(file)
    install(json.dumps(dict(original,rows=original['rows'][-120:])).encode())
    observed=[]
    faults=[]
    for width,size in [(1440,120),(390,140),(1440,140)]:
        if width==390:
            install(raw)
        page=browser.new_page(viewport=dict(width=width,height=940),has_touch=width==390,
                              is_mobile=width==390,service_workers='block')
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/backtest')
        bench=page.locator('.fy-signal-research-bench').filter(has_text='服务端历史库').first
        bench.get_by_placeholder('600519,000001',exact=True).fill(code)
        def action(name,path):
            control=bench.get_by_role('button',name=name,exact=True)
            with page.expect_response(base+'/api/research/'+path,timeout=25000) as receipt:
                control.tap() if width==390 else control.click()
            return receipt.value.json()
        if observed:
            # Negative control only. No provider bytes or persistent files are altered.
            fault=json.loads(raw)
            fault['rows'][-3]['firstObservedAt']=original['receivedAt']
            altered=json.dumps(fault).encode()
            install(altered)
            try:
                failed=action('明确更新历史K线','history-refresh')
                assert failed['ok'] and not failed['accepted'] and failed['success']==failed['reused']==0
                rejected,=failed['rejected']
                assert rejected['code']==code and '未覆盖原缓存' in rejected['reason']
                expect(bench).to_contain_text(rejected['reason'])
                memory=action('内存形态扫描','cache-scan')
                retained=action('磁盘形态扫描','disk-scan')
                assert memory['ok'] and retained['ok'] and memory['cacheEvidence']==retained['cacheEvidence']==[evidence]
                assert memory['result']['screeningFunnel']==retained['result']['screeningFunnel']==result['result']['screeningFunnel']
                assert file.read_bytes()==altered
                faults.append(dict(width=width,reason=rejected['reason'],retained=evidence['bars'],
                                   injected='firstObservedAt',unchangedFunnel=True,scope='temporary copy only'))
            finally:
                install(raw)
        res=action('明确更新历史K线','history-refresh')
        assert res['ok'] and res['success']==0 and res['reused']==1 and not res['rejected'],res.get('rejected')
        item,=res['accepted']
        assert item['sourceReceivedAt']==original['receivedAt'] and item['rows']==size and item['provider']=='ths'
        assert item['promotedFromDisk']==(len(observed)<2)
        expect(bench).to_contain_text('磁盘历史已载入内存' if item['promotedFromDisk'] else '内存历史可供扫描')
        result=action('内存形态扫描','cache-scan')
        assert result['ok'] and result['accepted']==1 and not result['skipped'],result.get('skipped')
        evidence,=result['cacheEvidence']
        assert evidence['observedAt']==original['receivedAt'] and evidence['symbol']==code and evidence['bars']==size
        expect(bench.locator('.fy-signal-research-output').first).to_contain_text(code)
        exact=original['rows'][-1]['reportedVolumeShares']
        assert exact!=original['rows'][-1]['volume']*100
        output=bench.locator('.fy-signal-research-output').first
        assert evidence['lastVolumeShares']==exact
        expect(output).to_contain_text(str(exact))
        page.once('dialog',lambda dialog:dialog.accept())
        saved=action('保存指定历史到磁盘','disk-save')
        assert saved['ok'] and len(saved['saved'])==1,saved.get('skipped')
        disk=action('磁盘形态扫描','disk-scan')
        assert disk['ok'] and disk['cacheEvidence']==result['cacheEvidence'],disk.get('skipped')
        assert disk['result']['screeningFunnel']==result['result']['screeningFunnel']
        expect(output).to_contain_text(str(exact))
        expect(output).to_contain_text('磁盘')
        observed.append(dict(lastVolumeShares=exact,chartLots=original['rows'][-1]['volume'],
                             diskMatched=True,firstObservations=evidence['firstObservations'],width=width,rows=size,scanRows=evidence['bars'],promoted=item['promotedFromDisk'],
                             fetched=res['success'],reused=res['reused'],sourceAt=item['sourceReceivedAt']))
        page.close()
    assert file.read_bytes()==raw and not events.read_text()
    return dict(code=code,day=original['rows'][-1]['date'],provider=original['src'],basis=original['adjust'],
                sha256=hashlib.sha256(raw).hexdigest(),views=observed,negativeControls=faults,unchanged=True,live=False,pushCalls=0)

if __name__=='__main__':
    main(verify)

"""Compare a retained, independently observed close on the actual history page."""
import hashlib,json,subprocess,sys,shutil
from pathlib import Path
from verify_brief58 import main,local_pair,expect

live=Path(sys.argv[2]).resolve()
def verify(browser,base,password,root):
    shutil.copytree(live/"session36/observations",root/"observations",dirs_exist_ok=True)
    _,_,token,_,_,_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    script="""
    const dir=process.argv[1],f=require(dir+'/ths-close/600884.json');
    const a=require(dir+'/fayo-history/'+f.day+'.json').snapshot.stocks;
    const quote=a[f.code]||a.find(s=>s.code===f.code);
    const k=require('./src/core/ths-close-history').withThsSessionClose(f.history,f.head,quote,f.day,Date.now());
    process.stdout.write(JSON.stringify(k));
    """
    raw=subprocess.check_output(['node','-e',script,str(live)],cwd=Path(__file__).resolve().parents[1])
    original=json.loads(raw)
    assert original['code']=='600884' and original['adjust']=='qfq' and len(original['rows'])==141
    file=root/'.kline_cache/600884.json'
    file.parent.mkdir(exist_ok=True)
    views=[]
    for width in [1440,390]:
        page=browser.new_page(viewport=dict(width=width,height=940),has_touch=width==390,
                              is_mobile=width==390,service_workers='block')
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/backtest')
        bench=page.locator('.fy-signal-research-bench').filter(has_text='服务端历史库').first
        bench.get_by_placeholder('600519,000001',exact=True).fill('600884')
        def action(name,path):
            control=bench.get_by_role('button',name=name,exact=True)
            with page.expect_response(base+'/api/research/'+path,timeout=25000) as receipt:
                control.tap() if width==390 else control.click()
            return receipt.value.json()
        if width==1440:
            negative=json.loads(raw)
            negative['rows'][-1]['open']=9.65
            file.write_text(json.dumps(negative))
            denied=action('明确更新历史K线','history-refresh')
            assert not denied['accepted'] and denied['source']=='existing-history-cache',denied.get('rejected')
            expect(bench).to_contain_text('末日收盘与不复权原档存在差异')
            file.write_bytes(raw)
        result=action('明确更新历史K线','history-refresh')
        assert result['reused']==1 and result['success']==0,result.get('rejected')
        item,=result['accepted']
        check=item['originalClose']
        assert item['promotedFromDisk']==(width==1440) and item['priceBasis']=='qfq'
        assert check and check['matched'] and check['shares']==check['reportedShares']==22578198,check
        expect(bench).to_contain_text('新浪原档开高低收及成交量一致 · 22578198 股')
        scan=action('内存形态扫描','cache-scan')
        row,=scan['cacheEvidence']
        assert row['symbol']=='600884' and row['bars']==141 and row['observedAt']==original['receivedAt']
        views.append(dict(width=width,check=check,scan=row))
        page.close()
    assert file.read_bytes()==raw and not events.read_text()
    return dict(views=views,negative='temporary open=9.65 rejected before promotion',pushCalls=0,
                sha256=hashlib.sha256(raw).hexdigest(),source=original['sessionClose'],live=False)

if __name__=='__main__':
    main(verify)

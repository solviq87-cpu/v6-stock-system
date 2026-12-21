"""Read original Tencent and optional THS archives through the existing memory and disk workbench."""
import sys, json, shutil, hashlib, subprocess
from pathlib import Path
from verify_cache58 import open_research_card
from verify_brief58 import main, local_pair, expect

mixed=__name__=='__main__' and len(sys.argv)>3
codes=['000586','600884' if mixed else '002045']
actions={'cache-scan':'内存形态扫描','cache-ledger':'内存账本实验','disk-save':'保存指定历史到磁盘',
         'disk-scan':'磁盘形态扫描','disk-ledger':'磁盘账本实验'}

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def seed(launch):
    def start(root,*args,**kwargs):
        cache=root/'.kline_cache'
        cache.mkdir()
        for code in codes:
            if code=='600884':
                # Reuse the original same-day cross-check, including the exact share count.
                raw=subprocess.check_output(['node','-e',"""
const {buildCloseScan,reportedHistory}=require('./src/core/close-market-scan');
const root=process.argv[1],dirs=[root+'/ths-close',root+'/tx'];
const scan=buildCloseScan(root+'/fayo-history',dirs,'2026-12-21',Date.now(),null,'2026-12-18');
const {history}=reportedHistory(scan,dirs,'600884');
if(!history.historicalOnly||history.canTrade!==false||history.canNotify!==false)throw Error('unsafe archive');
process.stdout.write(JSON.stringify(history));
""",str(Path(sys.argv[3]).resolve())],cwd=Path(__file__).resolve().parents[1])
                (cache/(code+'.json')).write_bytes(raw)
            else:
                shutil.copy2(Path(sys.argv[2])/(code+'.json'),cache)
        return launch(root,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/research/'
    view=dict(origin,Authorization='Bearer '+visitor)
    report=dict(inputs={},boundaries={},pages=[],scope='isolated historical research, Tencent and THS qfq, no trading' if mixed else 'isolated research workspace, original Tencent qfq, no trading')
    for code in codes:
        raw=(root/'.kline_cache'/(code+'.json')).read_bytes()
        d=json.loads(raw)
        assert d['code']==code and d['src']==('ths' if code=='600884' else 'tx') and d['adjust']=='qfq'
        line=editor.request.get(base+'/api/kline',headers=headers,params=dict(code=code,n=60)).json()
        assert line['ok'] and line['dataQuality']['receivedAt']==d['receivedAt']
        report['inputs'][code]=dict(hash=sha(raw),receivedAt=d['receivedAt'],bars=len(d['rows']),last=d['rows'][-1]['date'])
    disk=root/'data/research-kline-cache'
    for route in actions:
        api=url+route
        for auth in (origin,view):
            reply=editor.request.post(api,headers=auth,data=dict(codes=codes))
            assert reply.status==403 or reply.json().get('locked')
        assert editor.request.get(api,headers=headers).status==405
        for payload in [dict(codes=['x']),dict(codes=[])]:
            assert editor.request.post(api,headers=headers,data=payload).json()['ok'] is False
        for suffix,payload in [('?codes=600000',dict(codes=codes)),('',dict(code='600000',codes=codes))]:
            bad=editor.request.post(api+suffix,headers=headers,data=payload)
            assert bad.status==400 and bad.json()['ok'] is False,(route,suffix,bad.status)
        report['boundaries'][route]=dict(denied=['anonymous','view'],method=405,invalidScopes=2,ambiguous=2)
    assert not list(disk.glob('*.json'))
    for width in [390,1440]:
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900),has_touch=width==390,is_mobile=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        open_research_card(page,base,width)
        panel=page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading',name='服务端历史库',exact=True))
        expect(panel.get_by_role('heading',name='研究容量',exact=True)).to_be_visible()
        panel.get_by_placeholder('600519,000001',exact=True).fill(','.join(codes))
        output=panel.locator('.fy-signal-research-output')
        page.on('dialog',lambda d:d.accept())
        results={}
        for route,label in actions.items():
            button=panel.get_by_role('button',name=label,exact=True)
            if width==390:
                page.route(url+route,lambda r:r.abort(),times=1)
                with page.expect_event('requestfailed',predicate=lambda r:r.url==url+route):
                    button.tap()
                expect(panel.locator('[data-research-state=error]')).to_be_visible()
            with page.expect_response(url+route,timeout=20000) as reply:
                button.tap() if width==390 else button.click()
            r=reply.value
            d=r.json()
            print(width,route,r.status,d.get('ok'),d.get('error'),flush=True)
            assert r.request.post_data_json==dict(codes=codes)
            expect(button).to_be_enabled()
            if route.endswith('ledger'):
                assert not d['ok'] and not d.get('result') and [x['code'] for x in d['skipped']]==codes
                assert all('未复权价格' in x['reason'] for x in d['skipped'])
                expect(output).to_be_empty()
                expect(panel.locator('output')).to_contain_text(codes[0])
                results[route]=dict(denied=d['skipped'],cleared=True)
                continue
            assert d['ok'] and not d['skipped'] and d['verifiedLive'] is False
            for code in codes:expect(output).to_contain_text(code)
            if route=='disk-save':
                assert len(d['saved'])==d['readbackCount']==2
                for entry in d['saved']:
                    code=entry['code']
                    raw=(disk/(code+'.json')).read_bytes()
                    payload=raw.split(b'"payload":',1)[1][:-1]
                    assert sha(payload)==json.loads(raw)['hash']==entry['hash']
                    assert json.loads(payload)['receivedAt']==report['inputs'][code]['receivedAt']
                    saved=json.loads(payload)
                    assert saved['amountUnit']=='CNY' and saved['amountMethod']==('reported' if code=='600884' else 'close-times-volume-estimate')
                    expect(output).to_contain_text(entry['hash'])
                results[route]=[entry['hash'] for entry in d['saved']]
                continue
            assert d['selected']==d['accepted']==2 and [x['symbol'] for x in d['cacheEvidence']]==codes
            for x in d['cacheEvidence']:
                src=report['inputs'][x['symbol']]
                assert x['provider']==('ths' if x['symbol']=='600884' else 'tx') and x['priceBasis']=='qfq' and x['observedAt']==src['receivedAt']
                assert x['bars']==src['bars'] and x['to']==src['last']
                if x['symbol']=='600884':
                    assert x['lastAmount']==dict(status='reported',method='reported',yuan=221017650),x
                    assert x['lastVolumeShares']==22578198
                    expect(output).to_contain_text('221017650 元（实报）')
                    continue
                assert x['lastAmount']==dict(status='estimate',method='close-times-volume-estimate',yuan=None),x
                last=json.loads((root/'.kline_cache'/(x['symbol']+'.json')).read_bytes())['rows'][-1]
                assert abs(last['close']*x['lastVolumeShares']-last['amount'])<0.005
            expect(output).to_contain_text('收盘价乘股数估算，非实报')
            result=d['result']
            assert result['screeningFunnel']['total']==2
            # Separate execution clocks differ. Preserve original source timestamps,
            # scores, strategy evidence, and all other values byte for byte.
            def normalized(x):
                if isinstance(x,list):return [normalized(v) for v in x]
                if isinstance(x,dict):
                    return {k:'$run' if k in ('asOf','firstObservedAt','lastObservedAt','evaluatedAt')
                            and v==result['asOf'] else normalized(v) for k,v in x.items()}
                return x
            rows=result['items']
            report.setdefault('runs',[]).append(dict(width=width,route=route,asOf=result['asOf'],
                rawItems=sha(json.dumps(rows,sort_keys=True).encode())))
            results[route]=dict(digest=sha(json.dumps(normalized(rows),sort_keys=True).encode()),
                inputs=d['cacheEvidence'],funnel=result['screeningFunnel'],strategies=[
                    dict(symbol=row['symbol'],version=row['strategy']['configHash'],passed=row['strategy']['pass'],
                         evaluated=len(row['strategy']['strategies'])) for row in rows])
        assert results['cache-scan']==results['disk-scan']
        report['pages'].append(dict(width=width,entry='C31',retried=list(actions) if width==390 else [],results=results))
        page.close()
    assert not events.read_text()
    return dict(report,notifications=0)
if __name__=='__main__':main(verify,seed)

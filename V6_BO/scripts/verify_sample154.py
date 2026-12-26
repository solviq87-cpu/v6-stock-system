"""Compare the learning UI and restored history to independently grouped cached bars."""
import json, shutil, sys, tempfile, statistics, math
from pathlib import Path
from collections import defaultdict, Counter
from playwright.sync_api import sync_playwright, expect
from verify_history62 import instance, local_pair, check, digest


def read(p):
    return json.loads(p.read_text())


def audit(root, group):
    byday=defaultdict(list)
    stocks=Counter()
    seen=set()
    failures=[]
    sources={}
    for s in read(root/'stats.json')['signals']:
        code,d=s['code'],s['date']
        assert (code,d) not in seen and s['hist']
        seen.add((code,d))
        path=root/'.kline_cache'/(code+'.json')
        k=read(path)
        sources[code]=digest(path)
        assert k['code']==code and k['adjust']=='qfq'
        bars=k['rows']
        i=next(i for i,b in enumerate(bars) if b['date']==d)
        base,nxt=bars[i:i+2]
        assert nxt['date']==s['resolved']['date']==s['nd']['integrity']['targetDate']
        assert base['close']==s['price']
        gain=round((nxt['high']-base['close'])/base['close']*100,2)
        assert gain==s['nd']['maxGain']==s['resolved']['maxGain']
        hit=gain>=3
        assert hit==s['nd']['hit']==s['resolved']['hit']
        byday[d].append(hit)
        stocks[code]+=1
        if not hit:failures.append([code,d,nxt['date'],gain])
    days=[statistics.mean(v) for v in byday.values()]
    assert 41<=len(days)<=60
    m=statistics.mean(days)
    error=2.0210753903062733*statistics.stdev(days)/math.sqrt(len(days))
    assert group['dayCluster95Pct']==[round(100*(m-error),1),round(100*(m+error),1)]
    assert group['dailyMeanPct']==round(m*100,1)
    assert (group['count'],group['misses'],group['hits'])==(len(seen),len(failures),len(seen)-len(failures))
    assert (group['days'],group['stocks'],group['maxPerStock'],group['maxPerDay'])==(
        len(days),len(stocks),max(stocks.values()),max(map(len,byday.values())))
    return dict(sourceSHA256=sources,misses=failures,days={k:[sum(v),len(v)] for k,v in byday.items()})


def run(data,temp,browser):
    original=data/'integration/stats.json'
    before=digest(original)
    root=temp/'first'
    cache=root/'.kline_cache'
    cache.mkdir(parents=True)
    shutil.copy(original,root)
    tx=original.parent/'.kline_cache/002077.json'
    ths=data/'ths1149'
    check(read(original)['signals'],tx,ths/tx.name)
    shutil.copy(tx,cache)
    for p in sorted(ths.glob('??????.json'))[:450]:
        if p.name!=tx.name:shutil.copy(p,cache)
    receipt={'original':before,'notifications':0,'costs':None,'scope':'historical labels only'}
    for width in (1440,390):
        if width==390:
            restart=temp/'restart'
            restart.mkdir()
            shutil.copy(root/'stats.json',restart)
            root=restart
        with instance(root) as (base,password):
            page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
            (root/'wash-events').write_text('')
            page.set_viewport_size(dict(width=width,height=900))
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            url=base+'/api/learn-status'
            def status():
                return page.request.get(url,headers=headers).json()['status']
            saved=read(root/'stats.json')
            archive=saved['duplicateArchive']
            assert len(archive)==5 and sorted((s for g in archive for s in g['records']),key=lambda s:(s['ts'],s['date']))==sorted(read(original)['signals'],key=lambda s:(s['ts'],s['date']))
            if width==1440:
                q=status()['quality']
                assert q['duplicates']==5 and q['conflicts']==0 and q['cohorts'][0]['dayCluster95Pct'] is None
                receipt['before']=q
                result=page.request.post(url,headers=headers,data={'seed':True}).json()
                assert result['ok'] and result['seeded']['added']>0,result
                receipt['seed']=result['seeded']
            page.goto(base+'/nova/index.html#/lab/learning',wait_until='domcontentloaded')
            page.get_by_role('button',name='已有学习进度',exact=True).click()
            with page.expect_response(lambda r:r.url==url and r.request.method=='GET') as res:
                page.get_by_role('button',name='读取学习进度',exact=True).click()
            s=res.value.json()['status']
            assert s['counts']['matured']==0 and s['counts']['total']==s['counts']['backtest']
            q=s['quality']
            assert not q['missing'] and len(q['cohorts'])==1,q
            g=q['cohorts'][0]
            if width==1440:
                receipt['quality']=q
                receipt['independent']=audit(root,g)
            assert q==receipt['quality']
            expect(page.get_by_text('样本可靠性',exact=True)).to_be_visible()
            expect(page.get_by_text('% 至 '.join(f'{x:g}' for x in g['dayCluster95Pct'])+'%',exact=True)).to_be_visible()
            f=page.request.get(base+'/api/learn-fused',headers=headers).json()['report']
            assert f['fusedN']==0 and not any(r['rawN'] for r in f['rows'])
            receipt[str(width)]={'counts':s['counts'],'liveFused':0,'intervalDisplayed':True}
            page.close()
            viewer.close()
    assert digest(original)==before
    return receipt


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
        b=p.chromium.launch(executable_path=shutil.which('chromium'))
        result=run(Path(sys.argv[1]),Path(d),b)
        Path(sys.argv[2]).write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')

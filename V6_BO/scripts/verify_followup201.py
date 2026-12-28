"""16.a/b. Compare archived auction opening observations with one real later public batch."""
from verify_brief58 import main,local_pair,expect
from pathlib import Path
from collections import Counter
import json,hashlib,sys,shutil

def prepare(original):
    def launch(root,*a,**kw):
        for src in inputs[:2]:shutil.copyfile(src,root/src.name)
        directory=root/'data/auction-observations'
        directory.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(inputs[2],directory/inputs[2].name)
        return original(root,*a,**kw)
    return launch

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    logs,batch,prints=[json.loads(p.read_bytes()) for p in inputs]
    records={r['code']:r for r in logs}
    quotes={q['code']:q for q in batch['rows']}
    assert len(quotes)==len(batch['rows'])==5582 and len(records)==len(logs)==43
    events=root/'wash-events'
    events.write_text('')
    results=[]
    points={}
    for page,role,token in [(edit,'edit',key),(view,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/pulse/auction-review')
        with page.expect_response(lambda r:'/api/auction-log?' in r.url) as resp:
            page.get_by_role('button',name='读取最近竞价流水',exact=True).click()
        log=resp.value.json()
        assert log['count']==43 and not log['conflictCount']
        expect(page.locator('[data-auction-log]')).to_have_count(43)
        counts=Counter()
        for r in log['items']:
            code=r['code']
            e=records[code]['auctionSignalEvidence']
            q=quotes[code]
            f=r['followup']
            panel=page.locator('[data-auction-log="'+code+'"]')
            assert r['outcome']['pending']
            original=next((x for x in prints if x['code']==code),None)
            if (e['phase']!=3 and not original) or q['quoteAt']<=e['recordedAt']:
                reason='opening-required' if e['phase']!=3 else 'before-record'
                assert f==dict(status='unknown',reason=reason)
                assert not panel.locator('[data-auction-followup]').count()
                counts[reason]+=1
                continue
            assert f['status']=='historical-observation', (code,f)
            assert f['source']==q['quoteSource']=='tencent'
            if e['phase']!=3:
                assert original and all(original[k]==v for k,v in f['matchedPrint'].items() if k!='knownAt')
                assert original['printKnownAt']==f['matchedPrint']['knownAt']
                assert f['availableAt']==max(batch['at'],original['printKnownAt'])
                assert '09:25 成交' in panel.inner_text()
            else:
                assert f['source']==e['source'] and 'matchedPrint' not in f and f['availableAt']==batch['at']
            assert f['priceBasis']==q['priceBasis']=='unadjusted'
            assert f['snapshotVersion']==batch['snapshotVersion'] and f['publishedAt']==batch['at']
            assert f['open']==(original if e['phase']!=3 else e)['price']==q['open'] and f['day']==q['tradeDate']
            assert all(q[k]==f[k] for k in ('quoteAt','receivedAt','price','code','preClose'))
            assert not f['canTrade'] and not f['canNotify'] and f['researchOnly']
            for num,den,keyname in [('open','preClose','openingGapPct'),('price','open','fromOpenPct')]:
                assert abs((q[num]-q[den])*100/q[den]-f[keyname])<=0.00000051
            direction='above' if q['price']>q['open'] else 'below' if q['price']<q['open'] else 'flat'
            assert f['direction']==direction
            counts[direction]+=1
            assert '较开盘 %.2f%%'%f['fromOpenPct'] in panel.inner_text()
            assert points.setdefault(code,f)==f
        selected='000888'
        with page.expect_response(lambda r:'/api/auction-review?' in r.url) as resp:
            page.get_by_role('button',name='复盘 '+selected,exact=True).click()
        detail=resp.value.json()
        assert detail['followup']==points[selected] and detail['outcome']['pending']
        block=page.locator('[data-auction-followup="'+selected+'"]')
        expect(block).to_contain_text(batch['snapshotVersion'][:12])
        expect(block).to_contain_text('未判定信号失效')
        expect(block).to_contain_text('合并可知')
        page.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
        results.append(dict(role=role,width=page.viewport_size['width'],counts=counts,selected=selected,text=block.inner_text()))
    assert not events.read_text()
    return dict(live=False,verifiedOutcome=False,hashes={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in inputs},
        roles=results,points=points,at=batch['at'],version=batch['snapshotVersion'],pushCalls=0)
if __name__=='__main__':
    inputs=[Path(sys.argv[2])/'auction_log.json',Path(sys.argv[3])/'stocks_snapshot.json',Path(sys.argv[4])/'2026-12-21.json']
    main(verify,prepare)

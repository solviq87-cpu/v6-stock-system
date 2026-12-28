"""Same-session auction pool restored from original public snapshots."""
from verify_brief58 import main,local_pair,expect
from pathlib import Path
import json,time,shutil,sys,hashlib
def prepare(original):
    def launch(root,*args,**kwargs):
        for name in ('stocks_snapshot.json','ztPool_snapshot.json','auction_snapshot.json'):
            shutil.copyfile(Path(sys.argv[2])/name,root/name)
        return original(root,*args,**kwargs)
    return launch

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    path='/api/auction-resonance'
    rows=[]
    auction=json.loads((root/'auction_snapshot.json').read_bytes())
    a=auction['auction']
    strong={r['code']:r for r in a['strong']}
    stock=json.loads((root/'stocks_snapshot.json').read_bytes())
    batch={r['code']:r for r in stock['rows']}
    check=None
    def capture(page,role,method,action):
        with page.expect_response(lambda r:path+'?' in r.url and r.request.method==method,timeout=60000) as q:action()
        data=q.value.json()
        print(role,method,q.value.status,data.get('count'),data.get('note'),data.get('snapshotDay'),data.get('status'),flush=True)
        assert data.get('count') and len(data['items'])==data['count']
        expect(page.locator('.fy-stock-card[data-code]').first).to_be_visible(timeout=10000)
        codes=[r['code'] for r in data['items']]
        for code in codes:expect(page.locator('.fy-stock-card[data-code="'+code+'"]').first).to_be_visible()
        page.wait_for_function('document.documentElement.scrollWidth<=innerWidth',timeout=5000)
        receipt=page.locator('[data-pool-receipt="auction"]')
        expect(receipt).to_contain_text('主动重算' if method=='POST' else '读取结果')
        if not receipt.evaluate('el=>el.open'):receipt.locator('summary').click()
        text=receipt.inner_text()
        assert all(v in text for v in ['范围回退 否','收盘冻结 否','归档缺失 否','保留快照 否','2026-12-21',
            '接口报告数量 '+str(data['count'])+' 只','竞价观察','原档保存',data['note']]),text[:350]
        assert data['stockSnapshotAt']==stock['at'] and data['stockSnapshotVersion']==stock['snapshotVersion']
        assert data['auctionEvidence']['capturedAt']==a['signalObservedAt'] and data['auctionEvidence']['publishedAt']==auction['at']
        assert all(data[k] is False for k in ('marketFrozen','boardFallback','freezeUnavailable','snapshotRetained'))
        checks=[]
        for r in data['items']:
            c=r['code']
            item=page.locator('[data-opening-code="'+c+'"]')
            expect(item).to_be_visible()
            actual=item.inner_text()
            e=r['openingEvidence']
            q=strong[c]['fourteenAuctionEvidence']
            assert all(e[k]==q[k] for k in ['code','price','quoteAt','receivedAt','amount']) and e['source']==q['quoteSource']
            assert format(e['price'],'.2f')+' 元' in actual and e['source'] in actual and '非即时确认' in actual
            assert r['price']==batch[c]['price'] and r['quoteAt']==batch[c]['quoteAt']
            assert r['canTrade'] is r['canNotify'] is False and r['quoteUse']=='base-research-only'
            checks.append(dict(code=c,opening=e,text=actual,score=r['score'],quoteAt=r['quoteAt'],price=r['price'],reasons=r['reasons']))
        nonlocal check
        if check is not None:assert checks==check
        check=checks
        rows.append(dict(role=role,width=page.viewport_size['width'],method=method,text=text,at=int(time.time()*1000),codes=codes,
           data={k:v for k,v in data.items() if k not in ['items','sectorView']},instant=sum(bool(r['currentCardObservation']['quote']) for r in data['items'])))
    mobile=browser.new_page(service_workers='block',viewport={'width':390,'height':900},is_mobile=True,has_touch=True)
    for p,role,token in [(edit,'edit',key),(mobile,'edit',key),(view,'view',visitor)]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        capture(p,role,'GET',lambda:p.goto(base+'/nova/index.html#/opportunities/auction'))
        btn=p.get_by_role('button',name='盘中重算本池',exact=True)
        if role=='edit':
            expect(btn).to_be_enabled(timeout=8000)
            capture(p,role,'POST',btn.click)
        else:expect(btn).to_have_count(0)
    assert 'push' not in events.read_text()
    return dict(rows=rows,checked=check,originalLabel=a['time'],scope='restored original public snapshots, isolated local process',inputHashes={f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in root.glob('*_snapshot.json')})
if __name__=='__main__':main(verify,prepare)

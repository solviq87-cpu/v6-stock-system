"""POOL09. Check displayed comparison evidence and exclusions in a private historical session."""
from verify_pages85 import prepare,wait_for_scan
from verify_brief58 import local_pair,main
from playwright.sync_api import expect
import json,collections

def verify(browser,base,password,root,native=False):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(page,base,token)['closeScan']
    day,snapshot=meta['day'],meta['snapshotId']
    expect.set_options(timeout=25000)
    for p,role,key in [(viewer,'view',visitor),(page,'edit',token)]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        if native:
            p.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
            p.locator('[data-go=opp]:visible').first.click()
            p.locator('#poolTabs [data-pool="8"]').click()
            expect(p.locator('#poolSrc')).to_contain_text("opportunities('conditions')")
        else:
            p.goto(base+'/nova/index.html#/opportunities/conditions',wait_until='domcontentloaded')
            expect(p.get_by_text('十四条件',exact=True).first).to_be_visible()
    url=base+'/api/myrules?scope=close&day='+day+'&snapshot='+snapshot+'&offset=0'
    denied=viewer.request.get(url,headers=dict(origin,Authorization='Bearer '+visitor)).json()
    assert denied['locked'] and not denied.get('items') and not viewer.locator('[data-close-fourteen]').count()
    pool=page.locator('[data-close-fourteen="'+snapshot+'"]')
    expect(pool).to_contain_text(snapshot)
    counts=collections.Counter()
    codes=set()
    samples={}
    version=None
    detail129={}
    for offset in range(0,meta['counts']['scored'],25):
        with page.expect_response(lambda r:'/api/myrules?scope=close' in r.url,timeout=50000) as response:
            pool.get_by_role('button',name='核对十四条件' if not offset else '继续核对',exact=True).click()
        data=response.value.json()
        assert data['snapshotId']==snapshot and data['offset']==offset and data['comparisonVersion']==1
        version=version or data['boardVersion']
        assert version==data['boardVersion'] and all(data[k] is False for k in ['canTrade','canNotify','canTrain','decisionUsable'])
        rows=data['items']
        errors=page.evaluate("""async data=>{
          const {nativeComparison}=await import('/nova/muse-wiring-batch10.mjs');
          return data.items.flatMap(r=>r.rules.filter(x=>x.state!=='unknown'&&nativeComparison(x,{...r,tradeDate:data.day,evaluatedAt:data.evaluatedAt})?.pass!==(x.state==='hit')).map(x=>[r.code,x.i,x.state,x.branches]));
        }""",data)
        assert not errors,errors[:2]
        expect(pool.locator('[data-fourteen-code]')).to_have_count(offset+len(rows))
        rendered=pool.locator('[data-fourteen-code]').evaluate_all("""(nodes,start)=>nodes.slice(start).map(n=>({
          code:n.dataset.fourteenCode,risk:n.querySelector('[data-fourteen-risk]').textContent,
          rules:[...n.querySelectorAll('[data-fourteen-rule]')].map(x=>x.textContent)}))""",offset)
        for r,shown in zip(rows,rendered,strict=True):
            assert r['code']==shown['code'] and r['code'] not in codes
            codes.add(r['code'])
            gate=r['rules'][10]
            assert gate['note'] in shown['risk'] and gate['invalidation'] in shown['risk']
            if r['board']:
                assert gate['branches'][0][0]['val']==r['board']['limitUpCount']
            else:
                assert gate['state']=='unknown' and r['verdict']=='unknown'
            counts['gate-'+gate['state']]+=1
            counts['verdict-'+r['verdict']]+=1
            for x,line in zip(r['rules'],shown['rules'],strict=True):
                counts[x['state']]+=1
                if x['state']=='unknown':
                    assert not x['branches'] and '缺证' in line
                    continue
                for branch in x['branches']:
                    for c in branch:
                        assert c['field'] in line and str(c['threshold']) in line and c['unit'] in line
            if gate['state'] not in samples:
                detail=pool.locator('[data-fourteen-code="'+r['code']+'"]')
                detail.locator('summary').click()
                expect(detail.locator('[data-fourteen-risk]')).to_be_visible()
                samples[gate['state']]=r
        if native and offset==25:
            code=rows[0]['code']
            node=pool.locator('[data-fourteen-code="'+code+'"]')
            if not node.evaluate('x=>x.open'):node.locator('summary').click()
            with page.expect_response(lambda r:'/api/kline?' in r.url and 'snapshot='+snapshot in r.url) as chart:
                node.get_by_role('button',name='核对同批个股与日线').click()
            k=chart.value.json()
            assert k['code']==code and k['closeSnapshotId']==snapshot and k['rows'][-1]['date']==day
            expect(page.locator('#stockMeta')).to_contain_text(snapshot)
            expect(page.locator('#kline [data-candle]')).to_have_count(60)
            page.locator('#stockBack').click()
            expect(node).to_be_visible()
            assert node.evaluate('x=>x.open')
            detail129=dict(detail=dict(code=code,bars=len(k['rows']),close=k['rows'][-1]['close'],returned=len(codes)))
        print(offset,len(codes),flush=True)
    assert not events.read_text() and len(codes)==meta['counts']['scored']
    return dict(day=day,snapshot=snapshot,version=version,rows=len(codes),counts=dict(counts),samples=samples,
                viewerDenied=True,pushCalls=0,**detail129)
if __name__=='__main__':
    import sys
    from functools import partial
    native='--native' in sys.argv
    if native:sys.argv.remove('--native')
    main(partial(verify,native=native),prepare)

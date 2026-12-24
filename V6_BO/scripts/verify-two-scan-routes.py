"""C03/C20. Exercise independent cursors against the same retained batch."""
import json,hashlib
from verify_pages85 import prepare,wait_for_scan,main,local_pair,expect
from verify_flow55 import MATCHES,SCORES,is_close_response,checked_receipt

def verify(browser,base,password,root,*,pair=None,batch_read=False):
    edit,view,token,visitor,origin,_=pair or local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(edit,base,token)['closeScan']
    day=meta['day']
    results=[]
    for p,role,key in [(edit,'edit',token),(view,'view',visitor)]:
        auth=dict(origin,Authorization='Bearer '+key)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        controls={}
        for path,kind in [(SCORES,'scores'),(MATCHES,'matches')]:
            url=base+path
            target=url+'?scope=close&day='+day+'&limit=5'
            def read(suffix=''):
                response=p.request.get(target+suffix,headers=auth)
                return checked_receipt(response,meta)
            assert p.request.get(target,headers=origin).json().get('locked')
            assert p.request.post(target,headers=auth,data={}).status==405
            for query in ['?scope=other','?day='+day,'?scope=close&day='+day+'&snapshot=wrong','?scope=close&day='+day+'&day='+day]:
                response=p.request.get(url+query,headers=auth)
                assert response.status==400 and 'items' not in response.json(),(path,query,response.status)
            first=read()
            assert first['nextCursor']
            other='matches' if kind=='scores' else 'scores'
            for wrong in [first['nextCursor'].replace(kind,other),first['nextCursor'].replace(meta['snapshotId'],'0'*24)]:
                bad=p.request.get(target+'&cursor='+wrong,headers=auth).json()
                assert bad['ok'] is False and 'items' not in bad
            page=first
            rows=[]
            pages=0
            while True:
                assert page['offset']==len(rows) and page['totalStocks']==first['totalStocks']
                pages+=1
                assert pages<=first['totalStocks'] and page['items']
                rows.extend(page['items'])
                assert page['hasMore']==(len(rows)<first['totalStocks'])
                assert page['nextCursor']==(kind+'-'+meta['snapshotId']+'-'+str(len(rows)) if page['hasMore'] else None)
                assert len(rows)<=first['totalStocks']
                if not page['hasMore']:break
                page=read('&cursor='+page['nextCursor'])
            assert len({r['code'] for r in rows})==len(rows)==first['totalStocks'] and read()==first
            controls[kind]=rows
        p.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        if role=='view':
            p.locator('#bottomMore').tap()
            target=p.locator('#sideDrawer [data-anchor=card-C20]').first
            group=target.locator('xpath=../..')
            if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.tap()
            target.tap()
        else:p.locator('#deskDash button[data-anchor=card-C20]').first.click()
        with p.expect_response(lambda r:is_close_response(r,SCORES,day),timeout=20000) as fresh:
            p.locator('[data-card-load=C20]').click()
        score=checked_receipt(fresh.value,meta)
        pageCounts={}
        ranks={}
        for kind,path in [('scores',SCORES),('matches',MATCHES)]:
            if kind=='matches':
                p.locator('[data-go=opp]:visible').first.click()
                with p.expect_response(lambda r:is_close_response(r,path,day),timeout=15000) as fresh:
                    p.locator('#poolTabs [data-pool="10"]').click()
                match=checked_receipt(fresh.value,meta)
                assert match['totalSignals']==sum(len(x['hit']) for x in controls[kind])
            panel=p.locator('[data-close-scan="'+kind+'"]:visible').first
            expect(panel).to_contain_text(meta['snapshotId'])
            counts=meta['counts']
            expect(panel).to_contain_text(f"全市场两日换手输入 {counts['marketTurnoverInputs']}/{counts['roster']}")
            expect(panel).to_contain_text('未经实时认证')
            if kind=='matches':
                label=f"本批复算 {match['totalScanned']} 只 · 已知命中 {match['totalStocks']} 只 · 条件命中 {match['totalSignals']} 次"
                expect(panel).to_contain_text(label)
                rejected=p.evaluate('''async ({match,meta})=>{
                    const {checkedPage}=await import('/nova/close-scan-panel.mjs');
                    const rejected=[];
                    for(const field of ['snapshotId','totalScanned','totalStocks','totalSignals','hasMore','nextCursor','items','id','text','liveCertified']){
                        const page=structuredClone(match);
                        if(field==='id'||field==='text')delete page.items[0].hit[0][field];
                        else delete page[field];
                        try{checkedPage('/api/v6/matches',meta,page)}catch{rejected.push(field)}
                    }
                    return rejected;
                }''',dict(match=match,meta=meta))
                assert len(rejected)==10,rejected
            items=panel.locator('[data-close-code]')
            current=match if kind=='matches' else score
            seen=0
            pageCounts[kind]=0
            while True:
                assert current['offset']==seen and current['limit']==50 and current['items']
                end=seen+len(current['items'])
                assert current['items']==controls[kind][seen:end]
                expect(items).to_have_count(end)
                seen=end
                pageCounts[kind]+=1
                if not current['hasMore']:break
                with p.expect_response(lambda r:is_close_response(r,path,day),timeout=15000) as fresh:
                    panel.get_by_text('加载更多',exact=True).click()
                current=checked_receipt(fresh.value,meta)
            assert seen==len(controls[kind])
            # For archive-wide rank checks, read the visible DOM in one pass.
            # Keep actual pointer checks as the default interaction test.
            if batch_read:
                visible=items.evaluate_all('''rows=>{
                    for(const r of rows)r.querySelector('summary').click();
                    const out=rows.map(r=>{
                        if(!r.open||!r.getClientRects().length)throw Error('row not expanded');
                        return [r.dataset.closeCode,r.innerText];
                    });
                    for(const r of rows)r.querySelector('summary').click();
                    return out;
                }''')
                assert len(visible)==seen
            for i,row in enumerate(controls[kind]):
                if batch_read:
                    symbol,text=visible[i]
                    assert symbol==row['code']
                else:
                    loc=items.nth(i)
                    assert loc.get_attribute('data-close-code')==row['code']
                    loc.locator('summary').click()
                    text=loc.inner_text()
                assert row['quoteRecordId'] in text and all(r['reason'] in text for r in row['ruleEvidence']['reasons'])
                if row.get('turnoverEvidence'):
                    low,high=row['marketRankRange']
                    assert high-low==counts['unobserved']+counts['observed']-counts['marketTurnoverInputs']
                    assert f'全市场可能排名 {low} 至 {high}' in text
                    assert ranks.setdefault(row['code'],[low,high])==[low,high]
                for h in row['hit']:
                    assert h['id']+' 命中 · '+h['text'] in text
                if not batch_read:loc.locator('summary').click()
        def identities(kind):
            return {r['code']:r['quoteRecordId'] for r in controls[kind]}
        a,b=identities('scores'),identities('matches')
        common=sorted(a.keys()&b.keys())
        assert common and all(a[c]==b[c] for c in common)
        digest=hashlib.sha256(json.dumps(controls,sort_keys=True).encode()).hexdigest()
        results.append(dict(role=role,rankRanges=ranks,width=p.viewport_size['width'],scores=len(a),matches=len(b),common=common,
                            anonymousDenied=True,unsupported=405,invalidScopes=4,wrongCursors=2,retryStable=True,
                            pages=pageCounts,label=label,signals=match['totalSignals'],missingRejected=rejected,scoreVersion=score['evidence']['scoreVersion'],rowsHash=digest))
    assert results[0]['rowsHash']==results[1]['rowsHash'] and not events.read_text()
    return dict(views=results,day=day,snapshot=meta['snapshotId'],counts=meta['counts'],historicalOnly=True,physicalDevice=False,pushCalls=0)

if __name__=='__main__':main(verify,prepare)

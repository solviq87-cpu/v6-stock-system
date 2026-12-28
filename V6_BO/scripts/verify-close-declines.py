"""11.a/b. Check one dated matches page against the acquired original quote rows."""
import datetime,hashlib,json,os,time
from verify_momentum200 import replay_at
from pathlib import Path
from verify_pages85 import main,prepare,local_pair,wait_for_scan,expect,is_close_response,checked_receipt,MATCHES

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    meta=wait_for_scan(editor,base,token)['closeScan']
    day=meta['day']
    blob=(Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(day+'.json')).read_bytes()
    rows=json.loads(blob)['snapshot']['stocks']
    changes={r['code']:r['pct'] for r in rows if r['tradeDate']==day}
    assert len(rows)==len(changes)==meta['market']['observed']
    assert sum(p<0 for p in changes.values())==meta['market']['dec']
    d=meta['downside']
    receipts=[]
    for page,role,url in [(editor,'edit','/'),(viewer,'view','/m')]:
        key=token if role=='edit' else visitor
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        if os.environ.get('FAYO_MATRIX_REPLAY_AT'):
            assert day==datetime.datetime.fromisoformat(os.environ['FAYO_MATRIX_REPLAY_AT']).date().isoformat()
            clock=(root/'replay.cjs').read_text()
            page.add_init_script('(()=>{'+clock.replace('global.Date','globalThis.Date')+'})();')
        page.goto(base+url,wait_until='domcontentloaded')
        page.locator('[data-go=opp]:visible').first.click()
        with page.expect_response(lambda r:is_close_response(r,MATCHES,day),timeout=60000) as first:
            page.locator('#poolTabs [data-pool="10"]').click()
        data=checked_receipt(first.value,meta)
        assert data['scan']['downside']==d
        panel=page.locator('[data-close-scan="matches"]:visible').first
        group=panel.locator('[data-close-declines="'+meta['snapshotId']+'"]')
        group.locator('summary').click(timeout=30000)
        expect(group.locator('p')).to_have_count(7)
        lines=group.locator('p').all_inner_texts()
        assert f"{meta['market']['dec']}/{len(rows)}" in lines[0]
        assert f"{d['declines']}/{meta['counts']['evaluated']}" in lines[0]
        rendered=panel.locator('[data-close-code]')
        items=list(data['items'])
        pages=1
        while data['hasMore']:
            expect(rendered).to_have_count(len(items))
            with page.expect_response(lambda r:is_close_response(r,MATCHES,day)) as more:
                panel.get_by_role('button',name='加载更多',exact=True).click()
            data=checked_receipt(more.value,meta)
            assert data['offset']==len(items) and data['items'] and data['scan']['downside']==d
            pages+=1
            items.extend(data['items'])
        expect(rendered).to_have_count(len(items))
        assert rendered.evaluate_all('els=>els.map(e=>e.dataset.closeCode)')==[x['code'] for x in items]
        assert len(items)==len({x['code'] for x in items})==meta['counts']['matched']
        assert all(x['pct']==changes[x['code']] for x in items)
        for i,c in enumerate(meta['ruleCoverage'],1):
            selected=[x['code'] for x in items if any(int(h['id'])==i for h in x['hit'])]
            r=d['rules'][i-1]
            assert len(selected)==c['hits'] and sum(changes[k]<0 for k in selected)==r['hits']
            assert sum(r.values())==d['declines']
            for key,label in [('hits','命中'),('misses','未命中'),('unknown','未判定')]:
                assert 0<=r[key]<=c[key]
                assert label+' '+(f'{r[key]}/{c[key]}' if c[key] else '无样本') in lines[i]
        receipts.append(dict(width=page.viewport_size['width'],role=role,pages=pages,lines=lines,matched=len(items)))
    assert receipts[0]['lines']==receipts[1]['lines']
    return dict(day=day,snapshot=meta['snapshotId'],sourceSha256=hashlib.sha256(blob).hexdigest(),
                coverage=meta['ruleCoverage'],downside=d,views=receipts,historicalOnly=True)

if __name__=='__main__':
    iso=os.environ.get('FAYO_MATRIX_REPLAY_AT')
    if not iso:
        main(verify,prepare)
    else:
        start=datetime.datetime.fromisoformat(iso)
        origin=time.time_ns()//1000000
        at=int(start.timestamp()*1000)
        assert start.utcoffset()==datetime.timedelta(hours=8) and start.hour>=15 and at<origin
        main(verify,lambda original:replay_at(original,at,prepare,origin_ms=origin))

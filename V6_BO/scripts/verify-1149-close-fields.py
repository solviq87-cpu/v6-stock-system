"""Verify the four original receipt panels against one retained market publication."""
import datetime,hashlib,json,os
from pathlib import Path
from verify_pages85 import main,prepare,local_pair,expect,wait_for_scan

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    meta=wait_for_scan(editor,base,token)['closeScan']
    original=Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(meta['day']+'.json')
    summary=json.loads(original.read_bytes())['summary']
    events=root/'wash-events'
    events.write_text('')
    results=[]
    zero=os.getenv('FAYO_VERIFY_EMPTY_SCORES')=='1'
    if zero:
        assert meta['counts']['evaluated']==meta['counts']['matched']==1 and meta['counts']['scored']==0
    else:
        response=editor.request.get(base+'/api/reference-indexes',headers={'Origin':base,'Authorization':'Bearer '+token})
        raw=response.json()
        assert raw['ok'] and not raw['missing']
    for page,role,key,route in [(editor,'edit',token,'/'),(viewer,'view',visitor,'/m')]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        with page.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state') as response:
            page.goto(base+route,wait_until='domcontentloaded')
        s=response.value.json()
        d=s['reviewDashboard']
        m=d['mood']
        idx=d.get('indices',[])
        codes=[x['code'] for x in d['rows']]
        def local(ts):
            return datetime.datetime.fromtimestamp(ts/1000,datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y-%m-%d %H:%M:%S')
        assert s['closeScan']['snapshotId']==meta['snapshotId']
        assert len(codes)==len(set(codes))==(0 if zero else 50) and len(idx)==(0 if zero else 4)
        controls=page.evaluate("""state=>{
          const read=x=>window.TianShuAPI.closeReceipt(x);
          const d=state.reviewDashboard;
          return [!!read(state),!read({...state,reviewDashboard:{...d,snapshotId:null}}),
            !read({...state,marketClock:{...state.marketClock,trading:true}}),
            !read({...state,reviewDashboard:{...d,rows:d.rows.length?d.rows.slice(1):null}}),
            read({...state,reviewDashboard:{...d,indices:d.indices?.slice(1)}})?.indices===null];
        }""",s)
        assert controls==[True]*5,controls
        n=summary['observed']
        assert d['snapshotId']==meta['snapshotId'] and n==m['observed'] and summary['up']==m['adv']
        assert m['upRatio']==100*m['adv']/n
        scores=page.request.get(base+'/api/strategy/dashboard?scope=close&day='+meta['day'],headers={'Origin':base,'Authorization':'Bearer '+key}).json()
        assert scores['snapshotId']==meta['snapshotId'] and codes==[r['code'] for r in scores['items']]
        lines=[]
        for r in idx:
            assert r['price']>0 and local(r['quoteAt'])[:10]==meta['day']
            assert any(all(x[k]==r[k] for k in ('code','price','quoteAt','quoteSource')) for x in raw['items'].values())
            lines.append(f"{r.get('name') or r['code']} {r['price']} · {r['quoteSource']} {local(r['quoteAt'])}")
        fields={'reviewDashboard.snapshotId':meta['day']+' · '+d['snapshotId']+' · '+local(d['observedAt']),
            'reviewDashboard.indices':'；'.join(lines) or '未提供',
            'dashboard.rows':'未提供','dashboard.mood.upRatio':'未提供','dashboard.indices':'未提供',
            'reviewDashboard.rows':str(len(codes))+' 条：'+'、'.join(codes) if codes else '本批评分 0 条（不代表全市场无命中）',
            'reviewDashboard.mood.upRatio':f"{m['upRatio']:.2f}%（上涨 {m['adv']} / 有效 {n}）"}
        cards=[]
        for card in ('C01','C02','C38','C17'):
            if card=='C01':page.locator('#refreshCapsule').click()
            if card=='C17':page.locator('[data-go="opp"]:visible').first.click()
            box=page.locator('[data-state-card="'+card+'"]:visible')
            expect(box).to_be_visible(timeout=8000)
            box.locator('summary').click()
            for field,value in fields.items():
                line=box.locator('[data-state-field="'+field+'"]')
                expect(line).to_be_visible()
                assert line.inner_text().split(' · ',1)[1]==value,(field,line.inner_text(),value)
            assert box.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
            cards.append(card)
            if card=='C01':page.locator('#drawerClose').click()
        assert not errors,errors
        results.append(dict(role=role,cards=cards,width=page.viewport_size['width'],fields=fields,
                            observedAt=d['observedAt'],codes=codes,indices=idx,controls=controls,
                            counts={k:m[k] for k in ('adv','observed','upRatio')}))
    assert not events.read_text()
    assert results[0]['fields']==results[1]['fields']
    return dict(views=results,counts=meta['counts'],day=meta['day'],snapshot=meta['snapshotId'],sourceSha256=hashlib.sha256(original.read_bytes()).hexdigest(),
                live=False,physicalDevice=False,notifications=0)
if __name__=='__main__':main(verify,prepare)

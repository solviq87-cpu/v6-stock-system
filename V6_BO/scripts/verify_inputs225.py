"""Exercise the actual fourteen-rule producer offline with public cache files, no inserted quotes."""
import hashlib,json,shutil,sys
from pathlib import Path
from verify_brief58 import main,local_pair,expect
from verify_momentum200 import replay_at


def stage(original):
    def launch(root,*a,**kw):
        source=Path(sys.argv[2])
        for name in ['stocks_snapshot.json','ztPool_snapshot.json']:
            shutil.copyfile(source/name,root/name)
        shutil.copytree(source/'.kline_cache',root/'.kline_cache')
        with (root/'replay.cjs').open('a') as script:
            script.write("""
const em=require('./em'), fs=require('fs');
for(const k of Object.keys(em))if(k.startsWith('fetch'))em[k]=async()=>{await new Promise(resolve=>setTimeout(resolve,75));throw Error('offline')};
const rules=require('./myrules'), scan=rules.scan;
rules.scan=function(...args){fs.appendFileSync('runs','1');return scan(...args)};
""")
        return original(root,*a,**kw)
    return launch


def prepare(original):
    return replay_at(original,int((Path(sys.argv[2])/'readAt').read_text()),stage)


def verify(browser,base,password,root):
    e,v,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/myrules'
    view=dict(origin,Authorization='Bearer '+visitor)
    for h in [origin,view]:
        assert not e.request.post(url,headers=h,data={}).json().get('ok')
    first=e.request.get(url,headers=headers).json()
    assert not first['ok'] and first.get('count') is None
    e.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
    e.goto(base+'/',wait_until='domcontentloaded')
    expect(e.locator('#identityName')).to_contain_text('编辑身份',timeout=20000)
    results=e.evaluate("""async token=>Promise.all(Array.from({length:4},async()=>{
      const r=await fetch('/api/myrules',{method:'POST',headers:{'Authorization':'Bearer '+token,
       'Content-Type':'application/json'},body:'{}'});
      return r.json()
    }))""",key)
    r=results[0]
    print({k:r.get(k) for k in ['ok','error','date','scanned','candidates','count','undecided','withoutInputs']},flush=True)
    print('runs', (root/'runs').read_text(), [x.get('evaluatedAt') for x in results],flush=True)
    assert r['ok'] and all(x==r for x in results) and (root/'runs').read_text()=='1'
    assert e.request.get(url,headers=headers).json()==r
    assert not r['canNotify'] and not r['canTrade']
    assert r['candidates']==r['evaluated']+len(r['inputGaps']) and r['evaluated']==len(r['all'])
    src=Path(sys.argv[2])
    pool=json.loads((src/'ztPool_snapshot.json').read_bytes())['pool']
    codes={x['code'] for x in pool if x['floatCap']>=4e9}
    assert codes=={x['code'] for x in r['all']+r['inputGaps']}
    from collections import Counter
    sectors={x['code']:x['sector'] for x in pool}
    counts=Counter(sectors.values())
    assert r['sectorArchive']['records']==len(pool)==len(sectors)
    assert r['sectorArchive']['receivedAt']==pool[0]['receivedAt']
    supported=[]
    history=[]
    for x in r['all']:
        k=json.loads((src/'.kline_cache'/(x['code']+'.json')).read_bytes())
        assert k['receivedAt']==x['historyReceivedAt'] and k['rows'][-1]['date']==x['historyThrough']==r['date']
        history.append(dict(code=x['code'],src=k['src'],at=k['receivedAt'],bars=len(k['rows']),
                        hash=hashlib.sha256((src/'.kline_cache'/(x['code']+'.json')).read_bytes()).hexdigest()))
        fifth=x['items'][4]
        observed=counts[sectors[x['code']]]
        if observed>=2:
            assert fifth['ok'] and not fifth.get('unknown') and f'涨停 {observed} 只' in fifth['note'],fifth
            supported.append(x['code'])
        else:
            assert fifth['unknown'] and not fifth['ok']
        assert len(x['items'])==14 and x['canNotify'] is False and x['canTrade'] is False
    reasons=dict(Counter(x['reason'] for x in r['inputGaps']))
    print(reasons,flush=True)
    for p,role,token in [(e,'edit',key),(v,'view',visitor)]:
        p.clock.set_fixed_time((r['evaluatedAt']+90000)/1000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        if role=='view':
            p.locator('#bottomMore').tap()
            target=p.locator('#sideDrawer [data-anchor=card-C20]').first
            group=target.locator('xpath=../..')
            if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.tap()
            target.tap()
        else:p.locator('#deskDash button[data-anchor=card-C20]').first.click()
        with p.expect_response(base+'/api/reference-strategy-stats') as req:
            p.locator('[data-card-load=C20]').click()
        report=req.value.json()['rulePublication']
        assert report['sectorArchive']==r['sectorArchive']
        assert report['inputGaps']==r['inputGaps'] and report['evaluatedAt']==r['evaluatedAt']
        panel=p.locator('#cardData-C20 [data-rule-publication]')
        panel.locator('summary').click()
        notice=panel.locator('[data-rule-archive]').inner_text()
        assert '非实时板块行情' in notice and '归档 79 只' in notice
        lines=panel.locator('[data-rule-gap]').all_inner_texts()
        assert len(lines)==len(reasons) and all(sum(x['code'] in t for t in lines)==1 for x in r['inputGaps'])
        panel.locator('a').click()
        board=p.locator('[data-original-rules]')
        board.locator('summary').first.click()
        assert board.locator('[data-rule-archive]').inner_text()==notice
        assert lines==board.locator('[data-rule-gap]').all_inner_texts()
        expect(board.locator('[data-rule-stock]')).to_have_count(r['evaluated'])
        displayed=board.locator('[data-rule-stock]').evaluate_all('''rows=>Object.fromEntries(rows.map(el=>[
            el.dataset.ruleStock,Array.from(el.querySelectorAll('[data-rule-index]'),n=>n.textContent)]))''')
        for x in r['all']:
            lines=displayed[x['code']]
            assert len(lines)==14
            for item,line in zip(x['items'],lines):
                status='缺数未判' if item.get('unknown') else '命中' if item['ok'] else '未命中'
                assert line==f"{item['i']} · {item['name']} · {status} · {item['note']}"
        assert report['passed']==[dict(code=x['code'],hits=x['hits'],known=x['known']) for x in r['all'] if x['pass']]
    assert not events.read_text()
    return dict(live=False,pushCalls=0,overlappingPosts=4,scans=1,supported=sorted(supported),history=history,itemsPerPage=14*len(history),roles=['edit','view'],reasons=reasons,
                publication=report,rawHash=hashlib.sha256((src/'ztPool_snapshot.json').read_bytes()).hexdigest())


if __name__=='__main__':
    main(verify,prepare)

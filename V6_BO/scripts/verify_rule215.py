"""RT052 C20. Compare the original strategy board and its own published rows."""
import hashlib,json,sys
from pathlib import Path
from verify_pool198 import prepare,main,local_pair,expect


def verify(browser,base,password,root):
    edit,view,key,visitor,origin,_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    raw=(Path(sys.argv[2])/'data/market-display-snapshot.json').read_bytes()
    source=json.loads(raw)['fields']['myrules']
    passed=[r for r in source['all'] if r['verdict']=='pass']
    stats=base+'/api/reference-strategy-stats'
    assert not edit.request.get(stats,headers=origin).json().get('rulePublication')
    paths=[]
    for p,token,role in [(edit,key,'edit'),(view,visitor,'view')]:
        p.set_default_timeout(17000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        if role=='view':
            p.locator('#bottomMore').click()
            target=p.locator('#sideDrawer [data-anchor=card-C20]').first
            group=target.locator('xpath=../..')
            if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
            target.click()
        else:p.locator('#deskDash button[data-anchor=card-C20]').first.click()
        with p.expect_response(stats) as raw_response:
            p.locator('[data-card-load=C20]').click()
        data=raw_response.value.json()
        print(role,data.keys(),flush=True)
        assert data['ok'] and data['explicitUnique'] is None and not data['candidatePoolSize']
        if role=='view':assert 'closeReview' not in data
        report=data['rulePublication']
        assert report['day']==source['date'] and report['reported']==source['count']
        assert all(report[k]==source[k] for k in ['candidates','evaluated','evaluatedAt','withoutInputs','undecided'])
        assert report['passed']==[{k:r[k] for k in ['code','hits','known']} for r in passed]
        panel=p.locator('#cardData-C20 [data-rule-publication]')
        panel.locator('summary').click()
        lines=panel.locator('[data-rule-pass]').all_inner_texts()
        assert lines==[f"{x['code']} · 命中 {x['hits']} / 可判 {x['known']}" for x in passed]
        panel.locator('a').click()
        p.wait_for_url('**#/opportunities/conditions')
        board=p.locator('[data-original-rules]')
        expect(board).to_have_attribute('data-original-rules',source['date'])
        board.locator('summary').first.click()
        for x in passed:
            stock=board.locator('[data-rule-stock="'+x['code']+'"]')
            stock.locator('summary').click()
            evidence=stock.locator('[data-rule-index]').all_inner_texts()
            assert len(evidence)==14 and all(i['note'] in line for i,line in zip(x['items'],evidence))
        paths.append(dict(role=role,width=p.viewport_size['width'],verified=len(lines),items=14*len(lines)))
    assert not events.read_text()
    return dict(sha256=hashlib.sha256(raw).hexdigest(),paths=paths,publication=report,live=False,
                anonymousDenied=True,pushCalls=0,poolAttribution=None)


if __name__=='__main__':
    main(verify,prepare)

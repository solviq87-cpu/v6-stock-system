"""Replay one published afternoon snapshot. No live confirmation or invented speeds."""
from pathlib import Path
import sys,json,hashlib
from verify_momentum200 import replay_at,prepare,main,verify,expect


def run(browser,base,password,root):
    raw=(Path(sys.argv[2])/'stocks_snapshot.json').read_bytes()
    batch=json.loads(raw)
    originals={r['code']:r for r in batch['rows']}
    def check(page,panel,c,r):
        assert c['qualified']==0 and c['ruleExcluded']+c['undetermined']==c['inScope']
        assert sum(c['excludedBy'].values())==c['ruleExcluded']
        roster=panel.locator('[data-momentum-roster="'+c['rosterHash']+'"]')
        assert c['expectedListed']==c['listedWithoutSource']+len(originals)==5582
        expect(roster).to_contain_text('未收到报价 '+str(c['listedWithoutSource'])+' 只')
        panel.locator('summary').click()
        lines=panel.locator('[data-momentum-missing]')
        expect(lines).to_have_count(c['undetermined'])
        for item,line in zip(c['pendingInputs'],lines.all_inner_texts(),strict=True):
            row=originals[item['code']]
            assert item['missing']==['speed'] and row['speed'] is None
            assert all(row[k]==v for k,v in item.items() if k!='missing')
            assert row['code'] in line and row['name'] in line and '缺原生涨速' in line
        assert page.evaluate("""async r=>{
          const {momentumDiagnostic:test}=await import('/nova/market.js')
          const c=r.momentumScope
          return !!test(r,r.board,c.validUntil)&&!test(r,r.board,c.validUntil+1)
        }""",r)
    result=verify(browser,base,password,root,replay_at=batch['at']+90000,check_panel=check)
    paths=result['paths']
    dates=[p['data']['asOf'] for p in paths]
    assert dates[0]<dates[1]==dates[2]<dates[3]==dates[4],dates
    scope=paths[0]['data']['momentumScope']
    assert all(p['data']['momentumScope']==scope for p in paths)
    details=scope.pop('pendingInputs')
    return dict(snapshot=batch['snapshotVersion'],sha256=hashlib.sha256(raw).hexdigest(),
        live=False,pushCalls=result['pushCalls'],scope=scope,
        pendingDigest=hashlib.sha256(json.dumps(details,sort_keys=True).encode()).hexdigest(),
        requests=[[p['role'],p['width'],p['method']] for p in paths],asOf=dates)


if __name__=='__main__':
    at=json.loads((Path(sys.argv[2])/'stocks_snapshot.json').read_bytes())['at']
    main(run,lambda original:replay_at(original,at,prepare))

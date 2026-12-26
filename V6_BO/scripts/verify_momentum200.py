"""Historical snapshot replay only. Shift time in the disposable server and browser."""
import json,sys,subprocess
from pathlib import Path
from unittest.mock import patch
from verify_momentum193 import main,verify,prepare
from playwright.sync_api import expect

def replay_at(original,at,configure,*,origin_ms=None):
    def launch(root,*a,**kw):
        clock=root/'replay.cjs'
        # A new worker must inherit the original epoch, not reset to the start of the replay.
        origin='Native.now()' if origin_ms is None else str(int(origin_ms))
        clock.write_text("""const Native=Date, start="""+origin+""";
global.Date=class extends Native {
 static now(){return Native.now()-start+"""+str(at)+"""}
 constructor(...args){super(...(args.length?args:[global.Date.now()]))}
};
""")
        popen=subprocess.Popen
        def shift(command,*args,**kwargs):
            assert command==['node','server.js'] and kwargs['cwd']==root and kwargs['env']['V6_ISOLATED_BOOT_SMOKE']=='1'
            return popen(['node','--require',str(clock),'server.js'],*args,**kwargs)
        with patch.object(subprocess,'Popen',shift):
            return configure(original)(root,*a,**kw)
    return launch

def check(page,panel,c,r):
    assert c['validUntil']==min(x['quoteAt'] for x in rows.values())+600000
    assert sum(c['excludedBy'].values())==c['ruleExcluded']==4259
    panel.locator('summary').click()
    lines=panel.locator('[data-momentum-missing]')
    expect(lines).to_have_count(164)
    assert len(c['pendingInputs'])==164
    for item,line in zip(c['pendingInputs'],lines.all_inner_texts(),strict=True):
        stock=rows[item['code']]
        assert item['missing']==['speed'] and all(stock[k]==v for k,v in item.items() if k!='missing')
        assert 2<=stock['pct']<8 and 2<=stock['turnover']<=15 and stock['amount']>=2e8
        assert stock['code'] in line and stock['name'] in line and '缺原生涨速' in line and stock['quoteSource'] in line
    assert page.evaluate("""async r=>{
     const {momentumDiagnostic:f}=await import('/nova/market.js'), c=r.momentumScope
     return !!f(r,r.board,c.validUntil)&&!f(r,r.board,c.validUntil+1)&&
      !f({...r,momentumScope:{...c,pendingInputs:c.pendingInputs.slice(1)}},r.board,c.validUntil)&&
      document.documentElement.scrollWidth<=innerWidth
    }""",r)

    if page.viewport_size['width']==390 and r['asOf']<at+90000 and not page.get_by_role('button',name='盘中重算本池',exact=True).count():
        page.clock.set_fixed_time((c['validUntil']+1)/1000)
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(panel).to_have_count(0)
        expect(page.get_by_text('本批动量初筛已过期，请读取最新结果。',exact=True)).to_be_visible()
        page.clock.set_fixed_time((at+90000)/1000)

def run(*args):
    out=verify(*args,replay_at=at+90000,check_panel=check)
    for path in out['paths']:
        path['summary']=path['summary'].split('逐股缺项')[0]
        c=path['data']['momentumScope']
        if 'pendingInputs' not in out:out['pendingInputs']=c['pendingInputs']
        assert c.pop('pendingInputs')==out['pendingInputs']
    return dict(out,live=False,replayAt=at)

if __name__=='__main__':
    batch=json.loads((Path(sys.argv[2])/'stocks_snapshot.json').read_text())
    at=batch['at']
    rows={r['code']:r for r in batch['rows']}
    main(run,lambda original:replay_at(original,at,prepare))

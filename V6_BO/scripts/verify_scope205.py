"""R06/R09. Restore real public records under a different running version."""
from verify_radar191 import main,prepare,local_pair,expect
from pathlib import Path
import hashlib,json,re

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    records=root/'data/signal-evidence'
    def snapshot():
        return {p:hashlib.sha256(p.read_bytes()).hexdigest() for p in records.glob('*/*/*.json')}
    before=snapshot()
    latest={}
    for path in before:
        record=json.loads(path.read_bytes())
        e=record['evidence']
        r=e['inputs']['metrics']['opportunityRadar']
        assert r['publicMarketDiscovery'] and r['strategyVersion']==e['strategyVersion']
        assert r['firstQuoteAt']<=r['firstDiscoveredAt']<=r['observedAt']<=e['capturedAt']<=record['recordedAt']
        if r['revision']>latest.get(r['code'],{}).get('revision',0):latest[r['code']]=r
    day='2026-12-21'
    endpoint='/api/opportunity-radar/receiver'
    results=[]
    for page,role,tok in [(edit,'edit',key),(view,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(tok)+");localStorage.setItem('qd_role','"+role+"')")
        page.set_default_timeout(15000)
        page.goto(base+'/nova/index.html#/opportunities/intraday',wait_until='domcontentloaded')
        host=page.locator('[data-opportunity-radar]').first
        cards=host.locator('[data-radar-code]')
        expect(cards).to_have_count(24,timeout=15000)
        host.get_by_role('button',name='显示更多雷达记录').click()
        expect(cards).to_have_count(len(latest),timeout=15000)
        date=host.get_by_label('雷达历史日期')
        load=host.get_by_role('button',name='查询历史机会')
        today=host.get_by_role('button',name='返回当日机会')
        def read(d):
            date.fill(d)
            with page.expect_response(lambda r:endpoint+'?day='+d in r.url) as response:load.click()
            r=response.value
            print(role,d,r.status,flush=True)
            assert 'no-store' in r.headers['cache-control']
            return r
        first=read(day).json()['result']
        assert first['day']==day and len(first['items'])==len(latest) and not first['error']
        expect(host).to_contain_text(day+' · 历史查档')
        pairs=[]
        for item in first['items']:
            code=item['code']
            source=latest[code]
            review=item['publicStrategyReview']
            active=review['activeVersion']
            frozen=source['strategyVersion']
            assert re.fullmatch('live-signal-v3:complete:[a-f0-9]{64}',active)
            assert active!=frozen==item['strategyVersion'] and review['versionState']=='different'
            assert source['rootSignalId']==item['rootSignalId'] and source['revision']==item['revision']
            assert not item['currentValid'] and not review['currentAlignedRuleCount'] and not item['canTrade']
            card=host.locator('[data-radar-code="'+code+'"]')
            line='留档策略 '+frozen[-64:-52]+' · 运行策略 '+active[-64:-52]+' · 版本不同，仅查原档'
            expect(card).to_contain_text(line)
            if not pairs:
                for label in ['依据、条件与跟踪历史','公开策略证据审查']:
                    box=card.get_by_text(label,exact=True).locator('..')
                    if not box.evaluate('el=>el.open'):box.locator('summary').first.click()
                expect(card.get_by_text(line,exact=True)).to_be_visible()
            pairs.append(dict(code=code,revision=item['revision'],root=item['rootSignalId']))
        prior='2026-12-18'
        old=read(prior).json()['result']
        assert old['day']==prior and not old['items'] and not old['scanProgress']['currentDay']
        expect(host).to_contain_text(prior+' · 历史查档')
        expect(cards).to_have_count(0)
        assert read('2026-12-19').status==400
        expect(host).to_contain_text('查询失败，仍显示 '+prior)
        expect(cards).to_have_count(0)
        today.click()
        expect(cards).to_have_count(len(latest))
        def delay(route):
            original=route.fetch()
            assert original.json()['result']['day']==prior
            date.fill('2026-12-17')
            route.fulfill(response=original)
        page.route('**'+endpoint+'?day='+prior+'*',delay,times=1)
        read(prior)
        expect(host).to_contain_text('日期选择已变化，仍显示 '+day)
        expect(date).to_have_value('2026-12-17')
        expect(cards).to_have_count(len(latest))
        page.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
        results.append(dict(role=role,width=page.viewport_size['width'],active=active,original=frozen,rows=pairs,
            prior=prior,priorRows=len(old['items']),holiday=400,lateRejected=True))
    assert snapshot()==before and not events.read_text()
    return dict(day=day,records=len(before),digest=hashlib.sha256(''.join(sorted(before.values())).encode()).hexdigest(),
        paths=results,unchanged=True,live=False,pushCalls=0)
if __name__=='__main__':main(verify,prepare)

"""R01/R02/R06/R08/R09. Original public archive, market and back navigation. Replay only."""
import sys,json,hashlib
from pathlib import Path
from verify_publication194 import prepare,local_pair,main,expect
from verify_momentum200 import replay_at


def with_market(original):
    def start(root,*args,**kwargs):
        (root/'stocks_snapshot.json').write_bytes(raw)
        return prepare(original)(root,*args,**kwargs)
    return start


def run(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    def state(page,token):
        return page.request.get(base+'/api/state',headers=dict(origin,Authorization='Bearer '+token)).json()
    def roots(data):
        return {r['code']:r['rootSignalId'] for r in data['opportunityRadar']['items']}
    original=roots(state(edit,key))
    assert original
    (root/'batch.tmp').write_bytes(raw)
    (root/'batch.tmp').rename(root/'radar-input.json')
    paths=[]
    for page,role,tok in [(edit,'edit',key),(view,'view',visitor)]:
        page.set_default_timeout(14000)
        page.clock.set_fixed_time((at+60000)/1000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(tok)+");localStorage.setItem('qd_role','"+role+"')")
        url=base+'/nova/index.html#/opportunities/intraday'
        page.goto(url,wait_until='domcontentloaded')
        panel=page.locator('[data-opportunity-radar]').first
        cards=panel.locator('[data-radar-code]')
        expect(cards).to_have_count(len(original),timeout=22000)
        old=sorted(cards.evaluate_all('els=>els.map(el=>el.dataset.radarCode)'))
        assert old==sorted(original)
        host=page.locator('[data-radar-receipt-panel]').first
        expect(host).to_contain_text('待处理已清空',timeout=30000)
        expect(host).to_contain_text(batch['snapshotVersion'][:12])
        panel.get_by_role('button',name='查看原行情总览').click()
        expect(page).to_have_url(base+'/nova/index.html#/pulse/market-overview')
        market=page.locator('.fy-market-workspace').first
        expect(market).to_be_visible()
        data=state(page,tok)
        listing=data['exchangeListing']
        q=listing['quotes']
        total=listing['listed']
        assert listing['identity']['verifiedMembership'] and total==len({r['code'] for r in batch['rows']})==len(batch['rows'])
        assert q['batchAt']==batch['at'] and q['matched']==q['dated']==total and q['conflict']==q['absent']==0
        assert sum(q[k] for k in ('rising','falling','flat','changeUnknown'))==total
        label=next(line for line in market.inner_text().splitlines() if '当批名册内有记录' in line)
        assert all(t in label for t in (listing['day'],f'沪深北挂牌 {total} 只',f'同日有时点价格 {total} 只',
                   f'全市场 10 分钟基础覆盖 {total} / {total} 只','可交易数待核验'))
        expect(market).to_contain_text('15 秒时效')
        page.go_back()
        expect(page).to_have_url(url)
        expect(cards).to_have_count(len(old))
        assert sorted(cards.evaluate_all('els=>els.map(el=>el.dataset.radarCode)'))==old
        final=state(page,tok)
        assert roots(data)==roots(final)==original
        radar=final['opportunityRadar']
        assert not any(x['currentValid'] for x in radar['items'])
        coverage=radar['scanProgress']['publicationCoverage']
        assert coverage['snapshotVersion']==batch['snapshotVersion'] and not coverage['fullMarketCertified']
        assert listing['sha256']==coverage['rosterSha256'] and total==coverage['processedListed']
        paths.append(dict(role=role,width=page.viewport_size['width'],codes=old,label=label,
                          counts={k:q[k] for k in ('batchAt','rising','falling','flat','changeUnknown')},
                          coverage={k:coverage[k] for k in ('snapshotVersion','rosterSha256','processedListed','fullMarketCertified')}))
    assert not events.read_text()
    return dict(paths=paths,live=False,sha256=hashlib.sha256(raw).hexdigest(),at=at,pushCalls=0)


if __name__=='__main__':
    raw=(Path(sys.argv[2])/'stocks_snapshot.json').read_bytes()
    batch=json.loads(raw)
    at=batch['at']+300000
    main(run,lambda original:replay_at(original,at,with_market))

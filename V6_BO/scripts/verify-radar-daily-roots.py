"""R18/R20. Compare retained original public roots with the editor's daily table."""
import hashlib,json,shutil,sys
from pathlib import Path
from verify_brief58 import local_pair,main,expect

DAY='2026-12-22'
def prepare(launch):
    def start(root,*args,**kwargs):
        dest=root/'data/signal-evidence'
        shutil.copytree(Path(sys.argv[2])/'signal-evidence'/DAY,dest/DAY)
        dest.chmod(0o700)
        return launch(root,*args,**kwargs)
    return start


def verify(browser,base,password,root):
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    source=root/'data/signal-evidence'/DAY
    def digest():
        return hashlib.sha256(b''.join(p.read_bytes() for p in sorted(source.glob('*/*.json')))).hexdigest()
    before=digest()
    groups={}
    for path in source.glob('*/*.json'):
        raw=json.loads(path.read_bytes())
        state=raw['evidence']['inputs']['metrics']['opportunityRadar']
        assert state['publicMarketDiscovery'] and state['code']==path.parent.name
        groups.setdefault(state['rootSignalId'],[]).append(state)
    anchors=[]
    evidence={}
    for key,rows in groups.items():
        first,= [r for r in rows if r['revision']==1]
        anchor=first.get('firstReviewAnchor')
        assert all(r.get('firstReviewAnchor')==anchor for r in rows)
        if anchor:
            assert anchor['priceBasis']=='unadjusted' and anchor['day']==DAY and anchor['rootSignalId']==key
            assert anchor['quoteAt']<=anchor['receivedAt']<=anchor['discoveredAt']==first['firstDiscoveredAt']
            assert anchor['price']==first['firstPrice'] and anchor['code']==first['code']
            anchors.append(anchor['code'])
            evidence[anchor['code']]=anchor
    assert len(groups)==17 and len(anchors)==7
    url=base+'/api/opportunity-radar?view=strategy-cohort&fromDay='+DAY+'&day='+DAY
    for auth in (origin,dict(origin,Authorization='Bearer '+visitor)):
        denied=editor.request.get(url,headers=auth).json()
        assert not denied.get('ok') and 'result' not in denied
    views=[]
    for width in [1440,390]:
        mobile=width==390
        p=browser.new_page(viewport=dict(width=width,height=920),is_mobile=mobile,has_touch=mobile,service_workers='block')
        p.set_default_timeout(10000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        p.goto(base+'/nova/index.html#/opportunities/intraday',wait_until='domcontentloaded')
        def click(node):node.tap() if mobile else node.click()
        header=p.get_by_text('每日战绩、跨日策略与历史表现观察',exact=True)
        click(header)
        panel=header.locator('..')
        submit=panel.get_by_role('button',name='读取跨日战绩')
        expect(submit).to_be_enabled()
        panel.get_by_label('跨日战绩开始日期').fill(DAY)
        panel.get_by_label('跨日战绩结束日期').fill(DAY)
        def read():
            with p.expect_response(lambda r:r.url==url) as reply:click(submit)
            result=reply.value.json()['result']
            stats=result['counts']
            assert stats['samples']==len(groups) and stats['pending']==len(anchors)
            assert stats['unknownByReason']=={'original-anchor-unknown':10}
            assert stats['observed']==0 and stats['positiveRatePct'] is stats['averagePriceChangePct'] is None
            assert result['probability'] is result['winRate'] is result['realizedProfit'] is None
            assert len(result['strategies'])==1 and result['strategies'][0]['pending']==7
            for line in ['单日只看当日信号','首次公开确认','已观察 0/17 · 待收盘 7 · 未知 10','暂停历史排序','原价缺证 10','正向比例 未知',result['strategies'][0]['version']]:
                expect(panel).to_contain_text(line)
            expect(panel).not_to_contain_text('第1名')
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
            return stats
        stats=read()
        p.route(url,lambda route:route.abort(),times=1)
        click(submit)
        expect(panel).not_to_contain_text('已观察 0/17')
        assert read()==stats
        stock='000795'
        card=p.locator('[data-radar-code="'+stock+'"]')
        expect(card).to_have_count(1)
        details=card.get_by_text('依据、条件与跟踪历史',exact=True)
        if not details.locator('..').evaluate('e=>e.open'):click(details)
        target=base+'/api/opportunity-radar?view=next-session-review&day='+DAY+'&code='+stock
        with p.expect_response(lambda r:r.url==target) as response:
            click(card.get_by_role('button',name='读取本股次日复盘'))
        item,=response.value.json()['result']['rows']
        assert item['status']=='pending-close' and item['targetDay']=='2026-12-23'
        assert item['anchor']==evidence[stock] and item['close'] is item['changePct'] is None
        receipt=p.get_by_text('雷达次日复盘 · 原始价格与策略版本',exact=True).locator('..')
        expect(receipt.get_by_text('未复权原价 '+str(item['anchor']['price'])+' 元',exact=False)).to_be_visible()
        expect(receipt).to_contain_text('下一交易日待收盘')
        expect(receipt).to_contain_text(item['rootSignalId'][:12])
        views.append(dict(width=width,counts=stats,cleared=True,recovered=True,
                          pending=item['anchor'],targetDay=item['targetDay']))
        p.close()
    assert before==digest() and not events.read_text()
    return dict(day=DAY,sourceHash=before,records=sum(map(len,groups.values())),publicRoots=len(groups),
                anchors=sorted(anchors),views=views,notifications=0,anonymousAndViewerDenied=True,
                scope='frozen public discovery only, neither delivery nor realized performance')


if __name__=='__main__':main(verify,prepare)

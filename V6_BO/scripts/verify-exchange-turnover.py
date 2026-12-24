"""Read the original roster and a separate Tencent close sample in an isolated product."""
import gzip
import hashlib
import json
from decimal import Decimal, ROUND_HALF_UP
import shutil
import sys
from pathlib import Path
from verify_brief58 import main,local_pair,expect


def setup(launch):
    def start(directory,*args,**kwargs):
        batch=Path(sys.argv[3])
        data=json.loads(batch.read_text())
        assert all(r['quoteSource']=='tencent' and r['tradeDate']==sys.argv[4] for r in data['rows'])
        shutil.copyfile(batch,directory/'stocks_snapshot.json')
        shutil.copytree(Path(sys.argv[2])/sys.argv[4],directory/'data/exchange-roster'/sys.argv[4])
        return launch(directory,*args,**kwargs)
    return start


def issued_bse(root,day,hashes):
    folder=root/'data/exchange-roster'/day
    manifest=json.loads((folder/'roster.json').read_text())
    issued={}
    for source in manifest['sources']:
        if source['sha256'] not in hashes:
            continue
        assert source['label'].startswith('bse')
        raw=gzip.decompress((folder/(source['label']+'.gz')).read_bytes())
        assert hashlib.sha256(raw).hexdigest()==source['sha256']
        body=raw.strip().rstrip(b';')
        assert body.startswith(b'null(') and body.endswith(b')')
        for r in json.loads(body[5:-1])[0]['content']:
            assert r['xxjsrq']==day.replace('-','') and r['xxzqdm'] not in issued
            issued[r['xxzqdm']]=r['xxfxsgb']
    return issued


def recalculate(root,day,sample):
    issued=issued_bse(root,day,{p['sourceHash'] for p in sample['pages']})
    path=Path(sys.argv[3])
    batch=json.loads(path.read_text(),parse_float=Decimal)
    rows=batch['rows']
    assert len(rows)==len(issued)==sample['observed'] and {r['code'] for r in rows}==set(issued)
    different=[]
    for r in rows:
        assert r['priceBasis']=='unadjusted' and r['volumeUnit']=='lots' and r['volume']>0
        value=(Decimal(r['volume'])*10000/issued[r['code']]).quantize(Decimal('.01'),rounding=ROUND_HALF_UP)
        if value!=r['turnover']:
            different.append(dict(code=r['code'],lots=r['volume'],floatShares=issued[r['code']],
                                  reported=str(r['turnover']),calculated=str(value)))
    assert len(different)==sample['different'] and len(rows)-len(different)==sample['consistent']
    return dict(differences=different,batchSha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                quoteAtRange=[min(r['quoteAt'] for r in rows),max(r['quoteAt'] for r in rows)],
                decisionUsable=False,verifiedLive=False)


def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    results=[]
    for page,key,role in [(editor,token,'edit'),(viewer,visitor,'view')]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        page.set_default_timeout(12000)
        with page.expect_response(lambda r:'/api/state' in r.url and r.status==200,timeout=20000) as response:
            page.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        state=response.value.json()
        listing=state['exchangeListing']
        assert listing['identity']['verifiedMembership'] and listing['day']==sys.argv[4]
        q=listing['quotes']
        sample=next(r['bseTurnover'] for r in q['measurements'] if r['provider']=='tencent')
        assert sample['observed']==sum(sample[k] for k in ('consistent','different','zeroVolume','unavailable'))
        assert sample['sourceHash'] is None and len(sample['pages'])>1
        anchor=page.locator('[data-close-facts]:visible').first
        expect(anchor.locator('[data-bse-summary]')).to_have_count(1,timeout=15000)
        anchor.locator('summary').first.click()
        panel=anchor.locator('[data-bse-summary]')
        expect(panel).to_be_visible()
        panel.locator('summary').click()
        screen=panel.inner_text()
        for label,k in [('纳入样本','observed'),('与腾讯原报两位一致','consistent'),('与腾讯原报不同','different')]:
            assert label+' '+str(sample[k])+' 只' in screen
        assert all(p['sourceHash'] in screen for p in sample['pages'])
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        anchor_name=anchor.evaluate("el=>el.previousElementSibling.id")
        page.goto(base+'/nova/index.html#/pulse/market-overview',wait_until='domcontentloaded')
        overview=page.locator('[data-turnover-review]')
        expect(overview).to_be_visible(timeout=15000)
        overview.locator('summary').first.click()
        fold=overview.locator('[data-bse-summary]')
        expect(fold).to_be_visible()
        fold.locator('summary').click()
        assert fold.inner_text()==screen
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        results.append(dict(clockDay=state['marketClock']['day'],nextOpenAt=state['marketClock']['nextOpenAt'],
                            archiveDay=state['closeSession']['day'],archiveOnly=state['closeSession']['archiveOnlyRead'],homeAnchor=anchor_name,marketOverviewMatched=True,role=role,width=page.viewport_size['width'],pageHashes=len(sample['pages']),batchAt=q['batchAt']))
    assert results[0]['batchAt']==results[1]['batchAt'] and 'push' not in events.read_text()
    return dict(independent=recalculate(root,listing['day'],sample),views=results,day=listing['day'],roster=listing['sha256'],listed=listing['listed'],
                boardCounts=listing['byBoard'],bse=sample,scope='BSE sample only',pushCalls=0)


def retained(root,folder,day):
    """Inspect archived batches only. Never import intraday samples as close facts."""
    import subprocess
    batches=sorted(folder.glob('stocks-*.json'))
    assert batches
    program="""
const [root,day,...paths]=process.argv.slice(1);
const {createExchangeRoster,quoteTurnover}=require('./src/server/exchange-roster');
const roster=createExchangeRoster(root).forDay(day);
for(const path of paths){
 const batch=JSON.parse(require('fs').readFileSync(path));
 console.log(JSON.stringify(batch.rows.map(row=>quoteTurnover(roster,row,batch.at))));
}
"""
    output=subprocess.check_output(['node','-e',program,root,day,*batches],cwd=Path(__file__).resolve().parents[1])
    samples=[]
    for path,line in zip(batches,output.splitlines(),strict=True):
        data=path.read_bytes()
        batch=json.loads(data,parse_float=Decimal)
        at=batch['at']
        assert path.stem==f'stocks-{at}' and len({r['code'] for r in batch['rows']})==len(batch['rows'])
        checks=json.loads(line,parse_float=Decimal)
        pages={c['sourceHash'] for c in checks if c and c['source']=='bse'}
        issued=issued_bse(root,day,pages)
        stats={}
        for r,c in zip(batch['rows'],checks,strict=True):
            assert r['tradeDate']==day and r['quoteSource']=='tencent' and r['priceBasis']=='unadjusted'
            if c is None:
                continue
            assert c['code']==r['code'] and c['receivedAt']<=at and c['availableAt']==at
            assert not any(c[k] for k in ('canTrade','canNotify','canTrain'))
            if c['source']=='bse':
                assert c['floatShares']==issued[r['code']]
            assert r['volumeUnit']=='lots' and r['volume']*100==c['volumeShares']
            value=(Decimal(r['volume'])*10000/c['floatShares']).quantize(Decimal('.01'),rounding=ROUND_HALF_UP)
            original=Decimal(r['turnover'])
            assert value==c['recomputedTurnover'] and (value==original)==(c['comparison']=='consistent')
            st=stats.setdefault(c['source'],dict(consistent=0,different=0,within005=0,boundary=[],smallBoundary=[]))
            st[c['comparison']]+=1
            small=0<abs(value-original)<=Decimal('.05')
            st['within005']+=int(small)
            def ranges(x):
                return (Decimal('4.5')<x<10,5<x<=10)
            if ranges(original)!=ranges(value):
                st['boundary'].append([r['code'],str(original),str(value)])
                if small:
                    st['smallBoundary'].append(r['code'])
        assert stats
        samples.append(dict(at=at,sha256=hashlib.sha256(data).hexdigest(),rows=len(checks),
                            unavailable=checks.count(None),stats=stats))
    return dict(day=day,historicalOnly=True,decisionUsable=False,verifiedLive=False,samples=samples)


if __name__=='__main__':
    if sys.argv[1:2]==['--retained-day']:
        from tempfile import TemporaryDirectory
        with TemporaryDirectory() as tmp:
            day=sys.argv[4]
            shutil.copytree(Path(sys.argv[2])/day,Path(tmp)/'data/exchange-roster'/day)
            print(json.dumps(retained(Path(tmp),Path(sys.argv[3]).resolve(),day),indent=2))
    else:
        main(verify,setup)

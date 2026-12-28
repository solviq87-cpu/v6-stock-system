"""R16 retained same-quote labels, no new signals or authority."""
from verify_radar191 import main,prepare,local_pair,expect,cutoff
import hashlib,json,sys
from pathlib import Path

def retained_pairs(source):
    pairs=[]
    for path in (source/'data/signal-evidence').glob('*/*/*.json'):
        raw=path.read_bytes()
        rec=json.loads(raw)
        s=rec['evidence']['inputs']['metrics'].get('opportunityRadar')
        if not s or s.get('publicMarketDiscovery') is not True:continue
        hits=s['strategyEvidence']
        if len(hits)!=2 or {h['id'] for h in hits}!={'native/涨停','radar/limit-observation'}:continue
        if len({(h['version'],h['quoteAt'],h['source'],h['price']) for h in hits})!=1:continue
        pairs.append(dict(code=s['code'],digest=hashlib.sha256(raw).hexdigest(),recordedAt=rec['recordedAt'],revision=s['revision'],rules=hits))
    return sorted(pairs,key=lambda x:(x['recordedAt'],x['digest']))


def run(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    latest={}
    for path in (root/'data/signal-evidence').glob('*/*/*.json'):
        raw=path.read_bytes()
        rec=json.loads(raw)
        row=rec['evidence']['inputs']['metrics']['opportunityRadar']
        assert row['publicMarketDiscovery'] and rec['recordedAt']<=cutoff
        if row['revision']>latest.get(row['code'],{}).get('revision',0):
            latest[row['code']]=dict(row,digest=hashlib.sha256(raw).hexdigest())
    chosen={k:r for k,r in latest.items() if len(r['strategyEvidence'])>1}
    assert chosen
    paths=[]
    for page,role,token in [(edit,'edit',key),(view,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/opportunities/intraday',wait_until='domcontentloaded')
        panel=page.locator('[data-opportunity-radar]').first
        radar=page.request.get(base+'/api/state',headers=dict(origin,Authorization='Bearer '+token)).json()['opportunityRadar']
        rows={x['code']:x for x in radar['items']}
        assert rows.keys()==latest.keys()
        evidence=[]
        for code,s in chosen.items():
            r=rows[code]
            hits=s['strategyEvidence']
            assert {h['id'] for h in hits}=={'native/涨停','radar/limit-observation'}
            assert len({(h['version'],h['quoteAt'],h['source'],h['price']) for h in hits})==1
            assert not r['currentValid'] and s['revision']==r['revision']
            review=r['publicStrategyReview']
            print(role,code,review['familyReview'],flush=True)
            assert review['familyReview']==dict(ruleCount=2,distinctFamilies=1,scope='archive-only',rankingModified=False)
            assert not review['canTrade'] and review['combinedScore'] is review['independentEvidenceCount'] is None
            card=panel.locator('[data-radar-code="'+code+'"]')
            for label in ['依据、条件与跟踪历史','公开策略证据审查']:
                box=card.get_by_text(label,exact=True).locator('..')
                if not box.evaluate('el=>el.open'):box.locator('summary').first.click()
            line='历史归档 · 同版同报价 2 条规则 · 1 类策略 · 同类不重复计票'
            expect(card.get_by_text(line,exact=True)).to_be_visible()
            expect(card.get_by_text('同一类策略，不构成多策略共振',exact=True)).to_be_visible()
            evidence.append(dict(code=code,revision=s['revision'],digest=s['digest'],rules=hits,display=line))
        page.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
        paths.append(dict(role=role,width=page.viewport_size['width'],evidence=evidence))
    assert not events.read_text()
    return dict(paths=paths,retained=retained_pairs(Path(sys.argv[2])),cutoff=cutoff,pushCalls=0,live=False)
if __name__=='__main__':main(run,prepare)

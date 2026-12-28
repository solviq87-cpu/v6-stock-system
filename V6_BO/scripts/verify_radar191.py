"""Restore only public radar records in an isolated server. No market clock changes."""
from verify_brief58 import local_pair,main,expect
from pathlib import Path
import sys,shutil,json,time,hashlib

cutoff=int(sys.argv[3]) if len(sys.argv)>3 and sys.argv[3].isdigit() else None

def prepare(original):
    def launch(root,*args,**kwargs):
        source=Path(sys.argv[2])
        shutil.copyfile(source/'stocks_snapshot.json',root/'stocks_snapshot.json')
        for p in (source/'data/signal-evidence').glob('*/*/*.json'):
            record=json.loads(p.read_text())
            if cutoff and record['recordedAt']>cutoff:continue
            row=record['evidence']['inputs']['metrics'].get('opportunityRadar')
            if row and row.get('publicMarketDiscovery') is True:
                dest=root/p.relative_to(source)
                dest.parent.mkdir(parents=True,exist_ok=True)
                shutil.copyfile(p,dest)
        return original(root,*args,**kwargs)
    return launch

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    def files():
        return {p:hashlib.sha256(p.read_bytes()).hexdigest() for p in (root/'data/signal-evidence').glob('*/*/*.json')}
    before=files()
    latest={}
    for p in before:
        row=json.loads(p.read_text())['evidence']['inputs']['metrics']['opportunityRadar']
        code=row['code']
        if code not in latest or row['revision']>latest[code]['revision']:
            latest[code]=row
    result=[]
    for page,role,token in [(edit,'edit',key),(view,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/opportunities/intraday',wait_until='domcontentloaded')
        panel=page.locator('[data-opportunity-radar]').first
        data=page.request.get(base+'/api/state',headers=dict(origin,Authorization='Bearer '+token)).json()['opportunityRadar']
        print(role,data['day'],data['total'],data['error'],data['status'])
        rows={x['code']:x for x in data['items']}
        assert not data['error'] and rows.keys()==latest.keys() and len(rows)==data['total']
        cards=panel.locator('[data-radar-code]')
        expect(cards).to_have_count(len(rows),timeout=15000)
        text=cards.evaluate_all('els=>Object.fromEntries(els.map(el=>[el.dataset.radarCode,el.innerText]))')
        assert text.keys()==latest.keys()
        readings=[]
        for code,r in rows.items():
            saved=latest[code]
            assert all(saved[k]==r[k] for k in ('revision','firstQuoteAt','firstPrice','lastConfirmedAt','confirmedQuote','rootSignalId','strategyVersion'))
            assert not r['currentValid'] and r['currentPrice'] is None and not r['canTrade']
            at=saved['confirmedQuote']['quoteAt']
            label='已失效' if saved['kind']=='invalid' else '原确认已过时'
            assert data['asOf']-at>15000 and label in text[code] and '当前有效价格 待核验' in text[code],text[code][:400]
            assert '确认所用报价' in text[code]
            card=panel.locator('[data-radar-code="'+code+'"]')
            evidence=saved['strategyEvidence']
            expected={(x['id'],x['version']) for x in evidence}
            expect(card.locator('[data-radar-rule]')).to_have_count(len(expected),timeout=3000)
            detail=card.get_by_text('依据、条件与跟踪历史',exact=True).locator('..')
            if not detail.evaluate('e=>e.open'):detail.locator('summary').first.click()
            for labelText in ['各来源的首次发现与策略','公开策略证据审查']:
                el=card.get_by_text(labelText,exact=True).first
                if not el.evaluate('el=>el.closest("details").open'):el.click()
            rendered=card.locator('[data-radar-rule]').all_inner_texts()
            assert all(any(id in line and version in line and '规则首见' in line and '此版报价' in line for line in rendered) for id,version in expected)
            review=r['publicStrategyReview']
            assert review['archivedRuleCount']==len(expected) and not review['currentAlignedRuleCount']
            assert review['independentEvidenceCount'] is None and review['combinedScore'] is None
            expect(card).to_contain_text('同报价不构成独立验证')
            readings.append(dict(code=code,rules=evidence,rendered=rendered,groups=review['quoteGroups'],revision=r['revision'],sourceAt=at,confirmedAt=r['lastConfirmedAt'],
                status=label,visible=text[code].split('依据、条件与跟踪历史')[0]))
        result.append(dict(role=role,width=page.viewport_size['width'],asOf=data['asOf'],day=data['day'],readings=readings))
    assert not events.read_text() and before==files()
    return dict(cutoff=cutoff,archiveSha256=hashlib.sha256(''.join(sorted(before.values())).encode()).hexdigest(),
        publicRecords=len(before),unchanged=True,pushCalls=0,paths=result)
if __name__=='__main__':main(verify,prepare)

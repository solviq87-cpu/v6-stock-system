"""Directly check stated issuer share counts. Do not infer effective float from an employee-plan event."""
from style import *
import subprocess

def run(local,raw,out):
    tx=json.loads((Path(local)/'paired-quote.json').read_text())
    book=json.loads((Path(local)/'public-context.json').read_text())['limitPools']
    pool={x['symbol']:x for x in book['sealed']['records']}
    index=get_books(local,raw)['399106']
    records=[]
    for c,n,shares in [('002645',32,680213487),('002212',42,1166849183),
                       ('002882',30,246990038),('300340',48,273446176),('300341',41,515808861)]:
        cat='floatHalf' if c=='002645' else 'half300341' if c=='300341' else 'floatOthers'
        file='floatHalf' if c=='002645' else 'half'+c
        issuer=Path(raw)/(file+'.pdf')
        catalog=Path(raw)/(cat+'.json')
        assert H(issuer.read_bytes())==meta(raw,issuer.name)['sha256']
        assert H(catalog.read_bytes())==meta(raw,catalog.name)['sha256']
        doc=next(x for x in json.loads(catalog.read_bytes())['data'] if x['secCode']==[c] and x['title'].endswith('2026年半年度报告'))
        assert meta(raw,issuer.name)['url'].endswith(doc['attachPath'])
        text=subprocess.check_output(['pdftotext','-layout',str(issuer),'-'])
        page=text.decode().split('\f')[n-1]
        lines=page.splitlines()
        if c=='002645':
            i=next(j for j,l in enumerate(lines) if '二、无限售条件' in l)
            assert int((lines[i].split()[-1]+lines[i+2].split()[-1]).replace(',',''))==shares
        elif c=='300341':
            i=next(j for j,l in enumerate(lines) if '515,808,' in l)
            assert '二、无限' in lines[i-1] and '售条件股' in lines[i+1]
            assert int((lines[i].split()[-1]+lines[i+2].split()[-1]).replace(',',''))==shares
        else:
            assert any((f'{shares:,}' in line and '售条件股' in line) for line in lines)
        actual=int(number(index[c]['流通股本']))
        r=tx[c]
        match=None
        if c in pool:
            em=D(str(pool[c]['floatCapCny']))/D(str(pool[c]['price']))
            match=exact(em,'1')==shares
            assert match
        tx_volume=100*number(r['volume'])
        implied=exact(tx_volume*100/shares)
        newer=exact(tx_volume*100/actual)
        records.append(dict(code=c,issuerTitle=doc['title'],publishedDay=doc['publishTime'][:10],docId=doc['annId'],
            sha256Text=H(text),pdf=issuer.name,page=n,june30Unrestricted=shares,
            dec25ExchangeFloat=actual,delta=actual-shares,
            emImpliedSharesMatchRoundedToOneShare=match,
            txReportedTurnoverPct=r['turnover'],txRecalcJunePct=str(implied),txRecalcDecPct=str(newer),
            txRoundedCapMatchesJune=exact(number(r['price'])*shares/100000000)==number(r['floatYi'])))
    result=dict(records=records,exclusions={
        '000985':'129,639,500 equals total shares. No separately verified June denominator from issuer.',
        '300340':'Use only the numeric half-year share-change table. Its prose describing restricted shares has inconsistent labels.'},
        scope='Matches are arithmetic. They do not prove provider provenance. Keep disagreement as a warning, never overwrite at the historical decision time.')
    write_json(out,'issuer.json',result)
    for v in records:print(v['code'],v['txRoundedCapMatchesJune'],v['txReportedTurnoverPct'],v['txRecalcJunePct'],v['txRecalcDecPct'])
if __name__=='__main__':run(*sys.argv[1:])

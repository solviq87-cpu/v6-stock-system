"""Same-day SZSE, Tencent and Eastmoney observations. Distinguish venue, source and unit."""
from style import *
import base64,subprocess
from datetime import datetime,timezone

def calc(local,raw,out,repo):
    day='2026-12-25'
    folder=Path(local)
    summary=json.loads((Path(out)/'public-context.json').read_text())
    body=(folder/'public-context.json').read_bytes()
    assert H(body)==summary['rawResultHash']
    source=json.loads(body)
    pools=source['limitPools']
    checked=[]
    assert pools['complete'] and not pools['overlapDetected'] and pools['tradeDate']==day
    for item in source['rawEvidence']:
        evidence=base64.b64decode(item['data'])
        assert H(evidence)==item['sha256']
        record=dict(receivedAt=item['receivedAt'],bytes=len(evidence),sha=item['sha256'])
        url=item['url']
        if 'getTopicZ' in url:
            name='sealed' if 'getTopicZTPool' in url else 'broken'
            r=json.loads(evidence)
            assert str(r['data']['qdate'])==day.replace('-','') and r['rc']==0
            assert int(r['data']['tc'])==len(r['data']['pool'])==len(pools[name]['records'])
            for x,y in zip(r['data']['pool'],pools[name]['records']):
                assert x['c']==y['symbol'] and D(str(x['p']))/1000==D(str(y['price']))
                assert x['amount']==y['amountCny']
                if name=='sealed':
                    assert D(str(x['ltsz']))==D(str(y['floatCapCny']))
            record.update(kind=name,rc=0,qdate=day,rows=len(r['data']['pool']))
        else:
            assert b'connection termination' in evidence
            record.update(kind='marketFlow' if 'secid2' in url else 'stockFlow',status=503,failure='upstream connection termination')
        checked.append(record)
    tx=json.loads((folder/'paired-quote.json').read_text())
    txmeta=json.loads((folder/'paired-quote.bin.meta').read_text())
    assert H((folder/'paired-quote.bin').read_bytes())==txmeta['sha256']
    components=get_books(local,raw)
    broad=components['399106']
    old=roster(Path(repo)/'docs/validation/fayo-data-capability-20261211/real-intake-20261212/sources/szse-xlsx.raw.gz')
    closing={r['证券代码']:r for r in read(local,'quotes2026-12-212026-12-25') if r['交易日期']==day}
    current={r['A股代码']:r for r in read(local,'szroster')}
    rawlist=meta(raw,'szroster.xlsx')
    assert all(x['stamp'][:8]==day.replace('-','') for x in tx.values())
    paired={x['symbol']:(kind,x) for kind in ('sealed','broken') for x in pools[kind]['records']}
    assert len(paired)==39 and set(paired).issubset(tx)
    details=[]
    capdetails=[]
    compare=[]
    amount_gap=[]
    xref=Counter()
    expected=set()
    extra={}
    counts=defaultdict(Counter)
    tx_ok=0
    for c,x in sorted(tx.items()):
        if c not in current:continue
        r=closing[c]
        for k,f in [('price','今收'),('preClose','前收'),('open','开盘'),('high','最高'),('low','最低')]:
            assert number(x[k])==number(r[f]),c
        tx_ok+=1
        assert x['unit']=='lots'
        shares=number(x['volume'])*100
        denominator=number(broad[c]['流通股本'])
        rawturn=number(x['turnover'])
        assert denominator==number(current[c]['A股流通股本'])
        recalculated=shares*100/denominator
        compare.append(dict(code=c,volumeShares=int(shares),volumeRaw=int(number(x['volume'])),unit=x['unit'],
           floatShares=int(denominator),turnover=float(rawturn),recomputed=float(exact(recalculated)),
           quoteReceivedAt=txmeta['receivedAt'],rosterReceivedAt=int(datetime.fromisoformat(rawlist['knownAt']).timestamp()*1000)))
        capdetails.append(dict(symbol=c,ref=day,txStamp=x['stamp'],reportedTurnoverPct=rawturn,
            turnoverFromTxVolumeAndVenueFloat=exact(recalculated,'.0001'),rounded2=exact(recalculated),
            closeEnoughAtReportedDecimals=exact(recalculated)==rawturn,
            venueMinusTencentShares=int(number(r['成交量(万股)'])*10000-shares),venueDailyLine=r['line'],
            venueRosterLine=current[c]['line'],indexComponentLine=broad[c]['line'],
            floatDec12EqualsDec25=number(old[c]['A股流通股本'])==denominator if c in old else None))
    (folder/'native-comparisons.json').write_text(json.dumps(compare))
    for c,r in sorted(closing.items()):
        if not a(c):continue
        p,o,h,l,z,pct,q,v=prices(r)
        group=broad[c]['行业'].split()[0][0]
        counts[group]['A']+=1
        if not q:continue
        counts[group]['active']+=1
        counts[group]['advances']+=z>p
        counts[group]['declines']+=z<p
        if re.match(r'^[NC]',r['证券简称']) or '退' in r['证券简称']:continue
        upper=band(p,rate_bp(c,day,r['证券简称']))
        if h!=upper:continue
        counts[group]['dailyHighAtUpper']+=1
        counts[group]['dailyCloseAtUpper']+=z==upper
        if c not in paired:
            extra[c]=dict(dayLine=int(r['line']),st=st(r['证券简称']),closedAtLimit=z==upper)
            continue
        kind,x=paired[c]
        expected.add(c)
        counts[group][kind]+=1
        xref[kind]+=1
        assert D(str(x['price']))==z and (kind=='sealed')==(z==upper)
        if kind=='broken':assert D(str(x['limitUpPrice']))==upper
        gap=int(v*10000)-x['amountCny']
        amount_gap.append(gap)
        tx_row=tx[c]
        funds=D(str(x['amountCny']))
        input_amount=number(tx_row['amountWan'])*10000
        xref['amountMatchesNearestWan']+=abs(input_amount-funds)<=5000
        linked=[i for i,b in components.items() if c in b and b[c]['计算标志']=='1']
        assert '399106' in linked
        details.append(dict(symbol=c,pool=kind,venueRow=r['line'],indexRow=broad[c]['line'],
           sector=broad[c]['行业'].split()[0],vendorIndustry=x['industry'],indices='|'.join(linked),priceMatches=1,
           firstSealShanghai=x['firstSealTime'],priceTickVerified=1,venueMinusPoolCny=gap,
           txMinusPoolCny=int(input_amount-funds),sealedAmountPresent=x.get('sealedFundsCny') is not None,
           reportedTurnoverPct=x.get('turnoverPct'),emImpliedFloatMinusVenueShares=None,
           txLotsMinusPoolImpliedShares=None,emImpliedFloatMatchesVenue=None))
        if kind=='sealed':
            implied=D(str(x['floatCapCny']))/z
            venue=number(broad[c]['流通股本'])
            difference=int(exact(implied,'1')-venue)
            implied_volume=implied*D(str(x['turnoverPct']))/100
            vol_gap=number(tx_row['volume'])*100-implied_volume
            assert abs(implied-exact(implied,'1'))<D('.01')
            details[-1].update(emImpliedFloatMinusVenueShares=difference,
                emImpliedFloatMatchesVenue=difference==0,txLotsMinusPoolImpliedShares=exact(vol_gap,'.001'))
            xref['emFloatMatchesVenue']+=difference==0
            xref['emVolumeWithinHalfLotOfTX']+=abs(vol_gap)<=50
    assert expected=={c for c in paired if a(c)}
    assert all(number(tx[c]['price'])==D(str(x['price'])) for c,(_,x) in paired.items())
    assert all(x['priceMatches'] for x in details)
    disclosure=(Path(raw)/'floatHalf.pdf').read_bytes()
    assert H(disclosure)==meta(raw,'floatHalf.pdf')['sha256']
    text=subprocess.check_output(['pdftotext','-layout',str(Path(raw)/'floatHalf.pdf'),'-'])
    pages=text.decode().split('\f')
    lines=pages[31].splitlines()
    offset=next(j for j,s in enumerate(lines) if '二、无限售条件' in s)
    issuer_value=int((lines[offset].split()[-1]+lines[offset+2].split()[-1]).replace(',',''))
    assert issuer_value==680213487
    row=paired['002645'][1]
    assert exact(D(str(row['floatCapCny']))/D(str(row['price'])),'1')==issuer_value
    current_float=int(number(current['002645']['A股流通股本']))
    assert number(old['002645']['A股流通股本'])==current_float
    announcement=json.loads((Path(raw)/'floatHalf.json').read_bytes())
    doc=next(x for x in announcement['data'] if str(x['annId'])=='1225498809')
    assert doc['secCode']==['002645'] and meta(raw,'floatHalf.pdf')['url'].endswith(doc['attachPath'])
    delta=next(x for x in capdetails if x['symbol']=='002645')
    event_doc=subprocess.check_output(['pdftotext','-layout',str(Path(raw)/'floatNotices.pdf'),'-'])
    assert '3,936,981' in event_doc.decode()
    assert current_float-issuer_value!=3936981
    evidence=dict(summary=checked,poolCount=len(paired),overlap=0,pricesMatchedTX=len(paired),
      scope='SZ close. Names and units do not imply same upstream window. First seal times are vendor fields, not execution receipts.',
      txSZMatchedOHLCAndReference=tx_ok,txDailyStarUnits={c:[x['unit'],x['volume']] for c,x in tx.items() if c.startswith('688')},
      szLinked=dict(xref),szAmountsVenueMinusPool={'minCny':min(amount_gap),'maxCny':max(amount_gap),'positive':sum(x>0 for x in amount_gap)},
      rawHighHitsOutsidePool=extra,turnoverSZ=dict(checked=len(compare),sameAtTwoDecimals=sum(row['closeEnoughAtReportedDecimals'] for row in capdetails),
        mismatch=[x['symbol'] for x in capdetails if not x['closeEnoughAtReportedDecimals']]),
      example002645=dict(issuer=doc['title'],annId=doc['annId'],asOf='2026-06-30',pdfPage=32,txtSha=H(text),
        section='第六节 股份变动及股东情况，一、股份变动情况，二、无限售条件股份，本次变动后，数量',
        issuerHalfYearShares=issuer_value,emImpliedShares=issuer_value,dec12And25VenueShares=current_float,
        differenceShares=current_float-issuer_value,txVolumeShares=int(number(tx['002645']['volume'])*100),
        reportedPct=str(delta['reportedTurnoverPct']),recalculatedPct=str(delta['turnoverFromTxVolumeAndVenueFloat']),
        excludedSimpleExplanation='1225727019 employee plan, 3,936,981 shares, does not explain this difference by itself',
        inference='Exact match to an older reporting period. Supplier methodology and causal source remain unknown.'),
      cautions=['SZSE volume in ten thousands of shares is shown to two decimals. Exchange and portal total volumes differ.',
         'Official-sector code, portal-industry text and index constituents are distinct. No inferred synonym.',
         'A daily high at the price limit does not prove a sealed order book, buy queue, precise timestamp or fill.',
         'Trade amount and sealed amount are distinct from net money flow, which failed for both attempted requests.'])
    write_csv(out,'limit-links.csv',details)
    write_csv(out,'turnover.csv',capdetails)
    write_csv(out,'industry-limit.csv',({'sectorCode':k,**{field:v[field] for field in ['A','active','advances','declines','dailyHighAtUpper','dailyCloseAtUpper','sealed','broken']}} for k,v in sorted(counts.items())))
    write_json(out,'links.json',evidence)
    print(evidence['szLinked'],evidence['turnoverSZ'],evidence['szAmountsVenueMinusPool'])
if __name__=='__main__':calc(*sys.argv[1:])

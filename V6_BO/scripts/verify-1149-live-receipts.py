"""Reduce a completed natural window to public evidence. Never start the app or replay quotes."""
import argparse
from datetime import datetime
from decimal import Decimal
from hashlib import sha256
import json
from pathlib import Path
from zoneinfo import ZoneInfo

ZONE=ZoneInfo('Asia/Shanghai')


def verify_volume(row,day):
    prior=row['baseline']
    assert len(prior)==5 and sorted({r['date'] for r in prior})==[r['date'] for r in prior] and prior[-1]['date']<day
    assert row['historyAt']<=row['quoteAt']<=row['quoteReceivedAt']<=row['checkedAt']<=row['quoteAt']+15000
    stamp=datetime.fromtimestamp(row['quoteAt']/1000,ZONE)
    assert stamp.date().isoformat()==day
    seconds=(stamp.hour*60+stamp.minute-(570 if stamp.hour<12 else 660))*60+stamp.second
    assert seconds==row['elapsedSeconds'] and 0<seconds<=14400
    mean=sum(Decimal(r['volumeShares']) for r in prior)/5
    turn=sum(Decimal(str(r['turnover'])) for r in prior)/5
    ratio=Decimal(row['shares'])*14400/(mean*seconds)
    multiple=Decimal(str(row['turnover']))/turn
    for label,value in [('盘中量比',ratio),('换手率倍数',multiple)]:
        shown=Decimal(row['screen'].split(label+' ')[1].split(' ')[0])
        assert abs(value-shown)<=Decimal('0.000000501')


def public_signals(folder,start,end):
    records=[]
    for path in folder.rglob('*.json'):
        raw=path.read_bytes()
        item=json.loads(raw)
        row=item['evidence']['inputs']['metrics'].get('opportunityRadar')
        if not row or row.get('publicMarketDiscovery') is not True or not start<=item['recordedAt']<=end:continue
        record={key:row.get(key) for key in ('code','revision','kind','firstQuoteAt','lastConfirmedAt','confirmedQuote')}
        record.update(recordedAt=item['recordedAt'],sha256=sha256(raw).hexdigest(),
                      score=(row.get('scoreReview') or {}).get('value'),
                      ruleIds=[r['id'] for r in row.get('strategyEvidence',[])])
        records.append(record)
    return sorted(records,key=lambda r:(r['recordedAt'],r['code'],r['revision']))


def reduce_window(report,verification,folder):
    raw=report.read_bytes()
    data=json.loads(raw)
    audit=json.loads(verification.read_bytes())
    assert audit['rawSHA256']==sha256(raw).hexdigest()
    assert data['live'] is True and not data.get('partial') and data['start']<data['end']
    day,window=data['session']
    for at in (data['start'],data['end']-1):
        stamp=datetime.fromtimestamp(at/1000,ZONE)
        assert stamp.date().isoformat()==day and stamp.weekday()<5
        minute=stamp.hour*60+stamp.minute
        assert (570<=minute<690 and window=='morning-continuous-window' or
                780<=minute<897 and window=='afternoon-continuous-window')
    dates={s['snapshotVersion'] for s in audit['scans']}
    assert dates and all(s['listings']['day']==day and s['replay']['expiredGranted']==0 for s in audit['scans'])
    result={k:audit[k] for k in ('rawSHA256','scans','storageChanges','batchScreens','focusScreens','emptyPairedWindow',
             'focusOverruns','poolGaps') if k in audit}
    for key in ('session','start','end','live','errors','unverified','nominationScreens','recomputeScreens',
                'recomputeGaps','poolScreens','switchViews','volumeViews','switchObservations','radarScreens'):
        if key in data:result[key]=data[key]
    result['verifiedByCollector']=sorted(data['evidence'])
    for row in data.get('volumeViews',[]):verify_volume(row,day)
    for screen in data.get('nominationScreens',[]):
        assert screen['observedVersion'] in dates
        c=screen.get('confirmation')
        if c:assert c['nominated']==c['pending']+c['withdrawn']+c['admitted']
    if folder:
        assert folder.is_dir()
        result['publicRadar']=public_signals(folder,data['start'],data['end'])
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    for key in ('report','verification','output'):parser.add_argument(key,type=Path)
    parser.add_argument('--public-radar',type=Path)
    args=parser.parse_args()
    result=reduce_window(args.report,args.verification,args.public_radar)
    with args.output.open('x') as output:
        json.dump(result,output,ensure_ascii=False,indent=2)
        output.write('\n')

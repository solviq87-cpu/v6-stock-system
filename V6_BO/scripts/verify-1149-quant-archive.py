"""Cross-check 23 Dec PM POST observations against the original publication, without replay."""
import hashlib
import json
from pathlib import Path
import runpy
import subprocess
import sys

HERE=Path(__file__).resolve().parent
probe=runpy.run_path(str(HERE/'verify-1149-intraday.py'))


def check(condition,reason):
    if not condition:
        raise ValueError(reason)


def audit(root):
    report=(root/'report.json').read_bytes()
    digest=hashlib.sha256(report).hexdigest()
    original=json.loads((HERE.parents[1]/'docs/validation/fayo-1149-pm-20261223.json').read_bytes())
    check(digest==original['reportSHA256'],'report')
    batches=[]
    for gap in json.loads(report)['recomputeGaps']['FD191']:
        post=gap.get('postReceipt')
        if not post:continue
        raw=post['raw']
        path=root/f"stocks-{raw['stockSnapshotAt']}.json"
        source=path.read_bytes()
        snap=json.loads(source)
        subprocess.run(['node','-e',"""
            const snapshot=JSON.parse(require('fs').readFileSync(0,'utf8'));
            const version=require('./src/server/market-snapshot-runtime').snapshotVersionOf(snapshot);
            if(version!==snapshot.snapshotVersion)process.exit(1);
        """],input=source,cwd=HERE.parent,check=True)
        check(snap['snapshotVersion']==gap['version']==raw['stockSnapshotVersion'] and post['sameBatch']
              and snap['at']==raw['stockSnapshotAt']<=raw['asOf']<=post['observedAt']==gap['at'],'batch')
        rows=post['records']
        fields=probe['visible_post_fields'](raw,rows,post['readout'])
        check(fields==post['fieldComparisons'] and all(fields.values()),'summary')
        cards={c['code']:c for c in post['rendered']}
        market={r['code']:r for r in snap['rows']}
        check(len(market)==len(snap['rows']) and len(cards)==len(post['rendered'])==len(rows)>0
              and {v['code'] for v in rows}==cards.keys(),'membership')
        for item in rows:
            src=market[item['code']]
            card=cards[item['code']]
            check(all(src[k]==item[k] for k in ('price','quoteAt','quoteSource'))
                  and item['quoteAt']<=snap['at']<=item['quoteAt']+600000,'input')
            check(item['hitIds'] and item['hitIds']==[h['id'] for h in item['hit']]
                  and card['visible'] and card['record']==item['price']
                  and card['reasons']==[h['text'] for h in item['hit']],'display')
            check(card['current'] is None and item['canNotify'] is False and item['canTrade'] is False
                  and item['quoteUse']=='base-research-only','scope')
        batches.append(dict(width=gap['width'],at=snap['at'],version=gap['version'],rows=len(rows),
                            count=raw['count'],fields=sorted(fields),snapshotSha256=hashlib.sha256(source).hexdigest(),
                            recordedBodySha256=post['bodySha256'],observedAt=gap['at']))
    check(len({b['version'] for b in batches})==len(batches)==3,'publications')
    return dict(reportSHA256=digest,batches=batches,instantVerified=False,
                limits='仅原始390视口与行情输入、记录价、原因及回执字段。未重算评分，未取得1440同批或独立即时价。')


if __name__=='__main__':
    print(json.dumps(audit(Path(sys.argv[1])),ensure_ascii=False,indent=2))

"""16/17/22: compare the two changed research predicates with exact source decimals."""
import gzip
import hashlib
import json
from fractions import Fraction
from pathlib import Path
import subprocess

root=Path(__file__).resolve().parents[2]
source=root/'docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz'
history=root/'V6_BO/docs/validation/digital-twin-20261211'
def digest(b):return hashlib.sha256(b).hexdigest()


def exact(rows):
    b=rows[-1]
    o,c,l,h=[b[k] for k in ('open','close','low','high')]
    body=abs(c-o)
    small=h>l and body/(h-l)<=Fraction(35,100)
    bottom,top=min(o,c)-l,h-max(o,c)
    short=max(body,Fraction(1,1000))
    long=max(2*body,Fraction(1,1000))
    direction=rows[-2]['close']-rows[-7]['close']
    return [small and direction>0 and bottom<=short and top>=long,
            small and direction<0 and top<=short and bottom>=long]


def verify():
    if not __debug__:raise RuntimeError('assertions required')
    raw=gzip.decompress(source.read_bytes())
    assert digest(raw)=='2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67'
    data=json.loads(raw,parse_float=Fraction)['data']
    bars=data['bars']
    boundary=json.loads((history/'risk-pattern-window-boundary-review.json').read_bytes())
    old=(history/'risk-pattern-window-baseline-result.json').read_bytes()
    independent=(history/'risk-pattern-window-baseline-independent.json').read_bytes()
    assert digest(old)==boundary['sourceResultSha256'] and digest(independent)==boundary['sourceIndependentSha256']
    previous=json.loads(old)['actual']['rows']
    diffs=json.loads(independent)['differences']
    assert len(bars)==len(previous)==120
    engine=(root/'V6_BO/src/strategy/a-share-patterns.js').read_bytes()
    assert engine==(root/'V6_WEB/src/vendor/a-share-patterns.js').read_bytes()
    current=json.loads(subprocess.check_output(['node','-e',"""
      const {bars,symbol}=JSON.parse(require('fs').readFileSync(0,'utf8')).data;
      const {detectPatterns}=require('./V6_BO/src/strategy/a-share-patterns');
      console.log(JSON.stringify(bars.slice(6).map((_,i)=>{
        const {checks}=detectPatterns({symbol,bars:bars.slice(0,i+7)});
        return ['shooting_star','hammer_rebound'].map(id=>checks.find(c=>c.id===id).status);
      })));
    """],input=raw,cwd=root))
    assert len(current)==len(bars)-6
    changes=[]
    for n,states in enumerate(current,7):
        row=previous[n-1]
        assert bars[n-1]['date']==row['date'] and bars[n-1]['knownAt']==row['sourceFirstKnownAt']
        expected=['matched' if v else 'not_matched' for v in exact(bars[:n])]
        assert states==expected,(n,states,expected)
        old_star=next(s['state'] for s in row['predicateStates'] if s['id']=='pattern/shooting-star')
        if old_star!=states[0]:
            changes.append(dict(type='predicate-state',date=row['date'],id='pattern/shooting-star',
                                expected=states[0],actual=old_star))
    assert changes==[d for d in diffs if d['type']=='predicate-state'] and len(changes)==1
    return dict(symbol=data['symbol'],rawSha256=digest(raw),engineSha256=digest(engine),prefixes=len(current),
                exactChecks=len(current)*2,disagreements=0,oldDifferences=len(diffs),oldPredicateDifferences=changes,
                scope='仅重核两个研究谓词。保留旧统计和失败，未重跑五期限分组，未验证盘中竞价或收益。')


if __name__=='__main__':print(json.dumps(verify(),ensure_ascii=False,indent=2))

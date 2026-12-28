"""MD12. Two delayed Tencent deliveries and separate fault injection on a disposable instance."""
import json
import os
from pathlib import Path
import re
import subprocess
from unittest.mock import patch
from verify_brief58 import main,local_pair,expect
from verify_continuity144 import prepare as archived


def prepare(launch):
    assets = Path(os.environ['FAYO_DATA_ROOT'])
    original = subprocess.Popen

    def start(cmd,*args,**kwargs):
        if cmd == ['node','server.js']:
            directory=Path(kwargs['cwd'])
            first=json.loads((assets/'fayo-quotes/quotes.json').read_text())
            later=json.loads((assets/'fayo-history/2026-12-18.json').read_text())['snapshot']['stocks']
            rows=[]
            for row in first:
                other=next(q for q in later if q['code']==row['code'])
                assert row['receivedAt']<other['receivedAt'] and dict(row,receivedAt=other['receivedAt'],pctChange=row['pct'])==other
                assert row['canTrade'] is False and row['canNotify'] is False
                rows.extend([row,other])
            (directory/'delayed.json').write_text(json.dumps(rows))
            with (directory/'server.js').open('a') as f:
                f.write("""
;{
 const duplicateRows=JSON.parse(require('fs').readFileSync('delayed.json'));
 const {latestQuote}=require('./src/core/stock-measurements');
 const receipt=[];
 const codes=new Set(duplicateRows.map(q=>q.code));
 for(const code of codes){
  const pair=duplicateRows.filter(q=>q.code===code);
  const selected=latestQuote(pair,code,Date.now());
  if(!selected||selected!==pair[1]||latestQuote([...pair].reverse(),code,Date.now())!==selected)
   throw Error('duplicate selection depends on receipt order');
  receipt.push({code,quoteAt:selected.quoteAt,received:pair.map(q=>q.receivedAt),price:selected.price});
 }
 // Negative controls never written to the source archives. Preserve source clocks.
 S.stocks=duplicateRows.flatMap(q=>{
  if(q.code!=='600519'||q!==duplicateRows.find(r=>r.code===q.code))return [q];
  return [{...q,volume:q.volume+1},{...q,volume:null}];
 });
 const mark=paperPrices();
 require('fs').writeFileSync('observed-marks.json',JSON.stringify({receipt,marks:[...mark],rejected:[...mark.valuationRejections]}));
}
""")
        return original(cmd,*args,**kwargs)

    def wrapped(*args,**kwargs):
        with patch.object(subprocess,'Popen',start):
            return archived(launch)(*args,**kwargs)
    return wrapped


def verify(browser,base,password,root):
    results=json.loads((root/'observed-marks.json').read_text())
    assert results['marks']==[] and len(results['rejected'])==3
    assert all(r['reason']=='invalid-or-observation-only-source' for _,rows in results['rejected'] for r in rows)
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    checks=[]
    for page,key,role in [(edit,token,'edit'),(view,visitor,'view')]:
        page.set_default_timeout(15000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/pulse/stock')
        drawer=page.get_by_role('dialog',name='股票研究面板')
        for code in ('600519','000001'):
            page.get_by_role('button',name='查找证券',exact=True).click()
            page.get_by_role('searchbox',name='搜索股票与工作空间').fill(code)
            with page.expect_response(lambda r:'/api/kline?' in r.url and 'code='+code in r.url and 'n=240' in r.url and 'minute' not in r.url) as response:
                page.get_by_role('button',name=re.compile(code+'$')).click()
            body=response.value.json()
            proof=drawer.locator('[data-stock-conflict]')
            if code=='600519':
                assert not body.get('currentQuote') and body.get('quoteReview',{}).get('conflictFields')==['volumeShares'],(role,code,body.get('error'),body.get('quoteReview'))
                review=body['quoteReview']
                expect(drawer).to_contain_text('同一报价时点冲突')
                proof.locator('summary').click()
                for r in review['observations']:
                    expect(proof).to_contain_text('成交量（股） '+str(r['volumeShares']))
                checks.append(dict(role=role,controlledCode=code,display=proof.inner_text(),stamp=review['quoteAt']))
            else:
                q=body['currentQuote']
                assert q['price']==11.7 and not q['canTrade'] and not q['canNotify']
                expect(drawer).to_contain_text('000001')
                expect(proof).to_be_hidden()
                expect(drawer).not_to_contain_text('同一报价时点冲突')
                checks[-1].update(switched=code,duplicatePrice=q['price'])
            drawer.get_by_role('button',name='关闭股票研究面板').click()
    assert not events.read_text()
    return dict(results,live=False,source='tencent delayed 2026-12-18',control='600519 first volume +1 lot followed by sparse repeat',checks=checks,pushCalls=0)


if __name__=='__main__':
    main(verify,prepare)

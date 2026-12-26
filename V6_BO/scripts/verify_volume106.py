"""MD21. Real close packet unit checks only, no order or tick certification."""
import json,re,os,subprocess
from pathlib import Path
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    state=wait_for_scan(editor,base,token)
    meta=state['closeScan']
    day=meta['day']
    data=Path(os.environ['FAYO_DATA_ROOT'])
    originals=json.loads((data/'fayo-history'/(day+'.json')).read_text())['snapshot']['stocks']
    by_code={r['code']:r for r in originals}
    assert len(originals)==len(by_code)==meta['counts']['observed']
    amounts=json.loads(subprocess.check_output(['node','-e',"""
const {executionVolume}=require('./src/core/paper-input-provenance');
const rows=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
process.stdout.write(JSON.stringify(rows.map(executionVolume)));
"""],input=json.dumps(originals).encode(),cwd=Path(__file__).resolve().parents[1]))
    counts={}
    examples={}
    for row,m in zip(originals,amounts,strict=True):
        code=row['code']
        unit='shares' if code.startswith(('688','689')) else 'lots'
        assert row['volumeUnit']==unit and row['quoteSource']=='tencent' and row['canTrade'] is False
        count=counts.setdefault(unit,dict(total=0,nonpositiveOrMissing=0,converted=0,paired=0,exact=0,rounded=0,different=0))
        count['total']+=1
        if not row['volume'] or row['volume']<0:
            assert m is None
            count['nonpositiveOrMissing']+=1
            continue
        assert m['rawUnit']==unit and m['value']==row['volume']*(1 if unit=='shares' else 100)
        count['converted']+=1
        file=data/'ths1149'/(code+'.json')
        if not file.exists():continue
        ths=json.loads(file.read_text())
        bar=ths['rows'][-1]
        if bar['date']!=day or ths['code']!=code or ths['src']!='ths':continue
        shares=bar.get('reportedVolumeShares')
        if not isinstance(shares,int):continue
        count['paired']+=1
        diff=abs(m['value']-shares)
        count['exact' if not diff else 'rounded' if unit=='lots' and diff<=50 else 'different']+=1
        if code in ['688001','000001']:
            examples[code]=dict(raw=m['rawValue'],unit=unit,quoteShares=m['value'],thsShares=shares)
    print(counts,examples,flush=True)
    pages=[]
    expect.set_options(timeout=15000)
    for p,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        for code in ['688001','000001']:
            p.goto(base+'/nova/index.html#/pulse/stock')
            p.get_by_role('button',name='查找证券',exact=True).first.click()
            dlg=p.get_by_role('dialog',name='全局搜索')
            dlg.get_by_role('searchbox').fill(code)
            with p.expect_response(lambda r:'/api/kline?' in r.url and code in r.url and 'snapshot=' in r.url) as read:
                dlg.get_by_role('button',name=re.compile(code+'$')).click()
            payload=read.value.json()
            assert payload['closeSnapshotId']==meta['snapshotId'] and payload['code']==code
            drawer=p.get_by_role('dialog',name='股票研究面板')
            chart=drawer.locator('[data-chart-period=day] .fy-candle-inspector')
            expect(chart.locator('.fy-candle-date')).to_contain_text(day)
            shown=chart.locator('[data-candle-field=shares] strong').inner_text()
            print(role,code,shown,flush=True)
            assert str(examples[code]['thsShares']) in shown.replace(',','')
            pages.append(dict(code=code,role=role,shown=shown,width=p.viewport_size['width']))
            p.reload()
    assert not events.read_text()
    return dict(day=day,snapshot=meta['snapshotId'],counts=counts,examples=examples,pages=pages,ticksVerified=False,live=False,notifications=0)

if __name__=='__main__':main(verify,prepare)

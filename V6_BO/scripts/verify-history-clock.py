"""SYS40. Start with only the original stock observation, never a seeded chart."""
import json,math,runpy,sys,shutil
from pathlib import Path
from verify_brief58 import main,local_pair,expect
from verify_cache58 import open_research_card
helpers=runpy.run_path(str(Path(__file__).with_name('verify-scan-clocks.py')))
sha=helpers['sha']

def verify(browser,base,password,root):
    src=Path(sys.argv[2])
    code='600884'
    dest=root/'observations'
    shutil.copytree(src,dest,dirs_exist_ok=True)
    file,=(dest/code).glob('*/000001.json')
    record=json.loads(file.read_bytes())
    digest=record['observationHash']
    stock=record['stock']
    bars=stock['bars']
    at=stock['observedAt']
    day=bars[-1]['date']
    assert day=='2026-12-21' and len(bars)==120 and stock['provider']=='sina'
    assert all(b['firstObservedAt']==b['priceKnownAt']==at for b in bars)
    raw,=dest.rglob(record['context']['rawEvidence']['sha256']+'.json')
    assert sha(raw.read_bytes())==raw.stem
    rows=json.loads(raw.read_bytes())['result']['data']
    assert len(rows)==len(bars)
    for row,b in zip(rows,bars):
        assert row['day']==b['date'] and all(float(row[k])==b[k] for k in ['open','high','low','close','volume'])
    from datetime import datetime,timezone,timedelta
    local=timezone(timedelta(hours=8))
    observed=datetime.fromtimestamp(at/1000,local)
    assert (observed.hour,observed.minute)>=(15,10) and observed.date().isoformat()==day
    assert all(b['date']<day for b in bars[:-1])
    expected=dict(total=120,onTime=1,late=119,unverified=0,replay=0)
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    (root/'wash-events').write_text('')
    views=[]
    for width in (1440,390):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=950),
                              has_touch=width==390,is_mobile=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        open_research_card(page,base,width,'C30','原策略同条件回放')
        bench=page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading',name='历史实验',exact=True))
        bench.get_by_text('补充自己的历史资料（可选）',exact=True).click()
        bench.get_by_label('档案证券代码（导入文件优先）').fill(code)
        posts=[]
        page.on('request',lambda r:posts.append(r.url) if r.method=='POST' and '/api/research/' in r.url else None)
        with page.expect_response(lambda r:'/api/research/automatic-evidence?symbol='+code in r.url) as response:
            bench.get_by_role('button',name='查看本期历史数据',exact=True).click()
        x=response.value.json()['result']
        assert x['stock']['bars']==bars and not x.get('history')
        assert x.get('historyAudit')==expected,x.get('historyAudit')
        note='当日已知 1 根，事后取得 119 根，待核验 0 根，连续可回放 0 根'
        expect(bench.get_by_text(note).first).to_be_visible()
        bench.get_by_role('button',name='运行完整实验',exact=True).click()
        status='未取得当时已知的连续历史，未运行。'
        expect(bench.get_by_text(status,exact=True)).to_be_visible()
        assert not posts,posts
        views.append(dict(width=width,note=note,status=status,researchPosts=len(posts)))
        page.close()
    return dict(entry='C30',code=code,day=day,observedAt=at,views=views,audit=expected,
                rawHash=raw.stem,observationHash=digest,physicalDevice=False)
if __name__=='__main__':main(verify)

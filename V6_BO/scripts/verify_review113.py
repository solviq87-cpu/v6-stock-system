"""REVIEW01/06/07. Independently compare public breadth, label membership and height rank."""
import json,os,re,shutil,unicodedata
from collections import defaultdict
from pathlib import Path
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def retained(launch):
    def start(directory,*args,**kwargs):
        file=directory/'data/shortline-research/research.json'
        file.parent.mkdir(mode=0o700,parents=True)
        shutil.copy(Path(os.environ['FAYO_DATA_ROOT'])/'candidate/data/shortline-research/research.json',file)
        return prepare(launch)(directory,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    state=wait_for_scan(editor,base,token)
    scan=state['closeScan']
    day=scan['day']
    b=state['localCloseBreadth']
    quotes=json.loads((Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(day+'.json')).read_text())['snapshot']['stocks']
    assert (b['adv'],b['dec'],b['flat'])==tuple(sum((q['pct']>0)-(q['pct']<0)==d for q in quotes) for d in [1,-1,0])
    assert b['observed']==len(quotes)==b['adv']+b['dec']+b['flat']
    assert b['amountYuan']==sum(q['amount'] for q in quotes)
    original=json.loads(Path(os.environ['V6_REVIEW_POOL_FILE']).read_text())['result']
    levels={r['symbol']:r['consecutiveLimits'] for r in original['sealed']['records']}
    labels=defaultdict(set)
    for row in original['reasons']:
        assert row['source']=='同花顺涨停聚焦'
        for tag in re.split('[+＋、|]',row['text']):
            value=unicodedata.normalize('NFKC',tag.strip())
            label={'AI算力':'算力','芯片':'半导体'}.get(value,value)
            labels[label].add(row['code'])
    paths=[]
    errors=[]
    expect.set_options(timeout=18000)
    for p,role,key,target in [(editor,'edit',token,'REVIEW06'),(viewer,'view',visitor,'REVIEW07')]:
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        def directory(tag):
            p.goto(base+('/' if role=='edit' else '/m'))
            p.locator('button[data-go=review]:visible').first.click()
            p.locator('#view-review [data-pool-review='+tag+']').click()
        directory('REVIEW01')
        panel=p.get_by_role('region',name='原涨停池收盘核对')
        daily=panel.locator('[data-review-snapshot="'+scan['snapshotId']+'"]')
        expect(daily).to_be_visible()
        for label,field in [('上涨','adv'),('下跌','dec'),('平盘','flat')]:
            expect(daily).to_contain_text(label+' '+str(b[field]))
        expect(daily).to_contain_text(str(scan['shanghai']['close']))
        expect(daily).to_contain_text(format(b['amountYuan']/1e8,',.2f'))
        print('daily',daily.inner_text()[:133],flush=True)
        with p.expect_response(lambda r:'/api/close-review-evidence?view=paired' in r.url) as res:
            directory(target)
        g=res.value.json()['result']['groups']
        assert {t['name']:set(t['codes']) for t in g['themes']}==dict(labels)
        assert [t['strength'] for t in g['themes']]==sorted(map(len,labels.values()),reverse=True)
        assert {x['code']:x['score'] for x in g['leaders']}==levels
        assert [x['score'] for x in g['leaders']]==sorted(levels.values(),reverse=True)
        expect(panel.locator('[data-review-pool='+target+']')).to_have_attribute('open','')
        themes=panel.locator('[data-review-pool=REVIEW06]')
        leaders=panel.locator('[data-review-pool=REVIEW07]')
        if role=='view':
            themes.locator(':scope > summary').click()
            expect(themes.get_by_role('button',name='核对两日同花顺题材')).to_have_count(0)
        else:
            with p.expect_response(lambda r:'/api/shortline?scope=close' in r.url) as result:
                themes.get_by_role('button',name='核对两日同花顺题材').click()
            comparison=result.value.json()['themeComparison']
            expect(themes.locator('tbody tr')).to_have_count(len(comparison['rows']))
            frames=json.loads((root/'data/shortline-research/research.json').read_text())['state']['market']
            counts={}
            for frame in frames:
                if frame['date'] not in [day,scan['priorDay']]:
                    continue
                pool=next(x for x in frame['structurePools'] if x['provider']=='ths-backfill')
                members=counts[frame['date']]=defaultdict(set)
                for x in pool['sealed']:
                    for t in x['refs']:
                        if t['kind']=='theme':
                            members[t['name']].add(x['code'])
            for r in comparison['rows']:
                cur,prev=counts[day][r['name']],counts[scan['priorDay']][r['name']]
                assert (r['today'],r['prior'],set(r['continued']))==(len(cur),len(prev),cur&prev)
            leaders.locator(':scope > summary').click()
        expect(themes.locator('[data-theme-count]')).to_have_count(len(labels))
        texts=leaders.locator('[data-leader-code]').all_inner_texts()
        assert len(texts)==len(levels)
        for text,x in zip(texts,g['leaders'],strict=True):
            assert x['code'] in text and str(x['score'])+' 板' in text
            for v in x['roles']:
                assert v['basis'] in text and v['theme'] in text and x['code'] in labels[v['theme']]
        one=next(x for x in g['leaders'] if x['roles'])
        leaders.get_by_role('button',name=re.compile('^'+one['code'])).click()
        expect(p.get_by_role('heading',name=re.compile(one['code']+'$')).first).to_be_visible()
        paths.append(dict(role=role,width=p.viewport_size['width'],focus=target,opened=one['code']))
    assert not errors and not events.read_text(),errors
    return dict(snapshot=scan['snapshotId'],market=scan['market'],amount=b['amountYuan'],index=scan['shanghai'],
                sectors=scan['sectorLeaders'],groups=g,comparison=comparison,paths=paths,notifications=0)

if __name__=='__main__':main(verify,retained)

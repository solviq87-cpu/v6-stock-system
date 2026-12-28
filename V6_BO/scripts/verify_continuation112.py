"""REVIEW04 and REVIEW05. Read preserved native pools without initiating another capture."""
import hashlib,json,os,shutil,re,sys
from pathlib import Path
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    report=json.loads(Path(os.environ['V6_REVIEW_POOL_FILE']).read_text())['result']
    archive_only='--archive-only' in sys.argv
    scan=None if archive_only else wait_for_scan(editor,base,token)['closeScan']
    day=report['day'] if archive_only else scan['day']
    raw={}
    for kind in ['down','yesterday']:
        source=Path(os.environ['FAYO_REVIEW_PACKETS'])/(day+'.'+kind+'.json')
        raw[kind]=json.loads(source.read_text())
        shutil.copy(source,root/'data/close-review-reports'/source.name)
    levels={x['symbol']:x['consecutiveLimits'] for x in report['sealed']['records']}
    rows=json.loads((Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(day+'.json')).read_text())['snapshot']['stocks']
    quotes={q['code']:q for q in rows}
    if archive_only:
        sessions=json.loads((root/'config/research-calendar-2026.json').read_text())['sessions']
        prior=max(r['date'] for r in sessions if r['open'] and r['date']<day)
    else:
        prior=scan['priorDay']
    paths=[]
    errors=[]
    expect.set_options(timeout=15000)
    for p,role,key,target in [(editor,'edit',token,'REVIEW04'),(viewer,'view',visitor,'REVIEW05')]:
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+('/' if role=='edit' else '/m'))
        p.locator('button[data-go=review]:visible').first.click()
        with p.expect_response(lambda r:'/api/close-review-evidence?view=paired' in r.url) as res:
            p.locator('#view-review [data-pool-review='+target+']').click()
        pair=res.value.json()['result']
        s=pair['supplement']
        assert pair['day']==day and s['yesterday']['promotion']['previousDay']==prior
        assert pair['historicalOnly'] and not pair['canTrade'] and not pair['canNotify']
        assert pair['sealed']==len(levels) and pair['broken']==len(report['broken']['records'])
        assert len(pair['items'])==pair['sealed']+pair['broken']
        for row in pair['items']:
            q=quotes[row['code']]
            assert row['price']==q['price'] and row['quoteAt']==q['quoteAt'] and row['name']==q['name']
        panel=p.get_by_role('region',name='原涨停池收盘核对')
        expect(panel.locator('[data-review-pool='+target+']')).to_have_attribute('open','')
        for kind,tag in [('down','REVIEW04'),('yesterday','REVIEW05')]:
            group=panel.locator('[data-review-pool='+tag+']')
            if tag!=target:
                group.locator(':scope > summary').click()
            d=raw[kind]['packet']['j']['data']
            assert s[kind]['packetHash']==raw[kind]['digest'] and s[kind]['count']==d['tc']==len(d['pool'])
            expect(group).to_contain_text(raw[kind]['digest'][:12])
            if kind=='yesterday':
                for t in s[kind]['promotion']['stages']:
                    members=[x for x in d['pool'] if x['ylbc']==t['level']]
                    promoted=[x for x in members if x['p']==x['ztp']]
                    assert len(members)==t['total'] and len(promoted)==t['promoted']
                    assert all(levels[x['c']]==t['level']+1 for x in promoted)
                    item=group.locator('[data-stage="'+str(t['level'])+'"] summary')
                    expect(item).to_contain_text(str(len(promoted))+'/'+str(len(members)))
                    item.click()
            selector='data-down-code' if kind=='down' else 'data-prior-code'
            rendered=group.locator('['+selector+']').evaluate_all('(nodes,k)=>Object.fromEntries(nodes.map(n=>[n.getAttribute(k),n.innerText]))',selector)
            assert len(rendered)==d['tc']
            for x in d['pool']:
                text=rendered[x['c']]
                assert x['n'] in text and quotes[x['c']]['price']==x['p']/1000
                if kind=='down':
                    assert x['hybk'] in text and '连续跌停 '+str(x['days'])+' 天' in text
                else:
                    assert ('未晋级' in text)==(x['p']!=x['ztp'])
        code='000656' if role=='edit' else '002045'
        if archive_only:
            code=raw['down' if role=='edit' else 'yesterday']['packet']['j']['data']['pool'][0]['c']
        panel.locator(('[data-down-code' if role=='edit' else '[data-prior-code')+'="'+code+'"] button').click()
        expect(p.get_by_role('heading',name=re.compile(code+'$')).first).to_be_visible()
        paths.append(dict(role=role,width=p.viewport_size['width'],target=target,opened=code))
    assert not errors and not events.read_text(),errors
    if archive_only:
        def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
        return dict(day=day,prior=prior,paths=paths,marketSHA256=sha(Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(day+'.json')),
            reportSHA256=sha(os.environ['V6_REVIEW_POOL_FILE']),poolReceivedAt=pair['poolReceivedAt'],
            sealed=pair['sealed'],broken=pair['broken'],checked=len(pair['items']),
            down=s['down']['count'],priorCount=s['yesterday']['count'],stages=s['yesterday']['promotion']['stages'],
            packetHashes={k:s[k]['packetHash'] for k in raw},historicalOnly=True,notifications=0)
    return dict(snapshot=scan['snapshotId'],day=day,paths=paths,supplement=s,notifications=0)

if __name__=='__main__':main(verify,prepare)

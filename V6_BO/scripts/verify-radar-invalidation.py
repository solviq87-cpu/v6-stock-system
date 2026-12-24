"""18.a / SYS06. Original archived signal transitions, never infer a limit path."""
import hashlib,json
from verify_radar191 import cutoff,local_pair,main,prepare,expect
from verify_momentum200 import replay_at


def verify(browser,base,password,root):
    edit,view,key,visitor,origin,_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    latest={}
    pairs={}
    files=sorted((root/'data/signal-evidence').glob('*/*/*.json'))
    for file in files:
        raw=file.read_bytes()
        record=json.loads(raw)
        r=record['evidence']['inputs']['metrics']['opportunityRadar']
        assert r['publicMarketDiscovery'] is True and r['observedAt']<=record['recordedAt']<=cutoff
        code=r['code']
        if latest.get(code,{}).get('revision',0)<r['revision']:
            latest[code]=r
        if r['kind']!='invalid':
            continue
        a,b=r['history'][-2:]
        assert a['kind']=='observed' and b['kind']=='invalid' and 'invalidated' in b['eventTypes']
        assert a['revision']+1==b['revision']==r['revision'] and a['signalId']==b['signalId']
        assert a['quoteAt']<b['quoteAt'] and a['at']<b['at']==r['observedAt']
        assert all(0<=e['at']-e['quoteAt']<=15000 for e in (a,b))
        assert (code,b['revision']) not in pairs
        pairs[code,b['revision']]=dict(code=code,revision=b['revision'],elapsedMs=b['at']-a['at'],
                                       sourceSha256=hashlib.sha256(raw).hexdigest())
    assert pairs
    paths=[]
    for page,role,token in [(edit,'edit',key),(view,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.clock.set_fixed_time((cutoff+60000)/1000)
        page.goto(base+'/nova/index.html#/opportunities/intraday',wait_until='domcontentloaded')
        radar=page.request.get(base+'/api/state',headers=dict(origin,Authorization='Bearer '+token)).json()['opportunityRadar']
        rows={r['code']:r for r in radar['items']}
        print(role,radar['day'],len(rows),len(latest),len(pairs),flush=True)
        assert rows.keys()==latest.keys() and not radar['error']
        panel=page.locator('[data-opportunity-radar]').first
        expect(panel.locator('[data-radar-code]')).to_have_count(len(rows),timeout=15000)
        shown={}
        for code,row in sorted(rows.items()):
            assert not row['currentValid'] and row['revision']==latest[code]['revision']
            card=panel.locator('[data-radar-code="'+code+'"]')
            label=card.get_by_text('依据、条件与跟踪历史',exact=True)
            if not label.locator('..').evaluate('el=>el.open'):
                label.click()
            observed=card.get_by_text('同一信号相邻记录',exact=False)
            matches=[p for (symbol,rev),p in pairs.items() if symbol==code]
            if not matches:
                expect(observed).to_have_count(0)
                continue
            pair=max(matches,key=lambda v:v['revision'])
            expect(observed).to_be_visible()
            expect(observed).to_contain_text('间隔 '+str(pair['elapsedMs'])+' 毫秒')
            shown[code]=pair['revision']
        paths.append(dict(width=page.viewport_size['width'],role=role,shown=shown))
    assert not events.read_text()
    return dict(day=radar['day'],cutoff=cutoff,files=len(files),symbols=len(latest),
                transitions=list(pairs.values()),paths=paths,live=False,limitPathVerified=False,pushCalls=0)


if __name__=='__main__':
    assert cutoff
    main(verify,lambda original:replay_at(original,cutoff,prepare))

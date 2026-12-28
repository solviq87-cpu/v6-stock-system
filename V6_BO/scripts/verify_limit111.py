"""REVIEW02/03/05. Verify the same provider pair from both historical entry points."""
import hashlib,json,os,re,sys
from pathlib import Path
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=None if '--archive-only' in sys.argv else wait_for_scan(editor,base,token)['closeScan']
    original=json.loads(Path(os.environ['V6_REVIEW_POOL_FILE']).read_text())['result']
    day=scan['day'] if scan else original['day']
    assert original['day']==day and original['poolPair']['compatible']
    source={r['symbol']:r for k in ['sealed','broken'] for r in original[k]['records']}
    rows=json.loads((Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(day+'.json')).read_text())['snapshot']['stocks']
    quotes={q['code']:q for q in rows}
    paths=[]
    errors=[]
    expect.set_options(timeout=18000)
    for p,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        target='REVIEW02' if role=='edit' else 'REVIEW03'
        def directory(review):
            p.goto(base+('/' if role=='edit' else '/m'))
            p.locator('button[data-go=review]:visible').first.click()
            p.locator('#view-review [data-pool-review='+review+']').click()
            p.wait_for_url('**/nova/index.html#/pulse/review-details?focus='+review)
        with p.expect_response(lambda r:'/api/close-review-evidence?view=paired' in r.url) as res:
            directory(target)
        panel=p.get_by_role('region',name='原涨停池收盘核对')
        expect(panel.locator('[data-review-pool='+target+']')).to_have_attribute('open','')
        panel.locator('[data-review-pool='+target+'] summary').click()
        pair=res.value.json()['result']
        assert pair['day']==day and pair['historicalOnly'] and not any(pair[k] for k in ('canTrade','canNotify','decisionUsable','intradayTimeVerified','fullMarketVerified'))
        assert pair['sealed']==len(original['sealed']['records']) and pair['broken']==len(original['broken']['records'])
        assert pair['sealRate']==pair['sealed']/len(source)
        expect(panel).to_contain_text(f"封板率 {pair['sealed']}/{len(source)}")
        assert len(pair['items'])==len(source)
        reasons={r['code']:r for r in original['reasons']}
        for x in pair['items']:
            code=x['code']
            raw=source[code]
            assert quotes[code]['price']==x['price']==raw['price']
            assert x['firstSealTime'].replace(':','')==raw['firstSealTime']
            assert x['breakCount']==raw['breakCount'] and x['limitUpDays']==raw.get('consecutiveLimits')
            if x['limitUp']:
                assert x['reason']['text']==reasons[code]['text']
                assert x['lastSealTime'].replace(':','')==raw['lastSealTime'] and x['sealedFundsCny']==raw['sealedFundsCny']
            else:
                assert x['limitUpPrice']==raw['limitUpPrice']
        for n,kind in [('02','sealed'),('03','broken')]:
            group=panel.locator('[data-review-pool=REVIEW'+n+']')
            group.locator(':scope > summary').click()
            texts=group.locator('article').all_inner_texts()
            assert len(texts)==len(original[kind]['records'])
            for text,r in zip(texts,original[kind]['records'],strict=True):
                assert r['symbol'] in text and r['name'] in text and '开板 '+str(r['breakCount']) in text
                assert r['firstSealTime'] in text.replace(':','')
                if kind=='sealed':
                    assert reasons[r['symbol']]['text'] in text
            group.locator(':scope > summary').click()
        ladder=panel.locator('[data-review-pool=REVIEW05]')
        if role=='view':
            directory('REVIEW05')
            expect(ladder).to_have_attribute('open','')
        else:
            ladder.locator(':scope > summary').click()
        for t in pair['tiers']:
            height=t['boards']
            codes=[r['symbol'] for r in original['sealed']['records'] if r['consecutiveLimits']==height]
            actual=ladder.locator('[data-review-level="'+str(height)+'"] button').all_inner_texts()
            assert [s[:6] for s in actual]==codes==t['codes']
        code=pair['tiers'][0]['codes'][0]
        ladder.get_by_role('button',name=re.compile('^'+code)).click()
        expect(p.get_by_role('heading',name=re.compile(code+'$')).first).to_be_visible()
        paths.append(dict(role=role,entry='/' if role=='edit' else '/m',focus=target,ladderLink=role=='view',width=p.viewport_size['width'],opened=code))
        print(paths[-1],flush=True)
    assert not errors and not events.read_text(),errors
    if not scan:
        return dict(day=day,reportSHA256=hashlib.sha256(Path(os.environ['V6_REVIEW_POOL_FILE']).read_bytes()).hexdigest(),
                    poolReceivedAt=pair['poolReceivedAt'],sealed=pair['sealed'],broken=pair['broken'],
                    tiers=pair['tiers'],brokenRows=[x for x in pair['items'] if x['broken']],
                    historicalOnly=True,paths=paths,notifications=0)
    return dict(snapshot=scan['snapshotId'],pair=pair,paths=paths,notifications=0)

if __name__=='__main__':main(verify,prepare)

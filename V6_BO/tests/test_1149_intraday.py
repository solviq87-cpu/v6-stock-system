"""Boundary cases only. Never promote fixtures into the development ledger."""
import datetime as dt
import runpy
from pathlib import Path
import unittest
from unittest.mock import Mock,patch

m=runpy.run_path(str(Path(__file__).resolve().parents[1]/'scripts/verify-1149-intraday.py'))
day='2026-12-21'
def at(hour):
    return int(dt.datetime.fromisoformat(day+'T'+hour+'+08:00').timestamp()*1000)


class SessionRenewal(unittest.TestCase):
    def test_new_session_on_long_observation_without_repeating_writes(self):
        page=Mock()
        login=page.request.post
        login.side_effect=[Mock(ok=True,**{'json.return_value':{'token':t,'ok':True,'deviceToken':'device-'+t}}) for t in ('first','second')]
        page.request.get.return_value.json.return_value={'locked':True}
        with patch.object(m['time'],'monotonic',side_effect=[0,3300,3300]),patch.dict(m['collect'].__globals__,clock=lambda:at('10:13')):
            r=m['collect'](page,None,'http://127.0.0.1:8123',Mock(desktop='original'),True,0,skip_lock=True)
        self.assertEqual(r['sessionRenewals'],[at('10:13')])
        self.assertEqual(page.request.get.call_args.kwargs['headers']['Authorization'],'Bearer second')
        self.assertEqual(login.call_count,2)
        self.assertEqual([c.kwargs['headers']['Authorization'] for c in login.call_args_list],
                         ['Bearer original','Bearer device-first'])
        self.assertTrue(all(c.args[0].endswith('/api/lock/unlock') and c.kwargs['max_redirects']==0 for c in login.call_args_list))
        self.assertNotIn('second',str(r))

    def test_denied_renewal_stops_without_read_or_recompute(self):
        page=Mock()
        page.request.post.side_effect=[Mock(ok=True,**{'json.return_value':{'token':'first','ok':True,'deviceToken':'device-first'}}),Mock(ok=False)]
        with patch.object(m['time'],'monotonic',side_effect=[0,3300]),patch.dict(m['collect'].__globals__,clock=lambda:at('10:13')):
            r=m['collect'](page,None,'http://127.0.0.1:8123',Mock(desktop='original'),True,60,focus_page=True)
        self.assertEqual(r['errors'],{'session-renewal':'ValueError'})
        self.assertEqual(r['evidence'],{})
        page.request.get.assert_not_called()

    def test_remote_endpoint_never_receives_local_credentials(self):
        page=Mock()
        with self.assertRaises(ValueError):
            m['local_edit_session'](page,'http://127.0.0.1:88@example.org','local')
        page.request.post.assert_not_called()


class SessionEvidence(unittest.TestCase):
    def test_switch_requires_current_identity_and_original_source_time(self):
        code='600276'
        now=at('10:01')
        quote=dict(code=code,tradeDate=day,quoteStatus='recent-unverified',quoteSource='tencent',
                   price=10,priceBasis='unadjusted',quoteAt=now-15000,receivedAt=now-5000)
        bar=dict(date=day,open=10,high=10,low=10,close=10)
        chart=dict(ok=True,code=code,rows=[bar],dataQuality=dict(securityIdentity='matched',
                   source='ths',receivedAt=now,priceBasis='qfq'))
        marks=dict(ok=True,code=code,historySource='ths',historyReceivedAt=now,priceBasis='qfq',asOf=day,focusBar=bar)
        screen=dict(code=code,price='10.00',bar=day+' 收 10.00',pending=False)
        def check(**patch):
            return m['switch_sample'](code,dict(ok=True,code=code,currentQuote=quote,**patch),chart,marks,screen,now)
        self.assertTrue(check())
        self.assertIsNone(check(historicalOnly=True))
        marks['code']='600410'
        self.assertIsNone(check())
        marks['code']=code
        quote['quoteAt']-=1
        self.assertIsNone(check())

    def test_volume_recompute_excludes_lunch_and_rejects_a_turnover_substitution(self):
        stamp=at('14:00')
        q=dict(quoteAt=stamp,receivedAt=stamp,tradeDate=day,code='600276',quoteStatus='recent-unverified',
               quoteSource='tencent',volumeShares=15000,turnover=1.3)
        q['volumeStats']=dict(status='intraday',historyReceivedAt=stamp-1,historySource='ths',quoteAt=stamp,
           historyThrough='2026-12-18',unit='shares',tradingMinutes=180,avgVolume5=10000,avgTurnover5=1,
           liveVolumeRatio=2,turnoverMultiple=1.3)
        chart=dict(code=q['code'],dataQuality=dict(securityIdentity='matched',source='ths',priceBasis='qfq',
                   receivedAt=stamp-1),rows=[dict(date=f'2026-12-{d}',volumeShares=10000,turnover=1) for d in range(14,19)])
        screen='成交量 15000 股 · 换手率 1.3% · 盘中量比 2 倍 · 累计交易 180 分钟 · 换手率倍数 1.3 倍 · 前五日均量 10000 股 · 前五日均换手率 1%'
        read=m['intraday_volume']
        self.assertEqual(read(q,chart,screen,stamp+15000)['elapsedSeconds'],10800)
        self.assertIsNone(read(q,chart,screen,stamp+15001))
        self.assertIsNone(read(q,chart,screen.replace('量比 2','量比 1.3'),stamp))
        q['volumeStats']['liveVolumeRatio']=1.3
        self.assertIsNone(read(q,chart,screen.replace('量比 2','量比 1.3'),stamp))

    def test_windows(self):
        for stamp in ['09:29','11:30','12:59','14:57','15:01']:
            self.assertIsNone(m['session'](at(stamp)))
        self.assertIsNone(m['session'](at('10:00')-86400000))
        for stamp in ['09:30','11:29','13:00','14:56']:
            self.assertEqual(m['session'](at(stamp))[0],day)

    def test_independent_post_receipts_reuse_the_original_quant_and_auction_panels(self):
        import json
        base=Path(__file__).resolve().parents[2]/'docs/validation'
        for name in ('quant184','pool183'):
            archived=json.loads((base/f'fayo-1149-{name}.json').read_text())
            records=archived['rows'][0].get('items') or archived['checked']
            for row in archived['rows']:
                if row['method']!='POST':continue
                raw=row['data']
                self.assertTrue(all(m['visible_post_fields'](raw,records,row['text']).values()))
                self.assertFalse(m['visible_post_fields'](dict(raw,count=0),[],row['text'])['count'])
                self.assertFalse(m['visible_post_fields'](dict(raw,marketFrozen=None),records,row['text'])['marketFrozen'])
                self.assertFalse(m['visible_post_fields'](dict(raw,snapshotDay='20261222'),records,row['text'])['snapshotDay'])
            projected=m['observed_post_rows'](records)
            self.assertEqual([r['code'] for r in projected],[r['code'] for r in records])
            if name=='quant184':self.assertEqual(projected[0]['hit'],records[0]['hit'])
            else:
                first=records[0]
                observed=m['observed_post_rows']([dict(first,openingEvidence=dict(first['opening'],other='private'))])[0]
                self.assertEqual(observed['openingEvidence'],first['opening'])
                self.assertNotIn('text',observed)

    def test_post_fields_are_not_quote_evidence(self):
        now=at('10:30:00')
        stamp=dict(snapshotVersion='abc',stockSnapshotAt=now-5000,publishedAt=now-4000)
        rows=[dict(code='600000',price=10),dict(code='600001',price=11)]
        raw=dict(stockSnapshotVersion='abc',stockSnapshotAt=now-5000,asOf=now-3000,
                 items=rows,count=2,boardFallback=False,unknown='private')
        def probe(data,cards):
            return m['recompute_receipt'](data,stamp,now,'主动重算',cards)
        receipt=probe(raw,rows[::-1])
        self.assertTrue(receipt['sameBatch'] and receipt['sameCodes'])
        self.assertNotIn('unknown',receipt['raw'])
        self.assertIs(receipt['raw']['boardFallback'],False)
        self.assertNotIn('marketFrozen',receipt['raw'])
        self.assertFalse(probe(raw,rows[:1])['sameCodes'])
        self.assertFalse(probe(raw,[rows[0]]*2)['sameCodes'])
        for changes in [dict(stockSnapshotVersion='other'),dict(asOf=now+1),dict(stockSnapshotAt=None)]:
            self.assertFalse(probe(dict(raw,**changes),rows)['sameBatch'])
        self.assertIsNone(m['matched_recompute'](raw,stamp,now,rows))

    def test_reject_hidden_duplicate_and_revoked_rows(self):
        now=at('10:10')
        stamp=dict(snapshotVersion='b'*64,publishedAt=now-100)
        quote=dict(code='600519',quoteSource='tencent',price=100.25,quoteAt=now-15000,receivedAt=now-500,
                   publishedAt=stamp['publishedAt'],tradeDate=day,quoteStatus='recent-unverified',
                   canTrade=False,canNotify=False,verifiedLive=False,priceBasis='unadjusted')
        row=dict(code=quote['code'],price=92.30,currentCardObservation=dict(**stamp,quote=quote))
        payload=dict(items=[row])
        card=dict(code=quote['code'],record=row['price'],current=quote['price'],visible=True)
        for changes in [dict(visible=False),dict(current=None),dict(record=None)]:
            self.assertIsNone(m['matched_recompute'](payload,stamp,now,[dict(card,**changes)]))
        for field in ['sourceConflict','quoteSourceConflict','stale','simulated']:
            bad=dict(row,currentCardObservation=dict(**stamp,quote=dict(quote,**{field:True})))
            self.assertIsNone(m['pool_sample'](dict(items=[bad]),stamp,now))
        self.assertIsNone(m['pool_sample'](dict(items=[row,row]),stamp,now))
        self.assertIsNone(m['pool_sample'](dict(payload,stockSnapshotVersion='a'*64),stamp,now))

    def test_pair_requires_both_prices_and_post_receipts(self):
        code='600519'
        quote=dict(code=code,quoteSource='tencent',price=100,quoteAt=100,receivedAt=110,publishedAt=120)
        card=dict(code=code,record=92.3,current=100,visible=True)
        good=dict(sameBatch=True,sameCodes=True)
        left=dict(width=390,version='b',quotes=[quote],cards=[card],postReceipt=good)
        right=dict(left,width=1440)
        check=m['matched_pair']
        self.assertTrue(check([left,right],'b'))
        for bad in [dict(cards=[dict(card,record=94)]),dict(quotes=[dict(quote,publishedAt=121)]),
                    dict(postReceipt=dict(good,sameBatch=False)),dict(postReceipt=None),
                    dict(postReceipt=dict(good,sameCodes=False))]:
            self.assertIsNone(check([left,dict(right,**bad)],'b'))

    def test_malformed_and_base_only_evidence_remain_in_gaps(self):
        now=at('10:10')
        ref=dict(snapshotVersion='b'*64,publishedAt=now-1000)
        base=dict(code='600519',quoteAt=now-50000)
        data=dict(items=[None,dict(currentCardObservation='bad'),
                 dict(code='600519',currentCardObservation=dict(**ref,baseQuote=base,quote=None)),
                 dict(currentCardObservation=dict(**ref,quote=dict(quoteAt=now+1)))])
        self.assertIsNone(m['pool_sample'](data,ref,now))
        gap=m['pool_gap'](data,ref,now)
        self.assertEqual([gap[k] for k in ('missing','baseOnly','invalid','future')],[1,1,2,1])
        self.assertEqual(gap['reason'],'unverified')

    def test_pool_gap_is_not_success(self):
        now=at('10:10')
        ref=dict(snapshotVersion='b'*64,publishedAt=now-1000)
        def row(age,version='b'*64):
            return dict(currentCardObservation=dict(snapshotVersion=version,quote=dict(quoteAt=now-age)))
        data=dict(items=[{},row(15000),row(15001),row(1000,'a'*64)])
        self.assertEqual(m['pool_gap'](data,ref,now),dict(reason='unverified',rows=4,missing=1,differentVersion=1,expired=1,invalid=1))
        self.assertEqual(m['pool_gap']({},ref,now)['reason'],'empty-or-unavailable')
        self.assertIsNone(m['pool_sample'](data,ref,now))

    def test_no_cross_batch_or_stale_pool(self):
        now=at('10:10')
        ref=dict(snapshotVersion='b'*64,publishedAt=now-1000)
        q=dict(code='600519',quoteSource='tencent',price=100,quoteAt=now-15000,receivedAt=now-2000,
               tradeDate=day,quoteStatus='recent-unverified',publishedAt=ref['publishedAt'],canTrade=False,canNotify=False)
        p=dict(items=[dict(code=q['code'],currentCardObservation=dict(**ref,quote=q))])
        check=m['pool_sample']
        self.assertTrue(check(p,ref,now))
        self.assertFalse(check(p,ref,now+1))
        for key in ('price','receivedAt','publishedAt','canTrade','canNotify'):
            original=q.pop(key)
            self.assertIsNone(check(p,ref,now))
            q[key]=original
        self.assertFalse(check(p,dict(ref,snapshotVersion='a'*64),now))
        self.assertFalse(check(dict(p,snapshotRetained=True),ref,now))
        q['code']='002077'
        self.assertFalse(check(p,ref,now))

    def test_recompute_requires_both_prices_and_exact_membership(self):
        now=at('10:10')
        stamp=dict(snapshotVersion='b'*64,publishedAt=now-100)
        quote=dict(code='600519',quoteSource='tencent',price=100.25,quoteAt=now-15000,receivedAt=now-500,
                   publishedAt=stamp['publishedAt'],tradeDate=day,quoteStatus='recent-unverified',
                   canTrade=False,canNotify=False,verifiedLive=False,priceBasis='unadjusted')
        row=dict(code=quote['code'],price=92.30,currentCardObservation=dict(**stamp,quote=quote))
        payload=dict(items=[row])
        card=dict(code=quote['code'],record=row['price'],current=quote['price'],visible=True)
        check=m['matched_recompute']
        self.assertTrue(check(payload,stamp,now,[card]))
        for cards in ([],[card,card],[dict(card,code='600520')],[dict(card,record=100.25)],[dict(card,current=92.3)]):
            self.assertIsNone(check(payload,stamp,now,cards))
        self.assertIsNone(check(payload,stamp,now+1,[card]))
        self.assertIsNone(check(payload,dict(stamp,snapshotVersion='a'*64),now,[card]))
        self.assertIsNone(check(dict(items=[row,row]),stamp,now,[card,card]))
        quote['verifiedLive']=True
        self.assertIsNone(check(payload,stamp,now,[card]))

    def test_pressure_requires_a_real_queue_and_strategy_read_in_the_same_acquisition(self):
        probe=m['scan_pressure']
        p=dict(activeResearch=1,waitingReads=1,backgroundActive=1,backgroundLimit=2,riskActive=0,riskLimit=1)
        t=dict(pressure=p,returned=9,enqueuedAt=200,workStartedAt=230,completedAt=700,
               strategyReadAt=300,screening='read')
        a=dict(cadence=dict(instantMaxAgeMs=15000,baseMs=600000,elapsedMs=900,withinBudget=True),
               startedAt=100,publishedAt=1000,errors=0,batches=1,batchTimings=[t])
        self.assertEqual(probe(a)['maxBusyWaitMs'],30)
        for mistake in [dict(screening='quote-blocked',strategyReadAt=None),dict(completedAt=1001),
                        dict(workStartedAt=100),dict(pressure=dict(p,waitingReads=0)),
                        dict(pressure=dict(p,riskLimit=0)),dict(failed=True)]:
            self.assertIsNone(probe(dict(a,batchTimings=[dict(t,**mistake)])))
        self.assertIsNone(probe(dict(a,batches=2)))
        self.assertIsNone(probe(dict(a,cadence=dict(a['cadence'],instantMaxAgeMs=600000))))

    def test_empty_pair_survives_recovery(self):
        result=dict(evidence={})
        good={'tencent':dict(pairedBatches=1,pairedEmpty=0)}
        update=m['update_focus_evidence']
        update(result,good,good)
        self.assertIn('MD36',result['evidence'])
        update(result,{'tencent':dict(pairedBatches=2,pairedEmpty=1)},None)
        update(result,good,good)
        self.assertNotIn('MD36',result['evidence'])
        self.assertEqual(result['emptyPairedWindow']['count'],1)

    def test_late_receipt_survives_rolling_window(self):
        update=m['update_focus_evidence']
        result=dict(evidence={})
        good={'tencent':{'timing':{'receivedGapMs':{'max':10000}}}}
        update(result,good,good)
        self.assertIn('MD36',result['evidence'])
        for maximum in (10001,16038,11827):
            update(result,{'tencent':{'timing':{'receivedGapMs':{'max':maximum}}}},None)
        update(result,good,good)
        self.assertNotIn('MD36',result['evidence'])
        self.assertEqual(result['focusOverruns']['tencent']['maxMs'],16038)

    def test_roster_and_timing(self):
        now=at('10:01')
        day,window=m['session'](now)
        a=dict(startedAt=now-2000,stockSnapshotAt=now-1100,publishedAt=now-1000,snapshotVersion='b'*64,rosterSha256='a'*64,
            captureSession=dict(status='continuous',startWindow=window,endWindow=window),cadence={},
            listings=dict(receivedAt=now-3000,expected=5,covered=4,missing=1,day=day),
            base10m=dict(eligible=3,expired=1,unverified=1,primaryEligible=2,backupRecovered=1,
                         checkedAt=now-1000,maxAgeMs=600000,expected=5),
            rosterQuality=dict(absent=1,duplicate=0,outside=1,conflict=0),sourceComparison=dict(returned=3,absent=2))
        state=dict(marketClock=dict(trading=True,openDay=True,day=day),marketAcquisition=a,dashboard=dict(snapshotVersion='b'*64,observedAt=now-1100))
        timing=dict(eligible=2,unverified=0,outsideSession=0,withoutPrevious=1,reusedReceipt=0,abnormalOrder=0,
            received5To10=1,advancedReceived5To10=1,sourceRepeated=0,receivedGapMs=dict(count=1,min=5000,max=5000),
            sourceAdvanceMs=dict(count=1,min=3000,max=3000),receiveDelayMs=dict(count=1,min=1200,max=1200))
        period=dict(day=day,window=window,asOf=now,readAt=now,timing=timing,batches=2,requested=2,inWindow=2,
                    latest=dict(eligible15s=1,requested=1,auditable=1))
        diag=dict(focusRuntime=dict(isolated=False,readAt=now),backoff=dict(focusQuotes=dict(tencent=dict(asOf=now,currentSession=period))))
        inspect=m['inspect_market']
        self.assertEqual(set(inspect(state,diag,now)),{'MD15','MD16','MD36','FD137'})
        timing['receivedGapMs']['max']=11827
        self.assertNotIn('MD36',inspect(state,diag,now))
        timing['receivedGapMs']['max']=5000
        for bad in [dict(snapshotVersion='c'*64),dict(observedAt=now-1000)]:
            changed=dict(state,dashboard=dict(state['dashboard'],**bad))
            self.assertNotIn('FD137',inspect(changed,diag,now))
        initial=dict(provider='eastmoney',page=7,startedAt=now-1900,attemptEndedAt=now-1600,outcome='empty')
        repair=dict(initial,startedAt=now-1500,attemptEndedAt=now-1100,outcome='returned',
                    repairRound=1,returned=2,newSymbols=1,recoveredAtPublication=1)
        a['batchTimings']=[initial,repair]
        self.assertEqual(inspect(state,diag,now)['MD14']['pages'][0]['repair'],repair)
        for error in [dict(page=8),dict(recoveredAtPublication=0),dict(newSymbols=0),
                      dict(startedAt=now-1700),dict(attemptEndedAt=now)]:
            a['batchTimings']=[initial,dict(repair,**error)]
            self.assertNotIn('MD14',inspect(state,diag,now))
        timing['advancedReceived5To10']=0
        a['base10m']['backupRecovered']=2
        self.assertEqual(set(inspect(state,diag,now)),{'MD16','FD137'})
        a['listings']['receivedAt']=now
        self.assertFalse(inspect(state,diag,now))



    def test_pair_requires_single_stock_publication(self):
        quote=dict(code='600000',quoteSource='tencent',price=10,quoteAt=100,receivedAt=120)
        left=dict(width=1440,version='v',quotes=[quote])
        right=dict(left,width=390)
        pair=m['matched_pair']
        self.assertEqual(pair([left,right],'v')['verifiedWidths'],[390,1440])
        for bad in (left,dict(right,version='old'),dict(right,quotes=[dict(quote,price=12)])):
            self.assertIsNone(pair([left,bad],'v'))


class PublicationRead(unittest.TestCase):
    def test_same_version_and_original_denominator_only(self):
        read=m['radar_publication_stamp']
        now=at('10:13')
        listing=dict(day=day,receivedAt=at('09:14'),expected=10)
        source=dict(snapshotVersion='f'*64,rosterSha256='b'*64,stockSnapshotAt=now-3000,listings=listing)
        counts={'pending':2,'evaluated':3,'reused':1,'duplicate':1,'quote-blocked':1,
                'older-quote':0,'superseded':1,'abandoned':0}
        row=dict(snapshotVersion=source['snapshotVersion'],rosterSha256=source['rosterSha256'],
                 scope='original-market-publication-dated-listing',schemaVersion=1,day=day,
                 checkedAt=now-100,rosterReceivedAt=listing['receivedAt'],receivedAt=now-3000,
                 canTrade=False,fullMarketCertified=False,allRulesCertified=False,counts=counts,
                 listed=10,receivedListed=9,processedListed=6,evaluatedListed=3)
        def examine(**changes):
            radar=dict(day=day,scanProgress=dict(publicationCoverage=dict(row,**changes)))
            return read(source,radar,now)
        self.assertEqual(examine(private='omit',counts=dict(counts,private='omit'))['counts'],counts)
        self.assertNotIn('private',examine(private='omit'))
        for override in [dict(snapshotVersion='1'*64),dict(rosterSha256='1'*64),dict(day='2026-12-18'),
                         dict(receivedAt=now-4000),dict(checkedAt=now+1),dict(processedListed=9),
                         dict(counts=dict(counts,pending=0)),dict(counts=dict(counts,abandoned=False)),
                         dict(evaluatedListed=4),dict(canTrade=True),dict(listed=9)]:
            self.assertIsNone(examine(**override),override)
        self.assertIsNone(read(source,dict(day=day),now))
        stamp=examine()
        compare=m['same_radar_panel']
        views=[dict(width=w,queue=dict(version=source['snapshotVersion'],levels=[[3,10],[6,10]])) for w in (1440,390)]
        self.assertTrue(compare(stamp,stamp,views))
        self.assertFalse(compare(stamp,dict(stamp,checkedAt=now),views))
        self.assertFalse(compare(None,None,views))
        views[0]['queue']['levels'].reverse()
        self.assertFalse(compare(stamp,stamp,views))
        views[0]['queue']=None
        self.assertFalse(compare(stamp,stamp,views))


class RadarScoreCapture(unittest.TestCase):
    def test_pending_is_per_revision_and_bounded(self):
        pending=m['pending_radar_scores']
        row=dict(code='600884',revision=1,strategyEvidence=[{}],scoreReview=dict(value=0))
        other=dict(row,code='600519')
        key=('600884',1)
        rows=[row,other,dict(row,revision=2,scoreReview=dict(value=True)),dict(row,revision=3,scoreReview=dict(value=None))]
        self.assertEqual(pending(rows,{key:1}),{key,('600519',1)})
        self.assertEqual(pending(rows,{key:2}),{('600519',1)})
        self.assertEqual(pending([dict(row,revision=4)],{key:2}),{('600884',4)})

    def test_placeholder_prior_and_mixed_revision_are_not_a_verified_score(self):
        verify=m['radar_score_matches']
        views=[dict(width=w,visible=True,score='原策略分数 0.00 · 上次同口径 待核验') for w in (1440,390)]
        r=dict(matched=True,sameVersion=True,score=0,views=views)
        self.assertTrue(verify(r,'0.00'))
        self.assertFalse(verify(dict(r,score=None),'待核验'))
        self.assertFalse(verify(dict(r,sameVersion=False),'0.00'))
        views[-1]['score']='原策略分数 待核验 · 上次同口径 0.00'
        self.assertFalse(verify(r,'0.00'))



class PairedPost(unittest.TestCase):
    def test_strong_requires_native_visible_speed_and_same_pair(self):
        now=at('10:10')
        stamp=dict(snapshotVersion='b'*64,publishedAt=now-100,stockSnapshotAt=now-100)
        quote=dict(code='600519',quoteSource='eastmoney',price=100.25,quoteAt=now-15000,receivedAt=now-500,
                   publishedAt=stamp['publishedAt'],tradeDate=day,quoteStatus='recent-unverified',
                   canTrade=False,canNotify=False,verifiedLive=False,priceBasis='unadjusted')
        speed=dict(kind='native',source='eastmoney',field='f22',unit='percent',code=quote['code'],price=quote['price'],
                   priceBasis='unadjusted',value=0,quoteAt=quote['quoteAt'],receivedAt=now-500,recordId='a'*64,priceRecordId='a'*64)
        row=dict(quote,currentCardObservation=dict(**stamp,quote=quote),speedObservation=speed)
        data=dict(items=[row],stockSnapshotVersion=stamp['snapshotVersion'],stockSnapshotAt=stamp['stockSnapshotAt'])
        card=dict(code=row['code'],record=row['price'],current=row['price'],nativeSpeed='东财 f22 原生涨速 0%',visible=True)
        check=m['native_screen']
        sample=check(data,stamp,now,[card])
        self.assertTrue(sample)
        self.assertIsNone(check(data,stamp,now+1,[card]))
        self.assertIsNone(check(data,stamp,now,[dict(card,nativeSpeed='原生涨速依据待核对')]))
        self.assertIsNone(check(data,stamp,now,[dict(card,nativeSpeed='东财 f22 原生涨速 1%')]))
        for bad in (None,dict(speed,field='pct'),dict(speed,code='600884'),dict(speed,receivedAt=now+1)):
            self.assertIsNone(check(dict(data,items=[dict(row,speedObservation=bad)]),stamp,now,[card]))
        # Exercise the same-page continuation with a local test double, never
        # an actual endpoint. At exactly 15 s the read is valid but cannot
        # leave any time for a fresh second action.
        from contextlib import nullcontext
        for host,tick,clicks in [('http://127.0.0.1:3000',now-100,1),
                                 ('http://127.0.0.1:3000',now,0),('https://example.org',now-100,0)]:
            outer=Mock()
            view=outer.context.browser.new_page.return_value
            ack=Mock(status=200)
            ack.json.return_value=dict(data,asOf=now-100)
            view.expect_response.side_effect=lambda check,**kwargs:nullcontext(Mock(value=ack))
            view.locator.return_value.filter.return_value.inner_text.return_value='主动重算'
            extra={'gaps':[]}
            with patch.dict(m['recompute_screen'].__globals__,clock=lambda:tick,rendered_pool_cards=lambda _:[card]):
                initial=m['recompute_screen'](outer,host,'test',390,'intraday','intraday-strong',stamp,
                                               read_only=True,gaps=[],paired_post=extra)
            self.assertTrue(initial)
            self.assertEqual(view.goto.call_count,1)
            self.assertEqual(view.get_by_role.return_value.click.call_count,clicks,extra)
            self.assertEqual(bool(extra.get('screen')),bool(clicks),extra)
            self.assertFalse(extra['gaps'])
        a,b=[dict(sample,width=w) for w in (1440,390)]
        self.assertTrue(m['matched_pair']([a,b],sample['version']))
        b['records']=[dict(row,speedObservation=dict(speed,recordId='d'*64))]
        self.assertIsNone(m['matched_pair']([a,b],sample['version']))

    def test_strong_posts_use_only_existing_same_width_read_pages(self):
        stamp=dict(snapshotVersion='current',publishedAt=at('10:00'))
        read=lambda _:dict(marketAcquisition=stamp)
        for enabled in (False,True):
            calls=[]
            result=dict(evidence={'FD182':{},'FD200':{}},ids=['FD229']+(['FD238'] if enabled else []))
            def screen(page,base,token,width,name,path,stamp,*,read_only,gaps,paired_post):
                self.assertTrue(read_only)
                calls.append((width,name))
                q=dict(code='600519',quoteSource='eastmoney',price=12,quoteAt=at('10:00'),receivedAt=at('10:00'))
                sample=dict(width=width,version='current',quotes=[q])
                if paired_post is not None:paired_post['screen']=dict(sample,postReceipt=dict(sameBatch=True,sameCodes=True))
                return sample
            with patch.dict(m['paired_window'].__globals__,clock=lambda:at('10:00:01'),recompute_screen=screen):
                m['paired_window'](result,None,None,None,stamp,read,True)
            self.assertEqual(calls,[(390,'intraday'),(1440,'intraday')])
            self.assertIn('FD229',result['evidence'])
            self.assertEqual(enabled,'FD238' in result['evidence'])

    def test_publication_lag_never_restarts_quote_clock(self):
        now=at('10:10')
        stamp=dict(snapshotVersion='current',publishedAt=now-500,stockSnapshotAt=now-15001)
        screen=Mock(return_value=None)
        read=Mock(return_value=dict(marketAcquisition=dict(snapshotVersion='next')))
        with patch.dict(m['paired_window'].__globals__,clock=lambda:now,recompute_screen=screen):
            for age,reason in [(15001,'no-current-quote-window'),(15000,'publication-changed')]:
                result=dict(evidence={})
                m['paired_window'](result,None,None,None,dict(stamp,stockSnapshotAt=now-age),read,True)
                self.assertEqual(result['recomputeGaps']['FD191'][0]['reason'],reason)
                self.assertFalse(result['evidence'])
        screen.assert_called_once()
        read.assert_called_once()

    def test_prior_gap_cannot_trigger_second_click(self):
        result=dict(evidence={},recomputeGaps={'FD191':[dict(version='old',width=390,postReceipt=dict(sameBatch=True))]})
        stamp=dict(snapshotVersion='current',publishedAt=at('10:00'))
        read=lambda _:dict(marketAcquisition=stamp)
        screen=Mock(return_value=None)
        with patch.dict(m['paired_window'].__globals__,clock=lambda:at('10:00:01'),recompute_screen=screen):
            m['paired_window'](result,None,None,None,stamp,read,True)
        self.assertEqual([call.args[3] for call in screen.call_args_list if call.args[4]=='quant' and not call.kwargs['read_only']],[390])
        self.assertFalse(result['evidence'])

class WashPublication(unittest.TestCase):
    def test_only_published_current_rows_allow_local_clicks(self):
        now=at('10:00:02')
        stamp=dict(snapshotVersion='a',publishedAt=now-1000,stockSnapshotAt=now-1500)
        data=dict(stockSnapshotVersion='a',stockSnapshotAt=now-1500,asOf=now-900,board='all',
                  publishedOnly=True,marketFrozen=False,items=[dict(code='600884')],count=1,baseResearchUntil=now+500)
        check=m['wash_ready']
        self.assertTrue(check(data,stamp,now))
        for change in [dict(stockSnapshotVersion='b'),dict(items=[],count=None),dict(count=True),
                       dict(stockSnapshotAt=now),dict(baseResearchUntil=now-1),dict(marketFrozen=True),
                       dict(locked=True),dict(publishedOnly=False),dict(asOf=now+1),dict(items=[{}])]:
            self.assertFalse(check({**data,**change},stamp,now),change)
        self.assertFalse(check(data,stamp,now+15000))
        self.assertFalse(check(data,stamp,at('13:00:01')))

    def test_unpublished_read_keeps_redacted_gap_without_consuming_post(self):
        fun=m['wash_window']
        now=at('10:00:02')
        stamp=dict(snapshotVersion='a',publishedAt=now-1000,stockSnapshotAt=now-1500)
        data=dict(stockSnapshotVersion='a',stockSnapshotAt=now-1500,asOf=now-900,board='all',
                  publishedOnly=True,marketFrozen=False,items=[],count=None,baseResearchUntil=now+500)
        result=dict(evidence={})
        read=Mock(side_effect=[dict(status='not-ready',note='private'),
            dict(data,washCoverage=dict(unjudged=12,extra='private')),
            dict(data,count=0),dict(data,stockSnapshotVersion='b'),dict(data,baseResearchUntil=now-1),
            dict(data,count=1,items=[dict(code='600884')])])
        screen=Mock(return_value=None)
        with patch.dict(fun.__globals__,clock=lambda:now,recompute_screen=screen):
            for _ in range(5):
                fun(result,None,'http://127.0.0.1:8123',None,stamp,read)
            self.assertFalse(result['washAttempts'])
            screen.assert_not_called()
            for _ in range(2):
                fun(result,None,'http://127.0.0.1:8123',None,stamp,read)
        gaps=result['washReadGaps']
        self.assertEqual([r['reason'] for r in gaps],['not-published','unjudged','reported-empty','batch-mismatch','expired'])
        self.assertNotIn('private',str(gaps))
        self.assertNotIn('count',gaps[1])
        self.assertEqual(gaps[1]['coverage'],dict(unjudged=12))
        self.assertEqual(gaps[2]['count'],0)
        self.assertFalse(result['evidence'])
        self.assertNotIn('washPair',result)
        screen.assert_called_once()
        self.assertEqual(read.call_count,6)

    def test_no_retry_on_failure_or_batch_switch(self):
        stamp=dict(snapshotVersion='a',publishedAt=at('10:00'))
        base='http://127.0.0.1:8123'
        fun=m['wash_window']
        for after in ('a','b','timeout'):
            result=dict(evidence={})
            screen=Mock(side_effect=TimeoutError()) if after=='timeout' else Mock(return_value=dict(sameBatch=True,sameCodes=True,
                        observedAt=at('10:00:01'),until=at('10:00:02'),fieldComparisons={'count':True},
                        raw=dict(count=1),records=[dict(code='600884')]))
            read=Mock(side_effect=[{},dict(marketAcquisition=dict(snapshotVersion=after)),dict(marketAcquisition=stamp)])
            with patch.dict(fun.__globals__,clock=lambda:at('10:00:01'),wash_ready=lambda *_:True,recompute_screen=screen):
                fun(result,None,'https://example.invalid',None,stamp,read)
                read.assert_not_called()
                fun(result,None,base,None,stamp,read)
                fun(result,None,base,None,stamp,read)
            self.assertEqual(screen.call_count,2 if after=='a' else 1)
            self.assertFalse(result['evidence'])
            self.assertEqual(bool(result.get('washPair')),after=='a')

if __name__=='__main__':unittest.main()

"""R05/R10 controlled archive replay. Genuine delayed prices, test-only conditions, no live signals."""
import json,os,subprocess
from pathlib import Path
from verify_brief58 import local_pair,main
from playwright.sync_api import expect

def verify(browser,base,password,root):
    devices={}
    page,phone,token,retired,origin,headers=local_pair(browser,base,password,devices=devices)
    events=root/'wash-events'
    events.write_text('')
    quotes=json.loads(Path(os.environ['FAYO_DELAYED_QUOTES']).read_text())
    # No market timestamp is adjusted. Reproduce the arrival of stale data and
    # a duplicate using the journal writer in this temporary tenant only.
    run=subprocess.run(['node','-e',"""
    const quotes=JSON.parse(require('fs').readFileSync(0,'utf8'));
    const [a,b,c]=quotes,now=Math.max(...quotes.map(q=>q.receivedAt));
    const day=new Date(now+28800000).toISOString().slice(0,10);
    const radar=require('./src/server/opportunity-radar').createOpportunityRadar({
      root:require('path').resolve('data/signal-evidence'),clock:()=>now,canWrite:()=>true});
    const candidates=[a,b].map(q=>({...q,ts:q.receivedAt,conditionEvidence:[{id:'age-check',label:'隔离延迟验证',satisfied:false,updatedAt:q.receivedAt}]}));
    const watch={...c,ts:c.receivedAt,publicMarketDiscovery:false,evidenceArchiveStatus:'archived',
      signalId:require('crypto').createHash('sha256').update('private-control-'+c.code).digest('hex'),
      watchCondition:{key:'private-control',state:'near',direction:'above',price:c.price,expiresAt:now+60000}};
    radar.observe({quotes:[a,b,b,c],candidates,signals:[watch]});
    const view=radar.view({day,publicOnly:false,actor:'edit'});
    if(view.error||view.items.length!==3||view.scanReceipt.qualified!==0)throw Error(JSON.stringify([view.error,view.items.length,view.scanReceipt]));
    console.log(JSON.stringify({day,received:view.scanReceipt.received,qualified:view.scanReceipt.qualified}));
    """],input=json.dumps(quotes),text=True,cwd=root,capture_output=True)
    assert run.returncode==0,run.stderr[-900:]
    receipt=json.loads(run.stdout)
    day=receipt['day']
    endpoint=base+'/api/opportunity-radar/receiver?day='+day
    rows=[]
    denied=phone.request.get(endpoint,headers=dict(origin,Authorization='Bearer '+retired),max_redirects=0)
    assert denied.status in (401,403) and denied.json().get('locked') is True
    assert 'result' not in denied.json() and quotes[2]['name'] not in denied.text()
    for width,p,key in [(1440,page,token),(390,phone,devices['mobile'])]:
        actor='edit'
        p.set_viewport_size(dict(width=width,height=900))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+actor+"')")
        p.goto(base+'/nova/index.html#/opportunities/intraday',wait_until='domcontentloaded')
        panel=p.locator('[data-opportunity-radar]').first
        panel.get_by_label('雷达历史日期').fill(day)
        with p.expect_response(endpoint) as response:
            panel.get_by_role('button',name='查询历史机会').click()
        result=response.value.json()['result']
        assert result['day']==day and not result['error']
        items={r['code']:r for r in result['items']}
        assert set(items)=={q['code'] for q in quotes[:3]},list(items)
        assert all(not r['currentValid'] and r['currentPrice'] is None and not r['canTrade'] for r in items.values())
        assert items[quotes[1]['code']]['kind']=='conflict'
        expect(panel).to_contain_text('来源冲突')
        expect(panel).to_contain_text('当前有效价格 待核验')
        expect(panel).to_contain_text('历史查档，不作实时判断')
        expect(panel).to_contain_text(quotes[2]['name'])
        # The original dated server projection must stay silent when read
        # after a current snapshot. Only an in-memory popup callback is bound.
        audit=p.evaluate('''async stored=>{
          const {createRadarNotifier}=await import('/nova/opportunity-radar.js');
          const {checkedRadarResult}=await import('/nova/radar-card-check.mjs');
          const current=(await (await fetch('/api/state',{headers:{Authorization:'Bearer '+localStorage.getItem('qd_device')}})).json()).opportunityRadar;
          if(!checkedRadarResult({ok:true,result:current},current.day)||stored.day===current.day)
            throw Error('current radar frame unavailable');
          const previousClose=current.day<new Date(Date.now()+28800000).toISOString().slice(0,10);
          if(previousClose&&['monitor','queue','publicWork','lastSuccessfulScanAt'].some(k=>current.system[k]!==null))
            throw Error('historical dashboard carries live runtime state');
          const alerts=[],notifier=createRadarNotifier(s=>alerts.push(s));
          for(const frame of [current,stored,current]){
            frame.receiver.preferences={popup:true,desktop:false,sound:false,minimumPriority:3};
            notifier.update(frame);
          }
          notifier.stop();
          return {alerts:alerts.length,day:current.day,previousClose};
        }''',result)
        assert audit['alerts']==0
        rows.append(dict(actor=actor,width=width,replay=audit,visible=len(items),conflict=quotes[1]['code'],currentPrices=0))
    assert not events.read_text()
    return dict(scope='controlled-archive-only',conditions='test-only',live=False,receipt=receipt,rows=rows,retiredStatus=denied.status,
                quotes=[{k:q[k] for k in ['code','price','quoteAt','receivedAt','quoteSource']} for q in quotes],pushCalls=0)

if __name__=='__main__':
    main(verify)

"""SYS29. Historical prices, simulated execution only, disposable authority."""
import json
import os
from pathlib import Path
import subprocess
from decimal import Decimal, ROUND_HALF_UP
from playwright.sync_api import expect
from verify_brief58 import main, local_pair

REPLAY = r"""
const assert=require('node:assert/strict');
const {tradeDay}=require('./src/core/learning-outcome-integrity');
const {exactLimitPrices}=require('./src/core/a-share-price-limit');
const {createPaperApplicationService}=require('./src/core/paper-application-service');
const symbol='000001',file=process.argv[2];
const observed=require('./src/core/stock-observation-store').readObservedStock(process.argv[1],symbol,{provider:'tencent',priceBasis:'unadjusted'});
const bars=observed.stock.bars.filter(b=>b.date>='2026-12-16'&&b.date<='2026-12-18');
assert.deepEqual(bars.map(b=>b.date),['2026-12-16','2026-12-17','2026-12-18']);
let now;
function simulated(i){
 const {date,close,volume}=bars[i];
 const limits=exactLimitPrices({code:symbol,preClose:bars[i-1].close,st:false,asOf:date});
 assert.equal(limits.status,'ok');
 now=Date.parse(date+'T15:00:00+08:00');
 return {symbol,tradeDate:date,timestamp:now,source:'simulated',suspended:false,tradable:true,
  volumeUnit:'shares',volume,price:close,lowerLimit:limits.limitDownCents/100,upperLimit:limits.limitUpCents/100};
}
const maxParticipationPct=.00015;
const start=()=>createPaperApplicationService({file,calendar:{isOpen:tradeDay},clock:()=>now,maxParticipationPct});
let app=start();
const q=simulated(1);
app.adoptLegacy({initial:100000,cash:100000,realized:0,enabled:false,positions:{},trades:[]});
const order={orderId:'entry',symbol,side:'buy',quantity:300,limitPrice:q.price,tradeDate:q.tradeDate};
app.submit(order);
const denials=[];
function refuse(fn,re){
 const before=app.read().fingerprint;
 assert.throws(fn,e=>{denials.push(e.message);return re.test(e.message)});
 assert.equal(app.read().fingerprint,before);
}
refuse(()=>app.fill('entry','limit',{...q,price:q.lowerLimit}),/交易限制/);
const partial=app.fill('entry','first',q);
assert.equal(partial.orders.entry.state.remainingQuantity,100);
app=start();
assert.equal(app.fill('entry','first',q).fingerprint,partial.fingerprint);
refuse(()=>app.fill('entry','second',q),/参与率/);
refuse(()=>app.submit({...order,orderId:'early',side:'sell',quantity:100}),/T\+1/);
const frozen=app.reconcile().reservedCash;
assert.ok(frozen>0);
app.cancel('entry','release');
assert.equal(app.reconcile().reservedCash,0);
assert.equal(app.read().account.cash,partial.account.cash);
const next=simulated(2);
const sale={...order,orderId:'exit',side:'sell',quantity:100,limitPrice:next.price,tradeDate:next.tradeDate};
app.submit(sale);
app.fill('exit','sold',next);
app.submit({...sale,orderId:'reserve',side:'buy'});
refuse(()=>app.submit({...sale,orderId:'excess',side:'buy',quantity:8400}),/资金/);
const {account,revision,fingerprint}=start().read();
console.log(JSON.stringify({bars,symbol,source:observed.observations.at(-1),maxParticipationPct,denials,
 simulatedQuotes:[q,next],partialRemaining:100,released:frozen,duplicateReplayUnchanged:true,
 cash:account.cash,quantity:account.positions[symbol].quantity,fees:account.events.map(e=>e.fee),revision,fingerprint}));
"""


def prepare(launch):
    def start(root, *args, **kwargs):
        book = root/'accounts/pre.json'
        book.parent.mkdir(exist_ok=True)
        assert not book.exists()
        data = Path(os.environ['FAYO_DATA_ROOT'])/'ob36/observations'
        result = json.loads(subprocess.check_output(['node', '-e', REPLAY, str(data), str(book)],
                                                    cwd=Path(__file__).resolve().parents[1]))
        (root/'replay.json').write_text(json.dumps(result))
        return launch(root, *args, **kwargs)
    return start


def verify(browser, base, password, root):
    events = root/'wash-events'
    events.write_text('')
    book = root/'accounts/pre.json'
    result = json.loads((root/'replay.json').read_text())
    initial = book.read_bytes()
    buy, sell = [Decimal(str(b['close'])) for b in result['bars'][1:]]
    tax = (sell*100*Decimal('0.0005')).quantize(Decimal('.01'), rounding=ROUND_HALF_UP)
    cash = 100000-buy*200+sell*100-10-tax
    reserved = sell*100+5
    assert result['cash'] == float(cash) and result['quantity'] == 100
    assert result['fees'] == [5, float(5+tax)] and result['released'] == float(buy*100+5), (result['fees'],result['released'], tax)
    page, viewer, token, visitor, origin, headers = local_pair(browser, base, password)
    # Local login/device approval invokes pushAll without configured recipients.
    setup_calls = events.read_text()
    assert setup_calls.replace('push;', '') == ''
    events.write_text('')
    url = base+'/api/research/order-account'
    query = '?accountId=pre&view=reconcile'
    assert viewer.request.get(url+query, headers=dict(origin, Authorization='Bearer '+visitor)).status == 403
    report = page.request.get(url+query, headers=headers).json()['result']
    assert report['positionReadout']['snapshotFingerprint'] == result['fingerprint']
    assert report['cashReconciled'] and report['availableCash'] == float(cash-reserved)
    assert report['reservedCash'] == float(reserved) and not report['canTrade']
    summary = page.request.get(base+'/api/paper', headers=headers).json()['paper']['pre']
    assert summary['cashEvidence']['fingerprint'] == result['fingerprint'], summary.get('cashEvidence')
    assert all(summary[k]==report[k] for k in ('reservedCash','availableCash'))
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    screens = []
    for width in (1440, 390):
        page.set_viewport_size(dict(width=width,height=900))
        page.goto(base+'/nova/index.html#/assets/authority?focus=settlement-pre', wait_until='domcontentloaded')
        expect(page.locator('main select[name=accountId]')).to_have_value('pre')
        page.get_by_role('button',name='读取账户',exact=True).click()
        metrics = page.locator('[data-authority-cash=verified]')
        for amount in (cash,reserved,cash-reserved):
            expect(metrics).to_contain_text(f'{amount:,.2f}')
        row = page.locator('tr').filter(has=page.get_by_role('button',name='000001',exact=True))
        expect(row).to_have_count(1)
        cells = row.locator('td').all_text_contents()
        assert cells[1]=='100' and cells[-4:]==['100','0','0','100'], cells
        screens.append(dict(width=width,metrics=metrics.inner_text(),position=cells))
    def mismatched(route):
        response = route.fetch()
        payload = response.json()
        if 'positionReadout' in payload.get('result', {}):
            payload['result']['checkedAt'] -= 1
        route.fulfill(response=response, json=payload)

    page.route('**/api/research/order-account*', mismatched)
    page.get_by_role('button',name='读取账户',exact=True).click()
    expect(page.locator('[data-authority-cash=unknown]')).to_contain_text('待核验')
    expect(page.locator('[data-authority-reconciliation=unknown]')).to_be_visible()
    assert not errors and not events.read_text() and book.read_bytes()==initial, (errors, events.read_text()[:150],book.read_bytes()==initial)
    return dict(mode='historical-close-paper-simulation', live=False, assumptions='simulated clock, tradability, non-ST limits and volume participation, no historical signal inference',
                replay=result, screens=screens, viewerDenied=True, summarySameBook=True, readsUnchanged=True, mismatchedClockWithheld=True, setupPushHooks=setup_calls.count('push;'), accountPushHooks=0)


if __name__ == '__main__':
    main(verify, prepare)

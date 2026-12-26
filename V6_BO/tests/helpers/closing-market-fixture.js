'use strict';
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { createFixture } = require('./v6-studio-fixture');
const at = (s) => Date.parse('2026-11-16T' + s + '+08:00');
async function createClosingFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'close-freeze-http-')),
    clock = path.join(dir, 'clock');
  fs.writeFileSync(clock, String(at('14:56:55')));
  let f;
  let source = fs.readFileSync(
    path.resolve(__dirname, '../../server.js'),
    'utf8',
  );
  const anchor = 'let _quantPicksCache = { ts: 0, data: null, busy: false };';
  const inject = `
const freezeFrames=[
  {start:${at('14:56:55')},price:1,stockPrice:1,quoteAt:${at('14:56:53')},receivedAt:${at('14:56:54')}},
  {start:${at('14:57:05')},price:77,stockPrice:1,quoteAt:${at('14:56:53')},receivedAt:${at('14:57:04')}},
  {start:${at('14:58:10')},price:1,stockPrice:1,quoteAt:${at('14:58:05')},receivedAt:${at('14:58:06')}},
  {start:${at('14:58:21')},price:78,stockPrice:1,quoteAt:${at('14:58:05')},receivedAt:${at('14:58:21')}},
  {start:${at('14:59:50')},price:2,stockPrice:2,quoteAt:${at('14:59:48')},receivedAt:${at('14:59:49')}},
  {start:${at('15:00:00')},price:99,stockPrice:99,quoteAt:${at('15:00:00')},receivedAt:${at('15:00:00')}},
];
const freezeFrame=()=>freezeFrames.findLast(frame=>frame.start<=Date.now());
const fixtureStage=()=>freezeFrame().price;
const fixtureRow=()=>({code:'600000',name:'合成收盘验收',price:fixtureStage(),pct:fixtureStage(),quoteAt:freezeFrame().quoteAt,quoteSource:'synthetic-test-only',score:80,canTrade:false,canNotify:false});
// Provider-shaped test inputs carry fixed source and receipt times for each frame.
const freezeStocks=S.stocks;
Object.defineProperty(S,'stocks',{enumerable:true,configurable:true,get:()=>{
  const {stockPrice:price,quoteAt,receivedAt}=freezeFrame();
  return freezeStocks.map(stock=>({...stock,price,quoteAt,receivedAt,quoteSource:'tencent',canTrade:false,canNotify:false}));
}});
Object.defineProperty(S,'stocksAt',{enumerable:true,configurable:true,get:()=>freezeFrame().receivedAt});
Object.defineProperty(S,'candidatePool',{enumerable:true,configurable:true,get:()=>[fixtureRow()]});Object.defineProperty(S,'global',{enumerable:true,configurable:true,get:()=>[{code:'test',price:fixtureStage()}]});
S.marketFastStockMoves={tradeDate:'2026-11-16',phase:'afternoon',items:[fixtureRow()],requested:1};
S.fastStockMoves={tradeDate:'2026-11-16',phase:'afternoon',items:[{...fixtureRow(),code:'600009',name:'仅模拟持仓夹具'}],requested:2};
Object.defineProperty(S,'review',{enumerable:true,configurable:true,get:()=>({date:'20261116',value:fixtureStage()})});Object.defineProperty(S,'yierList',{enumerable:true,configurable:true,get:()=>[fixtureRow()]});Object.defineProperty(S,'lianbanList',{enumerable:true,configurable:true,get:()=>[fixtureRow()]});\n`;
  source = source.replace(anchor, anchor + inject);
  f = await createFixture({ count: 1, serverSource: source, clockFile: clock });

  const close = f.close;
  f.close = async () => {
    try {
      await close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
  f.setTime = (value) => fs.writeFileSync(clock, String(at(value)));
  return f;
}
module.exports = { createClosingFixture, at };

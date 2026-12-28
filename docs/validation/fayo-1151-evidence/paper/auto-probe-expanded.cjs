'use strict';
const fs=require('node:fs'),path=require('node:path');
const filename=path.resolve('tests/paper-coherent-row.test.js');
const code=fs.readFileSync(filename,'utf8');
const preamble=code.slice(0,code.indexOf("test('ingest preserves"));
if(!preamble.includes('function harness('))throw Error('Original fixture missing');
const {harness,wire,now}=new Function('require','__dirname',preamble+'\nreturn {harness,wire,now};')(require('node:module').createRequire(filename),path.dirname(filename));
const cleanup=[];
try{for(const patch of [{price:2.39,preClose:2.65},{price:1.26,preClose:1.15},{price:1.27,preClose:1.15},{feedStatus:'withdrawn'},{feedStatus:'suspended'},{status:'delayed'},{quoteMissingReason:'stale'},{price:10.001,adjustment:'unadjusted'},{quoteAt:now-600000},{price:2.40,preClose:2.65},{status:'suspended'},{complete:false},{atUpperLimit:true},{limitUpPrice:10},{price:10.001,priceBasis:'unadjusted'},{quoteStatus:'halted'},{quoteStatus:'withdrawn'},{quoteAt:now-60000},{quoteAt:now-15001},{quoteAt:now-15000},{quoteAt:now-1000}]) {
 for(const layer of ['stocks','lastPx']){
 const q=wire(patch);
 const x=harness({after:fn=>cleanup.push(fn)},{stocks:layer==='stocks'?[q]:[]});
 if(layer==='lastPx')x.c.ingestPx([q]);
 const before=fs.readFileSync(x.file),auth=x.c.paperAuthorityQuotes()[q.code];
 x.buy();
 const book=x.app.read();
 if(process.env.SAVE_BASELINE&&patch.price===2.39&&layer==='stocks'){
  const target=path.join(process.env.P,'old-isolated-receipt.json');
  fs.copyFileSync(x.file,target,fs.constants.COPYFILE_EXCL);
 }
 console.log(JSON.stringify({layer,patch,price:auth?.price,lower:auth?.lowerLimit,cash:book.account.cash,events:book.account.events.length,skip:x.skips,errors:x.failures,unchanged:before.equals(fs.readFileSync(x.file))}));
 }
}}finally{for(const fn of cleanup)fn();}

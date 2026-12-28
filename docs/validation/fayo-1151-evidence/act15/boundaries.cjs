'use strict';
// Isolated non-market controls. Reuse the actual pre-change API rows and the original number formatter.
const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const code=fs.readFileSync('public/nova/operations.js','utf8');
function part(a,b){const start=code.indexOf(a),end=code.indexOf(b,start);assert.ok(start>=0&&end>start);return code.slice(start,end)}
const ctx={location:{hash:''},history:{state:{browser:true},replaceState(state,title,url){assert.equal(state,this.state);ctx.location.hash=url;}}};
vm.runInNewContext([part('const number =','const pct ='),part('function paperOrderLimit(','// Isolated pool-account review.'),part('function rememberPaperBook(','function paper(ctx,ledger=false)')].join('\n'),ctx);
const lines=name=>fs.readFileSync(path.join(process.env.P,'logs',name+'.ndjson'),'utf8').trim().split('\n').map(s=>JSON.parse(s));
const raw=lines('before'),mixed=lines('touch-history');
const oldAuto=raw.find(x=>x.event==='execution-score'&&x.book==='pool');
const manual=raw.find(x=>x.event==='execution-score'&&x.book==='pre');
const oldManual=mixed.find(x=>x.event==='execution-score'&&x.book==='pre');
const id=oldAuto.order.orderId;
function checkLimit(caption,order,fills,expected){
 const observed=ctx.paperOrderLimit(order,order.executionKind,order.status,fills);assert.equal(observed,expected);console.log(JSON.stringify({caption,observed}));
}
checkLimit('prior C10 receipt with legacy fill and no source',oldAuto.order,[oldAuto.fill],'原限价待核');
checkLimit('prior C10 receipt with distinct manual order',manual.order,[manual.fill],'¥ 11.00');
checkLimit('manually entered historical order before evidence cutover',oldManual.order,[oldManual.fill],'¥ 11.00');
checkLimit('automatic-looking id, but direct manual evidence',{...manual.order,orderId:id,executionKind:'research-manual'},[oldAuto.fill],'¥ 11.00');
checkLimit('automatic-looking id, but independent manual fill reference',{...manual.order,orderId:id},[{...manual.fill,orderId:id}],'¥ 11.00');
checkLimit('automatic-looking id, pending, no fill',{...manual.order,orderId:id,status:'submitted'},[],'¥ 11.00');
checkLimit('missing limit on historical manual record',{...manual.order,limitPrice:null},[manual.fill],'—');
checkLimit('missing legacy fill references due to page boundary',oldAuto.order,[],'原限价待核');
checkLimit('equal manual limit and fill price are not inferred to be automatic',{...manual.order,limitPrice:manual.fill.price},[manual.fill],'¥ 10.00');
function route(hash,book,next,context={}){
 ctx.location.hash=hash;ctx.rememberPaperBook(context,book);assert.equal(ctx.location.hash,next);console.log(JSON.stringify({hash,book,context,result:ctx.location.hash}));
}
route('#/assets/paper?focus=pool','both','#/assets/paper');
route('#/assets/paper','pre','#/assets/paper?focus=pre');
route('#/assets/paper?focus=maintenance-pool','pre','#/assets/paper?focus=pre');
route('#/assets/paper?focus=pool','pre','#/assets/paper?focus=pool',{readOnlyPreview:true});
route('#/assets/authority?focus=orders-pool','pre','#/assets/authority?focus=orders-pool',{signal:{aborted:true}});
for(const hash of ['#/assets/authority?focus=evidence-pool','#/assets/authority?focus=settlement-pool','#/assets/ledger','#/assets/paper?focus=pool&other=1'])route(hash,'pre',hash);

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
const start=html.indexOf('function writeDeclaredChange('),end=html.indexOf('/* ---------- C01',start);
assert.ok(start>0&&end>start);
const revision='a'.repeat(64);
function open(){
 const reads=[],writes=[],notices=[];
 let dispatch,confirm;
 const ui={isLive:()=>true,editorMenu:()=>true,HOLDINGS:[{code:'600001'}],
  muteRevision:revision,muteBusy:false,location:{},
  document:{addEventListener:(_,handler)=>{dispatch=handler;}},
  openModal:(_title,_body,_caption,fn)=>{confirm=fn;},toast:text=>notices.push(text),
  $:id=>({value:({'#addHoldCode':'600001','#addHoldCost':'12.5','#addHoldShares':'100'})[id]}),
  renderOpeningRisk09(){},beginNewsBookRead(){reads.push(1);},
  TianShuAPI:{holdingsAction(action,body){writes.push([action,body]);return {status:'error',error:{message:'提交结果未知'}};}}};
 runInNewContext(html.slice(start,end),ui);
 return {ui,reads,writes,notices,confirm:()=>confirm?.(),
  click:label=>dispatch({target:{closest:sel=>
    (sel==='[data-sim]')===label.startsWith('新增')?{getAttribute:()=>label}:null}})};
}

for(const [label,action] of [['新增持仓','add'],['清空持仓资产簿','clear']]){
 test('C08 '+action+' requires the same original owner and declaration at both confirmations',async()=>{
  for(const patch of [{editorMenu:()=>false},{muteRevision:null},{muteBusy:true}]){
   const blocked=open();
   Object.assign(blocked.ui,patch);blocked.click(label);
   assert.equal(blocked.notices.length,1);
   assert.equal(blocked.writes.length,0);
  }
  for(const patch of [{editorMenu:()=>false},{muteRevision:'b'.repeat(64)},{muteBusy:true}]){
   const changed=open();changed.click(label);
   Object.assign(changed.ui,patch);await changed.confirm();
   assert.equal(changed.writes.length,0);
  }
  const current=open();current.click(label);
  assert.equal(current.writes.length,0);
  await current.confirm();await current.confirm();
  assert.equal(current.writes.length,1);
  assert.equal(current.writes[0][0],action);
  assert.equal(current.writes[0][1].expectedDeclaration,revision);
  assert.equal(current.ui.muteRevision,null);
 });
}
test('C08 batch removal opens asset selection and cannot run a blanket clear',async()=>{
 const ui=open();ui.click('清空 / 批量删持仓');
 assert.equal(ui.ui.location.href,'/nova/index.html#/assets/holdings');
 await ui.confirm();
 assert.equal(ui.writes.length,0);
});

test('C08 a missing or malformed book identity cannot fall through to an unversioned write',async()=>{
 const from=html.indexOf('holdingsAction: function('),to=html.indexOf('paperAction: function(',from);
 assert.ok(from>0&&to>from);
 const denied=()=>assert.fail('invalid input reached the write route');
 const {holdingsAction}=runInNewContext('({'+html.slice(from,to)+'})',{
  CFG:{mode:'live'},livePost:denied,watchContract:{writeAccount:denied},
  envelope:(data,status,error)=>({data,status,error})});
 for(const action of ['add','clear']){
  for(const body of [null,{}, {expectedDeclaration:''},{expectedDeclaration:'1'},
      {expectedDeclaration:'x'.repeat(64)},{expectedDeclaration:[revision]}]){
   assert.equal((await holdingsAction(action,body)).error.code,'DECLARATION_REQUIRED');
  }
  assert.equal((await holdingsAction('remove',{action})).error.code,'BAD_ACTION');
 }
});

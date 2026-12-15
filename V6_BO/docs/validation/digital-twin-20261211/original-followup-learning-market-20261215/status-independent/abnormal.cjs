const {load,head,reg,due,row}=require('./status-source.cjs');
const I=load(head);
for(const patch of [{eventTarget:'unknown'},{eventTarget:'up3Next'},{eventTarget:'ztNext',_fz:{target:'ztToday'}},{eventTarget:null},{eventTarget:{}},{eventTarget:{toString:'ztToday'}},{_fz:{target:{toString:'up3Next'}}},{ts:9007199254740991},{ts:{toString:'x'}},{ts:reg+86400000},{ts:-1}]){
 let result;
 try{result=I.status([row,{...row,...patch}],{},due).counts}catch(e){result=e.name+' '+e.message;}
 console.log(JSON.stringify({patch,result}));
}

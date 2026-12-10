// Ephemeral UI context. A selection never confers a quote, signal or permission.
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
export function validateWorkbenchContext(v){
 if(!v||!['XSHG','XSHE','XBSE'].includes(v.market)||typeof v.code!=='string'||!/^\d{6}$/.test(v.code)||
  v.from!==null&&!day(v.from)||v.to!==null&&!day(v.to)||v.from&&v.to&&v.from>v.to||
  !['all','technical','funds','risk'].includes(v.filter))return null;
 // The original authoritative roster must still confirm exchange membership.
 return Object.freeze({market:v.market,code:v.code,from:v.from,to:v.to,filter:v.filter});
}
export function createWorkbenchContext({signal,onError=()=>{}}={}){
 let current=null,revision=0;const listeners=new Set();
 const stop=()=>listeners.clear();signal?.addEventListener('abort',stop,{once:true});
 return {get value(){return current;},get revision(){return revision;},set(v){
  const next=validateWorkbenchContext(v);if(!next||signal?.aborted)return false;
  if(JSON.stringify(next)===JSON.stringify(current))return true;
  current=next;revision++;for(const fn of [...listeners])try{fn(current,revision);}catch(error){onError(error);}return true;
 },subscribe(fn){if(signal?.aborted)return ()=>{};listeners.add(fn);return ()=>listeners.delete(fn);},clear(){current=null;revision++;if(!signal?.aborted)for(const fn of [...listeners])try{fn(null,revision);}catch(error){onError(error);}},stop};
}
// Ignore a late response after another selection; never relabel an old quote.
export function matchesWorkbenchResponse(context,revision,identity){
 const c=context.value;return !!c&&context.revision===revision&&identity?.market===c.market&&identity.code===c.code&&identity.from===c.from&&identity.to===c.to;
}

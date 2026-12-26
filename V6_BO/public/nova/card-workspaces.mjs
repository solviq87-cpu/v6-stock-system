// Static destinations only. No pasted JSON, query credentials, stock IDs or
// write intents are carried from the diagnostic shell to the live workspace.
const destinations=Object.freeze({
 C01:'pulse/market-overview',C02:'pulse/market-overview',C03:'opportunities/all',
 C04:'pulse/auction-review',C05:'pulse/stock',C06:'pulse/chart',C07:'settings/preferences',
 C08:'assets/holdings',C09:'assets/risk',C10:'assets/paper',C11:'inbox/push',
 C12:'settings/diagnostics',C13:'settings/security',C14:'settings/security',C15:'settings/devices',
 C16:'settings/security?focus=recovery-phone',C17:'pulse/sectors',C18:'pulse/etf',C19:'pulse/events',
 C20:'lab/strategies',C21:'lab/strategies',C22:'lab/backtest',C23:'lab/learning',C24:'lab/records',
 C25:'settings/channels',C26:'lab/sources',C27:'assets/ledger',C28:'assets/authority',
 C29:'lab/strategies',C30:'lab/experiments',C31:'lab/backtest',C32:'lab/learning',
 C33:'settings/diagnostics',C34:'settings/source',C35:'settings/release',C36:'pulse/market-overview?focus=appearance',
 C37:'pulse/review',C38:'opportunities/intraday',C39:'inbox/assistant',C40:'lab/evidence'
});
export function cardWorkspace(id,role){
 if(typeof id!=='string'||!Object.hasOwn(destinations,id)||!['edit','view'].includes(role))return null;
 const path=id==='C26'&&role==='edit'?'lab/sources?focus=workbook':destinations[id];
 if(role!=='edit'&&(/^(assets|settings)\//.test(path)||path.startsWith('inbox/')||
   ['C24','C29','C30','C31','C32','C40'].includes(id)))return null;
 return '/nova/index.html#/'+path;
}

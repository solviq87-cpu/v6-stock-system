export function poolArchiveDate(value){
 if(typeof value!=='string'||!/^(?:\d{8}|\d{4}-\d{2}-\d{2})$/.test(value))return null;
 const day=value.replace(/^(\d{4})(\d{2})(\d{2})$/,"$1-$2-$3"),at=Date.parse(day+'T00:00:00Z');
 return Number.isFinite(at)&&new Date(at).toISOString().slice(0,10)===day?day:null;
}

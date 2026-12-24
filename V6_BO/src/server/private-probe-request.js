'use strict';

// Share only the outstanding private test slot. Never lend an editor's
// response to another session, or retain the hook, credentials or payload.
const pending = new WeakSet();
function acquirePrivateProbe(scheduler) {
  if (pending.has(scheduler)) return null;
  pending.add(scheduler);
  let active=true;
  return () => {
    if (active) pending.delete(scheduler);
    active=false;
  };
}

// Original clients send an empty POST or {token}. This endpoint never
// supports a target override, payload forwarding or a declined confirmation.
function validPrivateProbe(body,params,token) {
  let input;
  try { input=JSON.parse(body||'{}'); } catch { return false; }
  if (!input||typeof input!=='object'||Array.isArray(input)||
      Object.keys(input).some(key=>!['token','confirm'].includes(key))||
      Object.hasOwn(input,'confirm')&&input.confirm!==true||
      [...params.keys()].some(key=>key!=='token'||params.getAll(key).length!==1)) return false;
  const matches=value=>typeof value==='string'&&value.length>0&&value===token;
  return (!Object.hasOwn(input,'token')||matches(input.token))&&
    (!params.has('token')||matches(params.get('token')));
}

module.exports={validPrivateProbe,acquirePrivateProbe};

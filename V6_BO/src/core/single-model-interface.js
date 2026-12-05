'use strict';
/**
 * 仅使用显式传入的单个模型适配器；不内置提供方或凭据，也不自动传输数据。
 * 未配置适配器时，status() 返回 configured: false、model: null 和 providers: 0；
 * complete() 在校验请求前直接返回 unavailable，原因是“尚未指定模型”，text 为 null。
 * 无效适配器会在创建接口时抛错；已配置时，请求校验失败、适配器调用失败或响应无效
 * 均使 complete() 拒绝，不转换为 unavailable，也不切换到其他模型。
 */
function createSingleModelInterface({adapter=null}={}){
 if(adapter!==null&&(!adapter||typeof adapter.complete!=='function'||typeof adapter.id!=='string'||!adapter.id.trim()))throw Error('模型适配器无效');
 return Object.freeze({status:()=>({configured:!!adapter,model:adapter?.id||null,providers:adapter?1:0}),async complete(request){
  if(!adapter)return {status:'unavailable',reason:'尚未指定模型',text:null};
  if(!request||typeof request.prompt!=='string'||!request.prompt.trim()||Buffer.byteLength(request.prompt)>16384)throw Error('模型输入无效或超过16KB');
  const result=await adapter.complete({prompt:request.prompt});if(!result||typeof result.text!=='string'||Buffer.byteLength(result.text)>65536)throw Error('模型响应无效');
  return {status:'completed',model:adapter.id,text:result.text};
 }});
}
module.exports={createSingleModelInterface};

let sourceTurn=0,sourceSnapshot=null,sourceExport=0;
function clearSourceSession(){
  sourceTurn++;sourceExport++;sourceSnapshot=null;
  const box=document.getElementById('srcEdit'),status=document.getElementById('copySrcState');
  if(box)box.value='';
  if(status)status.textContent='';
}
async function loadSrc() {
  const turn=++sourceTurn, selector=document.getElementById('srcFile'), f=selector.value, box=document.getElementById('srcEdit');
  if(sourceSnapshot?.file!==f)box.value='';
  const pending=box.value;
  sourceSnapshot=null;
  if (!await requireUnlock('读取源码')) return;
  const token=LOCK.token;
  const r=await fetch('/api/source?file='+encodeURIComponent(f),{headers:{Authorization:'Bearer '+token},cache:'no-store'})
    .then(x=>x.json()).catch(()=>({}));
  if(turn!==sourceTurn||selector.value!==f||token!==LOCK.token||box.value!==pending)return;
  if(!r.ok||r.file!==f||typeof r.content!=='string'||!/^[a-f0-9]{64}$/.test(r.revision))
    return pageMsg('读取失败，请核对授权和文件后重试','err');
  sourceSnapshot={file:f,revision:r.revision};
  box.value=r.content;
  pageMsg('已读取 '+f+'（'+r.content.length+' 字符）','ok');
}
async function saveSrc() {
  const selector=document.getElementById('srcFile'),f=selector.value,box=document.getElementById('srcEdit'),content=box.value;
  const current=sourceSnapshot,turn=sourceTurn;
  if (!await requireUnlock('修改源码')) return;
  if(!current||current.file!==f||turn!==sourceTurn||selector.value!==f)return pageMsg('请先读取当前文件并核对版本','err');
  if(!content.trim())return pageMsg('内容为空，拒绝保存','err');
  const r=await post('/api/source',{file:f,content,token:LOCK.token,expectedRevision:current.revision});
  if(turn!==sourceTurn||selector.value!==f||sourceSnapshot!==current)return;
  if(!r.ok||r.file!==f||!/^[a-f0-9]{64}$/.test(r.revision))return pageMsg(r.error||'保存未确认，请重新读取版本','err');
  sourceSnapshot={file:f,revision:r.revision};
  pageMsg(box.value!==content?'已保存提交时的内容，当前草稿仍有修改':f+(r.unchanged?' 内容未变':' 已保存于 '+r.time),'ok');
}

// 复制所有源码：聚合白名单源码（server.js + 全部根目录 *.js + public/index.html + package.json，
// 排除 node_modules/.kline_cache/凭据与业务数据 json/自动生成的 package-lock.json）复制到剪贴板；
// 内容过大（剪贴板有上限）时自动下载为 all-source.txt，保证总能拿到完整源码。仅开发者可触发。
async function copyAllSource() {
  const st = document.getElementById('copySrcState'),turn=++sourceExport,token=LOCK.token;
  const current=()=>turn===sourceExport&&LOCK.unlocked&&token===LOCK.token;
  try {
    if (!await requireUnlock('复制源码')) return;
    st.textContent = '正在拉取源码…';
    // 后端返回 JSON：{ ok, count, size, source }（与 /api/source 一致；routes_smoke 要求 200 均为合法 JSON）
    const data = await fetch('/api/source-all',{headers:{Authorization:'Bearer '+LOCK.token},cache:'no-store'}).then(x => x.json()).catch(() => null);
    if(!current())return;
    if (!data || typeof data.source !== 'string' || !data.source.length) { st.textContent = '拉取失败（网络/鉴权/空内容）'; return; }
    if(!data.complete||data.expectedCount!==data.count||data.size!==data.source.length||data.missing?.length!==0){
      st.textContent='源码汇总不完整，未写入剪贴板。请核对文件后重试。';return;
    }
    const r = data.source;
    const sizeKB = (r.length / 1024).toFixed(0);
    try {
      await navigator.clipboard.writeText(r);
      if(!current())return;
      st.textContent = '✅ 已复制全部源码到剪贴板（约 ' + sizeKB + ' KB）';
    } catch (_) {
      if(!current())return;
      const blob = new Blob([r], { type: 'text/plain;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'all-source.txt';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(()=>URL.revokeObjectURL(a.href),0);
      st.textContent = '⚠️ 剪贴板不可用，已自动下载 all-source.txt（约 ' + sizeKB + ' KB）';
    }
  } catch (e) {
    st.textContent = '复制失败：' + ((e && e.message) || e);
  }
}

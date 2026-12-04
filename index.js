const workerURL = new URL('./worker.js',import.meta.url);
jQuery(async () => {
  const ctx = () => SillyTavern.getContext();
  const panel = document.createElement('details');
  panel.id='floorKeeper';
  panel.innerHTML = `<summary>聊天裁剪 · 保留楼号</summary>
  <label>单人聊天原始备份 <input type="file" accept=".jsonl"></label>
  <label>删除起始楼号 <input type="number" min="0" value="1"></label>
  <label>删除结束楼号（含） <input type="number" min="0" value="20000"></label>
  <button type="button">生成精简副本</button> <button type="button" hidden>取消</button>
  <output aria-live="polite"></output><a hidden>下载精简聊天</a>`;
  document.querySelector('#extensions_settings').append(panel);
  const [picker,first,last] = panel.querySelectorAll('input');
  const [run,cancel] = panel.querySelectorAll('button');
  const out=panel.querySelector('output'), link=panel.querySelector('a');
  let worker, url;
  function stop() {
    worker?.terminate(); worker=null;
    run.disabled=false; cancel.hidden=true;
  }
  cancel.onclick=()=>{stop();out.textContent='已取消';};
  run.onclick=()=>{
    const file=picker.files[0], start=first.valueAsNumber,end=last.valueAsNumber;
    if (url) URL.revokeObjectURL(url);
    link.hidden=true; link.removeAttribute('href');
    if (!file) {out.textContent='请先选择备份。';return;}
    try {
      worker=new Worker(workerURL);
      run.disabled=true; cancel.hidden=false;
      out.textContent='正在读取备份…';
      worker.onmessage=({data})=>{
        if ('progress' in data) {out.textContent='已读取 '+data.progress+'%';return;}
        stop();
        if (data.error) {out.textContent=data.error;return;}
        url=URL.createObjectURL(data.blob);
        link.href=url; link.download=file.name.replace(/\.jsonl$/i,'')+'-精简-'+start+'-'+end+'.jsonl';
        link.hidden=false;out.textContent='已保留 '+data.count+' 条。下载后导入同一角色。';
      };
      worker.onerror=()=>{stop();out.textContent='后台处理失败，请在电脑上重试。';};
      worker.postMessage({file,start,end});
    } catch(e) {stop();out.textContent=e.message;}
  };
  const chat=document.querySelector('#chat');
  function update(el) {
    const badge=el.querySelector('.mesIDDisplay');
    if (!badge) return;
    const map=ctx().chatMetadata?.floorKeeperV1;
    if (!map || !Number.isSafeInteger(map.start) || !Number.isSafeInteger(map.end)) {
      badge.removeAttribute('data-floor-keeper');return;
    }
    const id=Number(el.getAttribute('mesid'));
    if (!badge.hasAttribute('data-floor-keeper')) badge.style.setProperty('--fk-size',getComputedStyle(badge).fontSize);
    badge.dataset.floorKeeper='#'+(id < map.start ? id : id+map.end-map.start+1);
  }
  function refresh(){chat.querySelectorAll('.mes[mesid]').forEach(update);}
  new MutationObserver(records=>{
    const changed=new Set();
    for(const r of records){
      if(r.type==='attributes') changed.add(r.target);
      for(const n of r.addedNodes){
        if(n.nodeType!==1) continue;
        if(n.matches('.mes[mesid]')) changed.add(n);
        else if(n.matches('.mesIDDisplay')) {const el=n.closest('.mes');if(el) changed.add(el);}
        else n.querySelectorAll('.mes[mesid]').forEach(el=>changed.add(el));
      }
    }
    changed.forEach(update);
  }).observe(chat,{subtree:true,childList:true,attributes:true,attributeFilter:['mesid']});
  ctx().eventSource.on(ctx().eventTypes.CHAT_CHANGED,refresh);
  refresh();
});

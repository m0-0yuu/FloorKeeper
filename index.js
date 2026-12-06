import {rangesFor, displayFloor} from './floors.js';
import { getRequestHeaders } from '../../../../script.js';
const workerURL = new URL('./worker.js',import.meta.url);
jQuery(async () => {
  const ctx = () => SillyTavern.getContext();
  const panel = document.createElement('div');
  panel.id='floorKeeper';
  panel.className='inline-drawer';
  panel.innerHTML = `<div class="inline-drawer-toggle inline-drawer-header">
    <b>聊天裁剪 · 保留楼号</b>
    <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
  </div>
  <div class="inline-drawer-content">
  <label>单人聊天备份或已有精简副本 <input type="file" accept=".jsonl"></label>
  <label>操作 <select><option value="trim">按显示楼号裁剪</option><option value="copy">仅保存已有副本</option></select></label>
  <label>删除起始显示楼号 <input type="number" min="0" value="1"></label>
  <label>删除结束显示楼号（含） <input type="number" min="0" value="20000"></label>
  <button type="button" class="menu_button">读取并准备副本</button> <button type="button" class="menu_button" hidden>取消</button>
  <button type="button" hidden class="menu_button fk-save"></button><output aria-live="polite"></output><a hidden>下载精简聊天</a></div>`;
  document.querySelector('#extensions_settings').append(panel);
  const [picker,first,last] = panel.querySelectorAll('input');
  const mode=panel.querySelector('select');
  mode.onchange=()=>{first.disabled=last.disabled=mode.value==='copy';};
  const [run,cancel] = panel.querySelectorAll('button');
  const out=panel.querySelector('output'), link=panel.querySelector('a');
  let worker, url, prepared, saving=false;
  const save = panel.querySelector('.fk-save');
  function target() {
    const c=ctx();
    return c.groupId == null && c.characters?.[c.characterId] || null;
  }
  function showTarget() {
    const card=target();
    save.hidden=!prepared;
    save.disabled=!card || saving;
    save.textContent=card ? '保存到「'+card.name+'」的聊天列表' : '请先打开目标单人角色卡';
  }
  ctx().eventSource.on(ctx().eventTypes.CHAT_CHANGED,showTarget);
  save.onclick=async()=>{
    const card=target();
    if (!card || !prepared || saving) return;
    saving=true; run.disabled=true; showTarget();
    try {
      const nonce=Array.from(crypto.getRandomValues(new Uint32Array(2)),n=>n.toString(16)).join('-');
      const name=card.name.replace(/[\x00-\x1f<>:"/\\|?*]/g,'_').slice(0,60)+'-精简-'+new Date().toISOString().slice(0,10)+'-'+nonce;
      const fields=JSON.stringify({ch_name:card.name,avatar_url:card.avatar,file_name:name});
      const body=new Blob([fields.slice(0,-1),',"chat":',prepared,'}'],{type:'application/json'});
      const response=await fetch('/api/chats/save',{method:'POST',headers:getRequestHeaders(),body});
      if (!response.ok || !(await response.json()).ok) throw Error('酒馆返回 '+response.status);
      prepared=null;
      out.textContent='已保存到「'+card.name+'」。请打开管理聊天文件，选择 '+name;
    } catch(e) {out.textContent='保存未确认：'+e.message+'。请先检查该角色的聊天列表。';}
    finally {saving=false;run.disabled=false;showTarget();}
  };
  function stop() {
    worker?.terminate(); worker=null;
    run.disabled=false; cancel.hidden=true;
  }
  cancel.onclick=()=>{stop();out.textContent='已取消';};
  run.onclick=()=>{
    prepared=null;showTarget();
    const file=picker.files[0], start=first.valueAsNumber,end=last.valueAsNumber;
    if (url) URL.revokeObjectURL(url);
    link.hidden=true; link.removeAttribute('href');
    if (!file) {out.textContent='请先选择备份。';return;}
    try {
      worker=new Worker(workerURL,{type:"module"});
      run.disabled=true; cancel.hidden=false;
      out.textContent='正在读取备份…';
      worker.onmessage=({data})=>{
        if ('progress' in data) {out.textContent='已读取 '+data.progress+'%';return;}
        stop();
        if (data.error) {out.textContent=data.error;return;}
        url=URL.createObjectURL(data.blob);
        link.href=url; link.download=file.name.replace(/\.jsonl$/i,'')+(mode.value==='copy'?'':'-精简-'+start+'-'+end)+'.jsonl';
        prepared=data.rows;showTarget();link.hidden=false;out.textContent=('移除 '+data.removed+' 条，最后一楼 #'+data.lastFloor+'。')+'共 '+data.count+' 条，请点保存到角色。';
      };
      worker.onerror=()=>{stop();out.textContent='后台处理失败，请在电脑上重试。';};
      worker.postMessage({file,start,end,copyOnly:mode.value==="copy"});
    } catch(e) {stop();out.textContent=e.message;}
  };
  const chat=document.querySelector('#chat');
  function update(el) {
    const badge=el.querySelector('.mesIDDisplay');
    if (!badge) return;
    const ranges=rangesFor(ctx().chatMetadata);
    const id=Number(el.getAttribute('mesid'));
    if (!Number.isSafeInteger(id) || id<0) return;
    const mapped=Array.isArray(ranges) && ranges.length>0;
    if (!mapped && !badge.hasAttribute('data-floor-keeper')) return;
    const label='#'+(mapped ? displayFloor(id,ranges) : id);
    badge.toggleAttribute('data-floor-keeper',mapped);
    if (badge.textContent!==label) badge.textContent=label;
  }
  function refresh(){chat.querySelectorAll('.mes[mesid]').forEach(update);}
  new MutationObserver(records=>{
    const changed=new Set();
    for(const r of records){
      if(r.type==='attributes') changed.add(r.target);
      const target=r.target.nodeType===1 ? r.target : r.target.parentElement;
      if(target?.matches('.mesIDDisplay')) {
        const message=target.closest('.mes[mesid]');
        if(message) changed.add(message);
      }
      for(const n of r.addedNodes){
        if(n.nodeType!==1) continue;
        if(n.matches('.mes[mesid]')) changed.add(n);
        else if(n.matches('.mesIDDisplay')) {const el=n.closest('.mes');if(el) changed.add(el);}
        else n.querySelectorAll('.mes[mesid]').forEach(el=>changed.add(el));
      }
    }
    changed.forEach(update);
  }).observe(chat,{subtree:true,characterData:true,childList:true,attributes:true,attributeFilter:['mesid']});
  ctx().eventSource.on(ctx().eventTypes.CHAT_CHANGED,refresh);
  refresh();
});

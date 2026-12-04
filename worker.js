import {rangesFor, displayFloor, mergeRange} from './floors.js';
self.onmessage = async ({data:{file,start,end,copyOnly}}) => {
  try {
    if (!copyOnly && (![start,end].every(Number.isSafeInteger) || start < 0 || end < start)) throw Error('请输入有效的起止楼号。');
    let header, index = 0, pending = '', batch = '', parts = [];
    let previous, removed = 0;
    const arrayParts = [];
    function flush() {
      if (!batch) return;
      parts.push(new Blob([batch]));
      const rows = batch.trimEnd().split('\n');
      arrayParts.push(new Blob([arrayParts.length ? ',' : '', rows.join(',')]));
      batch = '';
    }
    const decoder = new TextDecoder('utf-8',{fatal:true});
    function line(raw) {
      if (!raw.trim()) return;
      const row = JSON.parse(raw);
      if (!header) {
        if (!row || typeof row !== 'object' || 'mes' in row || !('chat_metadata' in row || 'character_name' in row)) throw Error('请选择酒馆单人聊天的 JSONL 备份。');
        header = row;
        header.chat_metadata ??= {};
        if (typeof header.chat_metadata !== 'object' || Array.isArray(header.chat_metadata)) throw Error('聊天元数据异常。');
        previous = rangesFor(header.chat_metadata);
        if (!Array.isArray(previous) || !previous.every((r,i) => r && Number.isSafeInteger(r.start) && Number.isSafeInteger(r.end) && r.start >= 0 && r.end >= r.start && (!i || r.start > previous[i-1].end))) throw Error('备份楼号记录异常。');
        if (!copyOnly) {
          const ranges = mergeRange(previous,{start,end});
          delete header.chat_metadata.floorKeeperV1;
          if (ranges.length === 1) header.chat_metadata.floorKeeperV1 = ranges[0];
          else header.chat_metadata.floorKeeperRanges = ranges;
          if (ranges.length === 1) delete header.chat_metadata.floorKeeperRanges;
        }
        batch = JSON.stringify(header)+'\n';
        return;
      }
      if (typeof row?.mes !== 'string') throw Error('消息格式异常，楼号 #'+index);
      const floor = displayFloor(index, previous);
      if (!copyOnly && floor >= start && floor <= end) removed++;
      else batch += raw+'\n';
      index++;
      if (batch.length >= 262144) flush();
    }
    const step = 262144;
    for (let pos=0; pos<file.size; pos+=step) {
      const bytes = await file.slice(pos,pos+step).arrayBuffer();
      const lines = (pending + decoder.decode(bytes,{stream:true})).split('\n');
      pending = lines.pop();
      for (const raw of lines) line(raw);
      self.postMessage({progress:Math.min(100,Math.floor((pos+bytes.byteLength)/file.size*100))});
    }
    line(pending + decoder.decode());
    const lastFloor = index ? displayFloor(index-1,previous) : -1;
    if (!index) throw Error('备份没有消息。');
    if (!copyOnly && end >= lastFloor) throw Error('请保留最后一条消息，当前最后一楼为 #'+lastFloor);
    if (!copyOnly && !removed) throw Error('所选范围没有现存消息。已有副本可选择「仅保存」。');
    flush();
    self.postMessage({blob:new Blob(parts,{type:'application/octet-stream'}),rows:new Blob(['[',...arrayParts,']']),removed,count:index-removed,lastFloor});
  } catch(e) { self.postMessage({error:e.message}); }
};

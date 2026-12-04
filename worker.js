self.onmessage = async ({data:{file,start,end}}) => {
  try {
    if (![start,end].every(Number.isSafeInteger) || start < 0 || end < start) throw Error('请输入有效的起止楼号。');
    let header, index = 0, pending = '', batch = '', parts = [];
    const decoder = new TextDecoder('utf-8',{fatal:true});
    function line(raw) {
      if (!raw.trim()) return;
      const row = JSON.parse(raw);
      if (!header) {
        if (!row || typeof row !== 'object' || 'mes' in row || !('chat_metadata' in row || 'character_name' in row)) throw Error('请选择酒馆单人聊天的 JSONL 备份。');
        header = row;
        header.chat_metadata ??= {};
        if (typeof header.chat_metadata !== 'object' || Array.isArray(header.chat_metadata)) throw Error('聊天元数据异常。');
        if ('floorKeeperV1' in header.chat_metadata) throw Error('请使用原始备份重新选择裁剪范围。');
        header.chat_metadata.floorKeeperV1 = {start,end};
        batch = JSON.stringify(header)+'\n';
        return;
      }
      if (typeof row?.mes !== 'string') throw Error('消息格式异常，楼号 #'+index);
      if (index < start || index > end) batch += raw+'\n';
      index++;
      if (batch.length >= 262144) { parts.push(new Blob([batch])); batch=''; }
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
    if (end >= index-1) throw Error('结束楼号之后至少需保留一条消息。此文件最后一楼为 #'+(index-1));
    parts.push(batch);
    self.postMessage({blob:new Blob(parts,{type:'application/octet-stream'}),count:index-(end-start+1)});
  } catch(e) { self.postMessage({error:e.message}); }
};

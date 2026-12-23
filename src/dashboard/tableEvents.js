// Chỉ báo có thay đổi. Mỗi lần lấy bài và ví phải xác minh lại quyền.
module.exports = function tableEvents(res, gid, store) {
  res.set({'Content-Type':'text/event-stream','X-Accel-Buffering':'no','Cache-Control':'no-cache, no-transform'});
  res.write('retry: 2000\ndata: ready\n\n');
  let dirty;
  const off=store.subscribe(gid,()=>{
    if(dirty) return;
    dirty=setTimeout(()=>{dirty=null;res.write('data: update\n\n');},100);
  });
  const heartbeat=setInterval(()=>res.write(': keepalive\n\n'),15000);
  const reconnect=setTimeout(()=>res.end(),300000);
  res.on('close',()=>{off();clearInterval(heartbeat);clearTimeout(reconnect);clearTimeout(dirty);});
};

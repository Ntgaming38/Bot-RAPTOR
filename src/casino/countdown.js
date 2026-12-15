const {AsyncLocalStorage}=require('node:async_hooks');
const {RateLimitError}=require('discord.js');

// discord.js tự chờ rồi gửi lại khi gặp 429. Chỉ bỏ qua lần sửa chữ
// của đồng hồ, giữ cơ chế chờ mặc định cho kết quả và các lệnh khác.
const edits=new AsyncLocalStorage();
const rejectOnRateLimit=()=>edits.getStore()===true;
async function editText(slot,now,send) {
  if(slot.retryAt>now()) return;
  try {
    await edits.run(true,send);
    return true;
  } catch(error) {
    if(!(error instanceof RateLimitError) && error.status!==429 && error.code!==429) throw error;
    const delay=Number(error.retryAfter ?? error.timeToReset ?? 0);
    if(delay>0) slot.retryAt=now()+delay;
    if(!slot.warned) {
      slot.warned=true;
      console.warn('[casino] Discord 429 · Bỏ nhịp đồng hồ, không gửi lại số cũ.');
    }
  }
}
module.exports={rejectOnRateLimit,editText};

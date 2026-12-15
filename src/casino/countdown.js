const {AsyncLocalStorage}=require('node:async_hooks');
const {DefaultRestOptions,RateLimitError}=require('discord.js');

const edits=new AsyncLocalStorage();
class ExpiredTick extends Error {}

// discord.js hỏi rejectOnRateLimit cả trước khi gửi (chờ hạn mức cục bộ)
// lẫn sau HTTP 429. Chỉ cho phép chờ trước khi gửi và còn nửa giây để đọc.
function restOptions(request=DefaultRestOptions.makeRequest) {
  return {
    rejectOnRateLimit(info) {
      const tick=edits.getStore();
      if(!tick) return false;
      if(tick.http429) return true;
      const delay=info.retryAfter;
      if(!(delay>0 && tick.now()+delay<=tick.until-500)) return true;
      tick.waited=true;
      return false;
    },
    async makeRequest(url,options) {
      const tick=edits.getStore();
      if(!tick) return request(url,options);
      // Hàng chờ của thư viện hoặc vòng lặp Node có thể chậm hơn dự kiến.
      if(tick.now()>=tick.until) throw new ExpiredTick();
      const response=await request(url,options);
      tick.http429=response.status===429;
      return response;
    },
  };
}
async function editText(slot,now,send,until) {
  if(slot.retryAt>now()) return false;
  const tick={now,until,http429:false,waited:false};
  try {
    await edits.run(tick,send);
    if(tick.waited) slot.waited=(slot.waited||0)+1;
    return true;
  } catch(error) {
    if(error instanceof ExpiredTick || (error instanceof RateLimitError && !tick.http429)) return false;
    if(!(error instanceof RateLimitError) && error.status!==429 && error.code!==429) throw error;
    slot.http429=(slot.http429||0)+1;
    const delay=Number(error.retryAfter ?? error.timeToReset ?? 0);
    if(delay>0) slot.retryAt=now()+delay;
    if(!slot.warned) {
      slot.warned=true;
      console.warn('[casino] Discord 429 · Bỏ nhịp đồng hồ, không gửi lại số cũ.');
    }
    return false;
  }
}
module.exports={restOptions,editText};

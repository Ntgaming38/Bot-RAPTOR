// Dùng cùng ngân sách cho Qwen trên llama.cpp và Ollama.
const contextSize = 3072;
const contextFor=model=>model==='qwen3:4b-instruct'?4096:contextSize;
const normal = 320;
const detailed = 480;
const brief = 128;
function timeout(limit,model) {
  const scale = model==='qwen3:4b-instruct' ? 3 : model==='qwen3:1.7b' ? 2 : 1;
  return scale * (limit <= brief ? 60_000 : limit <= normal ? 95_000 : 130_000);
}
const isQwen = name => ['qwen3:0.6b','qwen3:1.7b','qwen3:4b-instruct'].includes(name);

function plan(q,model) {
  const short = !/\b(khong|dung) (?:qua |tra loi |noi )?(?:ngan|tom tat)\b/.test(q) && /\b(ngan gon|tom tat ngan|chi (?:can |ghi )?(?:dap an|ket qua|mot cau|1 cau)|tra loi ngan|noi ngan|tl;dr|briefly|just the answer)\b/.test(q);
  if (short) return {limit:brief, guide:'Trả lời ngắn gọn, đúng trọng tâm theo yêu cầu.'};
  const count = q.match(/\b([1-9]|10) (?:cach|buoc|vi du|goi y|ly do|y tuong|phuong an|diem|meo|loi khuyen)\b/)?.[1];
  const explain = /\b(cu the|chi tiet|giai thich|tai sao|vi sao|the nao|lam sao|huong dan|tung buoc|vi du|so sanh|khac nhau|phan tich|liet ke|uu nhuoc|noi ro|noi them|noi tiep|viet tiep|day du|ke hoach|goi y|how to|explain|compare)\b/.test(q);
  if (count || explain || q.length > 150 || /\?.+\?/.test(q)) {
    const format = count ? 'Bắt đầu ngay từ mục 1. Đánh số đủ '+count+' mục. Mỗi mục tối đa 2 câu. Mỗi mục nêu một ý khác nhau và một ví dụ áp dụng được ngay.' :
      /\b(huong dan|tung buoc|lam sao|cach lam)\b/.test(q) ? 'Đánh số từng bước, nêu cách làm và kết quả cần thấy.' :
      /\b(so sanh|khac nhau)\b/.test(q) ? 'So sánh hai bên theo từng tiêu chí và cho ví dụ cụ thể.' :
      'Giải thích nguyên nhân và minh họa bằng ví dụ cụ thể khi phù hợp.';
    return {limit:model==='qwen3:4b-instruct'?768:detailed, guide:'Trả lời lần lượt mọi ý trong câu hỏi. '+format+' Ưu tiên thông tin hữu ích, khoảng 90–150 từ nếu cần.'};
  }
  return {limit:normal, guide:'Trả lời thẳng câu hỏi, sau đó giải thích rõ và cho ví dụ khi hữu ích. Chào hỏi và câu hỏi đơn giản thì trả lời tự nhiên.'};
}

// Không gửi nửa câu hoặc một mục đánh số đang viết dở khi chạm giới hạn.
function finish(content, reason) {
  const text = String(content || '').replace(/<think>[\s\S]*?<\/think>/gi,'').trim();
  if (!text || reason !== 'length') return text;
  const ends = [...text.matchAll(/[.!?。！？](?:["”’)*]+)?(?=\s|$)/gu)]
    .filter(m => !/(?:^|\n)\s*\d+$/.test(text.slice(0,m.index)));
  const end = ends.at(-1);
  const cut = end ? end.index+end[0].length : text.lastIndexOf('\n');
  const body = cut > 0 ? text.slice(0,cut).trim() : text+'…';
  return body+'\n\n*Mình đã chạm giới hạn tạo văn bản. Bạn muốn mình nói tiếp phần nào?*';
}
module.exports = {contextSize, contextFor, normal, timeout, plan, finish, isQwen};

// Liên kết được chuyển cho Discord. Bot không tải ảnh từ URL do quản trị viên nhập.
function validImage(value) {
  if (value == null || value==='') return true;
  if (typeof value !== 'string' || value.length > 1000 || !/^https?:\/\//i.test(value)) return false;
  try { const url=new URL(value); return !!url.hostname && !url.username && !url.password; }
  catch { return false; }
}

function clean(data) {
  const out={};
  for (const key of ['logo','banner']) {
    const value=data?.[key];
    if (value && validImage(value)) out[key]=value;
  }
  if (/^#[a-f0-9]{6}$/i.test(data?.color)) out.color=String(data.color);
  if (typeof data?.footer==='string' && data.footer.trim()) out.footer=data.footer.trim().slice(0,150);
  return Object.keys(out).length ? out : null;
}

function apply(card,style) {
  const value=clean(style);
  if (value?.logo) card.setThumbnail(value.logo);
  if (value?.banner) card.setImage(value.banner);
  if (value?.color) card.setColor(value.color);
  if (value?.footer) card.setFooter({text:value.footer});
  return card;
}

// Tin dạng chữ vẫn giữ nguyên khi server chưa chọn cách trình bày riêng.
function content(text,style) {
  if (!clean(style)) return {content:text};
  return {embeds:[apply(require('./embeds').embed({description:text.slice(0,4096)}),style)]};
}

function validate(req,res,next) {
  const body=req.body;
  if (req.method!=='PUT' || !body) return next();
  const images=['imageUrl','bannerUrl','ticketPanelImageUrl','thumbnailUrl'];
  const invalid=()=>res.status(400).json({error:'Dán link ảnh HTTP hoặc HTTPS hợp lệ, tối đa 1.000 ký tự.'});
  for (const key of images) if (!validImage(body[key])) return invalid();
  for (const key of ['look','ticketLook','automodLook','levelLook','giveawayLook','starboardLook','musicLook']) {
    if (body[key]===undefined) continue;
    if (!validImage(body[key]?.logo) || !validImage(body[key]?.banner)) return invalid();
    body[key]=clean(body[key]);
  }
  next();
}
module.exports={validImage,clean,apply,content,validate};

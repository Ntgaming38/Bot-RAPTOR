// Không gán dữ liệu thành viên hay nội dung nháp vào innerHTML.
module.exports = function previewCard(key,validImage,slide) {
  function node(tag,cls,text) {
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text)n.textContent=text;
    return n;
  }
  const box=node('section','sample');
  box.id=key+'-pv';box.setAttribute('aria-label','Xem trước trên Discord');
  const header=node('div','sample-head'),target=node('span'),screen=node('button','','Điện thoại');
  screen.type='button';screen.setAttribute('aria-pressed','false');
  screen.onclick=()=>{
    const phone=box.classList.toggle('phone');
    screen.setAttribute('aria-pressed',String(phone));
    screen.textContent=phone?'Máy tính':'Điện thoại';
  };
  header.append(node('b','','XEM TRƯỚC'),target,screen);
  const body=node('div','sample-body'),content=node('div');
  const avatar=node('img','sample-avatar');avatar.alt='';avatar.src='/dashboard/logo.jpg?v=3';
  const sender=node('div','sender','RAPTOR');sender.append(node('small','','APP'));
  const message=node('div','message'),extra=node('div'),note=node('div','tip'),pages=node('div','sample-pages');
  content.append(sender,message,extra);body.append(avatar,content);box.append(header,body,pages,note);
  // Giữ lại ảnh đã tải trong lúc sửa nội dung, nhất là thẻ nhạc được dựng theo yêu cầu.
  const images=new Map();
  function media(parent,url,cls) {
    if(!url)return;
    const broken=node('small','media-error','Không tải được ảnh. Kiểm tra lại link trực tiếp.');
    if(!validImage(url)&&!/^\/dashboard\/(logo\.jpg|music-art\/\w+|api\/guilds\/\d+\/music\/preview\/\w+)/.test(url)){
      parent.append(broken);return;
    }
    const id=cls==='big-art' && key==='mx' && url.startsWith('/dashboard/') ? 'track' : cls;
    const current=images.get(id);
    if(current?.url===url){parent.append(current.img);return;}
    const img=node('img',cls);
    img.alt=cls==='big-art'?'Ảnh lớn':'Logo';
    img.loading='lazy';img.referrerPolicy='no-referrer';
    images.set(id,{url,img});
    img.onerror=()=>{
      if(images.get(id)?.img===img)images.delete(id);
      img.replaceWith(broken);
    };
    img.src=url;parent.append(img);
  }
  function rich(el,text) {
    const tokens=String(text || '').split(/(\*\*[^*\n]+\*\*|(?:@|#)[\p{L}\p{M}\p{N}_-]+)/gu);
    for (const s of tokens) {
      if(s.startsWith('**') && s.endsWith('**') && s.length>4)el.append(node('b','',s.slice(2,-2)));
      else if(/^[@#]/.test(s))el.append(node('span','mention',s));
      else el.append(s);
    }
  }
  let last;
  function render(d) {
    const serial=JSON.stringify(d);
    if(serial===last)return;
    last=serial;
    target.textContent=d.target;
    message.replaceChildren();extra.replaceChildren();
    if(d.cover)media(message,d.cover,'big-art');
    message.classList.toggle('plain',!!d.plain);
    message.style.borderLeftColor=d.color || '#8e8aff';
    media(message,d.thumb,'tiny-art');
    if(d.author)message.append(node('div','sample-footer',d.author));
    if(d.title)message.append(node('div','heading',d.title));
    const line=node('div');
    rich(line,d.body);message.append(line);
    media(message,d.image,'big-art');
    if(!d.image && d.card){
      const card=node('div','hello');
      media(card,'/dashboard/logo.jpg?v=3','');
      message.append(card);
    }
    if(!d.image && (d.rainbow || d.card))message.append(node('div','stripe'));
    if(d.footer)message.append(node('div','sample-footer',d.footer));
    const rows=d.rows || (d.buttons?[d.buttons]:[]);
    for(const row of rows){
      const group=node('div','buttons');
      for(const button of row)group.append(node('span',button.endsWith('▾')?'menu':
        /^(Role của tôi|🎫|🎉|Ⅱ |▶ )/.test(button)?'primary':'',button));
      extra.append(group);
    }
    if(d.choices?.length){
      const list=node('details');list.append(node('summary','','Xem '+d.choices.length+' lựa chọn'));
      for(const label of d.choices)list.append(node('div','sample-footer',label));
      extra.append(list);
    }
    if(d.reactions?.length) {
      const reactions=node('div','buttons');
      for(const icon of d.reactions)reactions.append(node('span','',icon+'  1'));
      extra.append(reactions);
    }
    note.textContent=d.tip || '';
    pages.replaceChildren();
    if(d.pages>1) {
      for(const [text,delta] of [['‹ Trước',-1],['Sau ›',1]]) {
        const b=node('button','',text);
        b.type='button';b.disabled=d.index+delta<0 || d.index+delta>=d.pages;
        b.onclick=()=>slide(d.index+delta);pages.append(b);
      }
    }
    pages.hidden=!pages.childElementCount;
  }
  return {box,render};
};

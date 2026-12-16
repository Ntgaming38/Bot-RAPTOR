// Các mô tả này chỉ đọc bản nháp. Mọi thao tác gửi / lưu nằm ở các nút của Dashboard.
module.exports = function previews($, ctx, templates, describe, ordinal) {
  const val = key => $(key).value;
  const yes = key => $(key).checked;
  const selected = key => $(key).selectedOptions[0]?.text || '—';
  const guild = () => ctx.meta()?.guild || { name:'Server' };
  const viewer = () => ctx.meta()?.viewer || 'Bạn';
  const role = id => '@' + (ctx.meta()?.roles?.find(r=>r.id===id)?.name || id);
  const channel = id => id ? '#' + (ctx.meta()?.channels?.find(c=>c.id===id)?.name || id) : 'Chưa chọn kênh';
  const ch = input => channel(val(input));
  const logo = '/dashboard/logo.jpg?v=3';
  const vars = (text,data) => text.replace(/\{(\w+)\}/g,(token,k)=>Object.hasOwn(data,k) ? data[k] : token);
  function member() {
    return {user:'@'+viewer(),mention:'@'+viewer(),username:viewer(),tag:viewer(),server:guild().name,
      members:guild().memberCount ?? '…',membercount:guild().memberCount ?? '…',created:'[ngày tạo tài khoản]'};
  }
  function welcome() {
    const v=member();
    const data={...v,member:v.user,server:'**'+v.server+'**',count:typeof v.members==='number'?'**'+ordinal(v.members)+'**':'…',membercount:'**'+v.membercount+'**',
      role:val('w-role') ? ch('w-role') : '**role-sever**',rules:val('w-rules')?ch('w-rules'):'**rule-discord**',
      announce:val('w-ann')?ch('w-ann'):'**thông-báo**',chat:val('w-chat')?ch('w-chat'):'**chat-chung**'};
    const buttons=ctx.links().map(b=>b.label+' ↗');
    if(val('w-accept'))buttons.unshift('✅ Tôi đồng ý luật');
    const banner=val('w-banner').trim();
    return {target:ch('w-channel'),title:val('w-title') || 'By '+v.server,
      body:vars((val('w-desc')||templates.welcome).slice(0,2000),data).slice(0,2000),
      color:val('w-color'),thumb:val('w-image') || logo,image:banner,
      card:!banner && val('w-card')==='1',rainbow:!banner && val('w-rainbow')==='1',
      buttons, reactions:val('w-reactions').split(',').map(s=>s.trim()).filter(Boolean).slice(0,5),
      footer:v.tag+' · vừa xong',
      tip:['Mẫu khi có thành viên mới.',val('w-dm')==='1'?'Có gửi tin riêng.':'',
        val('w-autorole')?'Khi vào server nhận '+role(val('w-autorole'))+'.':'',
        val('w-accept')?'Đồng ý luật để nhận '+role(val('w-accept'))+'.':'',
        'Gửi thử sẽ đăng bản đã lưu lên Discord.'].filter(Boolean).join(' ')};
  }
  function goodbye() {
    const v=member();
    return {target:ch('g-channel'),title:val('g-title') || '👋 Tạm biệt '+v.username,
      body:vars(val('g-text') || templates.goodbye,v).slice(0,2000),color:val('g-color'),
      thumb:val('g-image')||ctx.meta()?.avatar||logo,tip:'Tên và ảnh thành viên là minh họa. Gửi thử sẽ đăng bản đã lưu lên Discord.'};
  }
  function announce() {
    const parts=val('a-text').split(/\r?\n---\r?\n/).map(t=>t.trim()).filter(Boolean);
    const i=Math.min(ctx.slide(),Math.max(0,parts.length-1));
    return {target:ch('a-channel'),title:val('a-title')||'📢 THÔNG BÁO',color:val('a-color'),
      body:vars(parts[i] || 'Nhập nội dung thông báo…',{server:guild().name,members:guild().memberCount ?? '…'}),
      pages:parts.length,index:i,footer:parts.length>1?'Tin '+(i+1)+'/'+parts.length:'',
      tip:(Number(val('a-min'))?'Đổi tin mỗi '+val('a-min')+' phút.':'Không tự xoay tin.')+' Khi lưu, bot sẽ đăng tin đang xem vào kênh.'};
  }
  function roles() {
    const b=ctx.board(), v=describe(b,guild(),role);
    const t=templates.themes.find(o=>o.value===b.theme);
    const button=it=>[it.emoji,it.label || role(it.roleId)].filter(Boolean).join(' ');
    const rows=[];
    if(v.count && v.select) rows.push([v.placeholder+'  ▾']);
    else if(!v.reactions)for(let i=0;i<v.count;i+=v.width)rows.push(b.items.slice(i,i+v.width).map(button));
    if(v.mine && v.count)rows.push(['Role của tôi']);
    return {title:v.title,body:v.description,footer:v.footer,target:channel(b.channelId),
      author:!v.classic?'RAPTOR   /   '+v.count+' ROLE':'',color:t?.color,thumb:b.thumbnailUrl||guild().icon,
      image:!v.classic && t?'/dashboard/music-art/'+t.value:'',rainbow:v.classic && b.rainbowBar,rows,
      reactions:v.reactions ? b.items.map(it=>it.emoji || '⚠️') : [],
      choices:v.select ? b.items.map(it=>button(it)+' · '+(it.note || 'Nhận hoặc gỡ '+role(it.roleId))) : [],
      tip:!v.count?'Thêm role để xem các lựa chọn.':'Lưu sẽ tạo hoặc cập nhật tin nhắn ở kênh đã chọn.'};
  }
  function music() {
    const m=ctx.music(), theme=val('u-theme') || 'galaxy',arcade=theme==='arcade';
    const paused=m?.paused?(arcade?'▶ Phát tiếp':'▶ Tiếp tục'):'Ⅱ Tạm dừng';
    const sources=['🔎 Tìm bài','📻 Radio','🎵 Playlist'];
    const playing=[paused,'⏭ Tiếp','＋ Thêm bài'];
    const rows=arcade ? [m?.playing ? playing : sources,[m?.playing?'Hàng chờ, âm lượng và thêm… ▾':'Yêu thích, lịch sử và cài đặt… ▾']] :
      [['⏮ Trước',paused,'⏭ Tiếp','⏹ Dừng'],['−10%','+10%','Trộn','Lặp'],['Yêu thích','Hàng chờ','Lời bài','EQ'],sources,['Chức năng nâng cao ▾']];
    return {title:arcade?'🎧 '+(m?.voice||'Phòng nhạc'):'🎧 RAPTOR Music',target:ch('mx-channel'),
      image:'/dashboard/api/guilds/'+ctx.gid+'/music/preview/'+theme+'?track='+encodeURIComponent(m?.trackId || '')+'&paused='+Number(!!m?.paused),
      color:arcade?'#72f2ff':'#bca4fa',rows,footer:'Gửi tên bài hoặc link vào kênh này để thêm nhạc.',
      tip:(m?.musicTheme && theme!==m.musicTheme?'Đang xem thử. Lưu cài đặt nhạc trước khi đặt bảng để dùng giao diện này. ':'')+
        'Cần quyền đính kèm tệp để hiện ảnh trên Discord.'};
  }
  function status() {
    const data=ctx.meta()?.status;
    const seconds=Number(val('s-board-int'));
    const every=seconds>=30 ? Math.min(3600,seconds) : 60;
    return {target:ch('s-board-ch'),title:'📊 Trạng thái server '+guild().name,thumb:guild().icon,
      body:['👥 **'+(guild().memberCount ?? '…')+' thành viên trong server**',
        '🟢 Đang online · '+(data?.active ?? '—'),'⚪ Đang offline · '+(data?.offline ?? '—'),
        '🤖 Bot · '+(data?.bots ?? '—'),'🎙️ Đang trong voice · '+(data?.voice ?? '—')].join('\n'),
      footer:'Tự động cập nhật mỗi '+every+' giây',
      tip:data?'Số liệu tại thời điểm mở Dashboard.':'Bot sẽ điền số liệu còn thiếu khi đăng bảng.'};
  }
  function rankings() {
    const n=Math.max(3,Math.min(25,Number(val('l-limit'))||10));
    const list=(ctx.overview()?.top || []).slice(0,n);
    return {target:ch('l-channel'),title:'🏆 Top level '+guild().name,
      body:list.map((u,i)=>'**#'+(i+1)+'** '+u.name+' — Level **'+u.level+'** ('+u.xp+' XP)').join('\n') ||
        (ctx.overview()?.top ? '📭 Chưa có ai có XP. Hãy chat để lên level!' : 'Chưa có dữ liệu xếp hạng.'),
      tip:'Xem trước tối đa 5 hạng đầu. Khi lưu, bot đăng tối đa '+n+' người và tự cập nhật mỗi 10 phút.'};
  }
  function ticket() {
    const types=ctx.tickets().map(t=>t.label).join(', ');
    return {target:'Kênh chạy /ticket setup',title:val('k-title') || '🎫 Bạn cần hỗ trợ - hãy mở ticket!',
      body:val('k-desc') || templates.ticket,thumb:val('k-img'),buttons:['🎫 Mở Ticket'],
      footer:'Mỗi người chỉ có 1 ticket mở cùng lúc',
      tip:['Cài đặt áp dụng cho bảng gửi mới.',val('k-cat')?'Kênh mới thuộc '+selected('k-cat')+'.':'',
        val('k-staff')?'Nhân viên '+role(val('k-staff'))+'.':'',types?'Loại hỗ trợ · '+types:''].filter(Boolean).join(' ')};
  }
  function embed() {
    const d=ctx.embed();
    const link=/^https?:\/\//i.test(d.btnUrl);
    return {target:ch('e-ch'),title:d.title,body:d.description || (!d.title&&!d.image?'Nhập nội dung để xem bố cục…':''),
      color:d.color,image:d.image,thumb:d.thumbnail,footer:d.footer,buttons:d.btnLabel&&link?[d.btnLabel+' ↗']:[],
      tip:d.btnLabel&&!link?'Cần liên kết HTTP hoặc HTTPS để hiện nút.':'Gửi lên Discord tạo tin nhắn thật. Lưu mẫu chỉ lưu nội dung.'};
  }
  function logs() {
    const labels=[...$('o-types').querySelectorAll('input:checked')].map(el=>el.parentElement.textContent.trim());
    return {target:channel(val('o-logid').trim()||val('o-channel')),title:labels[0] || 'Nhật ký đã tắt',
      body:labels.length?'Thành viên · @'+viewer()+'\nKênh và nội dung sự kiện sẽ hiện tại đây.':'Chọn loại sự kiện cần ghi lại.',
      tip:'Minh họa một sự kiện trong '+labels.length+' loại đang bật. ID nhập tay được ưu tiên.'};
  }
  function voice() {
    const name=(val('tv-name')||'🎧 Phòng của {user}').replaceAll('{user}',viewer());
    return {target:name,title:'🎛️ Bảng điều khiển phòng voice',color:'#d63031',
      body:'Chủ phòng · @'+viewer()+'\n🔓 Đang mở   ·   '+(Number(val('tv-limit'))?val('tv-limit')+' người':'Không giới hạn')+
        '\nPhòng tự xóa khi mọi người rời hết.',
      rows:[['🔒 Khóa phòng','✏️ Đổi tên','👥 Giới hạn người','👑 Nhận phòng'],['✅ Cho phép một người vào phòng ▾'],['🚫 Đá một người khỏi phòng ▾']],
      tip:yes('tv-on')?'Tạo khi thành viên vào '+ch('tv-gen')+'. Tối đa '+val('tv-max')+' phòng mỗi người.':'Tạo phòng tạm đang tắt.'};
  }
  const messages = {
    'am-save':()=>({target:'Kênh có tin vi phạm',
      body:'⚠️ @'+viewer()+', tin nhắn của bạn bị xóa (vi phạm **[tên quy tắc]**).',
      tip:'Minh họa khi AutoMod xóa tin. Cảnh báo tự biến mất sau 5 giây.'}),
    'scf-save':()=>({target:'Kênh có link đáng ngờ',
      body:'⚠️ @'+viewer()+' — link **[tên miền]** bị nghi là lừa đảo nên đã bị xóa. Mọi người cẩn thận với link lạ nhé!',
      tip:yes('scf-on')?'Cảnh báo tự biến mất sau 12 giây.':'Đang tắt bộ lọc link lừa đảo.'}),
    'w-save':welcome,'g-save':goodbye,'a-save':announce,'r-save':roles,'e-send':embed,'s-board-post':status,
    'k-save':ticket,'l-save':rankings,'o-save':logs,'tv-save':voice,'mx-setup':music,
    'v-save':()=>({target:ch('v-channel'),title:'🎉 GIVEAWAY 🎉',color:'#ed6eb8',
      body:'**Giải thưởng · [tên giải]**\n👥 Số người thắng · '+(val('v-winners') || 1)+'\n⏰ Kết thúc sau '+(val('v-duration')||'10m')+'\n🎟️ Tham gia · 0 người',
      buttons:['🎉 Tham gia (0)'],tip:'Mẫu khi bắt đầu bằng /giveaway start. Lưu chỉ đặt giá trị mặc định.'}),
    'set-save':()=>({target:ch('sb-ch'),title:'⭐ Tin nhắn nổi bật',body:'Nội dung được thành viên bình chọn\n**Nguồn**\nNhảy tới tin nhắn · #kênh gốc',
      color:'#e9c33c',footer:(val('sb-emoji')||'⭐')+' '+(val('sb-th')||3),tip:yes('sb-on')?'Mẫu đăng khi tin đạt đủ lượt bình chọn.':'Starboard đang tắt.'}),
    'sf-save':()=>({target:ch('sf-ch'),body:'🎬 **Video mới trên TikTok!**\n[Tiêu đề video]\n[Liên kết đến video mới]',
      tip:yes('sf-on')?'Mẫu thông báo khi có video mới. Bot kiểm tra nguồn mỗi 10 phút.':'Thông báo video đang tắt.'}),
    'ai-save':()=>({target:val('ai-channel')?ch('ai-channel'):'Khi thành viên nhắc đến bot',body:({friendly:'Chào bạn! Hôm nay bạn thế nào?',playful:'RAPTOR có mặt! Hôm nay tám chuyện hay bật nhạc nào?',formal:'Xin chào. Tôi có thể giúp bạn tìm thông tin server hoặc điều khiển nhạc.'})[val('ai-tone')],
      tip:yes('ai-on')?'Minh họa vị trí phản hồi bằng '+selected('ai-provider')+'. Xem trước không gọi AI.':'Trò chuyện AI đang tắt.'}),
    'x-save':()=>({target:val('x-channel')?ch('x-channel'):'Chưa chọn kênh',body:'🎉 @'+viewer()+' đã lên **level 2**!',
      tip:val('x-on')!=='1'?'Hệ thống cấp độ đang tắt.':(val('x-msg')!=='1'?'Thông báo lên cấp đang tắt. ':val('x-channel')?'Chỉ gửi vào kênh đã chọn. ':'Chưa chọn kênh nên bot không gửi tin. ')+
        val('x-min')+'–'+val('x-max')+' XP mỗi '+val('x-cd')+' giây. '+(val('x-vc-on')==='1'?val('x-vc-xp')+' XP mỗi phút thoại.':'')}),
  };
  return { messages,role,selected,ch,val,yes };
};

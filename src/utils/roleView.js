// Cùng một mô tả cho tin nhắn Discord và bản xem trước trên web.
const themes = [
  { value:'arcade', name:'Tokyo Arcade', color:'#64ecff' },
  { value:'gaming', name:'RAPTOR Gaming', color:'#ff5169' },
  { value:'tokyo', name:'Tokyo Night', color:'#ae91ff' },
  { value:'classic', name:'Cổ điển', color:'#8291ff' },
];
const choices = themes.map(({value,name}) => ({value,name}));

// Không dùng biến bên ngoài. Dashboard cũng chạy hàm này trong trình duyệt.
function describe(board, guild, roleName = id => '<@&' + id + '>') {
  const items = (board.items || []).slice(0,25);
  const count = items.length;
  const select = board.display === 'select', reactions = board.display === 'reactions';
  const max = board.exclusive ? 1 : Math.min(count, board.maxPicks || count);
  const guide = reactions ? 'Thả cảm xúc để nhận role. Gỡ cảm xúc để bỏ role.' :
    select ? 'Chọn role trong menu để nhận. Chọn lại để bỏ.' : 'Bấm một role để nhận. Bấm lại để bỏ.';
  const rule = board.exclusive ? 'Chỉ giữ 1 role. Chọn mới sẽ thay role cũ.' :
    board.maxPicks ? 'Tối đa ' + board.maxPicks + ' role mỗi người.' : '';
  const required = board.requiredRoleId ? '🔒 Cần có ' + roleName(board.requiredRoleId) + ' trước.' : '';
  const labels = items.map(it => [it.emoji,roleName(it.roleId),it.note ? '· ' + it.note : ''].filter(Boolean).join(' '));
  const template = board.description || '';
  const list = labels.join('\n');
  const body = template.replace(/\{(roles|server|members)\}/g, (_,k) =>
    ({ roles:list, server:guild.name, members:guild.memberCount ?? '?' })[k]);
  const showList = !template.includes('{roles}') && (reactions || (!select && items.some(it => it.note)));
  const info = [guide,rule,required].filter(Boolean).join('\n');
  const intro = [body,showList ? list : ''].filter(Boolean).join('\n\n');
  const limit = 4096 - info.length - 2;
  const description = [intro.length > limit ? intro.slice(0,limit-1) + '…' : intro,info].filter(Boolean).join('\n\n');
  const classic = !board.theme || board.theme === 'classic';
  return {
    count, max, description, select, reactions, classic,
    title:board.title || (classic ? '🎮 CHỌN ROLE' : 'Chọn role · ' + board.name),
    footer:board.footer || guild.name,
    placeholder:board.placeholder || (max === 1 ? 'Chọn một role…' : 'Chọn role của bạn…'),
    width:classic ? 5 : count <= 12 ? 3 : count <= 16 ? 4 : 5,
    mine:!classic && (select || reactions || count <= 20),
  };
}
// Một emoji chỉ ánh xạ đến một role, Discord cho phép 20 loại cảm xúc trên một tin.
function reactionError(board) {
  if (board.display !== 'reactions') return null;
  const items=board.items || [];
  const keys=items.map(it=>String(it.emoji || '').trim().replace(/^<a?:\w+:(\d+)>$/,'$1'));
  if (keys.length>20 || keys.includes('') || new Set(keys).size!==keys.length) {
    return 'Dùng tối đa 20 role với emoji riêng cho từng role.';
  }
  return null;
}
module.exports = { describe, themes, choices, reactionError };

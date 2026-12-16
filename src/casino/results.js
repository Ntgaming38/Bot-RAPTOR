const { coins } = require('./game');

// Số dư sau phiên có thể khác số dư hiện tại nếu người chơi đã điểm danh hoặc đặt tiếp.
function latest(user) { return user.recent?.[0] || user.last; }
function title(h) {
  if(h.net>0) return 'Trúng +'+coins(h.net);
  if(h.net<0) return 'Trượt '+coins(h.net);
  return h.amount ? 'Hoàn '+coins(h.amount) : 'Hoàn xu';
}
function detail(h) {
  if(h.net>0) return 'Nhận '+coins(h.amount+h.net)+' gồm '+coins(h.amount)+' tiền gốc';
  if(h.net<0) return 'Đã trừ khi đặt cược, không trừ thêm';
  return 'Bộ ba · Lãi/lỗ 0 xu';
}
function summary(h) {
  return '#'+h.id+' · '+title(h)+(h.balanceAfter!=null?' · Số dư sau phiên '+coins(h.balanceAfter):'');
}
module.exports={latest,title,detail,summary};

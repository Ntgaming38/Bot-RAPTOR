const { coins, DEFAULT_CURRENCY } = require('./game');

// Số dư sau phiên có thể khác số dư hiện tại nếu người chơi đã điểm danh hoặc đặt tiếp.
// label là tên tiền tệ của server (Coin/Xu/¥/VND), mặc định Coin.
function latest(user) { return user.recent?.[0] || user.last; }
function title(h, label = DEFAULT_CURRENCY) {
  if(h.net>0) return 'Trúng +'+coins(h.net,label);
  if(h.net<0) return 'Trượt '+coins(h.net,label);
  return h.amount ? 'Hoàn '+coins(h.amount,label) : 'Hoàn '+label;
}
function detail(h, label = DEFAULT_CURRENCY) {
  if(h.net>0) return 'Nhận '+coins(h.amount+h.net,label)+' gồm '+coins(h.amount,label)+' tiền gốc';
  if(h.net<0) return 'Đã trừ khi đặt cược, không trừ thêm';
  return 'Bộ ba · Lãi/lỗ 0 '+label;
}
function summary(h, label = DEFAULT_CURRENCY) {
  return '#'+h.id+' · '+title(h,label)+(h.balanceAfter!=null?' · Số dư sau phiên '+coins(h.balanceAfter,label):'');
}
module.exports={latest,title,detail,summary};

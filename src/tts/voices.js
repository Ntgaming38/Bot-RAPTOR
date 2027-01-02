// Danh sách giọng đọc Edge TTS dùng cho /voices và /myvoice.
// Tất cả đều miễn phí (không có hệ credit như Voxy). Giọng tiếng Việt đã
// kiểm chứng tổng hợp được thật: Hoài My, Nam Minh. Giọng tiếng Anh là các
// giọng Neural chuẩn của Edge; thêm giọng mới chỉ cần thêm một dòng.
const VOICES = [
  { id: 'vi-VN-HoaiMyNeural', label: 'Hoài My · Nữ, trẻ trung', lang: 'vi-VN', langLabel: 'Tiếng Việt', gender: 'Nữ' },
  { id: 'vi-VN-NamMinhNeural', label: 'Nam Minh · Nam, điềm đạm', lang: 'vi-VN', langLabel: 'Tiếng Việt', gender: 'Nam' },
  { id: 'en-US-AriaNeural', label: 'Aria · Nữ, tự nhiên', lang: 'en-US', langLabel: 'Tiếng Anh (Mỹ)', gender: 'Nữ' },
  { id: 'en-US-GuyNeural', label: 'Guy · Nam, trầm ấm', lang: 'en-US', langLabel: 'Tiếng Anh (Mỹ)', gender: 'Nam' },
  { id: 'en-US-JennyNeural', label: 'Jenny · Nữ, thân thiện', lang: 'en-US', langLabel: 'Tiếng Anh (Mỹ)', gender: 'Nữ' },
  { id: 'en-GB-SoniaNeural', label: 'Sonia · Nữ, Anh', lang: 'en-GB', langLabel: 'Tiếng Anh (Anh)', gender: 'Nữ' },
];

const DEFAULT_VOICE = 'vi-VN-HoaiMyNeural';

function findVoice(id) {
  return VOICES.find((v) => v.id === id) || null;
}

function isValidVoice(id) {
  return !!findVoice(id);
}

function voiceLabel(id) {
  const v = findVoice(id);
  return v ? `${v.label} (${v.id})` : id;
}

module.exports = { VOICES, DEFAULT_VOICE, findVoice, isValidVoice, voiceLabel };

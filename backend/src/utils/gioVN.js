/**
 * Ngày/giờ theo giờ Việt Nam, không phụ thuộc múi giờ của server (Railway chạy UTC).
 */
const TZ = 'Asia/Ho_Chi_Minh';

// 'YYYY-MM-DD' của ngày hiện tại ở VN
function homNayVN(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now);
}

// Số phút từ 0h (giờ VN) tới thời điểm now
function phutTrongNgayVN(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const h = Number(parts.find((p) => p.type === 'hour').value);
  const m = Number(parts.find((p) => p.type === 'minute').value);
  return h * 60 + m;
}

// 'YYYY-MM-DD' cộng n ngày
function congNgay(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

module.exports = { TZ, homNayVN, phutTrongNgayVN, congNgay };

// Kiểm tra nội dung trước khi lưu nháp.
// Bài quảng cáo Quanta (12/2025) bị Meta từ chối với lý do "Bóc lột con người";
// các cụm từ dưới đây là kiểu câu hay bị Meta coi là dấu hiệu tuyển dụng lừa đảo.

export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ');
}

// Viết không dấu, vì so sánh sau khi bỏ dấu.
export const BANNED_PHRASES = [
  'khong can giay to',
  'khong can ho so',
  'khong can cccd',
  'khong can can cuoc',
  'khong can bang cap',
  'khong can kinh nghiem van nhan luong cao',
  'giu giay to',
  'giu cccd',
  'dat coc',
  'nop phi',
  'mat phi',
  'le phi',
  'thuong nong',
  'thuong ky hop dong',
  'nhan tien ngay',
  'nhan luong ngay',
  'cam ket thu nhap',
  'thu nhap cam ket',
  'bao dau',
  'dam bao 100',
  'xuat khau lao dong',
  'di nuoc ngoai',
  'viec nhe luong cao',
];

export function findBannedPhrases(text) {
  const t = normalize(text);
  return BANNED_PHRASES.filter((p) => t.includes(p));
}

// Lương trên web có vài số nhập sai (vd 5,6đ hoặc 60.000.000đ).
// Chỉ đưa vào bài những con số nằm trong khoảng hợp lý; số lạ thì bỏ, không đoán.
export function sanePay(job) {
  const out = {};
  const monthly = Number(job.luong_co_ban);
  if (Number.isFinite(monthly) && monthly >= 3_000_000 && monthly <= 30_000_000) {
    out.luong_co_ban = formatVnd(monthly) + '/tháng';
  }
  const hourly = Number(job.luong_theo_gio);
  if (Number.isFinite(hourly) && hourly >= 15_000 && hourly <= 200_000) {
    out.luong_theo_gio = formatVnd(hourly) + '/giờ';
  }
  return out;
}

export function formatVnd(n) {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + 'đ';
}

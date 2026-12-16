/**
 * Cấu hình camera Imou + nhận diện khuôn mặt, đọc từ biến môi trường.
 * Thiếu IMOU_APP_ID / IMOU_APP_SECRET → tính năng camera tự tắt, app vẫn chạy.
 */
const { ImouClient } = require('./imouClient');
const { taoClientGia } = require('./clientGiaImou');

// [CHƯA KIỂM CHỨNG] Địa chỉ API theo khu vực của tài khoản Imou (xem trên open.imoulife.com).
const VUNG = {
  sg: 'https://openapi-sg.easy4ip.com',   // Singapore (châu Á)
  fk: 'https://openapi-fk.easy4ip.com',   // Frankfurt
  or: 'https://openapi-or.easy4ip.com',   // Oregon
  cn: 'https://openapi.lechange.cn',
  global: 'https://openapi.easy4ip.com',
};

const bat = (v) => ['1', 'true', 'yes', 'on'].includes(String(v || '').trim().toLowerCase());

function soNguyen(env, ten, macDinh, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const raw = env[ten];
  if (raw === undefined || raw === '') return macDinh;
  const n = Number.parseInt(raw, 10);
  return Number.isInteger(n) && n >= min && n <= max ? n : macDinh;
}
function soThuc(env, ten, macDinh, { min = 0, max = 1 } = {}) {
  const n = Number.parseFloat(env[ten]);
  return Number.isFinite(n) && n >= min && n <= max ? n : macDinh;
}

function docCauHinhNhanDien(env = process.env) {
  let cheDo = String(env.NHAN_DIEN_MAT || 'tat').trim().toLowerCase();
  const canhBao = [];
  if (!['tat', 'gia', 'http'].includes(cheDo)) { canhBao.push(`NHAN_DIEN_MAT="${cheDo}" không hợp lệ, coi như tắt`); cheDo = 'tat'; }
  if (cheDo === 'gia' && env.NODE_ENV === 'production') { canhBao.push('NHAN_DIEN_MAT=gia chỉ để thử, đã tắt trên production'); cheDo = 'tat'; }
  const url = (env.NHAN_DIEN_MAT_URL || '').trim();
  if (cheDo === 'http' && !/^https?:\/\//i.test(url)) { canhBao.push('NHAN_DIEN_MAT=http cần NHAN_DIEN_MAT_URL'); cheDo = 'tat'; }
  return {
    cheDo,
    url,
    khoa: (env.NHAN_DIEN_MAT_KHOA || '').trim(),
    nguong: soThuc(env, 'NHAN_DIEN_MAT_NGUONG', 0.6),
    timeoutMs: soNguyen(env, 'NHAN_DIEN_MAT_TIMEOUT_MS', 15000, { min: 1000, max: 120000 }),
    canhBao,
  };
}

function docCauHinh(env = process.env) {
  const mock = bat(env.IMOU_MOCK);
  const appId = (env.IMOU_APP_ID || '').trim();
  const appSecret = (env.IMOU_APP_SECRET || '').trim();
  const vung = (env.IMOU_REGION || 'sg').trim().toLowerCase();
  const baseUrl = (env.IMOU_BASE_URL || '').trim() || VUNG[vung] || '';

  const thieu = [];
  if (!mock) {
    if (!appId) thieu.push('IMOU_APP_ID');
    if (!appSecret) thieu.push('IMOU_APP_SECRET');
    if (!baseUrl) thieu.push('IMOU_REGION hoặc IMOU_BASE_URL');
    if (baseUrl && !baseUrl.startsWith('https://')) thieu.push('IMOU_BASE_URL phải bắt đầu bằng https://');
  }
  const syncRaw = String(env.IMOU_SYNC_PHUT ?? '').trim().toLowerCase();

  return {
    bat: mock || thieu.length === 0,
    mock,
    thieu,
    appId,
    appSecret,
    baseUrl,
    // Mỗi camera đọc báo động mỗi N phút. "off" = chỉ bấm tay.
    chuKyPhut: syncRaw === 'off' ? 0 : soNguyen(env, 'IMOU_SYNC_PHUT', 10, { min: 2, max: 24 * 60 }),
    hanMucThang: soNguyen(env, 'IMOU_GIOI_HAN_GOI_THANG', 25000, { min: 0 }),
    soGioDau: soNguyen(env, 'IMOU_SYNC_GIO_DAU', 6, { min: 1, max: 72 }),
    soTrangToiDa: soNguyen(env, 'IMOU_SO_TRANG_TOI_DA', 5, { min: 1, max: 50 }),
    giuAnhNgay: soNguyen(env, 'CAMERA_GIU_ANH_NGAY', 7, { min: 1, max: 90 }),
    cuaSoPhut: soNguyen(env, 'CAMERA_CUA_SO_PHUT', 2, { min: 0, max: 30 }),
    baoKhiKhongThayMat: bat(env.CAMERA_NGUOI_LA_KHONG_THAY_MAT),
    thongBao: String(env.CAMERA_THONG_BAO || '').trim().toLowerCase() !== 'off',
    nhanDien: docCauHinhNhanDien(env),
  };
}

function taoClient(cauHinh, { onApiCall } = {}) {
  if (!cauHinh.bat) return null;
  if (cauHinh.mock) return taoClientGia();
  return new ImouClient({ appId: cauHinh.appId, appSecret: cauHinh.appSecret, baseUrl: cauHinh.baseUrl, onApiCall });
}

module.exports = { docCauHinh, docCauHinhNhanDien, taoClient, VUNG };

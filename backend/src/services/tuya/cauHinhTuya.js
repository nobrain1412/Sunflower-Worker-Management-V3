/**
 * Đọc cấu hình Tuya từ biến môi trường. Thiếu khoá → tính năng đồng bộ tự tắt,
 * app vẫn chạy bình thường (các màn hình xem log / gán vân tay vẫn dùng được).
 *
 * Danh sách khoá (tên, địa chỉ, device id) lưu trong DB (bảng khoa_cong), không ở đây.
 */
const { TuyaClient } = require('./tuyaClient');
const { taoClientGia } = require('./clientGia');

// [CHƯA KIỂM CHỨNG] Địa chỉ OpenAPI theo data center. Chọn đúng data center đã chọn
// khi tạo project trên Tuya Developer, nếu không sẽ báo lỗi token / không thấy thiết bị.
const VUNG = {
  cn: 'https://openapi.tuyacn.com',
  us: 'https://openapi.tuyaus.com',
  'us-e': 'https://openapi-ueaz.tuyaus.com',
  eu: 'https://openapi.tuyaeu.com',
  'eu-w': 'https://openapi-weaz.tuyaeu.com',
  in: 'https://openapi.tuyain.com',
};

function soNguyen(ten, macDinh, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const raw = process.env[ten];
  if (raw === undefined || raw === '') return macDinh;
  const n = Number.parseInt(raw, 10);
  return Number.isInteger(n) && n >= min && n <= max ? n : macDinh;
}

// "07:00,12:00,18:00,22:00" → [420, 720, ...] (phút trong ngày, giờ VN). "off" → []
function docLichDongBo(raw) {
  const s = (raw ?? '07:00,12:00,18:00,22:00').trim();
  if (!s || s.toLowerCase() === 'off') return [];
  return s.split(',').map((x) => x.trim()).map((x) => /^(\d{1,2}):(\d{2})$/.exec(x))
    .filter((m) => m && Number(m[1]) < 24 && Number(m[2]) < 60)
    .map((m) => Number(m[1]) * 60 + Number(m[2]))
    .sort((a, b) => a - b);
}

function docCauHinh(env = process.env) {
  const mock = ['1', 'true', 'yes'].includes(String(env.TUYA_MOCK || '').toLowerCase());
  const accessId = (env.TUYA_ACCESS_ID || '').trim();
  const accessSecret = (env.TUYA_ACCESS_SECRET || '').trim();
  const vung = (env.TUYA_REGION || '').trim().toLowerCase();
  const baseUrl = (env.TUYA_BASE_URL || '').trim() || VUNG[vung] || '';

  const thieu = [];
  if (!mock) {
    if (!accessId) thieu.push('TUYA_ACCESS_ID');
    if (!accessSecret) thieu.push('TUYA_ACCESS_SECRET');
    if (!baseUrl) thieu.push('TUYA_REGION hoặc TUYA_BASE_URL');
    if (baseUrl && !baseUrl.startsWith('https://')) thieu.push('TUYA_BASE_URL phải bắt đầu bằng https://');
  }

  return {
    bat: mock || thieu.length === 0,
    mock,
    thieu,
    accessId,
    accessSecret,
    baseUrl,
    lich: docLichDongBo(env.TUYA_SYNC_GIO),
    soNgayDau: soNguyen('TUYA_SYNC_NGAY_DAU', 7, { min: 1, max: 30 }),
    hanMucThang: soNguyen('TUYA_GIOI_HAN_GOI_THANG', 3000, { min: 0 }),
    pageSize: soNguyen('TUYA_PAGE_SIZE', 50, { min: 1, max: 100 }),
    soTrangToiDa: soNguyen('TUYA_SO_TRANG_TOI_DA', 5, { min: 1, max: 50 }),
    duongDan: {
      ...(env.TUYA_PATH_LOG_MO_KHOA ? { moKhoa: env.TUYA_PATH_LOG_MO_KHOA } : {}),
      ...(env.TUYA_PATH_LOG_CANH_BAO ? { canhBao: env.TUYA_PATH_LOG_CANH_BAO } : {}),
    },
    // Báo "sai nhiều lần": N lần không nhận diện trong M phút trên cùng 1 khoá
    saiNhieuLan: {
      soLan: soNguyen('KHOA_CONG_SAI_SO_LAN', 3, { min: 2, max: 50 }),
      trongPhut: soNguyen('KHOA_CONG_SAI_TRONG_PHUT', 5, { min: 1, max: 120 }),
    },
  };
}

function taoClient(cauHinh, { onApiCall } = {}) {
  if (!cauHinh.bat) return null;
  if (cauHinh.mock) return taoClientGia();
  return new TuyaClient({
    accessId: cauHinh.accessId,
    accessSecret: cauHinh.accessSecret,
    baseUrl: cauHinh.baseUrl,
    onApiCall,
  });
}

module.exports = { docCauHinh, taoClient, docLichDongBo, VUNG };

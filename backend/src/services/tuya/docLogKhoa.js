/**
 * Lấy và chuẩn hoá log của 1 khoá cửa Tuya: lần mở khoá + báo động (vân tay sai...).
 *
 * ⚠ [CHƯA KIỂM CHỨNG] Đường dẫn API, tên tham số và cấu trúc kết quả dưới đây viết
 * theo tài liệu "Smart Lock" của Tuya đã đọc trước đây, CHƯA chạy với khoá thật.
 * Mỗi khoá có thể báo mã (DP code) khác nhau. Khi có khoá, gọi thử bằng
 * "API Explorer" trên Tuya Developer rồi sửa đúng tại file này. Đường dẫn chỉnh
 * được bằng biến môi trường, không cần sửa code.
 *
 * Kết quả chuẩn hoá (chỉ giữ giờ, loại, số vân tay — KHÔNG giữ tên tài khoản,
 * ảnh hay bất kỳ dữ liệu sinh trắc học nào):
 *   { thoiGianMs, loaiSuKien: 'mo_khoa'|'khong_nhan_dien'|'canh_bao_khoa',
 *     loaiMoKhoa, maSo|null, maCanhBao|null, maGoc }
 */

// [CHƯA KIỂM CHỨNG] mã DP khi mở khoá thành công → loại mở khoá trong app
const MA_MO_KHOA = {
  unlock_fingerprint: 'van_tay',
  unlock_card: 'the',
  unlock_password: 'mat_khau',
  unlock_temporary: 'mat_khau',
  unlock_dynamic: 'mat_khau',
  unlock_offline_pd: 'mat_khau',
  unlock_face: 'khuon_mat',
  unlock_app: 'tu_xa',
  unlock_remote: 'tu_xa',
  remote_no_dp_key: 'tu_xa',
  unlock_ble: 'tu_xa',
  unlock_key: 'chia_khoa',
  unlock_inside: 'nut_trong',
  unlock_button: 'nut_trong',
};
// Chỉ những loại này mới có "số" gắn với một người cụ thể trên khoá
const LOAI_CO_MA_SO = new Set(['van_tay', 'the', 'mat_khau', 'khuon_mat']);

// [CHƯA KIỂM CHỨNG] mã DP báo động. Giá trị của alarm_lock cho biết lý do.
const MA_BAO_DONG = new Set(['alarm_lock', 'hijack']);
const KHONG_NHAN_DIEN = {
  wrong_finger: 'van_tay',
  wrong_password: 'mat_khau',
  wrong_card: 'the',
  wrong_face: 'khuon_mat',
};

const DUONG_DAN_MAC_DINH = {
  // [CHƯA KIỂM CHỨNG] Query unlock records / Query alarm records của Smart Lock API
  moKhoa: '/v1.0/devices/{device_id}/door-lock/open-logs',
  canhBao: '/v1.0/devices/{device_id}/door-lock/alarm-logs',
};

function veMiliGiay(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 1e12 ? n * 1000 : n; // Tuya có chỗ trả giây, có chỗ trả mili giây
}

// Bóc danh sách bản ghi + thông tin phân trang từ nhiều kiểu kết quả có thể gặp
function bocDanhSach(result) {
  if (Array.isArray(result)) return { ds: result, conNua: null, tong: null };
  if (!result || typeof result !== 'object') return { ds: [], conNua: false, tong: 0 };
  const ds = result.logs || result.list || result.records || [];
  const conNua = result.has_more ?? result.has_next ?? null;
  const tong = result.total ?? null;
  return { ds: Array.isArray(ds) ? ds : [], conNua, tong };
}

// Một bản ghi có thể chứa status là mảng [{code,value}], 1 object, hoặc code/value trực tiếp
function bocTrangThai(item) {
  if (Array.isArray(item.status)) return item.status;
  if (item.status && typeof item.status === 'object') return [item.status];
  if (item.code) return [{ code: item.code, value: item.value }];
  if (item.dp_code) return [{ code: item.dp_code, value: item.dp_value ?? item.value }];
  return [];
}

function layThoiGian(item) {
  return veMiliGiay(item.update_time ?? item.event_time ?? item.gmt_create ?? item.create_time ?? item.time);
}

function chuanHoaBanGhi(item) {
  const thoiGianMs = layThoiGian(item);
  if (!thoiGianMs) return [];
  const kq = [];
  for (const st of bocTrangThai(item)) {
    const code = String(st.code || '');
    const value = st.value;
    if (MA_MO_KHOA[code] || code.startsWith('unlock_')) {
      const loai = MA_MO_KHOA[code] || 'khac';
      const maSo = LOAI_CO_MA_SO.has(loai) && value !== undefined && value !== null && value !== ''
        ? String(value).slice(0, 32) : null;
      kq.push({ thoiGianMs, loaiSuKien: 'mo_khoa', loaiMoKhoa: loai, maSo, maCanhBao: null, maGoc: `${code}=${value}` });
    } else if (MA_BAO_DONG.has(code)) {
      const ly = String(value ?? code).slice(0, 40);
      const loai = KHONG_NHAN_DIEN[ly];
      kq.push({
        thoiGianMs,
        loaiSuKien: loai ? 'khong_nhan_dien' : 'canh_bao_khoa',
        loaiMoKhoa: loai || 'khac',
        maSo: null,
        maCanhBao: ly,
        maGoc: `${code}=${value}`,
      });
    }
  }
  return kq;
}

/**
 * Đọc hết các trang log trong khoảng thời gian.
 * @param {{get: Function}} client  TuyaClient (hoặc client giả khi test)
 */
async function docMotLoai(client, duongDan, deviceId, { startMs, endMs, pageSize, soTrangToiDa }) {
  const path = duongDan.replace('{device_id}', encodeURIComponent(deviceId));
  const tatCa = [];
  for (let trang = 1; trang <= soTrangToiDa; trang++) {
    // [CHƯA KIỂM CHỨNG] tên tham số phân trang + thời gian (mili giây)
    const result = await client.get(path, {
      page_no: trang, page_size: pageSize, start_time: startMs, end_time: endMs,
    });
    const { ds, conNua, tong } = bocDanhSach(result);
    for (const item of ds) tatCa.push(...chuanHoaBanGhi(item));
    if (conNua === false) break;
    if (conNua === null && (ds.length < pageSize || (tong !== null && trang * pageSize >= tong))) break;
    if (ds.length === 0) break;
  }
  return tatCa;
}

async function docLogKhoa(client, deviceId, { startMs, endMs, duongDan = {}, pageSize = 50, soTrangToiDa = 5 }) {
  const dd = { ...DUONG_DAN_MAC_DINH, ...duongDan };
  const opts = { startMs, endMs, pageSize, soTrangToiDa };
  const moKhoa = await docMotLoai(client, dd.moKhoa, deviceId, opts);
  const canhBao = dd.canhBao && dd.canhBao !== 'off'
    ? await docMotLoai(client, dd.canhBao, deviceId, opts)
    : [];
  return [...moKhoa, ...canhBao].filter((x) => x.thoiGianMs >= startMs && x.thoiGianMs <= endMs);
}

module.exports = { docLogKhoa, chuanHoaBanGhi, bocDanhSach, DUONG_DAN_MAC_DINH, MA_MO_KHOA };

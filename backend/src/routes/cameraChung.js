/** Hàm dùng chung cho routes camera (đọc tham số, trả ảnh). */
const { sendSuccess } = require('../utils/response');

function loi400(msg) { const e = new Error(msg); e.statusCode = 400; e.code = 'VALIDATION_ERROR'; return e; }

function soNguyenDuong(v, ten, { batBuoc = false } = {}) {
  if ((v === undefined || v === null || v === '') && !batBuoc) return null;
  const n = Number.parseInt(v, 10);
  if (!Number.isInteger(n) || n <= 0) throw loi400(`${ten} không hợp lệ`);
  return n;
}
function ngayHopLe(v) {
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw loi400('Ngày không hợp lệ (YYYY-MM-DD)');
  return v;
}
function phanTrang(q) {
  const page = Math.max(1, Number.parseInt(q.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, Number.parseInt(q.limit, 10) || 50));
  return { page, limit };
}

/**
 * Trả ảnh dạng data URL trong JSON (thẻ <img> không gửi được token đăng nhập).
 * Không cho trình duyệt/proxy lưu đệm vì là ảnh có mặt người.
 */
function guiAnh(res, { anh, kieu_anh: kieu }) {
  res.set('Cache-Control', 'no-store');
  return sendSuccess(res, { data_url: `data:${kieu};base64,${Buffer.from(anh).toString('base64')}` });
}

module.exports = { soNguyenDuong, ngayHopLe, phanTrang, guiAnh };

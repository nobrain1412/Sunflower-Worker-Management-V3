/**
 * Xét "người lạ, cần kiểm tra" cho các sự kiện camera đang chờ, rồi đẩy thông báo cho admin.
 *
 * Log khoá Tuya chỉ đồng bộ vài lần/ngày, nên một sự kiện camera chỉ được xét khi log khoá
 * gắn với camera đã phủ qua (thời điểm + cửa sổ). Để không phải chờ tới lượt đồng bộ khoá
 * kế tiếp, khi có sự kiện chờ thì gọi đồng bộ khoá sớm, tối đa 1 lần mỗi
 * CAMERA_GOI_DONG_BO_KHOA_PHUT phút (mặc định 60, "off" = không gọi). Hạn mức tháng của Tuya
 * vẫn chặn như bình thường.
 */
const logger = require('../../utils/logger');
const suKienModel = require('../../models/cameraSuKienModel');
const pushService = require('../pushService');
const { docCauHinh } = require('../imou/cauHinhImou');
const { docCauHinh: docCauHinhTuya } = require('../tuya/cauHinhTuya');
const { laNguoiLa } = require('./nhanDienMat');

const CHO_TOI_DA_MS = 24 * 3600e3;      // chờ log khoá quá 24h thì xét với dữ liệu đang có
const CHI_BAO_TRONG_MS = 24 * 3600e3;
const SO_DONG_TOI_DA = 6;

let lanGoiKhoaCuoi = 0;
function khoangGoiKhoaMs(env = process.env) {
  const raw = String(env.CAMERA_GOI_DONG_BO_KHOA_PHUT ?? '').trim().toLowerCase();
  if (raw === 'off') return null;
  const n = Number.parseInt(raw, 10);
  return (Number.isInteger(n) && n >= 10 && n <= 1440 ? n : 60) * 60e3;
}

/** Có thể xét sự kiện này chưa? */
function duDuLieu(sk, { tuyaBat, cuaSoMs, nowMs }) {
  if (!tuyaBat || !sk.khoa_cong_id || !sk.khoa_dang_dung) return true;
  const can = new Date(sk.thoi_gian).getTime() + cuaSoMs;
  if (sk.dong_bo_den && new Date(sk.dong_bo_den).getTime() >= can) return true;
  return nowMs - new Date(sk.thoi_gian).getTime() > CHO_TOI_DA_MS;
}

const gioPhut = (d) => new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false,
}).format(new Date(d));

function noiDungThongBao(ds) {
  const dong = ds.slice(0, SO_DONG_TOI_DA).map((c) => `• ${c.camera_ten} lúc ${gioPhut(c.thoi_gian)}`);
  if (ds.length > SO_DONG_TOI_DA) dong.push(`… và ${ds.length - SO_DONG_TOI_DA} lần khác`);
  return {
    title: ds.length === 1 ? 'Có người lạ ở cổng, cần kiểm tra' : `${ds.length} lần có người lạ ở cổng, cần kiểm tra`,
    body: dong.join('\n'),
    url: '/camera?tab=canh-bao',
    tag: `camera-${Date.now()}`,
  };
}

async function guiThongBao(ds, ch = docCauHinh()) {
  const ganDay = ds.filter((c) => Date.now() - new Date(c.thoi_gian).getTime() <= CHI_BAO_TRONG_MS);
  if (!ch.thongBao || !ganDay.length || !pushService.batChua()) return 0;
  const n = await pushService.guiChoAdmin(noiDungThongBao(ganDay));
  await suKienModel.danhDauDaThongBao(ganDay.map((c) => c.id));
  return n;
}

/**
 * Xét các sự kiện đang chờ. Trả cảnh báo mới tạo.
 * @param {object} [o]
 * @param {Function} [o.dongBoKhoa]  hàm đồng bộ khoá (truyền vào để tránh vòng require)
 */
async function xetNguoiLaDangCho({ ch = docCauHinh(), dongBoKhoa = null, nowMs = Date.now() } = {}) {
  const dsCho = await suKienModel.suKienChoXet();
  if (!dsCho.length) return [];
  const tuyaBat = docCauHinhTuya().bat;
  const cuaSoMs = ch.cuaSoPhut * 60e3;

  const conCho = dsCho.filter((s) => !duDuLieu(s, { tuyaBat, cuaSoMs, nowMs }));
  const khoang = khoangGoiKhoaMs();
  if (conCho.length && dongBoKhoa && khoang && nowMs - lanGoiKhoaCuoi >= khoang) {
    lanGoiKhoaCuoi = nowMs;
    try { await dongBoKhoa({ lyDo: 'camera' }); } catch (e) { logger.warn({ err: { message: e.message } }, 'Gọi đồng bộ khoá từ camera lỗi'); }
    return xetNguoiLaDangCho({ ch, dongBoKhoa: null, nowMs });
  }

  const moi = [];
  for (const s of dsCho) {
    if (!duDuLieu(s, { tuyaBat, cuaSoMs, nowMs })) continue;
    const coMoKhoa = tuyaBat && s.khoa_dang_dung
      ? await suKienModel.coMoKhoaHopLe(s.khoa_cong_id, s.thoi_gian, ch.cuaSoPhut)
      : false;
    if (laNguoiLa({ nhanDien: s.nhan_dien, coMoKhoaHopLe: coMoKhoa, baoKhiKhongThayMat: ch.baoKhiKhongThayMat })) {
      const cb = await suKienModel.taoCanhBao({ suKienId: s.id, cameraId: s.camera_id, thoiGian: s.thoi_gian });
      if (cb) moi.push({ ...cb, camera_ten: s.camera_ten });
    }
    await suKienModel.daXetNguoiLa(s.id);
  }
  if (moi.length) await guiThongBao(moi, ch);
  return moi;
}

module.exports = { xetNguoiLaDangCho, duDuLieu, noiDungThongBao, guiThongBao };

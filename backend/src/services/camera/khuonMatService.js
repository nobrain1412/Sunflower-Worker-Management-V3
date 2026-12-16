/**
 * Đăng ký khuôn mặt (cần đồng ý), tính lại vector khi đổi bộ nhận diện,
 * rút đồng ý và dọn dữ liệu theo quy định riêng tư.
 */
const logger = require('../../utils/logger');
const cameraModel = require('../../models/cameraModel');
const suKienModel = require('../../models/cameraSuKienModel');
const { kieuAnh } = require('../imou/docBaoDong');
const { docCauHinh } = require('../imou/cauHinhImou');
const { taoBoNhanDien } = require('./nhanDienMat');

const ANH_MAT_TOI_DA_BYTE = 1024 * 1024;

let boCache = null;
let khoaBo = '';
/** Bộ nhận diện theo cấu hình hiện tại (tạo lại khi biến môi trường đổi). */
function layBoNhanDien(ch = docCauHinh().nhanDien) {
  const k = `${ch.cheDo}|${ch.url}`;
  if (!boCache || k !== khoaBo) { boCache = taoBoNhanDien(ch); khoaBo = k; }
  return boCache;
}

function giaiMaAnh(anhBase64) {
  const s = String(anhBase64 || '').replace(/^data:image\/(jpeg|png);base64,/, '');
  if (!s || !/^[A-Za-z0-9+/=\s]+$/.test(s)) throw cameraModel.loiNghiepVu('Ảnh không hợp lệ');
  const buf = Buffer.from(s, 'base64');
  if (buf.length > ANH_MAT_TOI_DA_BYTE) throw cameraModel.loiNghiepVu('Ảnh mặt quá lớn (tối đa 1MB), hãy cắt sát mặt hơn');
  const kieu = kieuAnh(buf);
  if (!kieu) throw cameraModel.loiNghiepVu('Chỉ nhận ảnh JPEG hoặc PNG');
  return { buf, kieu };
}

/**
 * Lưu 1 ảnh mặt đã cắt cho công nhân. Bắt buộc có bản đồng ý còn hiệu lực (model kiểm tra).
 * Bộ nhận diện đang bật mà không thấy mặt → từ chối; bộ nhận diện lỗi → vẫn lưu, tính vector sau.
 */
async function dangKyKhuonMat({ congNhanId, anhBase64, nguon, userId }) {
  const { buf, kieu } = giaiMaAnh(anhBase64);
  if (!(await cameraModel.dongYConHieuLuc(congNhanId))) {
    throw cameraModel.loiNghiepVu('Cần ghi nhận bản đồng ý của công nhân trước khi lưu ảnh mặt', 409, 'CHUA_DONG_Y');
  }
  const bo = layBoNhanDien();
  let vector = null;
  let canhBao = null;
  if (bo.bat) {
    try {
      vector = await bo.vector(buf, kieu);
      if (!vector) throw cameraModel.loiNghiepVu('Không thấy khuôn mặt trong ảnh, hãy chọn ảnh rõ mặt và cắt sát mặt', 422, 'KHONG_THAY_MAT');
    } catch (e) {
      if (e.statusCode) throw e;
      canhBao = `Đã lưu ảnh nhưng chưa tính được đặc trưng khuôn mặt: ${e.message}`;
      logger.warn({ err: { message: e.message } }, 'Nhận diện lỗi khi đăng ký mặt');
    }
  } else {
    canhBao = 'Đã lưu ảnh. Bộ nhận diện đang tắt nên chưa dùng để so khớp.';
  }
  const mat = await cameraModel.themKhuonMat({
    congNhanId, anh: buf, kieuAnh: kieu, vector, moHinh: vector ? bo.ten : null, nguon, userId,
  });
  return { ...mat, canh_bao: canhBao };
}

/** Tính vector cho ảnh mặt chưa có (VD vừa bật hoặc đổi bộ nhận diện). */
async function tinhLaiVector() {
  const bo = layBoNhanDien();
  if (!bo.bat) return { chay: false, lyDo: 'NHAN_DIEN_TAT' };
  let ok = 0; let khongThayMat = 0; let loi = 0;
  for (const m of await cameraModel.khuonMatCanTinhLai(bo.ten)) {
    try {
      const v = await bo.vector(m.anh, m.kieu_anh);
      if (v) { await cameraModel.capNhatVector(m.id, v, bo.ten); ok += 1; } else khongThayMat += 1;
    } catch { loi += 1; }
  }
  return { chay: true, ok, khong_thay_mat: khongThayMat, loi };
}

/** Rút đồng ý: xoá hẳn ảnh mặt và ảnh camera đã khớp với công nhân. */
async function rutDongY(congNhanId, { userId = null, lyDo = 'rut_dong_y' } = {}) {
  const kq = await cameraModel.rutDongY(congNhanId, { userId, lyDo });
  const soAnhCamera = await suKienModel.xoaDauVetCongNhan(congNhanId);
  return { ...kq, so_anh_camera_da_xoa: soAnhCamera };
}

/** Dọn định kỳ: công nhân nghỉ việc → xoá mặt; ảnh camera quá hạn giữ → xoá phần ảnh. */
async function donDepRiengTu(ch = docCauHinh()) {
  const nghiViec = await cameraModel.donDepNghiViec();
  const anhQuaHan = await suKienModel.xoaAnhQuaHan(ch.giuAnhNgay);
  if (nghiViec.so_cong_nhan || anhQuaHan) logger.info({ nghiViec, anhQuaHan }, 'Đã dọn dữ liệu camera theo quy định riêng tư');
  return { ...nghiViec, so_anh_camera_qua_han: anhQuaHan };
}

module.exports = { dangKyKhuonMat, tinhLaiVector, rutDongY, donDepRiengTu, layBoNhanDien, giaiMaAnh };

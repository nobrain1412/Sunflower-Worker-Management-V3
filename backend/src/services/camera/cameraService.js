/**
 * Đồng bộ báo động chuyển động từ camera Imou, nhận diện mặt trên ảnh chụp,
 * đánh dấu sự kiện cần xét người lạ, và chạy lịch tự động + dọn dữ liệu riêng tư.
 *
 * Lịch: mỗi camera đọc báo động mỗi IMOU_SYNC_PHUT phút (mặc định 10; "off" = chỉ bấm tay).
 * Gói miễn phí của Imou khoảng 30.000 lượt gọi/tháng; app tự dừng khi chạm
 * IMOU_GIOI_HAN_GOI_THANG (mặc định 25.000).
 */
const crypto = require('crypto');
const logger = require('../../utils/logger');
const cameraModel = require('../../models/cameraModel');
const suKienModel = require('../../models/cameraSuKienModel');
const { docCauHinh, taoClient } = require('../imou/cauHinhImou');
const { docBaoDong, taiAnh } = require('../imou/docBaoDong');
const { soKhop } = require('./nhanDienMat');
const { layBoNhanDien, donDepRiengTu } = require('./khuonMatService');
const { xetNguoiLaDangCho } = require('./nguoiLaService');
const { dongBo: dongBoKhoa } = require('../khoaCong/khoaCongService');

const CHONG_LO_MS = 5 * 60 * 1000;
const DON_DEP_MOI_MS = 60 * 60 * 1000;

let clientCache = null;
let khoaClient = '';
function layClient(ch) {
  const k = `${ch.mock}|${ch.appId}|${ch.baseUrl}`;
  if (!clientCache || k !== khoaClient) { clientCache = taoClient(ch, { onApiCall: suKienModel.demGoiApi }); khoaClient = k; }
  return clientCache;
}

const maSuKien = (cam, e) => crypto.createHash('sha256')
  .update(`${cam.imou_device_id || `gia-${cam.id}`}|${cam.kenh}|${e.maGoc}`).digest('hex').slice(0, 40);

/**
 * Nhận diện 1 sự kiện mới. Ảnh chỉ giữ lại khi KHÔNG khớp người quen (để người xem kiểm tra
 * hoặc chọn làm ảnh đăng ký); ảnh khớp người quen bỏ ngay.
 */
async function xuLySuKien(skId, e, { client, bo, dangKy, ch }) {
  const anh = client.taiAnh ? await client.taiAnh(e.anhUrl) : await taiAnh(e.anhUrl);
  if (!anh) return suKienModel.ghiNhanDien(skId, { nhanDien: 'khong_co_anh' });
  if (!bo.bat) return suKienModel.ghiNhanDien(skId, { nhanDien: 'tat', anh: anh.buf, kieuAnh: anh.kieu });

  let vector;
  try {
    vector = await bo.vector(anh.buf, anh.kieu);
  } catch (err) {
    logger.warn({ suKien: skId, err: { message: err.message } }, 'Nhận diện ảnh camera lỗi');
    return suKienModel.ghiNhanDien(skId, { nhanDien: 'loi', anh: anh.buf, kieuAnh: anh.kieu });
  }
  if (!vector) {
    return suKienModel.ghiNhanDien(skId, {
      nhanDien: 'khong_co_mat', anh: anh.buf, kieuAnh: anh.kieu, choXet: ch.baoKhiKhongThayMat,
    });
  }
  const kq = soKhop(vector, dangKy, ch.nhanDien.nguong);
  if (kq.congNhanId) return suKienModel.ghiNhanDien(skId, { nhanDien: 'khop', congNhanId: kq.congNhanId, doGiong: kq.doGiong });
  return suKienModel.ghiNhanDien(skId, {
    nhanDien: 'khong_khop', doGiong: kq.doGiong, anh: anh.buf, kieuAnh: anh.kieu, choXet: true,
  });
}

let dangChay = false;

async function dongBo({ lyDo = 'tay' } = {}) {
  const ch = docCauHinh();
  if (!ch.bat) return { chay: false, lyDo: 'CHUA_CAU_HINH', thieu: ch.thieu };
  if (dangChay) return { chay: false, lyDo: 'DANG_CHAY' };
  if (!ch.mock && ch.hanMucThang > 0 && (await suKienModel.soLanGoiThangNay()) >= ch.hanMucThang) {
    return { chay: false, lyDo: 'HET_HAN_MUC' };
  }
  const dsCam = (await cameraModel.danhSachCamera({ chiDangHoatDong: true })).filter((c) => ch.mock || c.imou_device_id);
  if (!dsCam.length) return { chay: false, lyDo: 'CHUA_CO_CAMERA' };

  dangChay = true;
  try {
    const client = layClient(ch);
    const bo = layBoNhanDien(ch.nhanDien);
    const dangKy = bo.bat ? await cameraModel.vectorDangKy(bo.ten) : [];
    const ketQua = [];
    let tongMoi = 0;
    for (const cam of dsCam) {
      const endMs = Date.now();
      const startMs = cam.dong_bo_den ? new Date(cam.dong_bo_den).getTime() - CHONG_LO_MS : endMs - ch.soGioDau * 3600e3;
      try {
        const dsBaoDong = await docBaoDong(client, {
          deviceId: cam.imou_device_id || `gia-${cam.id}`, kenh: cam.kenh, startMs, endMs, soTrangToiDa: ch.soTrangToiDa,
        });
        const theoMa = new Map(dsBaoDong.map((e) => [maSuKien(cam, e), e]));
        const moi = await suKienModel.themSuKien(cam.id,
          [...theoMa].map(([ma, e]) => ({ ms: e.thoiGianMs, ma, loai: e.loaiGoc })), ch.mock ? 'mock' : 'imou');
        for (const r of moi) await xuLySuKien(r.id, theoMa.get(r.ma_su_kien), { client, bo, dangKy, ch });
        await cameraModel.ghiKetQuaDongBo(cam.id, { ok: true, denMs: endMs, soMoi: moi.length });
        ketQua.push({ id: cam.id, ten: cam.ten, ok: true, so_moi: moi.length });
        tongMoi += moi.length;
      } catch (err) {
        logger.warn({ camera: cam.id, err: { message: err.message } }, 'Đồng bộ camera thất bại');
        await cameraModel.ghiKetQuaDongBo(cam.id, { ok: false, loi: err.message });
        ketQua.push({ id: cam.id, ten: cam.ten, ok: false, loi: err.message });
      }
    }
    const canhBao = await xetNguoiLaDangCho({ ch, dongBoKhoa });
    logger.info({ lyDo, tongMoi, soCanhBao: canhBao.length }, 'Đồng bộ camera xong');
    return { chay: true, camera: ketQua, so_su_kien_moi: tongMoi, so_canh_bao_moi: canhBao.length };
  } finally {
    dangChay = false;
  }
}

// ─── LỊCH TỰ ĐỘNG ─────────────────────────────────────────
let timer = null;
let lanDongBoCuoi = 0;
let lanDonDepCuoi = 0;

/** Mỗi phút: dọn dữ liệu riêng tư (mỗi giờ), đồng bộ camera theo chu kỳ, xét sự kiện đang chờ. */
async function tick(nowMs = Date.now()) {
  const ch = docCauHinh();
  try {
    if (nowMs - lanDonDepCuoi >= DON_DEP_MOI_MS) { lanDonDepCuoi = nowMs; await donDepRiengTu(ch); }
    if (ch.bat && ch.chuKyPhut > 0 && nowMs - lanDongBoCuoi >= ch.chuKyPhut * 60e3) {
      lanDongBoCuoi = nowMs;
      const kq = await dongBo({ lyDo: 'lich' });
      if (kq.chay) return;
    }
    await xetNguoiLaDangCho({ ch, dongBoKhoa });
  } catch (err) {
    logger.error({ err: { message: err.message } }, 'Lịch camera lỗi');
  }
}

function batDauLichCamera() {
  const ch = docCauHinh();
  if (!ch.bat) logger.info({ thieu: ch.thieu }, 'Camera Imou chưa cấu hình, chỉ chạy dọn dữ liệu riêng tư');
  if (ch.nhanDien.canhBao.length) logger.warn({ canhBao: ch.nhanDien.canhBao }, 'Cấu hình nhận diện khuôn mặt');
  timer = setInterval(() => tick(), 60_000);
  timer.unref();
  tick();
}

module.exports = { dongBo, xuLySuKien, tick, batDauLichCamera };

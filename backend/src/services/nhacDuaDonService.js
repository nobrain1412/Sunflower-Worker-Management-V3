/**
 * Nhắc buổi sáng: gửi thông báo đẩy danh sách người cần đưa đi phỏng vấn hôm nay.
 *
 * Giờ gửi: biến môi trường NHAC_DUA_DON_GIO (giờ VN, dạng HH:MM, mặc định 06:30).
 * Đặt NHAC_DUA_DON_GIO=off để tắt. Server khởi động lại sau giờ gửi (trước 12h)
 * vẫn gửi bù; mỗi ngày chỉ gửi 1 lần nhờ bảng nhac_dua_don_da_gui.
 */
const logger = require('../utils/logger');
const nhacDuaDonModel = require('../models/nhacDuaDonModel');
const pushService = require('./pushService');
const { homNayVN, phutTrongNgayVN } = require('../utils/gioVN');

const HAN_GUI_BU_PHUT = 12 * 60; // quá 12h trưa thì không gửi nhắc sáng nữa
const SO_DONG_TOI_DA = 8;        // payload web push giới hạn ~4KB

function docGioGui() {
  const raw = (process.env.NHAC_DUA_DON_GIO || '06:30').trim();
  if (raw.toLowerCase() === 'off') return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(raw);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) {
    logger.warn({ NHAC_DUA_DON_GIO: raw }, 'NHAC_DUA_DON_GIO không hợp lệ, dùng 06:30');
    return 6 * 60 + 30;
  }
  return Number(m[1]) * 60 + Number(m[2]);
}

function moTaChoO(r) {
  if (r.ten_phong) return `P.${r.ten_phong}${r.ktx_ten ? ` (${r.ktx_ten})` : ''}`;
  if (r.phong_tro_ten) return r.phong_tro_ten;
  return 'chưa có phòng';
}

function taoNoiDung(ds) {
  const dong = ds.slice(0, SO_DONG_TOI_DA).map(
    (r) => `• ${r.ho_ten} – ${moTaChoO(r)} → ${r.ten_cong_ty || 'chưa chọn công ty'}`,
  );
  if (ds.length > SO_DONG_TOI_DA) dong.push(`… và ${ds.length - SO_DONG_TOI_DA} người khác`);
  return {
    title: `Hôm nay đưa ${ds.length} người đi phỏng vấn`,
    body: dong.join('\n'),
    url: '/dua-don',
    tag: `dua-don-${homNayVN()}`,
  };
}

// Gửi nhắc cho ngày hôm nay nếu chưa gửi. force = gửi lại dù đã gửi (dùng cho nút "Gửi ngay").
async function guiNhacHomNay({ force = false } = {}) {
  if (!pushService.batChua()) return { daGui: false, lyDo: 'CHUA_CAU_HINH' };
  const ngay = homNayVN();
  if (!force) {
    const duocGui = await nhacDuaDonModel.giuQuyenGui(ngay);
    if (!duocGui) return { daGui: false, lyDo: 'DA_GUI' };
  }
  const ds = await nhacDuaDonModel.danhSachTheoNgay(ngay, { chiDangCho: true });
  if (ds.length === 0) {
    await nhacDuaDonModel.ghiKetQuaGui(ngay, 0, 0);
    return { daGui: false, lyDo: 'KHONG_CO_AI', soNguoi: 0 };
  }
  const soThietBi = await pushService.guiChoNguoiQuanLyKtx(taoNoiDung(ds));
  await nhacDuaDonModel.ghiKetQuaGui(ngay, ds.length, soThietBi);
  logger.info({ ngay, soNguoi: ds.length, soThietBi }, 'Đã gửi nhắc đưa đi phỏng vấn');
  return { daGui: soThietBi > 0, soNguoi: ds.length, soThietBi };
}

let timer = null;
function batDauLichNhac() {
  const gioGui = docGioGui();
  if (gioGui === null) { logger.info('Nhắc đưa đón buổi sáng đang tắt (NHAC_DUA_DON_GIO=off)'); return; }
  if (!pushService.batChua()) return; // đã log cảnh báo trong pushService
  const tick = async () => {
    const phut = phutTrongNgayVN();
    if (phut < gioGui || phut >= HAN_GUI_BU_PHUT) return;
    try {
      await guiNhacHomNay();
    } catch (err) {
      logger.error({ err: { message: err.message } }, 'Gửi nhắc đưa đón thất bại');
    }
  };
  timer = setInterval(tick, 60_000);
  timer.unref();
  tick();
}

module.exports = { guiNhacHomNay, batDauLichNhac, taoNoiDung };

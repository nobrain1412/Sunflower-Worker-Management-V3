/**
 * Đồng bộ log khoá cổng từ Tuya, phân tích và gửi thông báo "cần kiểm tra".
 *
 * Lịch: TUYA_SYNC_GIO (giờ VN, VD "07:00,12:00,18:00,22:00"; "off" = chỉ đồng bộ tay).
 * Gói Trial của Tuya giới hạn số lần gọi API mỗi tháng nên chỉ đồng bộ vài lần/ngày;
 * có thêm trần TUYA_GIOI_HAN_GOI_THANG do app tự đếm.
 */
const crypto = require('crypto');
const logger = require('../../utils/logger');
const khoaCongModel = require('../../models/khoaCongModel');
const logModel = require('../../models/khoaCongLogModel');
const phanTichModel = require('../../models/khoaCongPhanTichModel');
const pushService = require('../pushService');
const { docCauHinh, taoClient } = require('../tuya/cauHinhTuya');
const { docLogKhoa } = require('../tuya/docLogKhoa');
const { trongCa, timChuoiSai, gioVN } = require('./quyTacPhanTich');
const { homNayVN, phutTrongNgayVN } = require('../../utils/gioVN');

const CHONG_LO_MS = 15 * 60 * 1000;      // lấy lùi 15 phút so với lần trước để không sót
const CHI_BAO_TRONG_MS = 24 * 3600e3;    // chỉ đẩy thông báo cho sự việc trong 24h qua
const SO_DONG_TOI_DA = 8;

let clientCache = null;
let khoaClient = '';
function layClient(cauHinh) {
  const k = `${cauHinh.mock}|${cauHinh.accessId}|${cauHinh.baseUrl}`;
  if (!clientCache || k !== khoaClient) {
    clientCache = taoClient(cauHinh, { onApiCall: logModel.demGoiApi });
    khoaClient = k;
  }
  return clientCache;
}

const maSuKien = (deviceId, e) => crypto.createHash('sha256')
  .update(`${deviceId}|${e.thoiGianMs}|${e.maGoc}`).digest('hex').slice(0, 40);

const gioPhut = (ms) => { const p = gioVN(ms).phut; return `${String(Math.floor(p / 60)).padStart(2, '0')}:${String(p % 60).padStart(2, '0')}`; };

// ─── PHÂN TÍCH ────────────────────────────────────────────
/**
 * @param {{id:number, khoaCongId:number, loaiSuKien:string, ms:number}[]} logs  log mới
 * @returns {Promise<object[]>} cảnh báo vừa tạo
 */
async function phanTich(logs, cauHinh = docCauHinh()) {
  const moi = [];
  const moKhoa = logs.filter((l) => l.loaiSuKien === 'mo_khoa').map((l) => l.id);
  const canXet = await phanTichModel.logCanXetGioLam(moKhoa);
  if (canXet.length) {
    const ms = canXet.map((r) => new Date(r.thoi_gian).getTime());
    const ngayNghi = await phanTichModel.ngayNghiTrongKhoang(Math.min(...ms), Math.max(...ms));
    for (const r of canXet) {
      if (!trongCa(new Date(r.thoi_gian).getTime(), r, ngayNghi)) continue;
      const cb = await phanTichModel.taoCanhBao({
        loai: 'gio_lam', logId: r.log_id, congNhanId: r.cong_nhan_id, khoaCongId: r.khoa_cong_id,
        thoiGian: r.thoi_gian, tenCa: r.ten_ca,
      });
      if (cb) moi.push({ ...cb, ho_ten: r.ho_ten, khoa_ten: r.khoa_ten });
    }
  }

  const { soLan, trongPhut } = cauHinh.saiNhieuLan;
  const theoKhoa = new Map();
  for (const l of logs.filter((x) => x.loaiSuKien === 'khong_nhan_dien')) {
    if (!theoKhoa.has(l.khoaCongId)) theoKhoa.set(l.khoaCongId, []);
    theoKhoa.get(l.khoaCongId).push(l.ms);
  }
  for (const [khoaCongId, dsMs] of theoKhoa) {
    const cuaSo = trongPhut * 60e3;
    const { lanSai, canhBaoCuoiMs } = await phanTichModel.lanSaiCuaKhoa(
      khoaCongId, Math.min(...dsMs) - cuaSo, Math.max(...dsMs) + cuaSo,
    );
    for (const c of timChuoiSai(lanSai, { soLan, trongPhut }, canhBaoCuoiMs)) {
      const cb = await phanTichModel.taoCanhBao({
        loai: 'sai_nhieu_lan', logId: c.logId, khoaCongId, thoiGian: new Date(c.ms), soLan: c.soLan,
      });
      if (cb) moi.push(cb);
    }
  }
  return moi;
}

function noiDungThongBao(ds, tenKhoa) {
  const dong = ds.slice(0, SO_DONG_TOI_DA).map((c) => {
    const gio = gioPhut(new Date(c.thoi_gian).getTime());
    const khoa = c.khoa_ten || tenKhoa.get(c.khoa_cong_id) || 'cổng';
    return c.loai === 'gio_lam'
      ? `• ${c.ho_ten} mở ${khoa} lúc ${gio} (trong ${c.ten_ca || 'giờ làm'})`
      : `• ${khoa}: ${c.so_lan} lần không nhận diện được, lần cuối ${gio}`;
  });
  if (ds.length > SO_DONG_TOI_DA) dong.push(`… và ${ds.length - SO_DONG_TOI_DA} việc khác`);
  return {
    title: `Cần kiểm tra ${ds.length} lần mở cổng`,
    body: dong.join('\n'),
    url: '/khoa-cong?tab=canh-bao',
    tag: `khoa-cong-${Date.now()}`,
  };
}

async function guiThongBao(canhBao, tenKhoa = new Map()) {
  const off = String(process.env.KHOA_CONG_THONG_BAO || '').toLowerCase() === 'off';
  const ganDay = canhBao.filter((c) => Date.now() - new Date(c.thoi_gian).getTime() <= CHI_BAO_TRONG_MS);
  if (off || !ganDay.length || !pushService.batChua()) return 0;
  const n = await pushService.guiChoNguoiQuanLyKtx(noiDungThongBao(ganDay, tenKhoa));
  await phanTichModel.danhDauDaThongBao(ganDay.map((c) => c.id));
  return n;
}

// ─── ĐỒNG BỘ ──────────────────────────────────────────────
let dangChay = false;

async function dongBo({ lyDo = 'tay' } = {}) {
  const cauHinh = docCauHinh();
  if (!cauHinh.bat) return { chay: false, lyDo: 'CHUA_CAU_HINH', thieu: cauHinh.thieu };
  if (dangChay) return { chay: false, lyDo: 'DANG_CHAY' };
  if (!cauHinh.mock && cauHinh.hanMucThang > 0
      && (await logModel.soLanGoiThangNay()) >= cauHinh.hanMucThang) {
    return { chay: false, lyDo: 'HET_HAN_MUC' };
  }
  const dsKhoa = (await khoaCongModel.danhSachKhoa({ chiDangHoatDong: true }))
    .filter((k) => cauHinh.mock || k.tuya_device_id);
  if (!dsKhoa.length) return { chay: false, lyDo: 'CHUA_CO_KHOA' };

  dangChay = true;
  try {
    const client = layClient(cauHinh);
    const ketQua = [];
    const logMoi = [];
    for (const k of dsKhoa) {
      const deviceId = k.tuya_device_id || `gia-${k.id}`;
      const endMs = Date.now();
      const startMs = k.dong_bo_den
        ? new Date(k.dong_bo_den).getTime() - CHONG_LO_MS
        : endMs - cauHinh.soNgayDau * 86400e3;
      try {
        const suKien = await docLogKhoa(client, deviceId, {
          startMs, endMs, duongDan: cauHinh.duongDan, pageSize: cauHinh.pageSize, soTrangToiDa: cauHinh.soTrangToiDa,
        });
        const theoMa = new Map();
        for (const e of suKien) {
          const ma = maSuKien(deviceId, e);
          theoMa.set(ma, {
            thoi_gian: new Date(e.thoiGianMs).toISOString(), loai_su_kien: e.loaiSuKien,
            ma_canh_bao: e.maCanhBao, loai_mo_khoa: e.loaiMoKhoa, ma_so: e.maSo, ma_su_kien: ma,
          });
        }
        const moi = await logModel.themLog(k.id, k.chieu, [...theoMa.values()], cauHinh.mock ? 'mock' : 'tuya');
        logMoi.push(...moi.map((r) => ({
          id: r.id, khoaCongId: k.id, loaiSuKien: r.loai_su_kien, ms: new Date(r.thoi_gian).getTime(),
        })));
        await khoaCongModel.ghiKetQuaDongBo(k.id, { ok: true, dongBoDen: new Date(endMs), soMoi: moi.length });
        ketQua.push({ id: k.id, ten: k.ten, ok: true, so_moi: moi.length });
      } catch (err) {
        logger.warn({ khoa: k.id, err: { message: err.message } }, 'Đồng bộ khoá cổng thất bại');
        await khoaCongModel.ghiKetQuaDongBo(k.id, { ok: false, loi: err.message });
        ketQua.push({ id: k.id, ten: k.ten, ok: false, loi: err.message });
      }
    }
    const canhBao = await phanTich(logMoi, cauHinh);
    const soThietBi = await guiThongBao(canhBao, new Map(dsKhoa.map((k) => [k.id, k.ten])));
    logger.info({ lyDo, soLogMoi: logMoi.length, soCanhBao: canhBao.length }, 'Đồng bộ khoá cổng xong');
    return { chay: true, khoa: ketQua, so_log_moi: logMoi.length, so_canh_bao_moi: canhBao.length, so_thiet_bi_nhan: soThietBi };
  } finally {
    dangChay = false;
  }
}

// ─── LỊCH TỰ ĐỘNG ─────────────────────────────────────────
// Mốc gần nhất đã qua trong ngày (giờ VN) → thời điểm tuyệt đối
function mocGanNhat(lich, now = new Date()) {
  const phut = phutTrongNgayVN(now);
  const qua = lich.filter((m) => m <= phut);
  if (!qua.length) return null;
  const m = qua[qua.length - 1];
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return new Date(`${homNayVN(now)}T${hh}:${mm}:00+07:00`);
}

let timer = null;
function batDauLichDongBo() {
  const cauHinh = docCauHinh();
  if (!cauHinh.bat) {
    logger.info({ thieu: cauHinh.thieu }, 'Khoá cổng Tuya chưa cấu hình, không tự đồng bộ');
    return;
  }
  if (!cauHinh.lich.length) { logger.info('Tự đồng bộ khoá cổng đang tắt (TUYA_SYNC_GIO=off)'); return; }
  const tick = async () => {
    try {
      const moc = mocGanNhat(cauHinh.lich);
      if (!moc) return;
      const dsKhoa = (await khoaCongModel.danhSachKhoa({ chiDangHoatDong: true }))
        .filter((k) => cauHinh.mock || k.tuya_device_id);
      if (!dsKhoa.length) return;
      const canChay = dsKhoa.some((k) => !k.lan_dong_bo_luc || new Date(k.lan_dong_bo_luc) < moc);
      if (canChay) await dongBo({ lyDo: 'lich' });
    } catch (err) {
      logger.error({ err: { message: err.message } }, 'Lịch đồng bộ khoá cổng lỗi');
    }
  };
  timer = setInterval(tick, 60_000);
  timer.unref();
  tick();
}

module.exports = { dongBo, phanTich, guiThongBao, batDauLichDongBo, mocGanNhat, noiDungThongBao };

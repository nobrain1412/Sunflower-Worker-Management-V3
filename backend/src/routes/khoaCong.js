/**
 * Khoá cổng vân tay (Tuya): trạng thái, đồng bộ, log ra vào, gán vân tay, cảnh báo.
 * Quyền: như module KTX (admin hoặc user có quyen_ktx). Đồng bộ tay: chỉ admin.
 * Cài đặt khoá / ca làm / ngày nghỉ: routes/khoaCongCaiDat.js.
 */
const { Router } = require('express');
const { z } = require('zod');
const validate = require('../middleware/validate');
const { requireKtxAccess, requireRole } = require('../middleware/auth');
const asyncWrapper = require('../utils/asyncWrapper');
const { sendSuccess, sendCreated, sendError } = require('../utils/response');
const khoaCongModel = require('../models/khoaCongModel');
const logModel = require('../models/khoaCongLogModel');
const phanTichModel = require('../models/khoaCongPhanTichModel');
const { docCauHinh } = require('../services/tuya/cauHinhTuya');
const { dongBo, phanTich, guiThongBao } = require('../services/khoaCong/khoaCongService');

const router = Router();
const ngaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ (YYYY-MM-DD)');

function soNguyenDuong(v, ten, { batBuoc = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (!batBuoc) return null;
  }
  const n = Number.parseInt(v, 10);
  if (!Number.isInteger(n) || n <= 0) { const e = new Error(`${ten} không hợp lệ`); e.statusCode = 400; e.code = 'VALIDATION_ERROR'; throw e; }
  return n;
}
function ngayHopLe(v) {
  if (!v) return null;
  if (!ngaySchema.safeParse(v).success) { const e = new Error('Ngày không hợp lệ (YYYY-MM-DD)'); e.statusCode = 400; e.code = 'VALIDATION_ERROR'; throw e; }
  return v;
}
function phanTrang(q) {
  const page = Math.max(1, Number.parseInt(q.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, Number.parseInt(q.limit, 10) || 50));
  return { page, limit };
}

// ─── TRẠNG THÁI + ĐỒNG BỘ ─────────────────────────────────
router.get('/trang-thai', requireKtxAccess, asyncWrapper(async (_req, res) => {
  const ch = docCauHinh();
  const lich = ch.lich.map((m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  sendSuccess(res, {
    bat: ch.bat,
    mock: ch.mock,
    thieu: ch.thieu,
    may_chu: ch.baseUrl ? new URL(ch.baseUrl).host : null,
    lich_dong_bo: lich,
    han_muc_thang: ch.hanMucThang,
    so_lan_goi_thang: await logModel.soLanGoiThangNay(),
    sai_nhieu_lan: ch.saiNhieuLan,
    khoa: await khoaCongModel.danhSachKhoa(),
  });
}));

router.post('/dong-bo', requireRole('admin'), asyncWrapper(async (_req, res) => {
  const kq = await dongBo({ lyDo: 'tay' });
  if (!kq.chay) {
    const thongDiep = {
      CHUA_CAU_HINH: `Chưa cấu hình Tuya (thiếu ${kq.thieu?.join(', ')})`,
      DANG_CHAY: 'Đang đồng bộ, thử lại sau ít phút',
      HET_HAN_MUC: 'Đã chạm trần số lần gọi Tuya của tháng này (TUYA_GIOI_HAN_GOI_THANG)',
      CHUA_CO_KHOA: 'Chưa có khoá nào đang hoạt động có Device ID',
    }[kq.lyDo] || 'Không đồng bộ được';
    return sendError(res, 409, kq.lyDo, thongDiep);
  }
  return sendSuccess(res, kq, `Đã đồng bộ: ${kq.so_log_moi} lượt mới, ${kq.so_canh_bao_moi} việc cần kiểm tra`);
}));

// ─── LOG RA VÀO ───────────────────────────────────────────
router.get('/log', requireKtxAccess, asyncWrapper(async (req, res) => {
  const q = req.query;
  const { page, limit } = phanTrang(q);
  const { rows, total } = await logModel.danhSachLog({
    tu: ngayHopLe(q.tu), den: ngayHopLe(q.den),
    congNhanId: soNguyenDuong(q.cong_nhan_id, 'ID công nhân'),
    khoaCongId: soNguyenDuong(q.khoa_cong_id, 'ID khoá'),
    loaiSuKien: q.loai_su_kien || null,
    chuaGan: q.chua_gan === '1' || q.chua_gan === 'true',
    page, limit,
  });
  sendSuccess(res, rows, 'Thành công', 200, { page, limit, total });
}));

router.get('/cong-nhan/:id', requireKtxAccess, asyncWrapper(async (req, res) => {
  const id = soNguyenDuong(req.params.id, 'ID công nhân', { batBuoc: true });
  const { limit } = phanTrang({ limit: req.query.limit || 100 });
  const [ds, tomTat, vanTay] = await Promise.all([
    logModel.danhSachLog({ congNhanId: id, tu: ngayHopLe(req.query.tu), den: ngayHopLe(req.query.den), limit }),
    logModel.tomTatCongNhan(id),
    khoaCongModel.danhSachVanTay({ congNhanId: id }),
  ]);
  sendSuccess(res, { log: ds.rows, tong: ds.total, tom_tat: tomTat, van_tay: vanTay });
}));

// ─── GÁN SỐ VÂN TAY ↔ CÔNG NHÂN ───────────────────────────
router.get('/van-tay', requireKtxAccess, asyncWrapper(async (req, res) => {
  sendSuccess(res, await khoaCongModel.danhSachVanTay({
    khoaCongId: soNguyenDuong(req.query.khoa_cong_id, 'ID khoá'),
    congNhanId: soNguyenDuong(req.query.cong_nhan_id, 'ID công nhân'),
  }));
}));

router.get('/chua-gan', requireKtxAccess, asyncWrapper(async (_req, res) => {
  sendSuccess(res, await khoaCongModel.chuaGan());
}));

router.post('/van-tay', requireKtxAccess,
  validate(z.object({
    khoa_cong_id: z.number().int().positive(),
    loai_mo_khoa: z.enum(['van_tay', 'the', 'mat_khau', 'khuon_mat']).default('van_tay'),
    ma_so: z.union([z.string(), z.number()]).transform((v) => String(v).trim())
      .refine((v) => /^[A-Za-z0-9_-]{1,32}$/.test(v), 'Số vân tay chỉ gồm chữ/số, tối đa 32 ký tự'),
    cong_nhan_id: z.number().int().positive(),
    tu_ngay: ngaySchema.nullable().optional(),
    ghi_chu: z.string().max(300).nullable().optional(),
  })),
  asyncWrapper(async (req, res) => {
    const b = req.validatedBody;
    const kq = await khoaCongModel.ganVanTay({
      khoaCongId: b.khoa_cong_id, loaiMoKhoa: b.loai_mo_khoa, maSo: b.ma_so, congNhanId: b.cong_nhan_id,
      tuNgay: b.tu_ngay ?? null, ghiChu: b.ghi_chu ?? null, userId: req.user.id,
    });
    // Log cũ vừa được gắn tên → xét luôn có mở cổng trong giờ làm không
    if (kq.log_ids.length) {
      const logs = kq.log_ids.map((id) => ({ id, khoaCongId: b.khoa_cong_id, loaiSuKien: 'mo_khoa', ms: 0 }));
      const cb = await phanTich(logs);
      await guiThongBao(cb);
      kq.so_canh_bao_moi = cb.length;
    }
    delete kq.log_ids;
    sendCreated(res, kq, kq.so_log_gan_lai ? `Đã gán, nhận luôn ${kq.so_log_gan_lai} lượt ra vào cũ` : 'Đã gán');
  }),
);

router.delete('/van-tay/:id', requireKtxAccess, asyncWrapper(async (req, res) => {
  const ok = await khoaCongModel.boGanVanTay(soNguyenDuong(req.params.id, 'ID', { batBuoc: true }));
  if (!ok) return sendError(res, 404, 'NOT_FOUND', 'Không tìm thấy');
  return sendSuccess(res, null, 'Đã bỏ gán. Lượt ra vào cũ vẫn giữ tên người này.');
}));

// ─── CẢNH BÁO "CẦN KIỂM TRA" ──────────────────────────────
router.get('/canh-bao', requireKtxAccess, asyncWrapper(async (req, res) => {
  const { page, limit } = phanTrang(req.query);
  const tt = ['can_kiem_tra', 'hop_le', 'khong_di_lam'].includes(req.query.trang_thai) ? req.query.trang_thai : null;
  const { rows, total } = await phanTichModel.danhSachCanhBao({
    trangThai: tt, congNhanId: soNguyenDuong(req.query.cong_nhan_id, 'ID công nhân'), page, limit,
  });
  sendSuccess(res, rows, 'Thành công', 200, { page, limit, total });
}));

router.put('/canh-bao/:id', requireKtxAccess,
  validate(z.object({
    trang_thai: z.enum(['can_kiem_tra', 'hop_le', 'khong_di_lam']),
    ghi_chu: z.string().max(500).nullable().optional(),
  })),
  asyncWrapper(async (req, res) => {
    const cb = await phanTichModel.xuLyCanhBao(soNguyenDuong(req.params.id, 'ID', { batBuoc: true }), {
      trangThai: req.validatedBody.trang_thai, ghiChu: req.validatedBody.ghi_chu ?? null, userId: req.user.id,
    });
    if (!cb) return sendError(res, 404, 'NOT_FOUND', 'Không tìm thấy cảnh báo');
    return sendSuccess(res, cb, 'Đã cập nhật');
  }),
);

module.exports = router;

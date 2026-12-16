/**
 * Camera Imou ở cổng: trạng thái, đồng bộ, sự kiện chuyển động, cảnh báo người lạ,
 * danh sách camera. CHỈ ADMIN (ảnh có mặt người).
 * Đồng ý + ảnh khuôn mặt: routes/cameraKhuonMat.js.
 */
const { Router } = require('express');
const { z } = require('zod');
const validate = require('../middleware/validate');
const { requireRole } = require('../middleware/auth');
const asyncWrapper = require('../utils/asyncWrapper');
const { sendSuccess, sendCreated, sendError } = require('../utils/response');
const cameraModel = require('../models/cameraModel');
const suKienModel = require('../models/cameraSuKienModel');
const { docCauHinh } = require('../services/imou/cauHinhImou');
const { dongBo } = require('../services/camera/cameraService');
const { layBoNhanDien } = require('../services/camera/khuonMatService');
const { soNguyenDuong, ngayHopLe, phanTrang, guiAnh } = require('./cameraChung');

const router = Router();
router.use(requireRole('admin'));

// ─── TRẠNG THÁI + ĐỒNG BỘ ─────────────────────────────────
router.get('/trang-thai', asyncWrapper(async (_req, res) => {
  const ch = docCauHinh();
  const bo = layBoNhanDien(ch.nhanDien);
  sendSuccess(res, {
    bat: ch.bat,
    mock: ch.mock,
    thieu: ch.thieu,
    may_chu: ch.baseUrl ? new URL(ch.baseUrl).host : null,
    chu_ky_phut: ch.chuKyPhut,
    han_muc_thang: ch.hanMucThang,
    so_lan_goi_thang: await suKienModel.soLanGoiThangNay(),
    giu_anh_ngay: ch.giuAnhNgay,
    cua_so_phut: ch.cuaSoPhut,
    bao_khi_khong_thay_mat: ch.baoKhiKhongThayMat,
    nhan_dien: { che_do: ch.nhanDien.cheDo, mo_hinh: bo.ten, nguong: ch.nhanDien.nguong, canh_bao: ch.nhanDien.canhBao },
    camera: await cameraModel.danhSachCamera(),
  });
}));

router.post('/dong-bo', asyncWrapper(async (_req, res) => {
  const kq = await dongBo({ lyDo: 'tay' });
  if (!kq.chay) {
    const thongDiep = {
      CHUA_CAU_HINH: `Chưa cấu hình Imou: thiếu ${(kq.thieu || []).join(', ')}`,
      DANG_CHAY: 'Đang đồng bộ, thử lại sau ít phút',
      HET_HAN_MUC: 'Đã chạm hạn mức gọi API Imou trong tháng',
      CHUA_CO_CAMERA: 'Chưa có camera nào đang dùng có Device ID',
    }[kq.lyDo] || 'Không đồng bộ được';
    return sendError(res, 409, kq.lyDo, thongDiep);
  }
  return sendSuccess(res, kq, `Đã đồng bộ: ${kq.so_su_kien_moi} sự kiện mới, ${kq.so_canh_bao_moi} cảnh báo`);
}));

// ─── SỰ KIỆN CHUYỂN ĐỘNG ──────────────────────────────────
const NHAN_DIEN = ['chua_xu_ly', 'khop', 'khong_khop', 'khong_co_mat', 'khong_co_anh', 'loi', 'tat'];

router.get('/su-kien', asyncWrapper(async (req, res) => {
  const { page, limit } = phanTrang(req.query);
  const { rows, total } = await suKienModel.danhSachSuKien({
    cameraId: soNguyenDuong(req.query.camera_id, 'ID camera'),
    nhanDien: NHAN_DIEN.includes(req.query.nhan_dien) ? req.query.nhan_dien : null,
    congNhanId: soNguyenDuong(req.query.cong_nhan_id, 'ID công nhân'),
    tu: ngayHopLe(req.query.tu),
    den: ngayHopLe(req.query.den),
    page, limit,
  });
  sendSuccess(res, rows, 'Thành công', 200, { page, limit, total });
}));

router.get('/su-kien/:id/anh', asyncWrapper(async (req, res) => {
  const a = await suKienModel.anhSuKien(soNguyenDuong(req.params.id, 'ID', { batBuoc: true }));
  if (!a) return sendError(res, 404, 'NOT_FOUND', 'Ảnh không còn (đã quá hạn giữ hoặc không có ảnh)');
  return guiAnh(res, a);
}));

// ─── CẢNH BÁO NGƯỜI LẠ ────────────────────────────────────
router.get('/canh-bao', asyncWrapper(async (req, res) => {
  const { page, limit } = phanTrang(req.query);
  const tt = ['can_kiem_tra', 'nguoi_quen', 'nguoi_la'].includes(req.query.trang_thai) ? req.query.trang_thai : null;
  const { rows, total } = await suKienModel.danhSachCanhBao({ trangThai: tt, page, limit });
  sendSuccess(res, rows, 'Thành công', 200, { page, limit, total });
}));

router.put('/canh-bao/:id',
  validate(z.object({
    trang_thai: z.enum(['can_kiem_tra', 'nguoi_quen', 'nguoi_la']),
    ghi_chu: z.string().max(500).nullable().optional(),
  })),
  asyncWrapper(async (req, res) => {
    const cb = await suKienModel.xuLyCanhBao(soNguyenDuong(req.params.id, 'ID', { batBuoc: true }), {
      trangThai: req.validatedBody.trang_thai, ghiChu: req.validatedBody.ghi_chu ?? null, userId: req.user.id,
    });
    if (!cb) return sendError(res, 404, 'NOT_FOUND', 'Không tìm thấy cảnh báo');
    return sendSuccess(res, cb, 'Đã cập nhật');
  }),
);

// ─── DANH SÁCH CAMERA ─────────────────────────────────────
const cameraSchema = z.object({
  ten: z.string().trim().min(1, 'Nhập tên camera').max(100),
  dia_chi: z.string().trim().max(500).nullable().optional(),
  imou_device_id: z.string().trim().max(64)
    .refine((v) => v === '' || /^[A-Za-z0-9_-]+$/.test(v), 'Device ID chỉ gồm chữ, số, - và _')
    .transform((v) => v || null).nullable().optional(),
  kenh: z.string().trim().regex(/^\d{1,3}$/, 'Kênh là số (thường là 0)').optional(),
  khoa_cong_id: z.number().int().positive().nullable().optional(),
  dang_hoat_dong: z.boolean().optional(),
});

router.get('/camera', asyncWrapper(async (_req, res) => sendSuccess(res, await cameraModel.danhSachCamera())));

router.post('/camera', validate(cameraSchema), asyncWrapper(async (req, res) => {
  sendCreated(res, await cameraModel.taoCamera(req.validatedBody), 'Đã thêm camera');
}));

router.put('/camera/:id', validate(cameraSchema.partial()), asyncWrapper(async (req, res) => {
  const c = await cameraModel.capNhatCamera(soNguyenDuong(req.params.id, 'ID', { batBuoc: true }), req.validatedBody);
  if (!c) return sendError(res, 404, 'NOT_FOUND', 'Không tìm thấy camera');
  return sendSuccess(res, c, 'Đã lưu camera');
}));

router.delete('/camera/:id', asyncWrapper(async (req, res) => {
  if (!(await cameraModel.xoaCamera(soNguyenDuong(req.params.id, 'ID', { batBuoc: true })))) {
    return sendError(res, 404, 'NOT_FOUND', 'Không tìm thấy camera');
  }
  return sendSuccess(res, null, 'Đã xoá camera (sự kiện cũ vẫn giữ tới khi hết hạn ảnh)');
}));

module.exports = router;

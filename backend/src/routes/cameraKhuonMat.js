/**
 * Bản đồng ý của công nhân và ảnh khuôn mặt đã đăng ký. CHỈ ADMIN.
 * Không có bản đồng ý còn hiệu lực thì không lưu được ảnh mặt.
 */
const { Router } = require('express');
const { z } = require('zod');
const validate = require('../middleware/validate');
const { requireRole } = require('../middleware/auth');
const asyncWrapper = require('../utils/asyncWrapper');
const { sendSuccess, sendCreated, sendError } = require('../utils/response');
const cameraModel = require('../models/cameraModel');
const suKienModel = require('../models/cameraSuKienModel');
const { dangKyKhuonMat, tinhLaiVector, rutDongY } = require('../services/camera/khuonMatService');
const { soNguyenDuong, guiAnh } = require('./cameraChung');

const router = Router();
router.use(requireRole('admin'));

// ─── ĐỒNG Ý ───────────────────────────────────────────────
router.get('/dong-y', asyncWrapper(async (req, res) => {
  sendSuccess(res, await cameraModel.danhSachDongY({ congNhanId: soNguyenDuong(req.query.cong_nhan_id, 'ID công nhân') }));
}));

router.post('/dong-y',
  validate(z.object({
    cong_nhan_id: z.number().int().positive(),
    ngay_dong_y: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày ký không hợp lệ'),
    so_van_ban: z.string().trim().min(1, 'Nhập số / nơi cất bản đồng ý đã ký').max(200),
    ghi_chu: z.string().trim().max(500).nullable().optional(),
  })),
  asyncWrapper(async (req, res) => {
    const b = req.validatedBody;
    sendCreated(res, await cameraModel.ghiDongY({
      congNhanId: b.cong_nhan_id, ngayDongY: b.ngay_dong_y, soVanBan: b.so_van_ban, ghiChu: b.ghi_chu, userId: req.user.id,
    }), 'Đã ghi nhận bản đồng ý');
  }),
);

// Rút đồng ý → xoá hẳn mọi ảnh mặt của công nhân
router.post('/dong-y/rut', validate(z.object({ cong_nhan_id: z.number().int().positive() })),
  asyncWrapper(async (req, res) => {
    const kq = await rutDongY(req.validatedBody.cong_nhan_id, { userId: req.user.id });
    if (!kq.da_rut && !kq.so_anh_da_xoa) return sendError(res, 404, 'NOT_FOUND', 'Công nhân này không có bản đồng ý còn hiệu lực');
    return sendSuccess(res, kq, `Đã rút đồng ý và xoá ${kq.so_anh_da_xoa} ảnh mặt`);
  }));

// ─── KHUÔN MẶT ────────────────────────────────────────────
router.get('/khuon-mat', asyncWrapper(async (req, res) => {
  sendSuccess(res, await cameraModel.danhSachKhuonMat({ congNhanId: soNguyenDuong(req.query.cong_nhan_id, 'ID công nhân') }));
}));

router.get('/khuon-mat/:id/anh', asyncWrapper(async (req, res) => {
  const a = await cameraModel.anhKhuonMat(soNguyenDuong(req.params.id, 'ID', { batBuoc: true }));
  if (!a) return sendError(res, 404, 'NOT_FOUND', 'Không tìm thấy ảnh');
  return guiAnh(res, a);
}));

// Ảnh đã cắt sẵn ở trình duyệt (base64). nguon: tai_len | anh_camera
router.post('/khuon-mat',
  validate(z.object({
    cong_nhan_id: z.number().int().positive(),
    anh_base64: z.string().min(20).max(1_500_000),
    nguon: z.enum(['tai_len', 'anh_camera']),
  })),
  asyncWrapper(async (req, res) => {
    const b = req.validatedBody;
    const kq = await dangKyKhuonMat({ congNhanId: b.cong_nhan_id, anhBase64: b.anh_base64, nguon: b.nguon, userId: req.user.id });
    sendCreated(res, kq, kq.canh_bao || 'Đã lưu ảnh mặt');
  }),
);

router.delete('/khuon-mat/:id', asyncWrapper(async (req, res) => {
  if (!(await cameraModel.xoaKhuonMat(soNguyenDuong(req.params.id, 'ID', { batBuoc: true })))) {
    return sendError(res, 404, 'NOT_FOUND', 'Không tìm thấy ảnh');
  }
  return sendSuccess(res, null, 'Đã xoá ảnh mặt');
}));

router.post('/khuon-mat/tinh-lai', asyncWrapper(async (_req, res) => {
  const kq = await tinhLaiVector();
  if (!kq.chay) return sendError(res, 409, kq.lyDo, 'Bộ nhận diện đang tắt (NHAN_DIEN_MAT=tat)');
  return sendSuccess(res, kq, `Đã tính lại ${kq.ok} ảnh`);
}));

// Ảnh camera còn giữ (chưa quá hạn) để chọn làm ảnh đăng ký — dùng chung API ảnh sự kiện.
router.get('/anh-camera-gan-day', asyncWrapper(async (_req, res) => {
  const { rows } = await suKienModel.danhSachSuKien({ limit: 60 });
  sendSuccess(res, rows.filter((r) => r.co_anh));
}));

module.exports = router;

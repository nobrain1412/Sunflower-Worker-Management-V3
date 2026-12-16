/**
 * Cài đặt khoá cổng: danh sách khoá (tên, địa chỉ, Device ID Tuya), ca làm dùng để
 * phân tích, gán ca cho công ty / công nhân, ngày nghỉ chung.
 * Thêm/sửa/xoá khoá: chỉ admin. Còn lại: như module KTX.
 */
const { Router } = require('express');
const { z } = require('zod');
const validate = require('../middleware/validate');
const { requireKtxAccess, requireRole } = require('../middleware/auth');
const asyncWrapper = require('../utils/asyncWrapper');
const { sendSuccess, sendCreated, sendError } = require('../utils/response');
const khoaCongModel = require('../models/khoaCongModel');
const phanTichModel = require('../models/khoaCongPhanTichModel');

const router = Router();

function idTuParams(req) {
  const n = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(n) || n <= 0) { const e = new Error('ID không hợp lệ'); e.statusCode = 400; e.code = 'VALIDATION_ERROR'; throw e; }
  return n;
}

// ─── KHOÁ ─────────────────────────────────────────────────
const khoaSchema = z.object({
  ten: z.string().trim().min(1, 'Nhập tên khoá').max(100),
  dia_chi: z.string().trim().max(500).nullable().optional(),
  tuya_device_id: z.string().trim().max(64)
    .refine((v) => v === '' || /^[A-Za-z0-9_-]+$/.test(v), 'Device ID chỉ gồm chữ, số, - và _')
    .transform((v) => v || null).nullable().optional(),
  chieu: z.enum(['vao', 'ra', 'khong_ro']).optional(),
  ktx_id: z.number().int().positive().nullable().optional(),
  kiem_tra_gio_lam: z.boolean().optional(),
  dang_hoat_dong: z.boolean().optional(),
});

router.get('/khoa', requireKtxAccess, asyncWrapper(async (_req, res) => {
  sendSuccess(res, await khoaCongModel.danhSachKhoa());
}));

router.post('/khoa', requireRole('admin'), validate(khoaSchema), asyncWrapper(async (req, res) => {
  sendCreated(res, await khoaCongModel.taoKhoa(req.validatedBody), 'Đã thêm khoá');
}));

router.put('/khoa/:id', requireRole('admin'), validate(khoaSchema.partial()), asyncWrapper(async (req, res) => {
  const k = await khoaCongModel.capNhatKhoa(idTuParams(req), req.validatedBody);
  if (!k) return sendError(res, 404, 'NOT_FOUND', 'Không tìm thấy khoá');
  return sendSuccess(res, k, 'Đã lưu khoá');
}));

router.delete('/khoa/:id', requireRole('admin'), asyncWrapper(async (req, res) => {
  if (!(await khoaCongModel.xoaKhoa(idTuParams(req)))) return sendError(res, 404, 'NOT_FOUND', 'Không tìm thấy khoá');
  return sendSuccess(res, null, 'Đã xoá khoá (lịch sử ra vào vẫn giữ)');
}));

// ─── CA LÀM ───────────────────────────────────────────────
const gio = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ dạng HH:MM');
const caSchema = z.object({
  ten: z.string().trim().min(1, 'Nhập tên ca').max(100),
  gio_bat_dau: gio,
  gio_ket_thuc: gio,
  ngay_trong_tuan: z.array(z.number().int().min(1).max(7)).min(1, 'Chọn ít nhất 1 ngày').max(7),
  phut_dem: z.number().int().min(0).max(180).default(15),
  la_mac_dinh: z.boolean().optional(),
}).refine((d) => d.gio_bat_dau !== d.gio_ket_thuc, { message: 'Giờ bắt đầu và kết thúc phải khác nhau', path: ['gio_ket_thuc'] });

router.get('/ca', requireKtxAccess, asyncWrapper(async (_req, res) => {
  sendSuccess(res, await phanTichModel.danhSachCa());
}));
router.post('/ca', requireKtxAccess, validate(caSchema), asyncWrapper(async (req, res) => {
  sendCreated(res, await phanTichModel.luuCa(null, req.validatedBody), 'Đã thêm ca');
}));
router.put('/ca/:id', requireKtxAccess, validate(caSchema), asyncWrapper(async (req, res) => {
  const ca = await phanTichModel.luuCa(idTuParams(req), req.validatedBody);
  if (!ca) return sendError(res, 404, 'NOT_FOUND', 'Không tìm thấy ca');
  return sendSuccess(res, ca, 'Đã lưu ca');
}));
router.delete('/ca/:id', requireKtxAccess, asyncWrapper(async (req, res) => {
  if (!(await phanTichModel.xoaCa(idTuParams(req)))) return sendError(res, 404, 'NOT_FOUND', 'Không tìm thấy ca');
  return sendSuccess(res, null, 'Đã xoá ca');
}));

// ─── GÁN CA ───────────────────────────────────────────────
router.get('/ap-dung-ca', requireKtxAccess, asyncWrapper(async (_req, res) => {
  sendSuccess(res, await phanTichModel.danhSachApDung());
}));
router.post('/ap-dung-ca', requireKtxAccess,
  validate(z.object({
    cong_ty_id: z.number().int().positive().nullable().optional(),
    cong_nhan_id: z.number().int().positive().nullable().optional(),
    ca_lam_id: z.number().int().positive().nullable(), // null = không phân tích
  }).refine((d) => !!d.cong_ty_id !== !!d.cong_nhan_id, { message: 'Chọn 1 công ty hoặc 1 công nhân' })),
  asyncWrapper(async (req, res) => {
    const b = req.validatedBody;
    sendCreated(res, await phanTichModel.ganCa({
      congTyId: b.cong_ty_id ?? null, congNhanId: b.cong_nhan_id ?? null, caLamId: b.ca_lam_id,
    }), 'Đã gán ca');
  }),
);
router.delete('/ap-dung-ca/:id', requireKtxAccess, asyncWrapper(async (req, res) => {
  if (!(await phanTichModel.boGanCa(idTuParams(req)))) return sendError(res, 404, 'NOT_FOUND', 'Không tìm thấy');
  return sendSuccess(res, null, 'Đã bỏ gán ca');
}));

// ─── NGÀY NGHỈ CHUNG ──────────────────────────────────────
router.get('/ngay-nghi', requireKtxAccess, asyncWrapper(async (_req, res) => {
  sendSuccess(res, await phanTichModel.danhSachNgayNghi());
}));
router.post('/ngay-nghi', requireKtxAccess,
  validate(z.object({
    ngay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ'),
    ten: z.string().trim().max(100).nullable().optional(),
  })),
  asyncWrapper(async (req, res) => {
    sendCreated(res, await phanTichModel.themNgayNghi(req.validatedBody.ngay, req.validatedBody.ten ?? null), 'Đã thêm ngày nghỉ');
  }),
);
router.delete('/ngay-nghi/:id', requireKtxAccess, asyncWrapper(async (req, res) => {
  if (!(await phanTichModel.xoaNgayNghi(idTuParams(req)))) return sendError(res, 404, 'NOT_FOUND', 'Không tìm thấy');
  return sendSuccess(res, null, 'Đã xoá ngày nghỉ');
}));

module.exports = router;

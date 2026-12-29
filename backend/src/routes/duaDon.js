/**
 * Danh sách nhắc đưa đi phỏng vấn + đăng ký thông báo đẩy.
 * Dùng chung quyền với module KTX (admin hoặc user được cấp quyen_ktx).
 */
const { Router } = require('express');
const { z } = require('zod');
const validate = require('../middleware/validate');
const { requireKtxAccess } = require('../middleware/auth');
const asyncWrapper = require('../utils/asyncWrapper');
const { sendSuccess, sendCreated, sendError } = require('../utils/response');
const nhacDuaDonModel = require('../models/nhacDuaDonModel');
const hoSoTamModel = require('../models/hoSoTamModel');
const pushService = require('../services/pushService');
const { guiNhacHomNay } = require('../services/nhacDuaDonService');
const { homNayVN } = require('../utils/gioVN');

const router = Router();
const ngaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ (định dạng YYYY-MM-DD)');

function toPositiveInt(value, fieldName) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    const e = new Error(`${fieldName} không hợp lệ`);
    e.statusCode = 400; e.code = 'VALIDATION_ERROR';
    throw e;
  }
  return parsed;
}

// ─── DANH SÁCH ─────────────────────────────────────────────
router.get('/', requireKtxAccess, asyncWrapper(async (req, res) => {
  const ngay = req.query.ngay || homNayVN();
  const parsed = ngaySchema.safeParse(ngay);
  if (!parsed.success) return sendError(res, 400, 'VALIDATION_ERROR', 'Ngày không hợp lệ');
  const data = await nhacDuaDonModel.danhSachTheoNgay(parsed.data);
  return sendSuccess(res, data);
}));

router.post('/', requireKtxAccess,
  validate(z.object({
    cong_nhan_id: z.number().int().positive(),
    ngay:         ngaySchema,
    cong_ty_id:   z.number().int().positive().nullable().optional(),
    ghi_chu:      z.string().max(500).nullable().optional(),
  })),
  asyncWrapper(async (req, res) => {
    const b = req.validatedBody;
    const data = await nhacDuaDonModel.tao({
      congNhanId: b.cong_nhan_id, ngay: b.ngay, congTyId: b.cong_ty_id ?? null,
      ghiChu: b.ghi_chu ?? null, userId: req.user.id,
    });
    sendCreated(res, data, 'Đã thêm vào danh sách đưa đi phỏng vấn');
  }),
);

// Người mới chưa có trong hệ thống: chỉ cần họ tên (SĐT tuỳ chọn), lưu thành hồ sơ tạm
router.post('/nguoi-tam', requireKtxAccess,
  validate(z.object({
    ho_ten: z.string().trim().min(2, 'Họ tên ít nhất 2 ký tự').max(100),
    // Không bắt buộc. Bỏ dấu cách / chấm / gạch rồi lưu chữ số (cột cong_nhan.so_dien_thoai dài 15)
    so_dien_thoai: z.preprocess(
      (v) => (typeof v === 'string' ? v.replace(/[\s.-]/g, '') : v),
      z.string().regex(/^\+?\d{8,14}$/, 'Số điện thoại không hợp lệ').optional().or(z.literal('')).nullable(),
    ),
    ngay:       ngaySchema,
    cong_ty_id: z.number().int().positive().nullable().optional(),
  })),
  asyncWrapper(async (req, res) => {
    const b = req.validatedBody;
    const data = await hoSoTamModel.themNguoiTamDuaDon({
      hoTen: b.ho_ten, soDienThoai: b.so_dien_thoai || null, ngay: b.ngay,
      congTyId: b.cong_ty_id ?? null, userId: req.user.id,
    });
    sendCreated(res, data, 'Đã thêm người mới vào danh sách đưa đi phỏng vấn');
  }),
);

// Đổi ngày (dời lịch), công ty, ghi chú, hoặc trạng thái: cho | da_dua | huy
router.put('/:id', requireKtxAccess,
  validate(z.object({
    ngay:       ngaySchema.optional(),
    cong_ty_id: z.number().int().positive().nullable().optional(),
    trang_thai: z.enum(['cho', 'da_dua', 'huy']).optional(),
    ghi_chu:    z.string().max(500).nullable().optional(),
  })),
  asyncWrapper(async (req, res) => {
    const data = await nhacDuaDonModel.capNhat(toPositiveInt(req.params.id, 'ID'), req.validatedBody);
    if (!data) { const e = new Error('Không tìm thấy lịch đưa đón'); e.statusCode = 404; throw e; }
    sendSuccess(res, data, 'Đã cập nhật');
  }),
);

// ─── THÔNG BÁO ĐẨY ─────────────────────────────────────────
router.get('/push/trang-thai', requireKtxAccess, asyncWrapper(async (req, res) => {
  sendSuccess(res, {
    bat: pushService.batChua(),
    vapid_public_key: pushService.khoaCongKhai(),
    so_thiet_bi: pushService.batChua() ? await pushService.demThietBi(req.user.id) : 0,
    gio_gui: process.env.NHAC_DUA_DON_GIO || '06:30',
  });
}));

const subSchema = z.object({
  endpoint: z.string().url().max(2000).refine((u) => u.startsWith('https://'), 'Endpoint phải là https'),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth:   z.string().min(1).max(100),
  }),
});

router.post('/push/dang-ky', requireKtxAccess, validate(subSchema), asyncWrapper(async (req, res) => {
  if (!pushService.batChua()) {
    return sendError(res, 503, 'PUSH_CHUA_CAU_HINH', 'Máy chủ chưa cấu hình thông báo đẩy');
  }
  await pushService.luuDangKy(req.user.id, req.validatedBody, req.get('user-agent')?.slice(0, 300) ?? null);
  return sendSuccess(res, null, 'Đã bật thông báo trên thiết bị này');
}));

router.post('/push/huy-dang-ky', requireKtxAccess,
  validate(z.object({ endpoint: z.string().max(2000) })),
  asyncWrapper(async (req, res) => {
    await pushService.xoaDangKy(req.user.id, req.validatedBody.endpoint);
    sendSuccess(res, null, 'Đã tắt thông báo trên thiết bị này');
  }),
);

// Gửi thử 1 thông báo tới các thiết bị của chính mình
router.post('/push/gui-thu', requireKtxAccess, asyncWrapper(async (req, res) => {
  if (!pushService.batChua()) {
    return sendError(res, 503, 'PUSH_CHUA_CAU_HINH', 'Máy chủ chưa cấu hình thông báo đẩy');
  }
  const n = await pushService.guiChoUser(req.user.id, {
    title: 'Thông báo thử',
    body: 'Nếu bạn thấy tin này, sáng mai sẽ nhận được nhắc đưa đi phỏng vấn.',
    url: '/dua-don',
    tag: 'dua-don-thu',
  });
  if (n === 0) return sendError(res, 400, 'KHONG_CO_THIET_BI', 'Chưa có thiết bị nào nhận được, hãy bật thông báo lại');
  return sendSuccess(res, { so_thiet_bi: n }, `Đã gửi tới ${n} thiết bị`);
}));

// Gửi ngay danh sách hôm nay (không chờ tới giờ nhắc)
router.post('/push/gui-ngay', requireKtxAccess, asyncWrapper(async (_req, res) => {
  const kq = await guiNhacHomNay({ force: true });
  if (kq.lyDo === 'CHUA_CAU_HINH') {
    return sendError(res, 503, 'PUSH_CHUA_CAU_HINH', 'Máy chủ chưa cấu hình thông báo đẩy');
  }
  if (kq.lyDo === 'KHONG_CO_AI') return sendSuccess(res, kq, 'Hôm nay không có ai cần đưa đi');
  return sendSuccess(res, kq, `Đã gửi danh sách ${kq.soNguoi} người tới ${kq.soThietBi} thiết bị`);
}));

module.exports = router;

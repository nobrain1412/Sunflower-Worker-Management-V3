/**
 * Hộp thư thông báo + bật/tắt thông báo đẩy cho MỌI tài khoản đã đăng nhập
 * (vender, quản lý, cộng tác viên, admin...). Trước đây chỉ người có quyền KTX
 * mới bật được thông báo (qua /api/dua-don/push/*, vẫn giữ để tương thích).
 *
 *   GET  /api/thong-bao                 — danh sách của chính mình (phân trang)
 *   GET  /api/thong-bao/chua-doc        — số chưa đọc (cho chuông trên thanh trên cùng)
 *   POST /api/thong-bao/:id/da-doc
 *   POST /api/thong-bao/da-doc-het
 *   GET  /api/thong-bao/push/trang-thai
 *   POST /api/thong-bao/push/dang-ky
 *   POST /api/thong-bao/push/huy-dang-ky
 *   POST /api/thong-bao/push/gui-thu
 */
const { Router } = require('express');
const { z } = require('zod');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');
const asyncWrapper = require('../utils/asyncWrapper');
const { sendSuccess, sendError, sendNotFound } = require('../utils/response');
const pushService = require('../services/pushService');
const thongBao = require('../services/thongBaoService');

const router = Router();
router.use(authenticate);

router.get('/', asyncWrapper(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
  const r = await thongBao.danhSach(req.user.id, { page, limit });
  sendSuccess(res, r.rows, 'Danh sách thông báo', 200, { page, limit, total: r.tong, chua_doc: r.chua_doc });
}));

router.get('/chua-doc', asyncWrapper(async (req, res) => {
  sendSuccess(res, { chua_doc: await thongBao.demChuaDoc(req.user.id) });
}));

router.post('/da-doc-het', asyncWrapper(async (req, res) => {
  const n = await thongBao.danhDauDocHet(req.user.id);
  sendSuccess(res, { so_da_doc: n }, 'Đã đánh dấu đọc hết');
}));

router.post('/:id/da-doc', asyncWrapper(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return sendNotFound(res, 'Không tìm thấy thông báo');
  const r = await thongBao.danhDauDaDoc(req.user.id, id);
  if (!r) return sendNotFound(res, 'Không tìm thấy thông báo');
  return sendSuccess(res, r, 'Đã đọc');
}));

// ─── Thông báo đẩy trên thiết bị ─────────────────────────────
router.get('/push/trang-thai', asyncWrapper(async (req, res) => {
  sendSuccess(res, {
    bat: pushService.batChua(),
    vapid_public_key: pushService.khoaCongKhai(),
    so_thiet_bi: pushService.batChua() ? await pushService.demThietBi(req.user.id) : 0,
  });
}));

const subSchema = z.object({
  endpoint: z.string().url().max(2000).refine((u) => u.startsWith('https://'), 'Endpoint phải là https'),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth:   z.string().min(1).max(100),
  }),
});

router.post('/push/dang-ky', validate(subSchema), asyncWrapper(async (req, res) => {
  if (!pushService.batChua()) {
    return sendError(res, 503, 'PUSH_CHUA_CAU_HINH', 'Máy chủ chưa cấu hình thông báo đẩy');
  }
  await pushService.luuDangKy(req.user.id, req.validatedBody, req.get('user-agent')?.slice(0, 300) ?? null);
  return sendSuccess(res, null, 'Đã bật thông báo trên thiết bị này');
}));

router.post('/push/huy-dang-ky',
  validate(z.object({ endpoint: z.string().max(2000) })),
  asyncWrapper(async (req, res) => {
    await pushService.xoaDangKy(req.user.id, req.validatedBody.endpoint);
    sendSuccess(res, null, 'Đã tắt thông báo trên thiết bị này');
  }),
);

router.post('/push/gui-thu', asyncWrapper(async (req, res) => {
  if (!pushService.batChua()) {
    return sendError(res, 503, 'PUSH_CHUA_CAU_HINH', 'Máy chủ chưa cấu hình thông báo đẩy');
  }
  const n = await pushService.guiChoUser(req.user.id, {
    title: 'Thông báo thử',
    body: 'Thiết bị này đã nhận được thông báo của Sunflower.',
    url: '/thong-bao',
    tag: 'thong-bao-thu',
  });
  if (n === 0) return sendError(res, 400, 'KHONG_CO_THIET_BI', 'Chưa có thiết bị nào nhận được, hãy bật thông báo lại');
  return sendSuccess(res, { so_thiet_bi: n }, `Đã gửi tới ${n} thiết bị`);
}));

module.exports = router;

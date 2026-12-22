/**
 * Nhập chi tiêu bằng giọng nói: câu đã chuyển thành chữ ở điện thoại → AI tách khoản.
 * Chỉ trả về bản nháp để người dùng xác nhận; lưu vẫn qua POST /api/tai-chinh.
 * Chỉ admin / quan_ly (sổ đủ Thu/Chi/Tiêu). Vender/CTV chỉ ghi tạm ứng nên không cần.
 */
const { Router } = require('express');
const { z } = require('zod');
const rateLimit = require('express-rate-limit');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const asyncWrapper = require('../utils/asyncWrapper');
const { sendSuccess } = require('../utils/response');
const model = require('../models/taiChinhModel');
const service = require('../services/phanLoaiGiaoDichService');

const router = Router();
router.use(authenticate, requireRole('admin', 'quan_ly'));

// Giới hạn theo từng user để không đốt hết lượt AI: 20 lần / 10 phút, 300 lần / ngày
const theoUser = (windowMs, limit) => rateLimit({
  windowMs, limit,
  keyGenerator: (req) => `u${req.user.id}`,
  standardHeaders: true, legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMIT', message: 'Bạn dùng AI hơi nhiều, thử lại sau nhé' } },
});

router.get('/trang-thai', (req, res) => sendSuccess(res, { bat: service.daBat() }));

router.post('/phan-tich',
  theoUser(10 * 60 * 1000, 20),
  theoUser(24 * 60 * 60 * 1000, 300),
  validate(z.object({ cau: z.string().trim().min(1).max(300) })),
  asyncWrapper(async (req, res) => {
    if (!service.daBat()) {
      const e = new Error('Chưa bật nhập bằng AI (thiếu GEMINI_API_KEY trên server)');
      e.statusCode = 503; e.code = 'AI_CHUA_BAT'; throw e;
    }
    const [danhMuc, ganDay] = await Promise.all([
      model.findAllDanhMuc(undefined, req.user.id),
      model.findAll({ page: 1, limit: 15, created_by: req.user.id }),
    ]);
    const data = await service.phanTich(req.validatedBody.cau, {
      danhMuc: danhMuc.filter((d) => ['thu', 'chi', 'tieu'].includes(d.loai)),
      ganDay: ganDay.rows.filter((g) => ['thu', 'chi', 'tieu'].includes(g.loai)),
    });
    sendSuccess(res, data);
  }),
);

module.exports = router;

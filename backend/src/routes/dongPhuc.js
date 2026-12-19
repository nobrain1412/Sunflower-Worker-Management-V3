/**
 * Cập nhật danh sách công nhân đã trả đồng phục (chỉ admin).
 *
 *   POST /api/dong-phuc/preview  — multipart file .xlsx (+ cong_ty_id tuỳ chọn): đọc + khớp, KHÔNG ghi
 *   POST /api/dong-phuc/commit   — đánh dấu đã trả + báo vendor / quản lý (ai vừa trả, ai đã nghỉ chưa trả)
 *   GET  /api/dong-phuc/dot      — các lần cập nhật gần đây
 */
const { Router } = require('express');
const { requireRole } = require('../middleware/auth');
const { uploadExcel } = require('../middleware/upload');
const asyncWrapper = require('../utils/asyncWrapper');
const { sendSuccess } = require('../utils/response');
const db = require('../utils/db');
const svc = require('../services/dongPhucService');

const router = Router();

function layFile(req) {
  if (!req.file) {
    const e = new Error('Vui lòng chọn file Excel'); e.statusCode = 400; e.code = 'NO_FILE'; throw e;
  }
  return req.file;
}

function layCongTyId(raw) {
  if (raw == null || raw === '') return null;
  const n = parseInt(raw, 10);
  if (!Number.isInteger(n) || n <= 0) {
    const e = new Error('cong_ty_id không hợp lệ'); e.statusCode = 400; e.code = 'VALIDATION_ERROR'; throw e;
  }
  return n;
}

router.post('/preview', requireRole('admin'), uploadExcel, asyncWrapper(async (req, res) => {
  const f = layFile(req);
  const r = await svc.preview(f.buffer, { congTyId: layCongTyId(req.body?.cong_ty_id) });
  sendSuccess(res, r, `Đọc được ${r.so_dong} dòng, khớp ${r.da_khop.length} người`);
}));

router.post('/commit', requireRole('admin'), uploadExcel, asyncWrapper(async (req, res) => {
  const f = layFile(req);
  const r = await svc.commit(f.buffer, {
    congTyId: layCongTyId(req.body?.cong_ty_id),
    tenFile: f.originalname,
    actorId: req.user.id,
  });
  sendSuccess(res, r,
    `Đã ghi nhận ${r.so_moi_tra} người mới trả đồng phục, gửi thông báo cho ${r.thong_bao.so_nguoi_nhan} người`);
}));

router.get('/dot', requireRole('admin'), asyncWrapper(async (_req, res) => {
  const { rows } = await db.query(
    `SELECT d.*, u.ho_ten AS nguoi_tai
       FROM dot_tra_dong_phuc d LEFT JOIN users u ON u.id = d.created_by
      ORDER BY d.created_at DESC LIMIT 20`,
  );
  sendSuccess(res, rows, 'Các lần cập nhật đồng phục');
}));

module.exports = router;

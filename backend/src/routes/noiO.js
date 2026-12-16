/**
 * Đổi chỗ ở của công nhân giữa KTX và phòng trọ (một bước, không để công nhân
 * rơi vào trạng thái không có chỗ ở khi bước sau bị lỗi).
 */
const express = require('express');
const { z } = require('zod');

const db = require('../utils/db');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');
const asyncWrapper = require('../utils/asyncWrapper');
const { sendSuccess, sendForbidden } = require('../utils/response');
const { doiNoiO } = require('../models/doiNoiOModel');

function toPositiveInt(value, fieldName) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    const e = new Error(`${fieldName} không hợp lệ`);
    e.statusCode = 400; e.code = 'VALIDATION_ERROR';
    throw e;
  }
  return parsed;
}

const router = express.Router();

const NGAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ (định dạng YYYY-MM-DD)');
const doiSchema = z.discriminatedUnion('loai', [
  z.object({ loai: z.literal('ktx'), giuong_id: z.number().int().positive(), ngay: NGAY }),
  z.object({ loai: z.literal('phong_tro'), phong_tro_id: z.number().int().positive(), ngay: NGAY }),
]);

const coQuyenKtx = (u) => u.vai_tro === 'admin' || u.quyen_ktx === true;
const coQuyenPhongTro = (u) => ['admin', 'quan_ly', 'vender'].includes(u.vai_tro);

router.post('/cong-nhan/:congNhanId/doi', authenticate, validate(doiSchema),
  asyncWrapper(async (req, res) => {
    const congNhanId = toPositiveInt(req.params.congNhanId, 'ID công nhân');
    const body = req.validatedBody;
    const u = req.user;

    // Cần quyền ở cả hai đầu: chỗ đang ở (để trả) và chỗ mới (để xếp)
    if (!coQuyenKtx(u) || !coQuyenPhongTro(u)) {
      return sendForbidden(res, 'Đổi giữa KTX và phòng trọ cần quyền Ký túc xá và quyền Phòng trọ');
    }
    if (body.loai === 'phong_tro' && u.vai_tro !== 'admin') {
      const pt = await db.query(`SELECT nguoi_tao_id FROM phong_tro WHERE id = $1`, [body.phong_tro_id]);
      if (pt.rows[0] && pt.rows[0].nguoi_tao_id !== u.id) {
        return sendForbidden(res, 'Bạn không có quyền truy cập nhà trọ này');
      }
    }

    const data = await doiNoiO(congNhanId, {
      loai: body.loai,
      giuongId: body.giuong_id ?? null,
      phongTroId: body.phong_tro_id ?? null,
      ngay: body.ngay,
    });
    return sendSuccess(res, data, body.loai === 'ktx' ? 'Đã chuyển sang KTX' : 'Đã chuyển sang phòng trọ');
  }),
);

module.exports = router;

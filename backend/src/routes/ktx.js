/**
 * KTX routes — ky_tuc_xa, phong, giuong, thue_phong, hoa_don_ktx
 */
const { Router } = require('express');
const { z } = require('zod');
const validate       = require('../middleware/validate');
const { requireKtxAccess } = require('../middleware/auth');
const asyncWrapper   = require('../utils/asyncWrapper');
const { sendSuccess, sendCreated } = require('../utils/response');
const ktxModel = require('../models/ktxModel');
const chotTienKtxModel = require('../models/chotTienKtxModel');
const hoSoTamModel = require('../models/hoSoTamModel');

const router = Router();

function toPositiveInt(value, fieldName) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    const e = new Error(`${fieldName} không hợp lệ`);
    e.statusCode = 400;
    e.code = 'VALIDATION_ERROR';
    throw e;
  }
  return parsed;
}

// ─── KY_TUC_XA ────────────────────────────────────────────
router.get('/', requireKtxAccess, asyncWrapper(async (_req, res) => {
  const data = await ktxModel.findAllKtx();
  sendSuccess(res, data);
}));

router.post('/', requireKtxAccess,
  validate(z.object({
    ten: z.string().min(1).max(100),
    dia_chi: z.string().max(500).optional(),
    ghi_chu: z.string().optional(),
    media_urls: z.array(z.string().url()).max(50).optional(),
  })),
  asyncWrapper(async (req, res) => {
    const data = await ktxModel.createKtx(req.validatedBody);
    sendCreated(res, data, 'Tạo khu KTX thành công');
  }),
);

// Vô hiệu hoá KTX (active = FALSE)
router.delete('/:id', requireKtxAccess, asyncWrapper(async (req, res) => {
  const data = await ktxModel.updateKtx(toPositiveInt(req.params.id, 'ID KTX'), { active: false });
  if (!data) { const e = new Error('Không tìm thấy KTX'); e.statusCode = 404; throw e; }
  sendSuccess(res, null, 'Đã vô hiệu hoá KTX');
}));

router.put('/:id', requireKtxAccess,
  validate(z.object({
    ten: z.string().min(1).max(100).optional(),
    dia_chi: z.string().max(500).optional(),
    ghi_chu: z.string().optional(),
    media_urls: z.array(z.string().url()).max(50).optional(),
    active: z.boolean().optional(),
  })),
  asyncWrapper(async (req, res) => {
    const data = await ktxModel.updateKtx(toPositiveInt(req.params.id, 'ID KTX'), req.validatedBody);
    if (!data) { const e = new Error('Không tìm thấy KTX'); e.statusCode = 404; throw e; }
    sendSuccess(res, data, 'Cập nhật thành công');
  }),
);

// ─── PHONG ────────────────────────────────────────────────
router.get('/:ktxId/phong', requireKtxAccess, asyncWrapper(async (req, res) => {
  const data = await ktxModel.findPhongByKtx(toPositiveInt(req.params.ktxId, 'ID KTX'));
  sendSuccess(res, data);
}));

const phongSchema = z.object({
  ktx_id:    z.number().int().positive(),
  ten_phong: z.string().min(1).max(20),
  tang:      z.number().int().min(1).max(50).optional(),
  suc_chua:  z.number().int().min(1).max(20).optional(),
  tien_phong: z.number().nonnegative().optional(),
  // theo_phong: tien_phong là giá cả phòng/tháng; theo_dau_nguoi: giá mỗi người/tháng
  cach_tinh_tien: z.enum(['theo_phong', 'theo_dau_nguoi']).optional(),
  ghi_chu:   z.string().optional(),
});

router.post('/:ktxId/phong', requireKtxAccess,
  validate(phongSchema.omit({ ktx_id: true })),
  asyncWrapper(async (req, res) => {
    const data = await ktxModel.createPhong({
      ...req.validatedBody,
      ktx_id: toPositiveInt(req.params.ktxId, 'ID KTX'),
    });
    sendCreated(res, data, 'Thêm phòng thành công');
  }),
);

router.put('/phong/:phongId', requireKtxAccess,
  validate(phongSchema.omit({ ktx_id: true }).partial()),
  asyncWrapper(async (req, res) => {
    const data = await ktxModel.updatePhong(toPositiveInt(req.params.phongId, 'ID phòng'), req.validatedBody);
    if (!data) { const e = new Error('Không tìm thấy phòng'); e.statusCode = 404; throw e; }
    sendSuccess(res, data, 'Cập nhật phòng thành công');
  }),
);

router.delete('/phong/:phongId', requireKtxAccess, asyncWrapper(async (req, res) => {
  const data = await ktxModel.deletePhong(toPositiveInt(req.params.phongId, 'ID phòng'));
  if (!data) { const e = new Error('Không tìm thấy phòng'); e.statusCode = 404; throw e; }
  sendSuccess(res, null, 'Đã xoá phòng');
}));

// ─── GIUONG (xem chi tiết phòng) ──────────────────────────
router.get('/phong/:phongId/giuong', requireKtxAccess, asyncWrapper(async (req, res) => {
  const data = await ktxModel.findGiuongByPhong(toPositiveInt(req.params.phongId, 'ID phòng'));
  sendSuccess(res, data);
}));

// Sửa thông tin giường (số thứ tự, ghi chú)
router.put('/giuong/:giuongId', requireKtxAccess,
  validate(z.object({
    so_thu_tu: z.number().int().min(1).max(50).optional(),
    ghi_chu:   z.string().max(200).nullable().optional(),
  })),
  asyncWrapper(async (req, res) => {
    const data = await ktxModel.updateGiuong(toPositiveInt(req.params.giuongId, 'ID giường'), req.validatedBody);
    if (!data) { const e = new Error('Không tìm thấy giường'); e.statusCode = 404; throw e; }
    sendSuccess(res, data, 'Cập nhật giường thành công');
  }),
);

// ─── THUE_PHONG ────────────────────────────────────────────
const xepSchema = z.object({
  cong_nhan_id: z.number().int().positive(),
  ngay_vao:     z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày vào không hợp lệ (định dạng YYYY-MM-DD)'),
});

router.post('/giuong/:giuongId/xep', requireKtxAccess,
  validate(xepSchema),
  asyncWrapper(async (req, res) => {
    const data = await ktxModel.xepGiuong(
      req.validatedBody.cong_nhan_id,
      toPositiveInt(req.params.giuongId, 'ID giường'),
      req.validatedBody.ngay_vao,
    );
    sendCreated(res, data, 'Xếp giường thành công');
  }),
);

// Gỡ công nhân bị xếp nhầm giường: XOÁ bản ghi thuê phòng, không giữ lịch sử.
// Khác "trả phòng" (PUT .../tra) vốn chốt ngày ra để tính tiền.
router.delete('/thue-phong/:id', requireKtxAccess, asyncWrapper(async (req, res) => {
  const data = await ktxModel.xoaThuePhong(toPositiveInt(req.params.id, 'ID thuê phòng'));
  if (!data) { const e = new Error('Không tìm thấy bản ghi thuê phòng'); e.statusCode = 404; throw e; }
  sendSuccess(res, null, 'Đã gỡ công nhân khỏi giường');
}));

// Sửa ngày vào của 1 lượt ở (kể cả lượt đã trả phòng) — sửa dữ liệu nhập sai.
// Ảnh hưởng tới số ngày ở → tiền phòng/điện/nước trên hoá đơn tháng đó.
router.put('/thue-phong/:id/ngay-vao', requireKtxAccess,
  validate(z.object({
    ngay_vao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày vào không hợp lệ (định dạng YYYY-MM-DD)'),
  })),
  asyncWrapper(async (req, res) => {
    const data = await ktxModel.suaNgayVaoThuePhong(
      toPositiveInt(req.params.id, 'ID thuê phòng'),
      req.validatedBody.ngay_vao,
    );
    if (!data) { const e = new Error('Không tìm thấy bản ghi thuê phòng'); e.statusCode = 404; throw e; }
    sendSuccess(res, data, 'Đã cập nhật ngày vào');
  }),
);

router.put('/thue-phong/:id/tra', requireKtxAccess,
  validate(z.object({ ngay_ra: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày ra không hợp lệ (định dạng YYYY-MM-DD)') })),
  asyncWrapper(async (req, res) => {
    const data = await ktxModel.traPhong(
      toPositiveInt(req.params.id, 'ID thuê phòng'),
      req.validatedBody.ngay_ra,
    );
    if (!data) { const e = new Error('Không tìm thấy bản ghi thuê phòng'); e.statusCode = 404; throw e; }
    sendSuccess(res, data, 'Trả phòng thành công');
  }),
);

// Chuyển phòng KTX (đóng thue_phong hiện tại + mở thue_phong mới, trạng thái vẫn 'ktx')
router.post('/cong-nhan/:congNhanId/chuyen-phong', requireKtxAccess,
  validate(z.object({
    giuong_id:   z.number().int().positive(),
    ngay_chuyen: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày chuyển không hợp lệ (YYYY-MM-DD)'),
  })),
  asyncWrapper(async (req, res) => {
    const data = await ktxModel.chuyenPhong(
      toPositiveInt(req.params.congNhanId, 'ID công nhân'),
      req.validatedBody.giuong_id,
      req.validatedBody.ngay_chuyen,
    );
    sendSuccess(res, data, 'Chuyển phòng KTX thành công');
  }),
);

// Lịch sử thuê phòng của 1 công nhân
router.get('/lich-su/:congNhanId', requireKtxAccess, asyncWrapper(async (req, res) => {
  const data = await ktxModel.findThuephongByCongNhan(toPositiveInt(req.params.congNhanId, 'ID công nhân'));
  sendSuccess(res, data);
}));

// Danh sách công nhân có thể xếp phòng (chưa có KTX/phòng trọ active)
router.get('/cong-nhan/co-the-xep', requireKtxAccess, asyncWrapper(async (req, res) => {
  const data = await ktxModel.findUngVienXepPhong({
    search: req.query.search,
    limit: req.query.limit,
  });
  sendSuccess(res, data);
}));

// ─── HOA_DON_KTX ───────────────────────────────────────────
router.get('/phong/:phongId/hoa-don', requireKtxAccess, asyncWrapper(async (req, res) => {
  const data = await ktxModel.findHoaDonByPhong(toPositiveInt(req.params.phongId, 'ID phòng'));
  sendSuccess(res, data);
}));

// Lấy số điện/nước tháng trước để điền sẵn
router.get('/phong/:phongId/hoa-don/thang-truoc', requireKtxAccess, asyncWrapper(async (req, res) => {
  const { thang, nam } = req.query;
  const thangNum = toPositiveInt(thang, 'Tháng');
  const namNum = toPositiveInt(nam, 'Năm');
  if (thangNum < 1 || thangNum > 12) {
    const e = new Error('Tháng không hợp lệ');
    e.statusCode = 400;
    e.code = 'VALIDATION_ERROR';
    throw e;
  }
  const data = await ktxModel.findSoThangTruoc(
    toPositiveInt(req.params.phongId, 'ID phòng'),
    thangNum,
    namNum,
  );
  sendSuccess(res, data);
}));

const hoaDonSchema = z.object({
  thang:       z.number().int().min(1).max(12),
  nam:         z.number().int().min(2020).max(2100),
  dien_cu:     z.number().nonnegative(),
  dien_moi:    z.number().nonnegative(),
  don_gia_dien: z.number().nonnegative(),
  nuoc_cu:     z.number().nonnegative(),
  nuoc_moi:    z.number().nonnegative(),
  don_gia_nuoc: z.number().nonnegative(),
  tien_phong:  z.number().nonnegative(),
  ghi_chu:     z.string().optional(),
});

router.post('/phong/:phongId/hoa-don', requireKtxAccess,
  validate(hoaDonSchema),
  asyncWrapper(async (req, res) => {
    const data = await ktxModel.createHoaDon({
      ...req.validatedBody,
      phong_id: toPositiveInt(req.params.phongId, 'ID phòng'),
    });
    sendCreated(res, data, 'Lưu hóa đơn thành công');
  }),
);

// ─── QUICK ACCESS ─────────────────────────────────────────
router.get('/nhanh/tim', requireKtxAccess, asyncWrapper(async (req, res) => {
  sendSuccess(res, await ktxModel.timNhanh(req.query.q, req.query.limit));
}));

router.get('/nhanh/giuong-trong', requireKtxAccess, asyncWrapper(async (req, res) => {
  const ktxId = req.query.ktx_id ? toPositiveInt(req.query.ktx_id, 'ID KTX') : null;
  sendSuccess(res, await ktxModel.giuongTrong(ktxId));
}));

// Người mới đến chưa có trong hệ thống: chỉ cần họ tên + giường (hồ sơ tạm)
router.post('/nhanh/nguoi-tam', requireKtxAccess,
  validate(z.object({
    ho_ten:   z.string().trim().min(2, 'Họ tên ít nhất 2 ký tự').max(100),
    giuong_id: z.number().int().positive(),
    ngay_vao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày vào không hợp lệ (định dạng YYYY-MM-DD)'),
  })),
  asyncWrapper(async (req, res) => {
    const b = req.validatedBody;
    const data = await hoSoTamModel.themNguoiTam({ hoTen: b.ho_ten, giuongId: b.giuong_id, ngayVao: b.ngay_vao });
    sendCreated(res, data, 'Đã thêm người mới và xếp giường');
  }),
);

// Gán hồ sơ tạm vào hồ sơ công nhân thật: chuyển lượt ở sang, ẩn hồ sơ tạm
router.post('/nhanh/nguoi-tam/:tamId/gan', requireKtxAccess,
  validate(z.object({ cong_nhan_id: z.number().int().positive() })),
  asyncWrapper(async (req, res) => {
    const data = await hoSoTamModel.ganHoSoTam(
      toPositiveInt(req.params.tamId, 'ID hồ sơ tạm'),
      req.validatedBody.cong_nhan_id,
    );
    sendSuccess(res, data, 'Đã gán vào hồ sơ công nhân');
  }),
);

// ─── CHỐT TIỀN KTX KHI NGHỈ ───────────────────────────────
// Danh sách người đã nghỉ trong tháng và số tiền KTX cần thu của tháng đó.
router.get('/chot-tien', requireKtxAccess, asyncWrapper(async (req, res) => {
  const now = new Date();
  const thang = req.query.thang ? toPositiveInt(req.query.thang, 'Tháng') : now.getMonth() + 1;
  const nam   = req.query.nam ? toPositiveInt(req.query.nam, 'Năm') : now.getFullYear();
  if (thang > 12) { const e = new Error('Tháng không hợp lệ'); e.statusCode = 400; throw e; }
  sendSuccess(res, await chotTienKtxModel.danhSachThang(thang, nam));
}));

router.get('/chot-tien/cong-nhan/:congNhanId', requireKtxAccess, asyncWrapper(async (req, res) => {
  sendSuccess(res, await chotTienKtxModel.theoCongNhan(toPositiveInt(req.params.congNhanId, 'ID công nhân')));
}));

// Tính lại (ví dụ sau khi sửa ngày nghỉ). Hoá đơn mới lưu đã tự tính lại.
router.post('/chot-tien/cong-nhan/:congNhanId/tinh-lai', requireKtxAccess, asyncWrapper(async (req, res) => {
  const data = await chotTienKtxModel.chotTien(toPositiveInt(req.params.congNhanId, 'ID công nhân'));
  if (!data) {
    const e = new Error('Công nhân này chưa trả phòng KTX nên chưa có gì để chốt');
    e.statusCode = 400; e.code = 'CHUA_TRA_PHONG'; throw e;
  }
  sendSuccess(res, data, 'Đã tính lại tiền chốt');
}));

module.exports = router;

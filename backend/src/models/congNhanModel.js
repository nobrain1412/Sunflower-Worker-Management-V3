const db = require('../utils/db');
const ktxModel = require('./ktxModel');

/**
 * Tất cả SQL liên quan đến cong_nhan tập trung ở đây.
 * Controller không được viết SQL trực tiếp.
 */

// scope: { type: 'all' } | { type: 'vender', userId } | { type: 'cong_ty', ids: [] }
// Scope 'cong_ty' yêu cầu bảng phan_cong (sẽ implement ở migration tiếp theo)
async function findAll({ page = 1, limit = 20, sort = 'ho_ten', order = 'asc', trang_thai, trang_thai_noi_o, search, vender_id, cong_ty_id, tinh, ngay, bo_phan, muon_xe, loai_xe, scope }) {
  const offset = (page - 1) * limit;
  // Map field FE gửi → biểu thức ORDER BY thật (gồm cả cột join công ty/vender).
  // Field lạ → fallback ho_ten. Tránh SQL injection (whitelist) + không hardcode prefix cn.
  const SORT_EXPR = {
    ho_ten:           'cn.ho_ten',
    ten_cong_ty:      'ct.ten_cong_ty',
    vender:           'u.ho_ten',
    so_dien_thoai:    'cn.so_dien_thoai',
    ngay_vao_lam:     'cn.ngay_vao_lam',
    trang_thai_noi_o: 'cn.trang_thai_noi_o',
    trang_thai:       'cn.trang_thai',
    ngay_sinh:        'cn.ngay_sinh',
    created_at:       'cn.created_at',
  };
  const sortExpr = SORT_EXPR[sort] || 'cn.ho_ten';
  const safeOrder = order === 'desc' ? 'DESC' : 'ASC';

  const conditions = ['cn.deleted_at IS NULL', 'NOT cn.ho_so_tam'];
  const params = [];

  // Áp dụng scope theo role
  if (scope?.type === 'vender') {
    params.push(scope.userId);
    conditions.push(`cn.nguoi_tuyen_id = $${params.length}`);
  } else if (scope?.type === 'cong_ty') {
    // Quản lý: thấy CN thuộc các công ty mình quản lý HOẶC do chính mình tuyển.
    // (CN mình tuyển có thể đang chờ việc / ở công ty khác → vẫn phải thấy được.)
    const ors = [];
    if (scope.ids?.length > 0) {
      params.push(scope.ids);
      ors.push(`cn.cong_ty_id = ANY($${params.length}::int[])`);
    }
    if (scope.userId) {
      params.push(scope.userId);
      ors.push(`cn.nguoi_tuyen_id = $${params.length}`);
    }
    // Không có công ty nào VÀ không có userId → không thấy CN nào.
    conditions.push(ors.length > 0 ? `(${ors.join(' OR ')})` : `1 = 0`);
  }

  // Sentinel để lọc các bản ghi có giá trị trống (NULL/rỗng) từ FE
  const EMPTY = '__empty__';

  // Filter user-supplied (admin/quản lý)
  if (vender_id === EMPTY) {
    conditions.push(`cn.nguoi_tuyen_id IS NULL`);
  } else if (vender_id) {
    params.push(vender_id);
    conditions.push(`cn.nguoi_tuyen_id = $${params.length}`);
  }
  if (cong_ty_id === EMPTY) {
    conditions.push(`cn.cong_ty_id IS NULL`);
  } else if (cong_ty_id) {
    params.push(cong_ty_id);
    conditions.push(`cn.cong_ty_id = $${params.length}`);
  }

  if (trang_thai) {
    params.push(trang_thai);
    conditions.push(`cn.trang_thai = $${params.length}`);
  }
  if (trang_thai_noi_o) {
    params.push(trang_thai_noi_o);
    conditions.push(`cn.trang_thai_noi_o = $${params.length}`);
  }

  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(cn.ho_ten ILIKE $${params.length} OR cn.cccd LIKE $${params.length} OR cn.so_dien_thoai LIKE $${params.length})`);
  }

  if (tinh === EMPTY) {
    conditions.push(`(cn.dia_chi_hien_tai IS NULL OR cn.dia_chi_hien_tai = '')`);
  } else if (tinh) {
    params.push(`%${tinh}%`);
    conditions.push(`cn.dia_chi_hien_tai ILIKE $${params.length}`);
  }

  if (ngay === EMPTY) {
    conditions.push(`cn.ngay_vao_lam IS NULL`);
  } else if (ngay) {
    params.push(ngay);
    conditions.push(`cn.ngay_vao_lam = $${params.length}`);
  }

  // Lọc theo bộ phận (khớp chính xác). EMPTY = các CN chưa gán bộ phận.
  if (bo_phan === EMPTY) {
    conditions.push(`(cn.bo_phan IS NULL OR cn.bo_phan = '')`);
  } else if (bo_phan) {
    params.push(bo_phan);
    conditions.push(`cn.bo_phan = $${params.length}`);
  }

  // Lọc theo trạng thái mượn xe:
  //  - dang_muon : có mượn và chưa trả
  //  - da_tra    : có mượn và đã trả
  //  - khong_muon: không mượn (NULL coi như không mượn)
  if (muon_xe === 'dang_muon') {
    conditions.push(`(cn.muon_xe = TRUE AND COALESCE(cn.xe_da_tra, FALSE) = FALSE)`);
  } else if (muon_xe === 'da_tra') {
    conditions.push(`(cn.muon_xe = TRUE AND cn.xe_da_tra = TRUE)`);
  } else if (muon_xe === 'khong_muon') {
    conditions.push(`COALESCE(cn.muon_xe, FALSE) = FALSE`);
  }

  // Nhánh con của mượn xe: lọc theo loại xe đang mượn (xe_dap | xe_dien | xe_may).
  if (loai_xe) {
    params.push(loai_xe);
    conditions.push(`cn.loai_xe = $${params.length}`);
  }

  const where = conditions.join(' AND ');

  const countResult = await db.query(
    `SELECT COUNT(*) FROM cong_nhan cn WHERE ${where}`,
    params,
  );
  const total = parseInt(countResult.rows[0].count, 10);

  params.push(limit, offset);
  const rows = await db.query(
    `SELECT cn.id, cn.ho_ten, cn.cccd, cn.ngay_sinh, cn.gioi_tinh,
            cn.so_dien_thoai, cn.trang_thai, cn.ngay_vao_lam, cn.created_at,
            cn.trang_thai_noi_o, cn.bo_phan,
            cn.anh_chan_dung,
            cn.nguoi_tuyen_id, cn.cong_ty_id,
            cn.loai_cong_nhan,
            u.ho_ten   AS nguoi_tuyen_ho_ten,
            u.vai_tro  AS nguoi_tuyen_vai_tro,
            ct.ten_cong_ty
     FROM cong_nhan cn
     LEFT JOIN users   u  ON u.id  = cn.nguoi_tuyen_id
     LEFT JOIN cong_ty ct ON ct.id = cn.cong_ty_id
     WHERE ${where}
     ORDER BY ${sortExpr} ${safeOrder} NULLS LAST, cn.ho_ten ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );

  return { rows: rows.rows, total };
}

// Danh sách bộ phận (distinct) có trong hệ thống — phục vụ dropdown lọc.
// Tôn trọng scope theo vai trò giống findAll để mỗi role chỉ thấy bộ phận
// thuộc phạm vi CN mình được xem.
// congTyId (tuỳ chọn): chỉ lấy bộ phận thuộc đúng công ty này (dùng khi đã
// chọn công ty ở bộ lọc → không đổ bộ phận của công ty khác).
async function distinctBoPhan(scope, congTyId = null) {
  const conditions = ["cn.deleted_at IS NULL", "NOT cn.ho_so_tam", "cn.bo_phan IS NOT NULL", "cn.bo_phan <> ''"];
  const params = [];

  if (scope?.type === 'vender') {
    params.push(scope.userId);
    conditions.push(`cn.nguoi_tuyen_id = $${params.length}`);
  } else if (scope?.type === 'cong_ty') {
    const ors = [];
    if (scope.ids?.length > 0) {
      params.push(scope.ids);
      ors.push(`cn.cong_ty_id = ANY($${params.length}::int[])`);
    }
    if (scope.userId) {
      params.push(scope.userId);
      ors.push(`cn.nguoi_tuyen_id = $${params.length}`);
    }
    conditions.push(ors.length > 0 ? `(${ors.join(' OR ')})` : `1 = 0`);
  }

  if (congTyId) {
    params.push(congTyId);
    conditions.push(`cn.cong_ty_id = $${params.length}`);
  }

  const result = await db.query(
    `SELECT DISTINCT cn.bo_phan
       FROM cong_nhan cn
      WHERE ${conditions.join(' AND ')}
      ORDER BY cn.bo_phan ASC`,
    params,
  );
  return result.rows.map((r) => r.bo_phan);
}

async function findById(id) {
  const result = await db.query(
    `SELECT cn.*,
            u.ho_ten  AS nguoi_tuyen_ho_ten,
            u.vai_tro AS nguoi_tuyen_vai_tro,
            ct.ten_cong_ty,
            ct.tien_dong_phuc,
            ct.tien_phat_nghi
     FROM cong_nhan cn
     LEFT JOIN users   u  ON u.id  = cn.nguoi_tuyen_id
     LEFT JOIN cong_ty ct ON ct.id = cn.cong_ty_id
     WHERE cn.id = $1 AND cn.deleted_at IS NULL`,
    [id],
  );
  return result.rows[0] || null;
}

// Tìm CN theo CCCD (bỏ qua bản ghi đã xoá mềm).
// Trả kèm trạng thái + công ty đang làm để tầng service dựng thông báo
// "đã tồn tại, đang làm ở đâu" và quyết định có cho kích hoạt lại không.
async function findByCccd(cccd, excludeId = null) {
  const params = [cccd];
  let sql = `SELECT cn.id, cn.ho_ten, cn.trang_thai, cn.cong_ty_id,
                    cn.ngay_nghi_viec, cn.nguoi_tuyen_id,
                    ct.ten_cong_ty
             FROM cong_nhan cn
             LEFT JOIN cong_ty ct ON ct.id = cn.cong_ty_id
             WHERE cn.cccd = $1 AND cn.deleted_at IS NULL`;
  if (excludeId) {
    params.push(excludeId);
    sql += ` AND cn.id != $2`;
  }
  const result = await db.query(sql, params);
  return result.rows[0] || null;
}

async function create(data) {
  const {
    ho_ten, cccd, ngay_sinh, gioi_tinh, que_quan,
    dia_chi_hien_tai, so_dien_thoai, ngay_cap_cccd,
    trang_thai, ngay_vao_lam, ghi_chu,
    nguoi_tuyen_id, cong_ty_id,
    ngan_hang, so_tai_khoan, ten_chu_tk,
    cccd_da_tra, trang_thai_noi_o, muon_xe, loai_xe,
    ma_van_tay, bo_phan,
    anh_cccd_truoc, anh_cccd_sau, anh_chan_dung, anh_vneid,
    loai_cong_nhan, loi_nhuan_thang, so_thang_huong_loi_nhuan, ngay_chinh_thuc,
  } = data;

  const result = await db.query(
    `INSERT INTO cong_nhan
       (ho_ten, cccd, ngay_sinh, gioi_tinh, que_quan,
        dia_chi_hien_tai, so_dien_thoai, ngay_cap_cccd,
        trang_thai, ngay_vao_lam, ghi_chu, nguoi_tuyen_id, cong_ty_id,
        ngan_hang, so_tai_khoan, ten_chu_tk,
        cccd_da_tra, trang_thai_noi_o, muon_xe, loai_xe, ma_van_tay, bo_phan,
        anh_cccd_truoc, anh_cccd_sau, anh_chan_dung, anh_vneid,
        loai_cong_nhan, loi_nhuan_thang, so_thang_huong_loi_nhuan, ngay_chinh_thuc)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30)
     RETURNING *`,
    [ho_ten, cccd ?? null, ngay_sinh ?? null, gioi_tinh ?? null, que_quan ?? null,
     dia_chi_hien_tai ?? null, so_dien_thoai ?? null, ngay_cap_cccd ?? null,
     trang_thai ?? 'doi_viec', ngay_vao_lam ?? null, ghi_chu ?? null,
     nguoi_tuyen_id ?? null, cong_ty_id ?? null,
     ngan_hang ?? null, so_tai_khoan ?? null, ten_chu_tk ?? null,
     cccd_da_tra ?? false, trang_thai_noi_o ?? 'chua_co_phong', muon_xe ?? false, loai_xe ?? null,
     ma_van_tay ?? null, bo_phan ?? null,
     anh_cccd_truoc ?? null, anh_cccd_sau ?? null, anh_chan_dung ?? null, anh_vneid ?? null,
     loai_cong_nhan ?? 'thoi_vu', loi_nhuan_thang ?? null, so_thang_huong_loi_nhuan ?? null, ngay_chinh_thuc ?? null],
  );

  return result.rows[0];
}

async function update(id, data) {
  const fields = [];
  const params = [];

  const allowedFields = [
    'ho_ten', 'cccd', 'ngay_sinh', 'gioi_tinh', 'que_quan',
    'dia_chi_hien_tai', 'so_dien_thoai', 'ngay_cap_cccd',
    'trang_thai', 'ngay_vao_lam', 'ngay_nghi_viec', 'ghi_chu',
    // nguoi_tuyen_id: chỉ admin gửi được — controller đã xoá field này với role khác
    'cong_ty_id', 'nguoi_tuyen_id', 'da_tra_dong_phuc', 'da_viet_don_nghi',
    'ngan_hang', 'so_tai_khoan', 'ten_chu_tk',
    'cccd_da_tra', 'trang_thai_noi_o', 'muon_xe', 'loai_xe', 'xe_da_tra', 'ngay_muon_xe',
    'ma_van_tay', 'bo_phan',
    'loai_cong_nhan', 'loi_nhuan_thang', 'so_thang_huong_loi_nhuan', 'ngay_chinh_thuc',
  ];

  for (const field of allowedFields) {
    if (field in data) {
      params.push(data[field]);
      fields.push(`${field} = $${params.length}`);
    }
  }

  if (fields.length === 0) return null;

  params.push(id);
  const result = await db.query(
    `UPDATE cong_nhan SET ${fields.join(', ')}
     WHERE id = $${params.length} AND deleted_at IS NULL
     RETURNING *`,
    params,
  );
  return result.rows[0] || null;
}

// Cập nhật đường dẫn ảnh
async function updateAnh(id, fields) {
  // fields: { anh_cccd_truoc?, anh_cccd_sau?, anh_chan_dung?, anh_xe?, anh_vneid? }
  const allowed = ['anh_cccd_truoc', 'anh_cccd_sau', 'anh_chan_dung', 'anh_xe', 'anh_vneid'];
  const setClauses = [], params = [];
  for (const f of allowed) {
    if (f in fields) { params.push(fields[f]); setClauses.push(`${f} = $${params.length}`); }
  }
  if (!setClauses.length) return null;
  params.push(id);
  const result = await db.query(
    `UPDATE cong_nhan SET ${setClauses.join(', ')} WHERE id = $${params.length} AND deleted_at IS NULL RETURNING *`,
    params,
  );
  return result.rows[0] || null;
}

// Lấy toàn bộ CN (KHÔNG phân trang) phục vụ xuất Excel "Danh sách công nhân".
// - scope: giới hạn theo quyền.
//     'all'     (admin/kế toán) → không giới hạn công ty
//     'cong_ty' (quản lý)       → CHỈ CN thuộc công ty mình quản lý (bám công ty,
//                                  không mở rộng theo người tuyển như màn danh sách)
// - congTyId: lọc đúng 1 công ty (null = tất cả công ty trong phạm vi quyền)
// - chuaNghi: true → chỉ CN chưa báo nghỉ việc (trạng thái ≠ nghỉ việc VÀ chưa có ngày nghỉ)
// - loaiCongNhan: 'chinh_thuc' | 'thoi_vu' | undefined (cả 2 loại)
async function findForExport({ scope, congTyId, chuaNghi, loaiCongNhan }) {
  const conditions = ['cn.deleted_at IS NULL', 'NOT cn.ho_so_tam'];
  const params = [];

  if (scope?.type === 'cong_ty') {
    if (scope.ids?.length > 0) {
      params.push(scope.ids);
      conditions.push(`cn.cong_ty_id = ANY($${params.length}::int[])`);
    } else {
      conditions.push('1 = 0'); // quản lý chưa quản lý công ty nào → không có CN
    }
  } else if (scope && scope.type !== 'all') {
    // vender/CTV không được xuất báo cáo — chặn phòng hờ nếu lọt qua route
    conditions.push('1 = 0');
  }

  if (congTyId) {
    params.push(congTyId);
    conditions.push(`cn.cong_ty_id = $${params.length}`);
  }
  if (chuaNghi) {
    conditions.push(`cn.trang_thai <> 'nghi_viec' AND cn.ngay_nghi_viec IS NULL`);
  }
  if (loaiCongNhan === 'chinh_thuc' || loaiCongNhan === 'thoi_vu') {
    params.push(loaiCongNhan);
    conditions.push(`cn.loai_cong_nhan = $${params.length}`);
  }

  const where = conditions.join(' AND ');
  const result = await db.query(
    `SELECT cn.id, cn.ho_ten, cn.cccd, cn.ngay_sinh, cn.gioi_tinh,
            cn.so_dien_thoai, cn.dia_chi_hien_tai,
            cn.trang_thai, cn.loai_cong_nhan,
            cn.ngay_vao_lam, cn.ngay_nghi_viec, cn.ma_van_tay, cn.bo_phan,
            cn.ngan_hang, cn.so_tai_khoan, cn.ten_chu_tk,
            u.ho_ten   AS nguoi_tuyen_ho_ten,
            ct.ten_cong_ty
     FROM cong_nhan cn
     LEFT JOIN users   u  ON u.id  = cn.nguoi_tuyen_id
     LEFT JOIN cong_ty ct ON ct.id = cn.cong_ty_id
     WHERE ${where}
     ORDER BY ct.ten_cong_ty ASC NULLS LAST, cn.ho_ten ASC`,
    params,
  );
  return result.rows;
}

// Danh sách CN có ảnh CCCD để xuất Excel kèm ảnh — lọc theo công ty + tháng vào làm.
// Chỉ lấy CN có ít nhất 1 mặt CCCD, tránh dòng trống trong file ảnh.
async function findCccdImagesForExport({ scope, congTyId, thang, nam }) {
  const conditions = [
    'cn.deleted_at IS NULL',
    'NOT cn.ho_so_tam',
    '(cn.anh_cccd_truoc IS NOT NULL OR cn.anh_cccd_sau IS NOT NULL)',
  ];
  const params = [];

  if (scope?.type === 'cong_ty') {
    if (scope.ids?.length > 0) {
      params.push(scope.ids);
      conditions.push(`cn.cong_ty_id = ANY($${params.length}::int[])`);
    } else {
      conditions.push('1 = 0');
    }
  } else if (scope && scope.type !== 'all') {
    conditions.push('1 = 0');
  }

  if (congTyId) {
    params.push(congTyId);
    conditions.push(`cn.cong_ty_id = $${params.length}`);
  }
  // Lọc theo tháng vào làm (kỳ báo cáo). Bỏ qua nếu không truyền tháng/năm.
  if (Number.isInteger(thang) && Number.isInteger(nam)) {
    params.push(thang);
    const iThang = params.length;
    params.push(nam);
    const iNam = params.length;
    conditions.push(
      `cn.ngay_vao_lam IS NOT NULL
       AND EXTRACT(MONTH FROM cn.ngay_vao_lam) = $${iThang}
       AND EXTRACT(YEAR  FROM cn.ngay_vao_lam) = $${iNam}`,
    );
  }

  const where = conditions.join(' AND ');
  const result = await db.query(
    `SELECT cn.id, cn.ho_ten, cn.cccd, cn.ngay_vao_lam,
            cn.anh_cccd_truoc, cn.anh_cccd_sau,
            ct.ten_cong_ty
     FROM cong_nhan cn
     LEFT JOIN cong_ty ct ON ct.id = cn.cong_ty_id
     WHERE ${where}
     ORDER BY ct.ten_cong_ty ASC NULLS LAST, cn.ho_ten ASC`,
    params,
  );
  return result.rows;
}

// Lấy danh sách CN theo cong_ty_id (dùng cho scope quan_ly)
async function findByCongTy(congTyIds) {
  if (!congTyIds?.length) return [];
  const placeholders = congTyIds.map((_, i) => `$${i + 1}`).join(',');
  const result = await db.query(
    `SELECT id FROM cong_nhan WHERE cong_ty_id = ANY(ARRAY[${placeholders}]::int[]) AND deleted_at IS NULL`,
    congTyIds,
  );
  return result.rows.map((r) => r.id);
}

// Tự động chuyển moi_vao → dang_lam sau 3 ngày đi làm
async function autoUpdateTrangThai() {
  await db.query(
    `UPDATE cong_nhan
     SET trang_thai = 'dang_lam'
     WHERE trang_thai = 'moi_vao'
       AND ngay_vao_lam IS NOT NULL
       AND ngay_vao_lam + INTERVAL '3 days' <= CURRENT_DATE
       AND deleted_at IS NULL`,
  );
}

// Soft delete theo spec: đánh dấu deleted_at thay vì xoá thật.
// → giữ lịch sử chấm công/tài chính/chỗ ở, tránh lỗi FK RESTRICT.
async function softDelete(id) {
  const result = await db.query(
    `UPDATE cong_nhan
        SET deleted_at = NOW()
      WHERE id = $1 AND deleted_at IS NULL
      RETURNING id`,
    [id],
  );
  const deleted = result.rows[0] || null;
  // Xoá hồ sơ thì trả giường KTX đang giữ (chốt ra hôm nay)
  if (deleted) await ktxModel.dongLuotOKtxKhiNghi([deleted.id], null);
  return deleted;
}

// Chuyển nhiều CN sang trạng thái nghỉ việc cùng lúc (bỏ qua CN đã nghỉ).
// @returns id[] các CN thực sự được cập nhật
async function nghiViecHangLoat(ids, ngayNghiViec = null) {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const result = await db.query(
    `UPDATE cong_nhan
        SET trang_thai = 'nghi_viec',
            ngay_nghi_viec = COALESCE($2::date, ngay_nghi_viec, CURRENT_DATE)
      WHERE id = ANY($1::int[]) AND deleted_at IS NULL AND trang_thai <> 'nghi_viec'
      RETURNING id`,
    [ids, ngayNghiViec],
  );
  const updatedIds = result.rows.map((r) => r.id);
  // Nghỉ việc → trả giường KTX, chốt ra theo ngày nghỉ việc của từng người
  await ktxModel.dongLuotOKtxKhiNghi(updatedIds, null);
  return updatedIds;
}

module.exports = { findAll, distinctBoPhan, findForExport, findCccdImagesForExport, findById, findByCccd, create, update, updateAnh, findByCongTy, softDelete, autoUpdateTrangThai, nghiViecHangLoat };

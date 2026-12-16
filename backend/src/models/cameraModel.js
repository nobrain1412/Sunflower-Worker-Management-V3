/**
 * Camera Imou ở cổng, bản đồng ý của công nhân, ảnh khuôn mặt đã đăng ký.
 * Ảnh mặt + vector chỉ tồn tại khi công nhân còn bản đồng ý; hết đồng ý là XOÁ HẲN.
 */
const db = require('../utils/db');

const loiNghiepVu = (msg, statusCode = 400, code = 'VALIDATION_ERROR') => {
  const e = new Error(msg); e.statusCode = statusCode; e.code = code; return e;
};

// ─── CAMERA ───────────────────────────────────────────────
const COT_CAMERA = ['ten', 'dia_chi', 'imou_device_id', 'kenh', 'khoa_cong_id', 'dang_hoat_dong'];

async function danhSachCamera({ chiDangHoatDong = false } = {}) {
  const r = await db.query(
    `SELECT c.*, k.ten AS khoa_ten, k.dia_chi AS khoa_dia_chi
       FROM camera c LEFT JOIN khoa_cong k ON k.id = c.khoa_cong_id
      WHERE c.deleted_at IS NULL AND ($1::boolean = FALSE OR c.dang_hoat_dong)
      ORDER BY c.dang_hoat_dong DESC, c.ten`,
    [chiDangHoatDong],
  );
  return r.rows;
}

function loiCamera(err) {
  if (err.code === '23505') return loiNghiepVu('Device ID và kênh này đã gắn cho camera khác', 409, 'TRUNG_DEVICE');
  if (err.code === '23503') return loiNghiepVu('Khoá cổng không tồn tại', 400);
  return err;
}

async function taoCamera(d) {
  const cot = COT_CAMERA.filter((c) => d[c] !== undefined);
  try {
    return (await db.query(
      `INSERT INTO camera (${cot.join(', ')}) VALUES (${cot.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
      cot.map((c) => d[c]),
    )).rows[0];
  } catch (e) { throw loiCamera(e); }
}

async function capNhatCamera(id, d) {
  const cot = COT_CAMERA.filter((c) => d[c] !== undefined);
  if (!cot.length) return (await db.query('SELECT * FROM camera WHERE id = $1 AND deleted_at IS NULL', [id])).rows[0] || null;
  try {
    return (await db.query(
      `UPDATE camera SET ${cot.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1 AND deleted_at IS NULL RETURNING *`,
      [id, ...cot.map((c) => d[c])],
    )).rows[0] || null;
  } catch (e) { throw loiCamera(e); }
}

async function xoaCamera(id) {
  const r = await db.query(
    'UPDATE camera SET deleted_at = NOW(), dang_hoat_dong = FALSE WHERE id = $1 AND deleted_at IS NULL RETURNING id', [id],
  );
  return r.rowCount > 0;
}

async function ghiKetQuaDongBo(id, { ok, denMs = null, loi = null, soMoi = 0 }) {
  await db.query(
    `UPDATE camera SET lan_dong_bo_luc = NOW(), ket_qua_dong_bo = $2, loi_dong_bo = $3, so_ban_ghi_moi = $4,
            dong_bo_den = COALESCE($5, dong_bo_den)
      WHERE id = $1`,
    [id, ok ? 'ok' : 'loi', loi ? String(loi).slice(0, 500) : null, soMoi, denMs ? new Date(denMs) : null],
  );
}

// ─── ĐỒNG Ý ───────────────────────────────────────────────
async function danhSachDongY({ congNhanId = null } = {}) {
  const r = await db.query(
    `SELECT d.*, to_char(d.ngay_dong_y, 'YYYY-MM-DD') AS ngay_dong_y, cn.ho_ten,
            cn.trang_thai AS trang_thai_cong_nhan, u.ho_ten AS nguoi_ghi_nhan,
            (SELECT COUNT(*)::int FROM camera_khuon_mat m WHERE m.dong_y_id = d.id) AS so_anh
       FROM camera_dong_y d
       JOIN cong_nhan cn ON cn.id = d.cong_nhan_id
       LEFT JOIN users u ON u.id = d.ghi_nhan_boi
      WHERE ($1::int IS NULL OR d.cong_nhan_id = $1)
      ORDER BY d.rut_luc IS NOT NULL, d.created_at DESC
      LIMIT 500`,
    [congNhanId],
  );
  return r.rows;
}

async function dongYConHieuLuc(congNhanId, client = db) {
  return (await client.query('SELECT * FROM camera_dong_y WHERE cong_nhan_id = $1 AND rut_luc IS NULL', [congNhanId])).rows[0] || null;
}

async function ghiDongY({ congNhanId, ngayDongY, soVanBan, ghiChu, userId }) {
  const cn = await db.query("SELECT id, trang_thai FROM cong_nhan WHERE id = $1 AND deleted_at IS NULL", [congNhanId]);
  if (!cn.rows[0]) throw loiNghiepVu('Không tìm thấy công nhân', 404, 'NOT_FOUND');
  if (cn.rows[0].trang_thai === 'nghi_viec') throw loiNghiepVu('Công nhân đã nghỉ việc, không ghi nhận đồng ý được');
  try {
    return (await db.query(
      `INSERT INTO camera_dong_y (cong_nhan_id, ngay_dong_y, so_van_ban, ghi_chu, ghi_nhan_boi)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [congNhanId, ngayDongY, soVanBan, ghiChu ?? null, userId],
    )).rows[0];
  } catch (e) {
    if (e.code === '23505') throw loiNghiepVu('Công nhân này đã có bản đồng ý còn hiệu lực', 409, 'DA_DONG_Y');
    throw e;
  }
}

/** Rút đồng ý: đóng bản đồng ý và XOÁ HẲN toàn bộ ảnh mặt của công nhân. */
async function rutDongY(congNhanId, { userId = null, lyDo = 'rut_dong_y' } = {}) {
  return db.withTransaction(async (c) => {
    const d = await c.query(
      `UPDATE camera_dong_y SET rut_luc = NOW(), rut_boi = $2, ly_do_rut = $3
        WHERE cong_nhan_id = $1 AND rut_luc IS NULL RETURNING id`,
      [congNhanId, userId, lyDo],
    );
    const x = await c.query('DELETE FROM camera_khuon_mat WHERE cong_nhan_id = $1', [congNhanId]);
    return { da_rut: d.rowCount > 0, so_anh_da_xoa: x.rowCount };
  });
}

/** Công nhân đã nghỉ việc mà còn đồng ý/ảnh mặt → rút và xoá. Chạy định kỳ. */
async function donDepNghiViec() {
  const r = await db.query(
    `SELECT DISTINCT cn.id FROM cong_nhan cn
      WHERE (cn.trang_thai = 'nghi_viec' OR cn.deleted_at IS NOT NULL)
        AND (EXISTS (SELECT 1 FROM camera_dong_y d WHERE d.cong_nhan_id = cn.id AND d.rut_luc IS NULL)
          OR EXISTS (SELECT 1 FROM camera_khuon_mat m WHERE m.cong_nhan_id = cn.id))`,
  );
  let soAnh = 0;
  for (const { id } of r.rows) soAnh += (await rutDongY(id, { lyDo: 'nghi_viec' })).so_anh_da_xoa;
  return { so_cong_nhan: r.rows.length, so_anh_da_xoa: soAnh };
}

// ─── KHUÔN MẶT ────────────────────────────────────────────
async function themKhuonMat({ congNhanId, anh, kieuAnh, vector, moHinh, nguon, userId }) {
  return db.withTransaction(async (c) => {
    const dy = await c.query('SELECT id FROM camera_dong_y WHERE cong_nhan_id = $1 AND rut_luc IS NULL FOR UPDATE', [congNhanId]);
    if (!dy.rows[0]) throw loiNghiepVu('Cần ghi nhận bản đồng ý của công nhân trước khi lưu ảnh mặt', 409, 'CHUA_DONG_Y');
    const r = await c.query(
      `INSERT INTO camera_khuon_mat (cong_nhan_id, dong_y_id, anh, kieu_anh, vector, mo_hinh, nguon, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, cong_nhan_id, dong_y_id, kieu_anh, mo_hinh, nguon, created_at, (vector IS NOT NULL) AS co_vector`,
      [congNhanId, dy.rows[0].id, anh, kieuAnh, vector, moHinh, nguon, userId],
    );
    return r.rows[0];
  });
}

async function danhSachKhuonMat({ congNhanId = null } = {}) {
  const r = await db.query(
    `SELECT m.id, m.cong_nhan_id, cn.ho_ten, m.kieu_anh, m.mo_hinh, m.nguon, m.created_at,
            (m.vector IS NOT NULL) AS co_vector
       FROM camera_khuon_mat m JOIN cong_nhan cn ON cn.id = m.cong_nhan_id
      WHERE ($1::int IS NULL OR m.cong_nhan_id = $1)
      ORDER BY cn.ho_ten, m.created_at DESC`,
    [congNhanId],
  );
  return r.rows;
}

async function anhKhuonMat(id) {
  return (await db.query('SELECT anh, kieu_anh FROM camera_khuon_mat WHERE id = $1', [id])).rows[0] || null;
}

async function xoaKhuonMat(id) {
  return (await db.query('DELETE FROM camera_khuon_mat WHERE id = $1', [id])).rowCount > 0;
}

/** Vector đã đăng ký của mô hình đang dùng (chỉ công nhân còn đồng ý). */
async function vectorDangKy(moHinh) {
  const r = await db.query(
    `SELECT m.cong_nhan_id, m.vector FROM camera_khuon_mat m
       JOIN camera_dong_y d ON d.id = m.dong_y_id AND d.rut_luc IS NULL
      WHERE m.vector IS NOT NULL AND m.mo_hinh = $1`,
    [moHinh],
  );
  return r.rows;
}

/** Ảnh mặt chưa có vector của mô hình hiện tại (để tính lại khi đổi / bật bộ nhận diện). */
async function khuonMatCanTinhLai(moHinh, limit = 200) {
  return (await db.query(
    `SELECT id, anh, kieu_anh FROM camera_khuon_mat WHERE vector IS NULL OR mo_hinh IS DISTINCT FROM $1 LIMIT $2`,
    [moHinh, limit],
  )).rows;
}
async function capNhatVector(id, vector, moHinh) {
  await db.query('UPDATE camera_khuon_mat SET vector = $2, mo_hinh = $3 WHERE id = $1', [id, vector, moHinh]);
}

module.exports = {
  loiNghiepVu,
  danhSachCamera, taoCamera, capNhatCamera, xoaCamera, ghiKetQuaDongBo,
  danhSachDongY, dongYConHieuLuc, ghiDongY, rutDongY, donDepNghiViec,
  themKhuonMat, danhSachKhuonMat, anhKhuonMat, xoaKhuonMat, vectorDangKy, khuonMatCanTinhLai, capNhatVector,
};

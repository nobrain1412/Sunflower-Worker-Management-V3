/**
 * Giờ làm (ca, gán ca, ngày nghỉ chung) và cảnh báo "cần kiểm tra" của khoá cổng.
 */
const db = require('../utils/db');

const SELECT_CA = `id, ten, to_char(gio_bat_dau, 'HH24:MI') AS gio_bat_dau,
  to_char(gio_ket_thuc, 'HH24:MI') AS gio_ket_thuc, ngay_trong_tuan, phut_dem, la_mac_dinh`;

// ─── CA LÀM ───────────────────────────────────────────────
async function danhSachCa() {
  return (await db.query(`SELECT ${SELECT_CA} FROM khoa_cong_ca_lam WHERE deleted_at IS NULL ORDER BY la_mac_dinh DESC, ten`)).rows;
}

async function luuCa(id, d) {
  return db.withTransaction(async (c) => {
    if (d.la_mac_dinh) await c.query('UPDATE khoa_cong_ca_lam SET la_mac_dinh = FALSE WHERE la_mac_dinh AND ($1::int IS NULL OR id <> $1)', [id]);
    const v = [d.ten, d.gio_bat_dau, d.gio_ket_thuc, d.ngay_trong_tuan, d.phut_dem, !!d.la_mac_dinh];
    const r = id
      ? await c.query(
        `UPDATE khoa_cong_ca_lam SET ten=$2, gio_bat_dau=$3, gio_ket_thuc=$4, ngay_trong_tuan=$5, phut_dem=$6, la_mac_dinh=$7
          WHERE id = $1 AND deleted_at IS NULL RETURNING ${SELECT_CA}`, [id, ...v])
      : await c.query(
        `INSERT INTO khoa_cong_ca_lam (ten, gio_bat_dau, gio_ket_thuc, ngay_trong_tuan, phut_dem, la_mac_dinh)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${SELECT_CA}`, v);
    return r.rows[0] || null;
  });
}

async function xoaCa(id) {
  const dung = await db.query('SELECT 1 FROM khoa_cong_ap_dung_ca WHERE ca_lam_id = $1 LIMIT 1', [id]);
  if (dung.rows[0]) {
    const e = new Error('Ca này đang được gán cho công ty hoặc công nhân, bỏ gán trước'); e.statusCode = 409; e.code = 'DANG_DUNG'; throw e;
  }
  const r = await db.query('UPDATE khoa_cong_ca_lam SET deleted_at = NOW(), la_mac_dinh = FALSE WHERE id = $1 AND deleted_at IS NULL', [id]);
  return r.rowCount > 0;
}

// ─── GÁN CA CHO CÔNG TY / CÔNG NHÂN ───────────────────────
async function danhSachApDung() {
  const r = await db.query(
    `SELECT a.*, ca.ten AS ten_ca, ct.ten_cong_ty, cn.ho_ten
       FROM khoa_cong_ap_dung_ca a
       LEFT JOIN khoa_cong_ca_lam ca ON ca.id = a.ca_lam_id
       LEFT JOIN cong_ty ct ON ct.id = a.cong_ty_id
       LEFT JOIN cong_nhan cn ON cn.id = a.cong_nhan_id
      ORDER BY a.cong_ty_id IS NULL, ct.ten_cong_ty, cn.ho_ten`,
  );
  return r.rows;
}

// caLamId = null nghĩa là KHÔNG phân tích công ty / công nhân này
async function ganCa({ congTyId = null, congNhanId = null, caLamId = null }) {
  const cot = congNhanId ? 'cong_nhan_id' : 'cong_ty_id';
  const r = await db.query(
    `INSERT INTO khoa_cong_ap_dung_ca (${cot}, ca_lam_id) VALUES ($1, $2)
     ON CONFLICT (${cot}) WHERE ${cot} IS NOT NULL DO UPDATE SET ca_lam_id = EXCLUDED.ca_lam_id
     RETURNING *`,
    [congNhanId || congTyId, caLamId],
  );
  return r.rows[0];
}

async function boGanCa(id) {
  return (await db.query('DELETE FROM khoa_cong_ap_dung_ca WHERE id = $1', [id])).rowCount > 0;
}

// ─── NGÀY NGHỈ CHUNG ──────────────────────────────────────
async function danhSachNgayNghi() {
  return (await db.query(`SELECT id, to_char(ngay, 'YYYY-MM-DD') AS ngay, ten FROM khoa_cong_ngay_nghi
    WHERE ngay >= CURRENT_DATE - 60 ORDER BY ngay`)).rows;
}
async function themNgayNghi(ngay, ten) {
  const r = await db.query(
    `INSERT INTO khoa_cong_ngay_nghi (ngay, ten) VALUES ($1, $2)
     ON CONFLICT (ngay) DO UPDATE SET ten = EXCLUDED.ten RETURNING id, to_char(ngay, 'YYYY-MM-DD') AS ngay, ten`,
    [ngay, ten],
  );
  return r.rows[0];
}
async function xoaNgayNghi(id) {
  return (await db.query('DELETE FROM khoa_cong_ngay_nghi WHERE id = $1', [id])).rowCount > 0;
}

// ─── DỮ LIỆU CHO PHÂN TÍCH ────────────────────────────────
/**
 * Log mở cổng (đã có người) cần xét giờ làm, kèm ca áp dụng: công nhân → công ty → mặc định.
 * Chỉ xét công nhân đang làm (nghỉ phép / nghỉ việc / mới vào... bỏ qua) và khoá có bật phân tích.
 */
async function logCanXetGioLam(logIds) {
  if (!logIds.length) return [];
  const r = await db.query(
    `SELECT l.id AS log_id, l.thoi_gian, l.cong_nhan_id, l.khoa_cong_id, cn.ho_ten, k.ten AS khoa_ten,
            ca.ten AS ten_ca, to_char(ca.gio_bat_dau, 'HH24:MI') AS gio_bat_dau,
            to_char(ca.gio_ket_thuc, 'HH24:MI') AS gio_ket_thuc, ca.ngay_trong_tuan, ca.phut_dem
       FROM khoa_cong_log l
       JOIN khoa_cong k ON k.id = l.khoa_cong_id AND k.kiem_tra_gio_lam
       JOIN cong_nhan cn ON cn.id = l.cong_nhan_id AND cn.deleted_at IS NULL AND cn.trang_thai = 'dang_lam'
       LEFT JOIN khoa_cong_ap_dung_ca acn ON acn.cong_nhan_id = cn.id
       LEFT JOIN khoa_cong_ap_dung_ca act ON act.cong_ty_id = cn.cong_ty_id
       JOIN khoa_cong_ca_lam ca ON ca.deleted_at IS NULL AND ca.id = CASE
              WHEN acn.id IS NOT NULL THEN acn.ca_lam_id
              WHEN act.id IS NOT NULL THEN act.ca_lam_id
              ELSE (SELECT id FROM khoa_cong_ca_lam WHERE la_mac_dinh AND deleted_at IS NULL LIMIT 1) END
      WHERE l.id = ANY($1::int[]) AND l.loai_su_kien = 'mo_khoa'
        AND NOT EXISTS (SELECT 1 FROM khoa_cong_canh_bao c WHERE c.log_id = l.id)`,
    [logIds],
  );
  return r.rows;
}

async function ngayNghiTrongKhoang(tuMs, denMs) {
  const r = await db.query(
    `SELECT to_char(ngay, 'YYYY-MM-DD') AS ngay FROM khoa_cong_ngay_nghi
      WHERE ngay BETWEEN (to_timestamp($1 / 1000.0) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 1
                     AND (to_timestamp($2 / 1000.0) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`,
    [tuMs, denMs],
  );
  return new Set(r.rows.map((x) => x.ngay));
}

// Các lần không nhận diện trên 1 khoá trong khoảng + thời điểm cảnh báo "sai nhiều lần" gần nhất
async function lanSaiCuaKhoa(khoaCongId, tuMs, denMs) {
  const r = await db.query(
    `SELECT id, (EXTRACT(EPOCH FROM thoi_gian) * 1000)::bigint AS ms FROM khoa_cong_log
      WHERE khoa_cong_id = $1 AND loai_su_kien = 'khong_nhan_dien'
        AND thoi_gian BETWEEN to_timestamp($2 / 1000.0) AND to_timestamp($3 / 1000.0)
      ORDER BY thoi_gian, id`,
    [khoaCongId, tuMs, denMs],
  );
  const cb = await db.query(
    `SELECT (EXTRACT(EPOCH FROM MAX(thoi_gian)) * 1000)::bigint AS ms FROM khoa_cong_canh_bao
      WHERE khoa_cong_id = $1 AND loai = 'sai_nhieu_lan' AND thoi_gian <= to_timestamp($2 / 1000.0)`,
    [khoaCongId, denMs],
  );
  return { lanSai: r.rows.map((x) => ({ id: x.id, ms: Number(x.ms) })), canhBaoCuoiMs: cb.rows[0]?.ms ? Number(cb.rows[0].ms) : null };
}

// ─── CẢNH BÁO ─────────────────────────────────────────────
async function taoCanhBao({ loai, logId, congNhanId = null, khoaCongId, thoiGian, tenCa = null, soLan = 1 }) {
  const r = await db.query(
    `INSERT INTO khoa_cong_canh_bao (loai, log_id, cong_nhan_id, khoa_cong_id, thoi_gian, ten_ca, so_lan)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (log_id) DO NOTHING RETURNING *`,
    [loai, logId, congNhanId, khoaCongId, thoiGian, tenCa, soLan],
  );
  return r.rows[0] || null;
}

async function danhDauDaThongBao(ids) {
  if (ids.length) await db.query('UPDATE khoa_cong_canh_bao SET da_thong_bao = TRUE WHERE id = ANY($1::int[])', [ids]);
}

async function danhSachCanhBao({ trangThai = null, congNhanId = null, page = 1, limit = 50 } = {}) {
  const p = [trangThai, congNhanId];
  const where = `($1::text IS NULL OR c.trang_thai = $1) AND ($2::int IS NULL OR c.cong_nhan_id = $2)`;
  const tong = await db.query(`SELECT COUNT(*)::int AS n FROM khoa_cong_canh_bao c WHERE ${where}`, p);
  const r = await db.query(
    `SELECT c.*, cn.ho_ten, k.ten AS khoa_ten, k.dia_chi AS khoa_dia_chi, u.ho_ten AS nguoi_xu_ly
       FROM khoa_cong_canh_bao c
       JOIN khoa_cong k ON k.id = c.khoa_cong_id
       LEFT JOIN cong_nhan cn ON cn.id = c.cong_nhan_id
       LEFT JOIN users u ON u.id = c.xu_ly_boi
      WHERE ${where}
      ORDER BY (c.trang_thai = 'can_kiem_tra') DESC, c.thoi_gian DESC
      LIMIT $3 OFFSET $4`,
    [...p, limit, (page - 1) * limit],
  );
  return { rows: r.rows, total: tong.rows[0].n };
}

async function xuLyCanhBao(id, { trangThai, ghiChu = null, userId }) {
  const r = await db.query(
    `UPDATE khoa_cong_canh_bao
        SET trang_thai = $2::varchar, ghi_chu = $3,
            xu_ly_boi = CASE WHEN $2::varchar = 'can_kiem_tra' THEN NULL ELSE $4::int END,
            xu_ly_luc = CASE WHEN $2::varchar = 'can_kiem_tra' THEN NULL ELSE NOW() END
      WHERE id = $1 RETURNING *`,
    [id, trangThai, ghiChu, userId],
  );
  return r.rows[0] || null;
}

module.exports = {
  danhSachCa, luuCa, xoaCa, danhSachApDung, ganCa, boGanCa,
  danhSachNgayNghi, themNgayNghi, xoaNgayNghi,
  logCanXetGioLam, ngayNghiTrongKhoang, lanSaiCuaKhoa,
  taoCanhBao, danhDauDaThongBao, danhSachCanhBao, xuLyCanhBao,
};

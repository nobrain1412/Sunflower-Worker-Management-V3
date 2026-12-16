/**
 * Log ra vào cổng (khoa_cong_log) + đếm lần gọi API Tuya.
 */
const db = require('../utils/db');

/**
 * Thêm log mới (trùng ma_su_kien thì bỏ qua). Log mở khoá bằng vân tay/thẻ được gắn
 * công nhân theo bảng gán còn hiệu lực TẠI THỜI ĐIỂM mở cổng.
 * @param {object[]} rows {thoi_gian ISO, loai_su_kien, loai_mo_khoa, ma_so, ma_canh_bao, ma_su_kien}
 * @returns {Promise<{id:number, loai_su_kien:string, cong_nhan_id:number|null}[]>} các dòng mới
 */
async function themLog(khoaCongId, chieu, rows, nguon = 'tuya') {
  if (!rows.length) return [];
  const r = await db.query(
    `INSERT INTO khoa_cong_log
            (khoa_cong_id, thoi_gian, loai_su_kien, ma_canh_bao, loai_mo_khoa, ma_so, chieu,
             ma_su_kien, nguon, cong_nhan_id, van_tay_id)
     SELECT $1, x.thoi_gian, x.loai_su_kien, x.ma_canh_bao, x.loai_mo_khoa, x.ma_so,
            CASE WHEN x.loai_su_kien = 'mo_khoa' THEN $2 ELSE 'khong_ro' END,
            x.ma_su_kien, $4, m.cong_nhan_id, m.id
       FROM jsonb_to_recordset($3::jsonb) AS x(
              thoi_gian timestamptz, loai_su_kien text, ma_canh_bao text,
              loai_mo_khoa text, ma_so text, ma_su_kien text)
       LEFT JOIN LATERAL (
              SELECT v.id, v.cong_nhan_id FROM khoa_cong_van_tay v
               WHERE x.loai_su_kien = 'mo_khoa' AND x.ma_so IS NOT NULL
                 AND v.khoa_cong_id = $1 AND v.loai_mo_khoa = x.loai_mo_khoa AND v.ma_so = x.ma_so
                 AND v.tu_ngay <= (x.thoi_gian AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
                 AND (v.deleted_at IS NULL OR v.deleted_at > x.thoi_gian)
               ORDER BY v.tu_ngay DESC, v.id DESC LIMIT 1) m ON TRUE
     ON CONFLICT (khoa_cong_id, ma_su_kien) DO NOTHING
     RETURNING id, loai_su_kien, cong_nhan_id, thoi_gian`,
    [khoaCongId, chieu, JSON.stringify(rows), nguon],
  );
  return r.rows;
}

const LOAI_SU_KIEN = ['mo_khoa', 'khong_nhan_dien', 'canh_bao_khoa'];

/**
 * Danh sách log có lọc. tu/den là ngày 'YYYY-MM-DD' theo giờ VN (tính cả 2 đầu).
 */
async function danhSachLog({ tu = null, den = null, congNhanId = null, khoaCongId = null,
  loaiSuKien = null, chuaGan = false, page = 1, limit = 50 } = {}) {
  const where = ['TRUE'];
  const p = [];
  const them = (sql, v) => { p.push(v); where.push(sql.replace('?', `$${p.length}`)); };
  if (tu) them(`l.thoi_gian >= (?::date)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'`, tu);
  if (den) them(`l.thoi_gian < ((?::date) + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'`, den);
  if (congNhanId) them('l.cong_nhan_id = ?', congNhanId);
  if (khoaCongId) them('l.khoa_cong_id = ?', khoaCongId);
  if (loaiSuKien && LOAI_SU_KIEN.includes(loaiSuKien)) them('l.loai_su_kien = ?', loaiSuKien);
  if (chuaGan) where.push(`l.cong_nhan_id IS NULL AND l.loai_su_kien = 'mo_khoa' AND l.ma_so IS NOT NULL`);

  const whereSql = where.join(' AND ');
  const tong = await db.query(`SELECT COUNT(*)::int AS n FROM khoa_cong_log l WHERE ${whereSql}`, p);
  const offset = (page - 1) * limit;
  const r = await db.query(
    `SELECT l.id, l.khoa_cong_id, l.thoi_gian, l.loai_su_kien, l.ma_canh_bao, l.loai_mo_khoa,
            l.ma_so, l.chieu, l.cong_nhan_id, l.nguon,
            k.ten AS khoa_ten, k.dia_chi AS khoa_dia_chi,
            cn.ho_ten, cn.trang_thai AS trang_thai_cong_nhan,
            cb.id AS canh_bao_id, cb.trang_thai AS canh_bao_trang_thai
       FROM khoa_cong_log l
       JOIN khoa_cong k ON k.id = l.khoa_cong_id
       LEFT JOIN cong_nhan cn ON cn.id = l.cong_nhan_id
       LEFT JOIN khoa_cong_canh_bao cb ON cb.log_id = l.id
      WHERE ${whereSql}
      ORDER BY l.thoi_gian DESC, l.id DESC
      LIMIT $${p.length + 1} OFFSET $${p.length + 2}`,
    [...p, limit, offset],
  );
  return { rows: r.rows, total: tong.rows[0].n };
}

// Tóm tắt nhanh cho hồ sơ công nhân
async function tomTatCongNhan(congNhanId) {
  const r = await db.query(
    `SELECT MAX(thoi_gian) AS lan_cuoi,
            COUNT(*) FILTER (WHERE thoi_gian >= NOW() - INTERVAL '30 days')::int AS so_lan_30_ngay,
            (SELECT COUNT(*)::int FROM khoa_cong_canh_bao c
              WHERE c.cong_nhan_id = $1 AND c.trang_thai = 'can_kiem_tra') AS so_can_kiem_tra
       FROM khoa_cong_log WHERE cong_nhan_id = $1`,
    [congNhanId],
  );
  return r.rows[0];
}

// ─── HẠN MỨC GỌI API ──────────────────────────────────────
function thangHienTai() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date()).slice(0, 7);
}

async function demGoiApi() {
  await db.query(
    `INSERT INTO khoa_cong_goi_api (thang, so_lan) VALUES ($1, 1)
     ON CONFLICT (thang) DO UPDATE SET so_lan = khoa_cong_goi_api.so_lan + 1, updated_at = NOW()`,
    [thangHienTai()],
  );
}

async function soLanGoiThangNay() {
  const r = await db.query('SELECT so_lan FROM khoa_cong_goi_api WHERE thang = $1', [thangHienTai()]);
  return r.rows[0]?.so_lan ?? 0;
}

module.exports = { themLog, danhSachLog, tomTatCongNhan, demGoiApi, soLanGoiThangNay, LOAI_SU_KIEN };

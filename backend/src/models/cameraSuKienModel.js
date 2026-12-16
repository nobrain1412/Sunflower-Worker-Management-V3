/**
 * Sự kiện chuyển động từ camera, cảnh báo "người lạ, cần kiểm tra", hạn mức gọi API Imou,
 * và xoá ảnh chụp quá hạn giữ.
 */
const db = require('../utils/db');

/** Thêm sự kiện, bỏ qua trùng. Trả các dòng mới (id, thoi_gian). */
async function themSuKien(cameraId, rows, nguon) {
  if (!rows.length) return [];
  const r = await db.query(
    `INSERT INTO camera_su_kien (camera_id, thoi_gian, ma_su_kien, loai_goc, nguon)
     SELECT $1, to_timestamp(x.ms / 1000.0), x.ma, x.loai, $3
       FROM jsonb_to_recordset($2::jsonb) AS x(ms BIGINT, ma TEXT, loai TEXT)
     ON CONFLICT (camera_id, ma_su_kien) DO NOTHING
     RETURNING id, ma_su_kien, thoi_gian`,
    [cameraId, JSON.stringify(rows), nguon],
  );
  return r.rows;
}

/** Ghi kết quả nhận diện. anh = null nghĩa là không giữ ảnh (VD đã khớp người quen). */
async function ghiNhanDien(id, { nhanDien, congNhanId = null, doGiong = null, anh = null, kieuAnh = null, choXet = false }) {
  await db.query(
    `UPDATE camera_su_kien SET nhan_dien = $2, cong_nhan_id = $3, do_giong = $4, anh = $5, kieu_anh = $6,
            xet_nguoi_la = CASE WHEN $7 THEN 'cho' ELSE 'khong_can' END
      WHERE id = $1`,
    [id, nhanDien, congNhanId, doGiong, anh, anh ? kieuAnh : null, choXet],
  );
}

/** Sự kiện đang chờ xét người lạ, kèm khoá gắn với camera và mốc log khoá đã đồng bộ tới. */
async function suKienChoXet(limit = 200) {
  const r = await db.query(
    `SELECT s.id, s.camera_id, s.thoi_gian, s.nhan_dien, c.ten AS camera_ten, c.khoa_cong_id,
            k.dong_bo_den, (k.id IS NOT NULL AND k.deleted_at IS NULL AND k.dang_hoat_dong) AS khoa_dang_dung
       FROM camera_su_kien s
       JOIN camera c ON c.id = s.camera_id
       LEFT JOIN khoa_cong k ON k.id = c.khoa_cong_id
      WHERE s.xet_nguoi_la = 'cho'
      ORDER BY s.thoi_gian
      LIMIT $1`,
    [limit],
  );
  return r.rows;
}
async function daXetNguoiLa(id) {
  await db.query("UPDATE camera_su_kien SET xet_nguoi_la = 'da_xet' WHERE id = $1", [id]);
}

/** Có lần mở khoá hợp lệ (đã gán cho công nhân) ở khoá này trong ±phút quanh thời điểm? */
async function coMoKhoaHopLe(khoaCongId, thoiGian, phut) {
  if (!khoaCongId) return false;
  const r = await db.query(
    `SELECT 1 FROM khoa_cong_log
      WHERE khoa_cong_id = $1 AND loai_su_kien = 'mo_khoa' AND cong_nhan_id IS NOT NULL
        AND thoi_gian BETWEEN $2::timestamptz - make_interval(mins => $3) AND $2::timestamptz + make_interval(mins => $3)
      LIMIT 1`,
    [khoaCongId, thoiGian, phut],
  );
  return r.rowCount > 0;
}

async function danhSachSuKien({ cameraId = null, nhanDien = null, congNhanId = null, tu = null, den = null, page = 1, limit = 50 } = {}) {
  const p = [cameraId, nhanDien, congNhanId, tu, den];
  const where = `($1::int IS NULL OR s.camera_id = $1) AND ($2::text IS NULL OR s.nhan_dien = $2)
    AND ($3::int IS NULL OR s.cong_nhan_id = $3)
    AND ($4::date IS NULL OR s.thoi_gian >= ($4::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'))
    AND ($5::date IS NULL OR s.thoi_gian < (($5::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'))`;
  const tong = (await db.query(`SELECT COUNT(*)::int AS n FROM camera_su_kien s WHERE ${where}`, p)).rows[0].n;
  const r = await db.query(
    `SELECT s.id, s.camera_id, c.ten AS camera_ten, c.dia_chi AS camera_dia_chi, s.thoi_gian, s.loai_goc,
            s.nhan_dien, s.cong_nhan_id, cn.ho_ten, s.do_giong, (s.anh IS NOT NULL) AS co_anh, s.anh_xoa_luc,
            cb.id AS canh_bao_id, cb.trang_thai AS canh_bao_trang_thai
       FROM camera_su_kien s
       JOIN camera c ON c.id = s.camera_id
       LEFT JOIN cong_nhan cn ON cn.id = s.cong_nhan_id
       LEFT JOIN camera_canh_bao cb ON cb.su_kien_id = s.id
      WHERE ${where}
      ORDER BY s.thoi_gian DESC
      LIMIT $6 OFFSET $7`,
    [...p, limit, (page - 1) * limit],
  );
  return { rows: r.rows, total: tong };
}

async function anhSuKien(id) {
  return (await db.query('SELECT anh, kieu_anh FROM camera_su_kien WHERE id = $1 AND anh IS NOT NULL', [id])).rows[0] || null;
}

// ─── CẢNH BÁO ─────────────────────────────────────────────
async function taoCanhBao({ suKienId, cameraId, thoiGian }) {
  const r = await db.query(
    `INSERT INTO camera_canh_bao (su_kien_id, camera_id, thoi_gian) VALUES ($1, $2, $3)
     ON CONFLICT (su_kien_id) DO NOTHING RETURNING *`,
    [suKienId, cameraId, thoiGian],
  );
  return r.rows[0] || null;
}

async function danhSachCanhBao({ trangThai = null, page = 1, limit = 50 } = {}) {
  const tong = (await db.query(
    'SELECT COUNT(*)::int AS n FROM camera_canh_bao WHERE ($1::text IS NULL OR trang_thai = $1)', [trangThai],
  )).rows[0].n;
  const r = await db.query(
    `SELECT cb.*, c.ten AS camera_ten, c.dia_chi AS camera_dia_chi, (s.anh IS NOT NULL) AS co_anh,
            s.nhan_dien, s.do_giong, u.ho_ten AS nguoi_xu_ly
       FROM camera_canh_bao cb
       JOIN camera c ON c.id = cb.camera_id
       JOIN camera_su_kien s ON s.id = cb.su_kien_id
       LEFT JOIN users u ON u.id = cb.xu_ly_boi
      WHERE ($1::text IS NULL OR cb.trang_thai = $1)
      ORDER BY cb.trang_thai = 'can_kiem_tra' DESC, cb.thoi_gian DESC
      LIMIT $2 OFFSET $3`,
    [trangThai, limit, (page - 1) * limit],
  );
  return { rows: r.rows, total: tong };
}

async function xuLyCanhBao(id, { trangThai, ghiChu, userId }) {
  const r = await db.query(
    `UPDATE camera_canh_bao
        SET trang_thai = $2::varchar, ghi_chu = $3,
            xu_ly_boi = CASE WHEN $2::varchar = 'can_kiem_tra' THEN NULL ELSE $4::int END,
            xu_ly_luc = CASE WHEN $2::varchar = 'can_kiem_tra' THEN NULL ELSE NOW() END
      WHERE id = $1 RETURNING *`,
    [id, trangThai, ghiChu ?? null, userId],
  );
  return r.rows[0] || null;
}

async function danhDauDaThongBao(ids) {
  if (ids.length) await db.query('UPDATE camera_canh_bao SET da_thong_bao = TRUE WHERE id = ANY($1::int[])', [ids]);
}

// ─── GIỮ ẢNH ──────────────────────────────────────────────
/** Xoá phần ảnh của sự kiện cũ hơn N ngày (dòng sự kiện vẫn giữ để thống kê). */
async function xoaAnhQuaHan(soNgay) {
  const r = await db.query(
    `UPDATE camera_su_kien SET anh = NULL, kieu_anh = NULL, anh_xoa_luc = NOW()
      WHERE anh IS NOT NULL AND thoi_gian < NOW() - make_interval(days => $1)`,
    [soNgay],
  );
  return r.rowCount;
}

/** Công nhân rút đồng ý / nghỉ việc: bỏ liên kết và ảnh ở các sự kiện đã khớp với họ. */
async function xoaDauVetCongNhan(congNhanId) {
  const r = await db.query(
    `UPDATE camera_su_kien SET anh = NULL, kieu_anh = NULL, anh_xoa_luc = NOW()
      WHERE cong_nhan_id = $1 AND anh IS NOT NULL`,
    [congNhanId],
  );
  return r.rowCount;
}

// ─── HẠN MỨC GỌI API ──────────────────────────────────────
const thangHienTai = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date()).slice(0, 7);

async function demGoiApi() {
  await db.query(
    `INSERT INTO camera_goi_api (thang, so_lan) VALUES ($1, 1)
     ON CONFLICT (thang) DO UPDATE SET so_lan = camera_goi_api.so_lan + 1, updated_at = NOW()`,
    [thangHienTai()],
  );
}
async function soLanGoiThangNay() {
  return (await db.query('SELECT so_lan FROM camera_goi_api WHERE thang = $1', [thangHienTai()])).rows[0]?.so_lan ?? 0;
}

module.exports = {
  themSuKien, ghiNhanDien, suKienChoXet, daXetNguoiLa, coMoKhoaHopLe, danhSachSuKien, anhSuKien,
  taoCanhBao, danhSachCanhBao, xuLyCanhBao, danhDauDaThongBao,
  xoaAnhQuaHan, xoaDauVetCongNhan, demGoiApi, soLanGoiThangNay,
};

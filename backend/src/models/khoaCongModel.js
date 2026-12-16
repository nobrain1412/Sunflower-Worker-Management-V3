/**
 * Khoá cổng vân tay: danh sách khoá, gán số vân tay ↔ công nhân, log ra vào.
 * Chỉ lưu giờ, khoá, loại mở và SỐ vân tay — không lưu dữ liệu sinh trắc học.
 */
const db = require('../utils/db');

const loiNghiepVu = (msg, statusCode = 400, code = 'VALIDATION_ERROR') => {
  const e = new Error(msg); e.statusCode = statusCode; e.code = code; return e;
};

// ─── KHOÁ ─────────────────────────────────────────────────
async function danhSachKhoa({ chiDangHoatDong = false } = {}) {
  const r = await db.query(
    `SELECT k.*, kt.ten AS ktx_ten,
            (SELECT COUNT(*)::int FROM khoa_cong_van_tay v
              WHERE v.khoa_cong_id = k.id AND v.deleted_at IS NULL) AS so_van_tay
       FROM khoa_cong k
       LEFT JOIN ky_tuc_xa kt ON kt.id = k.ktx_id
      WHERE k.deleted_at IS NULL AND ($1::boolean = FALSE OR k.dang_hoat_dong)
      ORDER BY k.ten`,
    [chiDangHoatDong],
  );
  return r.rows;
}

const COT_KHOA = ['ten', 'dia_chi', 'tuya_device_id', 'chieu', 'ktx_id', 'kiem_tra_gio_lam', 'dang_hoat_dong'];

function loiTrungDevice(err) {
  if (err.code === '23505') return loiNghiepVu('Device ID này đã gắn cho một khoá khác', 409, 'TRUNG_DEVICE');
  return err;
}

async function taoKhoa(data) {
  const cot = COT_KHOA.filter((c) => data[c] !== undefined);
  try {
    const r = await db.query(
      `INSERT INTO khoa_cong (${cot.join(', ')}) VALUES (${cot.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
      cot.map((c) => data[c]),
    );
    return r.rows[0];
  } catch (err) { throw loiTrungDevice(err); }
}

async function capNhatKhoa(id, data) {
  const cot = COT_KHOA.filter((c) => data[c] !== undefined);
  if (!cot.length) return (await db.query('SELECT * FROM khoa_cong WHERE id = $1 AND deleted_at IS NULL', [id])).rows[0];
  try {
    const r = await db.query(
      `UPDATE khoa_cong SET ${cot.map((c, i) => `${c} = $${i + 2}`).join(', ')}
        WHERE id = $1 AND deleted_at IS NULL RETURNING *`,
      [id, ...cot.map((c) => data[c])],
    );
    return r.rows[0] || null;
  } catch (err) { throw loiTrungDevice(err); }
}

async function xoaKhoa(id) {
  const r = await db.query(
    `UPDATE khoa_cong SET deleted_at = NOW(), dang_hoat_dong = FALSE
      WHERE id = $1 AND deleted_at IS NULL RETURNING id`, [id],
  );
  return r.rowCount > 0;
}

async function ghiKetQuaDongBo(id, { ok, dongBoDen = null, soMoi = 0, loi = null }) {
  await db.query(
    `UPDATE khoa_cong
        SET lan_dong_bo_luc = NOW(),
            ket_qua_dong_bo = $2,
            dong_bo_den = COALESCE($3, dong_bo_den),
            so_ban_ghi_moi = $4,
            loi_dong_bo = $5
      WHERE id = $1`,
    [id, ok ? 'ok' : 'loi', dongBoDen, soMoi, loi ? String(loi).slice(0, 500) : null],
  );
}

// ─── GÁN VÂN TAY ──────────────────────────────────────────
async function danhSachVanTay({ khoaCongId = null, congNhanId = null } = {}) {
  const r = await db.query(
    `SELECT v.*, cn.ho_ten, cn.trang_thai AS trang_thai_cong_nhan, k.ten AS khoa_ten, k.dia_chi AS khoa_dia_chi
       FROM khoa_cong_van_tay v
       JOIN cong_nhan cn ON cn.id = v.cong_nhan_id
       JOIN khoa_cong k ON k.id = v.khoa_cong_id
      WHERE v.deleted_at IS NULL
        AND ($1::int IS NULL OR v.khoa_cong_id = $1)
        AND ($2::int IS NULL OR v.cong_nhan_id = $2)
      ORDER BY k.ten, v.loai_mo_khoa, NULLIF(regexp_replace(v.ma_so, '\\D', '', 'g'), '')::bigint NULLS LAST, v.ma_so`,
    [khoaCongId, congNhanId],
  );
  return r.rows;
}

/**
 * Gán số vân tay cho công nhân. Sau khi gán, các log cũ CHƯA có người của đúng số
 * đó (từ ngày tu_ngay) được gắn luôn cho công nhân. Trả { van_tay, so_log_gan_lai, log_ids }.
 */
async function ganVanTay({ khoaCongId, loaiMoKhoa = 'van_tay', maSo, congNhanId, tuNgay = null, ghiChu = null, userId = null }) {
  return db.withTransaction(async (client) => {
    const k = await client.query('SELECT id FROM khoa_cong WHERE id = $1 AND deleted_at IS NULL', [khoaCongId]);
    if (!k.rows[0]) throw loiNghiepVu('Không tìm thấy khoá', 404, 'NOT_FOUND');
    const cn = await client.query('SELECT id FROM cong_nhan WHERE id = $1 AND deleted_at IS NULL', [congNhanId]);
    if (!cn.rows[0]) throw loiNghiepVu('Không tìm thấy công nhân', 404, 'NOT_FOUND');
    const trung = await client.query(
      `SELECT v.id, cn.ho_ten FROM khoa_cong_van_tay v JOIN cong_nhan cn ON cn.id = v.cong_nhan_id
        WHERE v.khoa_cong_id = $1 AND v.loai_mo_khoa = $2 AND v.ma_so = $3 AND v.deleted_at IS NULL`,
      [khoaCongId, loaiMoKhoa, maSo],
    );
    if (trung.rows[0]) {
      throw loiNghiepVu(`Số ${maSo} trên khoá này đang gán cho ${trung.rows[0].ho_ten}. Bỏ gán trước rồi gán lại.`, 409, 'DA_GAN');
    }
    const ins = await client.query(
      `INSERT INTO khoa_cong_van_tay (khoa_cong_id, loai_mo_khoa, ma_so, cong_nhan_id, tu_ngay, ghi_chu, created_by)
       VALUES ($1, $2, $3, $4, COALESCE($5::date, (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date), $6, $7)
       RETURNING *`,
      [khoaCongId, loaiMoKhoa, maSo, congNhanId, tuNgay, ghiChu, userId],
    );
    const vt = ins.rows[0];
    const upd = await client.query(
      `UPDATE khoa_cong_log SET cong_nhan_id = $1, van_tay_id = $2
        WHERE cong_nhan_id IS NULL AND loai_su_kien = 'mo_khoa'
          AND khoa_cong_id = $3 AND loai_mo_khoa = $4 AND ma_so = $5
          AND (thoi_gian AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= $6
        RETURNING id`,
      [congNhanId, vt.id, khoaCongId, loaiMoKhoa, maSo, vt.tu_ngay],
    );
    return { van_tay: vt, so_log_gan_lai: upd.rowCount, log_ids: upd.rows.map((x) => x.id) };
  });
}

// Bỏ gán: log cũ vẫn giữ tên người (lịch sử), log mới về sau sẽ "chưa gán"
async function boGanVanTay(id) {
  const r = await db.query(
    `UPDATE khoa_cong_van_tay SET deleted_at = NOW() WHERE id = $1 AND deleted_at IS NULL RETURNING id`, [id],
  );
  return r.rowCount > 0;
}

// Các số vân tay đã mở cổng nhưng chưa gán cho ai — để gán nhanh
async function chuaGan() {
  const r = await db.query(
    `SELECT l.khoa_cong_id, k.ten AS khoa_ten, l.loai_mo_khoa, l.ma_so,
            COUNT(*)::int AS so_lan, MAX(l.thoi_gian) AS lan_cuoi
       FROM khoa_cong_log l JOIN khoa_cong k ON k.id = l.khoa_cong_id
      WHERE l.cong_nhan_id IS NULL AND l.loai_su_kien = 'mo_khoa' AND l.ma_so IS NOT NULL
        AND l.loai_mo_khoa IN ('van_tay', 'the', 'mat_khau', 'khuon_mat')
      GROUP BY l.khoa_cong_id, k.ten, l.loai_mo_khoa, l.ma_so
      ORDER BY MAX(l.thoi_gian) DESC
      LIMIT 200`,
  );
  return r.rows;
}

module.exports = {
  loiNghiepVu,
  danhSachKhoa, taoKhoa, capNhatKhoa, xoaKhoa, ghiKetQuaDongBo,
  danhSachVanTay, ganVanTay, boGanVanTay, chuaGan,
};

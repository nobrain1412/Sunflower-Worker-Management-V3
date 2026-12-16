/**
 * Danh sách nhắc đưa đi phỏng vấn (nhac_dua_don).
 *
 * Luồng chính: người mới đến được xếp giường KTX → tự động vào danh sách
 * "đưa đi phỏng vấn" NGÀY HÔM SAU. Sáng hôm đó hệ thống gửi thông báo đẩy liệt
 * kê ai cần đưa đi, đang ở phòng nào, phỏng vấn công ty nào.
 */
const db = require('../utils/db');
const { homNayVN, congNgay } = require('../utils/gioVN');

// Chỉ người chưa đi làm mới cần đưa đi phỏng vấn
const TRANG_THAI_CAN_PHONG_VAN = ['moi_vao', 'doi_viec', 'cho_duyet'];

/**
 * Gọi trong transaction xếp giường. Ngày đưa đi = hôm sau của ngày vào (nếu ngày
 * vào nhập lùi về quá khứ thì tính từ hôm nay, để không rơi vào ngày đã qua).
 * Trùng (đã có trong danh sách ngày đó) thì bỏ qua.
 */
async function themTuXepPhong(exec, { congNhanId, ngayVao, trangThai }) {
  if (!TRANG_THAI_CAN_PHONG_VAN.includes(trangThai)) return null;
  const homNay = homNayVN();
  const moc = ngayVao > homNay ? ngayVao : homNay;
  const result = await exec.query(
    `INSERT INTO nhac_dua_don (cong_nhan_id, loai, ngay, nguon)
     VALUES ($1, 'phong_van', $2, 'xep_phong')
     ON CONFLICT (cong_nhan_id, loai, ngay) DO NOTHING
     RETURNING *`,
    [congNhanId, congNgay(moc, 1)],
  );
  return result.rows[0] || null;
}

// Danh sách theo ngày, kèm chỗ ở hiện tại (KTX hoặc phòng trọ) và công ty
async function danhSachTheoNgay(ngay, { chiDangCho = false, exec = db } = {}) {
  const result = await exec.query(
    `SELECT n.*,
            cn.ho_ten, cn.so_dien_thoai, cn.trang_thai AS trang_thai_cong_nhan,
            COALESCE(n.cong_ty_id, cn.cong_ty_id) AS cong_ty_hien_thi_id,
            ct.ten_cong_ty,
            k.ten AS ktx_ten, p.ten_phong, g.so_thu_tu AS so_giuong,
            pt.ten AS phong_tro_ten
       FROM nhac_dua_don n
       JOIN cong_nhan cn ON cn.id = n.cong_nhan_id AND cn.deleted_at IS NULL
       LEFT JOIN cong_ty ct ON ct.id = COALESCE(n.cong_ty_id, cn.cong_ty_id)
       LEFT JOIN thue_phong tp ON tp.cong_nhan_id = cn.id AND tp.ngay_ra IS NULL
       LEFT JOIN giuong g      ON g.id = tp.giuong_id
       LEFT JOIN phong p       ON p.id = g.phong_id
       LEFT JOIN ky_tuc_xa k   ON k.id = p.ktx_id
       LEFT JOIN thue_phong_tro tpt ON tpt.cong_nhan_id = cn.id AND tpt.ngay_ra IS NULL
       LEFT JOIN phong_tro pt  ON pt.id = tpt.phong_tro_id
      WHERE n.ngay = $1
        AND ($2::boolean = FALSE OR n.trang_thai = 'cho')
      ORDER BY (n.trang_thai = 'cho') DESC, k.ten NULLS LAST, p.ten_phong NULLS LAST, cn.ho_ten`,
    [ngay, chiDangCho],
  );
  return result.rows;
}

async function tao({ congNhanId, ngay, congTyId = null, ghiChu = null, userId = null }) {
  const cn = await db.query(
    `SELECT id FROM cong_nhan WHERE id = $1 AND deleted_at IS NULL`, [congNhanId],
  );
  if (!cn.rows[0]) {
    const e = new Error('Không tìm thấy công nhân');
    e.statusCode = 404; e.code = 'NOT_FOUND';
    throw e;
  }
  // Đã có (kể cả đã huỷ) thì mở lại thay vì báo trùng
  const result = await db.query(
    `INSERT INTO nhac_dua_don (cong_nhan_id, loai, ngay, cong_ty_id, ghi_chu, nguon, created_by)
     VALUES ($1, 'phong_van', $2, $3, $4, 'thu_cong', $5)
     ON CONFLICT (cong_nhan_id, loai, ngay) DO UPDATE
       SET trang_thai = 'cho',
           cong_ty_id = COALESCE(EXCLUDED.cong_ty_id, nhac_dua_don.cong_ty_id),
           ghi_chu    = COALESCE(EXCLUDED.ghi_chu, nhac_dua_don.ghi_chu)
     RETURNING *`,
    [congNhanId, ngay, congTyId, ghiChu, userId],
  );
  return result.rows[0];
}

async function capNhat(id, data) {
  const allowed = ['ngay', 'cong_ty_id', 'trang_thai', 'ghi_chu'];
  const fields = [], params = [];
  for (const f of allowed) {
    if (f in data) { params.push(data[f]); fields.push(`${f} = $${params.length}`); }
  }
  if (!fields.length) return null;
  params.push(id);
  const result = await db.query(
    `UPDATE nhac_dua_don SET ${fields.join(', ')} WHERE id = $${params.length} RETURNING *`,
    params,
  );
  return result.rows[0] || null;
}

// Đánh dấu đã gửi nhắc của 1 ngày. Trả true nếu lần này "giành" được quyền gửi
// (chống gửi 2 lần khi server khởi động lại hoặc chạy nhiều bản cùng lúc).
async function giuQuyenGui(ngay) {
  const r = await db.query(
    `INSERT INTO nhac_dua_don_da_gui (ngay) VALUES ($1)
     ON CONFLICT (ngay) DO NOTHING RETURNING ngay`,
    [ngay],
  );
  return r.rows.length > 0;
}

async function ghiKetQuaGui(ngay, soNguoi, soThietBi) {
  await db.query(
    `UPDATE nhac_dua_don_da_gui SET so_nguoi = $2, so_thiet_bi = $3 WHERE ngay = $1`,
    [ngay, soNguoi, soThietBi],
  );
}

module.exports = {
  TRANG_THAI_CAN_PHONG_VAN,
  themTuXepPhong, danhSachTheoNgay, tao, capNhat, giuQuyenGui, ghiKetQuaGui,
};

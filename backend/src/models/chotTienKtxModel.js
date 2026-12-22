/**
 * Chốt tiền KTX khi công nhân nghỉ: tiền phòng + điện nước của tháng họ nghỉ,
 * từ đầu tháng (hoặc ngày vào) tới ngày trả phòng, cùng quy tắc với báo cáo tháng
 * (utils/tinhTienKtx.js). Tháng trước đó vẫn nằm trong báo cáo hàng tháng như cũ.
 *
 * Điện nước chỉ biết khi đã nhập hoá đơn tháng đó. Chưa có hoá đơn → điện nước = 0,
 * thieu_hoa_don = TRUE, và tự tính lại khi hoá đơn của phòng được lưu.
 */
const db = require('../utils/db');
const { tinhTienPhong, kyThang, tienDienNuoc } = require('../utils/tinhTienKtx');

const isoDate = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

/** Tính (không lưu) tiền KTX tháng của 1 công nhân, chốt tới ngày ra của lượt ở cuối cùng. */
async function tinhChotTien(congNhanId, exec = db) {
  const cuoi = await exec.query(
    `SELECT ngay_ra FROM thue_phong
      WHERE cong_nhan_id = $1 AND ngay_ra IS NOT NULL
      ORDER BY ngay_ra DESC, id DESC LIMIT 1`,
    [congNhanId],
  );
  if (!cuoi.rows[0]) return null;
  // Còn đang ở KTX (lượt mở) → chưa phải lúc chốt
  const mo = await exec.query(
    `SELECT 1 FROM thue_phong WHERE cong_nhan_id = $1 AND ngay_ra IS NULL LIMIT 1`, [congNhanId],
  );
  if (mo.rows[0]) return null;

  const ngayRa = isoDate(cuoi.rows[0].ngay_ra);
  const [nam, thang] = ngayRa.split('-').map(Number);
  const { startISO, endISO } = kyThang(thang, nam);

  // Các phòng công nhân này ở trong tháng nghỉ (có thể >1 nếu đã chuyển phòng)
  const cuaToi = await exec.query(
    `SELECT tp.id, g.phong_id
       FROM thue_phong tp JOIN giuong g ON g.id = tp.giuong_id
      WHERE tp.cong_nhan_id = $1 AND tp.ngay_vao <= $3 AND tp.ngay_ra >= $2
      ORDER BY tp.ngay_vao`,
    [congNhanId, startISO, ngayRa],
  );
  const phongIds = [...new Set(cuaToi.rows.map((r) => r.phong_id))];
  const thuePhongCuaToi = new Set(cuaToi.rows.map((r) => r.id));

  const chiTiet = [];
  let thieuHoaDon = false;
  for (const phongId of phongIds) {
    const ph = await exec.query(
      `SELECT p.id, p.ten_phong, p.tien_phong, p.cach_tinh_tien, k.ten AS ktx_ten
         FROM phong p JOIN ky_tuc_xa k ON k.id = p.ktx_id WHERE p.id = $1`,
      [phongId],
    );
    const phong = ph.rows[0];
    const hd = await exec.query(
      `SELECT * FROM hoa_don_ktx WHERE phong_id = $1 AND thang = $2 AND nam = $3`,
      [phongId, thang, nam],
    );
    const h = hd.rows[0] || null;
    if (!h) thieuHoaDon = true;

    // Mọi người ở phòng này trong tháng (cùng tập với báo cáo tháng), cộng chính
    // công nhân đang chốt dù hồ sơ đã bị xoá mềm.
    const occ = await exec.query(
      `SELECT tp.id, tp.ngay_vao, tp.ngay_ra
         FROM thue_phong tp
         JOIN giuong g ON g.id = tp.giuong_id
         JOIN cong_nhan cn ON cn.id = tp.cong_nhan_id
        WHERE g.phong_id = $1 AND tp.ngay_vao <= $3
          AND (tp.ngay_ra IS NULL OR tp.ngay_ra >= $2)
          AND (cn.deleted_at IS NULL OR cn.id = $4)
        ORDER BY tp.id`,
      [phongId, startISO, endISO, congNhanId],
    );
    const cachTinh = phong.cach_tinh_tien || 'theo_phong';
    const tien = tinhTienPhong({
      cachTinh,
      giaPhong: h ? Number(h.tien_phong) : Number(phong.tien_phong || 0),
      ...tienDienNuoc(h),
      occupants: occ.rows,
      startISO,
      endISO,
    });
    occ.rows.forEach((o, i) => {
      if (!thuePhongCuaToi.has(o.id)) return;
      chiTiet.push({
        thue_phong_id: o.id, phong_id: phong.id, ten_phong: phong.ten_phong,
        ktx_ten: phong.ktx_ten, cach_tinh_tien: cachTinh, co_hoa_don: !!h,
        ...tien[i],
      });
    });
  }

  const cong = (k) => chiTiet.reduce((s, r) => s + r[k], 0);
  return {
    cong_nhan_id: congNhanId, thang, nam, ngay_ra: ngayRa,
    so_ngay: cong('so_ngay'), tien_phong: cong('tien_phong'),
    tien_dien: cong('tien_dien'), tien_nuoc: cong('tien_nuoc'), tong: cong('tong'),
    thieu_hoa_don: thieuHoaDon, chi_tiet: chiTiet,
  };
}

/** Tính và lưu (ghi đè bản chốt cùng tháng nếu có). Trả null nếu chưa có gì để chốt. */
async function chotTien(congNhanId, exec = db) {
  const kq = await tinhChotTien(congNhanId, exec);
  if (!kq) return null;
  const r = await exec.query(
    `INSERT INTO chot_tien_ktx
       (cong_nhan_id, thang, nam, ngay_ra, so_ngay, tien_phong, tien_dien, tien_nuoc,
        tong, thieu_hoa_don, chi_tiet)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)
     ON CONFLICT (cong_nhan_id, thang, nam) DO UPDATE SET
       ngay_ra = EXCLUDED.ngay_ra, so_ngay = EXCLUDED.so_ngay,
       tien_phong = EXCLUDED.tien_phong, tien_dien = EXCLUDED.tien_dien,
       tien_nuoc = EXCLUDED.tien_nuoc, tong = EXCLUDED.tong,
       thieu_hoa_don = EXCLUDED.thieu_hoa_don, chi_tiet = EXCLUDED.chi_tiet
     RETURNING *`,
    [kq.cong_nhan_id, kq.thang, kq.nam, kq.ngay_ra, kq.so_ngay, kq.tien_phong,
     kq.tien_dien, kq.tien_nuoc, kq.tong, kq.thieu_hoa_don, JSON.stringify(kq.chi_tiet)],
  );
  return r.rows[0];
}

/**
 * Chốt tiền nhưng không bao giờ làm hỏng việc đang làm dở.
 * Trong transaction, một câu SQL lỗi làm cả transaction bị huỷ và COMMIT sau đó
 * lặng lẽ thành ROLLBACK (mất luôn việc trả phòng / báo nghỉ). Vì vậy bọc trong
 * SAVEPOINT: lỗi chỉ huỷ phần chốt tiền, ghi log, người dùng bấm "Tính lại" sau.
 */
async function chotTienAnToan(congNhanId, exec = db) {
  const trongTx = exec !== db;
  if (trongTx) await exec.query('SAVEPOINT chot_tien_ktx');
  try {
    const r = await chotTien(congNhanId, exec);
    if (trongTx) await exec.query('RELEASE SAVEPOINT chot_tien_ktx');
    return r;
  } catch (err) {
    if (trongTx) await exec.query('ROLLBACK TO SAVEPOINT chot_tien_ktx');
    console.warn(`[ktx] Không chốt được tiền KTX cho công nhân ${congNhanId}:`, err.message);
    return null;
  }
}

/** Sau khi lưu hoá đơn 1 phòng-tháng: tính lại các bản chốt có dính phòng đó. */
async function tinhLaiTheoPhongThang(phongId, thang, nam, exec = db) {
  const ds = await exec.query(
    `SELECT cong_nhan_id FROM chot_tien_ktx
      WHERE thang = $1 AND nam = $2 AND chi_tiet @> $3::jsonb`,
    [thang, nam, JSON.stringify([{ phong_id: phongId }])],
  );
  for (const r of ds.rows) await chotTien(r.cong_nhan_id, exec);
  return ds.rows.length;
}

/** Danh sách bản chốt của 1 tháng (kèm tên, số điện thoại để liên hệ thu tiền). */
async function danhSachThang(thang, nam) {
  const r = await db.query(
    `SELECT c.*, cn.ho_ten, cn.so_dien_thoai, cn.cccd
       FROM chot_tien_ktx c JOIN cong_nhan cn ON cn.id = c.cong_nhan_id
      WHERE c.thang = $1 AND c.nam = $2
      ORDER BY c.ngay_ra DESC, cn.ho_ten`,
    [thang, nam],
  );
  return r.rows;
}

async function theoCongNhan(congNhanId) {
  const r = await db.query(
    `SELECT * FROM chot_tien_ktx WHERE cong_nhan_id = $1 ORDER BY nam DESC, thang DESC`,
    [congNhanId],
  );
  return r.rows;
}

module.exports = {
  chotTienAnToan, tinhChotTien, chotTien, tinhLaiTheoPhongThang, danhSachThang, theoCongNhan };

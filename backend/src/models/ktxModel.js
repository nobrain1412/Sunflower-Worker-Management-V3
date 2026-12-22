/**
 * KTX model — ky_tuc_xa, phong, giuong, thue_phong, hoa_don_ktx
 */
const db = require('../utils/db');
const { toIso, timChongLanNoiO, timChongLanGiuong, loiChongLan } = require('./noiOChungModel');
const nhacDuaDonModel = require('./nhacDuaDonModel');
const chotTienKtxModel = require('./chotTienKtxModel');
const { tinhTienPhong, kyThang, tienDienNuoc } = require('../utils/tinhTienKtx');

// ─── KY_TUC_XA ────────────────────────────────────────────
async function findAllKtx() {
  const result = await db.query(
    `SELECT k.*,
            COUNT(DISTINCT p.id) AS so_phong,
            COUNT(DISTINCT g.id) AS so_giuong
     FROM ky_tuc_xa k
     LEFT JOIN phong p   ON p.ktx_id = k.id AND p.active = TRUE
     LEFT JOIN giuong g  ON g.phong_id = p.id
     WHERE k.active = TRUE
     GROUP BY k.id
     ORDER BY k.ten`,
  );
  return result.rows;
}

async function findKtxById(id) {
  const result = await db.query(`SELECT * FROM ky_tuc_xa WHERE id = $1`, [id]);
  return result.rows[0] || null;
}

async function createKtx(data) {
  const result = await db.query(
    `INSERT INTO ky_tuc_xa (ten, dia_chi, ghi_chu, media_urls)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [data.ten, data.dia_chi ?? null, data.ghi_chu ?? null, JSON.stringify(data.media_urls ?? [])],
  );
  return result.rows[0];
}

async function updateKtx(id, data) {
  const allowed = ['ten', 'dia_chi', 'ghi_chu', 'media_urls', 'active'];
  const fields = [], params = [];
  for (const f of allowed) {
    if (f in data) {
      params.push(f === 'media_urls' ? JSON.stringify(data[f] ?? []) : data[f]);
      fields.push(`${f} = $${params.length}`);
    }
  }
  if (!fields.length) return null;
  params.push(id);
  const result = await db.query(
    `UPDATE ky_tuc_xa SET ${fields.join(', ')} WHERE id = $${params.length} RETURNING *`,
    params,
  );
  return result.rows[0] || null;
}

// ─── PHONG ────────────────────────────────────────────────
async function findPhongByKtx(ktxId) {
  const result = await db.query(
    `SELECT p.*,
            COUNT(g.id) AS so_giuong_thuc,
            SUM(CASE WHEN tp.ngay_ra IS NULL AND tp.id IS NOT NULL THEN 1 ELSE 0 END) AS so_dang_o
     FROM phong p
     LEFT JOIN giuong g  ON g.phong_id = p.id
     LEFT JOIN thue_phong tp ON tp.giuong_id = g.id AND tp.ngay_ra IS NULL
     WHERE p.ktx_id = $1 AND p.active = TRUE
     GROUP BY p.id
     -- Phòng còn giường trống lên trước (nhiều giường trống trước), rồi tầng/tên
     ORDER BY GREATEST(p.suc_chua - COUNT(tp.id), 0) DESC, p.tang, p.ten_phong`,
    [ktxId],
  );
  return result.rows;
}

async function findPhongById(id) {
  const result = await db.query(`SELECT * FROM phong WHERE id = $1`, [id]);
  return result.rows[0] || null;
}

async function createPhong(data) {
  // Bảng phong có UNIQUE(ktx_id, ten_phong) trên toàn bảng (kể cả phòng đã xoá mềm).
  // Nếu đã tồn tại phòng cùng tên:
  //   - đang active  → báo lỗi trùng tên
  //   - đã xoá mềm   → BỎ soft delete (active = TRUE) + cập nhật lại thông tin
  const existed = await db.query(
    `SELECT * FROM phong WHERE ktx_id = $1 AND ten_phong = $2`,
    [data.ktx_id, data.ten_phong],
  );
  if (existed.rows[0]) {
    const cu = existed.rows[0];
    if (cu.active) {
      const err = new Error(`Phòng "${data.ten_phong}" đã tồn tại trong khu KTX này`);
      err.statusCode = 400; err.code = 'PHONG_DUPLICATE';
      throw err;
    }
    // Khôi phục phòng đã xoá mềm với thông tin mới
    const sucChua = data.suc_chua ?? cu.suc_chua;
    const reactivated = await db.query(
      `UPDATE phong
          SET active = TRUE, tang = $2, suc_chua = $3, tien_phong = $4, ghi_chu = $5,
              cach_tinh_tien = $6
        WHERE id = $1 RETURNING *`,
      [cu.id, data.tang ?? cu.tang, sucChua, data.tien_phong ?? 0, data.ghi_chu ?? null,
       data.cach_tinh_tien ?? cu.cach_tinh_tien ?? 'theo_phong'],
    );
    const phong = reactivated.rows[0];
    // Đảm bảo đủ giường theo sức chứa (giữ giường cũ, chỉ thêm số còn thiếu)
    const g = await db.query(`SELECT so_thu_tu FROM giuong WHERE phong_id = $1`, [phong.id]);
    const have = new Set(g.rows.map((r) => r.so_thu_tu));
    for (let i = 1; i <= sucChua; i++) {
      if (!have.has(i)) {
        await db.query(`INSERT INTO giuong (phong_id, so_thu_tu) VALUES ($1,$2)`, [phong.id, i]);
      }
    }
    return phong;
  }

  const result = await db.query(
    `INSERT INTO phong (ktx_id, ten_phong, tang, suc_chua, tien_phong, ghi_chu, cach_tinh_tien)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [data.ktx_id, data.ten_phong, data.tang ?? 1, data.suc_chua ?? 6,
     data.tien_phong ?? 0, data.ghi_chu ?? null, data.cach_tinh_tien ?? 'theo_phong'],
  );
  // Tự động tạo giường theo sức chứa
  const phong = result.rows[0];
  for (let i = 1; i <= phong.suc_chua; i++) {
    await db.query(
      `INSERT INTO giuong (phong_id, so_thu_tu) VALUES ($1, $2)`,
      [phong.id, i],
    );
  }
  return phong;
}

async function updatePhong(id, data) {
  const allowed = ['ten_phong', 'tang', 'suc_chua', 'tien_phong', 'cach_tinh_tien', 'ghi_chu', 'active'];
  const fields = [], params = [];
  for (const f of allowed) {
    if (f in data) { params.push(data[f]); fields.push(`${f} = $${params.length}`); }
  }
  if (!fields.length) return null;
  params.push(id);
  const result = await db.query(
    `UPDATE phong SET ${fields.join(', ')} WHERE id = $${params.length} RETURNING *`,
    params,
  );
  const phong = result.rows[0] || null;
  // Nếu tăng sức chứa → tự thêm giường còn thiếu (giữ nguyên giường/người hiện có)
  if (phong && 'suc_chua' in data) {
    const g = await db.query(`SELECT so_thu_tu FROM giuong WHERE phong_id = $1`, [phong.id]);
    const have = new Set(g.rows.map((r) => r.so_thu_tu));
    for (let i = 1; i <= phong.suc_chua; i++) {
      if (!have.has(i)) {
        await db.query(`INSERT INTO giuong (phong_id, so_thu_tu) VALUES ($1,$2)`, [phong.id, i]);
      }
    }
  }
  return phong;
}

// Xoá mềm phòng. Nếu phòng đang có người ở: đóng bản ghi thuê + chuyển những
// người đó về trạng thái "chưa có phòng" (không có chỗ ở).
async function deletePhong(id) {
  const today = new Date().toISOString().slice(0, 10);
  return db.withTransaction(async (client) => {
    // Lấy danh sách người đang ở (thue_phong còn mở) thuộc các giường của phòng này
    const occ = await client.query(
      `SELECT tp.id AS thue_phong_id, tp.cong_nhan_id
         FROM thue_phong tp
         JOIN giuong g ON g.id = tp.giuong_id
        WHERE g.phong_id = $1 AND tp.ngay_ra IS NULL`,
      [id],
    );

    for (const row of occ.rows) {
      // Đóng bản ghi thuê phòng. Lượt có ngày vào ở tương lai thì chốt ra đúng
      // ngày vào, để không sinh bản ghi ngày ra < ngày vào.
      await client.query(
        `UPDATE thue_phong SET ngay_ra = GREATEST(ngay_vao, $1::date)
          WHERE id = $2 AND ngay_ra IS NULL`,
        [today, row.thue_phong_id],
      );
      // Nếu không còn chỗ ở nào khác (KTX/phòng trọ) → về 'chua_co_phong'
      const stillKtx = await client.query(
        `SELECT 1 FROM thue_phong WHERE cong_nhan_id = $1 AND ngay_ra IS NULL LIMIT 1`,
        [row.cong_nhan_id],
      );
      const inTro = await client.query(
        `SELECT 1 FROM thue_phong_tro WHERE cong_nhan_id = $1 AND ngay_ra IS NULL LIMIT 1`,
        [row.cong_nhan_id],
      );
      if (!stillKtx.rows.length && !inTro.rows.length) {
        await client.query(
          `UPDATE cong_nhan SET trang_thai_noi_o = 'chua_co_phong' WHERE id = $1`,
          [row.cong_nhan_id],
        );
      }
    }

    const result = await client.query(
      `UPDATE phong SET active = FALSE WHERE id = $1 RETURNING id`, [id],
    );
    return result.rows[0] || null;
  });
}

// ─── GIUONG: sửa thông tin giường (số thứ tự, ghi chú) ─────
async function updateGiuong(id, data) {
  const allowed = ['so_thu_tu', 'ghi_chu'];
  const fields = [], params = [];
  for (const f of allowed) {
    if (f in data) { params.push(data[f]); fields.push(`${f} = $${params.length}`); }
  }
  if (!fields.length) return findGiuongById(id);
  params.push(id);
  const result = await db.query(
    `UPDATE giuong SET ${fields.join(', ')} WHERE id = $${params.length} RETURNING *`,
    params,
  );
  return result.rows[0] || null;
}

async function findGiuongById(id) {
  const result = await db.query(`SELECT * FROM giuong WHERE id = $1`, [id]);
  return result.rows[0] || null;
}

// ─── GIUONG (với chi tiết người đang ở) ────────────────────
async function findGiuongByPhong(phongId) {
  const result = await db.query(
    `SELECT g.*,
            tp.id       AS thue_phong_id,
            tp.ngay_vao,
            tp.ngay_ra,
            cn.id       AS cong_nhan_id,
            cn.ho_ten   AS cong_nhan_ten,
            cn.ho_so_tam
     FROM giuong g
     LEFT JOIN thue_phong tp ON tp.giuong_id = g.id AND tp.ngay_ra IS NULL
     LEFT JOIN cong_nhan  cn ON cn.id = tp.cong_nhan_id
     WHERE g.phong_id = $1
     ORDER BY g.so_thu_tu`,
    [phongId],
  );
  return result.rows;
}

// ─── THUE_PHONG ────────────────────────────────────────────
function loiKtx(statusCode, code, message) {
  const e = new Error(message);
  e.statusCode = statusCode;
  e.code = code;
  return e;
}

const ddmmyyyy = (iso) => iso.split('-').reverse().join('/');

// Hai unique index của migration 035 là chốt chặn cuối khi hai thao tác chạy
// song song: đổi lỗi trùng khoá của Postgres thành thông báo dễ hiểu.
function doiLoiTrungThuePhong(err) {
  if (err && err.code === '23505') {
    if (err.constraint === 'uq_thue_phong_giuong_dang_o') {
      return loiKtx(400, 'GIUONG_OCCUPIED', 'Giường đã có người ở');
    }
    if (err.constraint === 'uq_thue_phong_cn_dang_o') {
      return loiKtx(400, 'DANG_O_KTX', 'Công nhân đang ở một giường KTX khác');
    }
  }
  return err;
}

// Khoá giường + phòng (FOR UPDATE) rồi kiểm tra giường còn nhận được người từ
// ngayVao: phòng/khu còn hoạt động, phòng chưa đủ sức chứa, giường trống và
// không vướng lượt ở nào khác trên giường. Khoá phòng để hai người xếp vào hai
// giường khác nhau cùng phòng không vượt sức chứa.
async function khoaVaKiemTraGiuong(client, giuongId, ngayVao, { giuongDangO = null } = {}) {
  const g = await client.query(
    `SELECT g.id, g.phong_id, p.suc_chua, p.active AS phong_active, k.active AS ktx_active
       FROM giuong g
       JOIN phong p     ON p.id = g.phong_id
       JOIN ky_tuc_xa k ON k.id = p.ktx_id
      WHERE g.id = $1
      FOR UPDATE OF g, p`,
    [giuongId],
  );
  const giuong = g.rows[0];
  if (!giuong) throw loiKtx(404, 'NOT_FOUND', 'Không tìm thấy giường');
  if (!giuong.phong_active || !giuong.ktx_active) {
    throw loiKtx(400, 'PHONG_INACTIVE', 'Phòng hoặc khu KTX này đã ngừng hoạt động');
  }

  const dangO = await client.query(
    `SELECT tp.giuong_id
       FROM thue_phong tp
       JOIN giuong g2 ON g2.id = tp.giuong_id
      WHERE g2.phong_id = $1 AND tp.ngay_ra IS NULL`,
    [giuong.phong_id],
  );
  if (dangO.rows.some((r) => r.giuong_id === giuong.id)) {
    throw loiKtx(400, 'GIUONG_OCCUPIED', 'Giường đã có người ở');
  }
  // Chuyển giường trong cùng phòng thì chính người đó không làm phòng đông thêm
  const soNguoi = dangO.rows.filter((r) => r.giuong_id !== giuongDangO).length;
  if (soNguoi >= giuong.suc_chua) {
    throw loiKtx(400, 'PHONG_DAY', `Phòng đã đủ ${giuong.suc_chua} người theo sức chứa`);
  }

  const trungGiuong = await timChongLanGiuong({ giuongId, ngayVao }, client);
  if (trungGiuong) {
    throw loiChongLan(`Giường này đã có ${trungGiuong.cong_nhan_ten} ở trong khoảng thời gian đó`);
  }
  return giuong;
}

async function xepGiuong(congNhanId, giuongId, ngayVao) {
  try {
    return await db.withTransaction((client) => xepGiuongTrongGiaoDich(client, congNhanId, giuongId, ngayVao));
  } catch (err) {
    throw doiLoiTrungThuePhong(err);
  }
}

// Phần thân của xếp giường, chạy trong transaction có sẵn (dùng chung với thêm hồ sơ tạm)
async function xepGiuongTrongGiaoDich(client, congNhanId, giuongId, ngayVao) {
  // Khoá công nhân trước, giường sau (cùng thứ tự với chuyenPhong) để tránh deadlock
  const cn = await client.query(
    `SELECT id, trang_thai, trang_thai_noi_o
       FROM cong_nhan WHERE id = $1 AND deleted_at IS NULL
      FOR UPDATE`,
    [congNhanId],
  );
  if (!cn.rows[0]) throw loiKtx(404, 'NOT_FOUND', 'Không tìm thấy công nhân');
  if (cn.rows[0].trang_thai === 'nghi_viec') {
    throw loiKtx(400, 'DA_NGHI_VIEC', 'Công nhân đã nghỉ việc, không xếp vào KTX được');
  }
  if (cn.rows[0].trang_thai_noi_o !== 'chua_co_phong') {
    throw loiKtx(400, 'INVALID_TRANG_THAI_NOI_O',
      'Chỉ được xếp phòng cho công nhân có trạng thái "chưa có phòng"');
  }

  // Trạng thái nơi ở có thể lệch với dữ liệu thật (sửa tay ở hồ sơ). Trước đây
  // code âm thầm đóng lượt cũ; giờ báo lỗi để người dùng dùng "Chuyển phòng".
  const dangOKtx = await client.query(
    `SELECT 1 FROM thue_phong WHERE cong_nhan_id = $1 AND ngay_ra IS NULL LIMIT 1`,
    [congNhanId],
  );
  if (dangOKtx.rows.length) {
    throw loiKtx(400, 'DANG_O_KTX', 'Công nhân đang ở KTX, hãy dùng "Chuyển phòng"');
  }
  const dangOTro = await client.query(
    `SELECT 1 FROM thue_phong_tro WHERE cong_nhan_id = $1 AND ngay_ra IS NULL LIMIT 1`,
    [congNhanId],
  );
  if (dangOTro.rows.length) {
    throw loiKtx(400, 'DANG_O_PHONG_TRO', 'Công nhân đang ở phòng trọ, hãy trả phòng trọ trước');
  }

  // Không cho ngày vào rơi vào khoảng một lượt ở cũ (KTX hoặc phòng trọ)
  const trung = await timChongLanNoiO({ congNhanId, ngayVao }, client);
  if (trung) {
    const noi = trung.nguon === 'ktx' ? 'KTX' : 'phòng trọ';
    const ra = toIso(trung.ngay_ra);
    throw loiChongLan(
      `Ngày vào trùng với lượt ở ${noi} trước của công nhân (${trung.mo_ta}`
      + `${ra ? `, ra ngày ${ddmmyyyy(ra)}` : ''}). Chọn ngày vào sau ngày ra.`,
    );
  }

  await khoaVaKiemTraGiuong(client, giuongId, ngayVao);

  const result = await client.query(
    `INSERT INTO thue_phong (cong_nhan_id, giuong_id, ngay_vao)
     VALUES ($1,$2,$3) RETURNING *`,
    [congNhanId, giuongId, ngayVao],
  );
  await client.query(
    `UPDATE cong_nhan SET trang_thai_noi_o = 'ktx' WHERE id = $1`,
    [congNhanId],
  );
  // Người mới được xếp phòng → vào danh sách đưa đi phỏng vấn ngày hôm sau
  const nhac = await nhacDuaDonModel.themTuXepPhong(client, {
    congNhanId, ngayVao, trangThai: cn.rows[0].trang_thai,
  });
  return { ...result.rows[0], nhac_dua_don: nhac };
}

// Sửa ngày vào của 1 lượt ở KTX (kể cả lượt đã trả phòng) — dùng khi nhập sai ngày.
// Ngày vào quyết định số ngày ở, mà tiền điện/nước/phòng chia theo số ngày → phải
// chặn các giá trị làm hỏng dữ liệu thay vì để hoá đơn tính sai âm thầm.
async function suaNgayVaoThuePhong(thuePhongId, ngayVao) {
  const cur = await db.query(`SELECT * FROM thue_phong WHERE id = $1`, [thuePhongId]);
  const rec = cur.rows[0];
  if (!rec) return null;

  const ngayRa = toIso(rec.ngay_ra);
  if (ngayRa && ngayVao > ngayRa) {
    throw loiChongLan(`Ngày vào không được sau ngày ra (${ngayRa.split('-').reverse().join('/')})`);
  }

  const trung = await timChongLanNoiO({
    congNhanId: rec.cong_nhan_id, ngayVao, ngayRa, boQuaKtxId: thuePhongId,
  });
  if (trung) {
    const noi = trung.nguon === 'ktx' ? 'KTX' : 'phòng trọ';
    throw loiChongLan(
      `Khoảng thời gian này trùng với lượt ở ${noi} khác của công nhân (${trung.mo_ta}, `
      + `từ ${toIso(trung.ngay_vao)}${trung.ngay_ra ? ` đến ${toIso(trung.ngay_ra)}` : ' đến nay'})`,
    );
  }

  const trungGiuong = await timChongLanGiuong({
    giuongId: rec.giuong_id, ngayVao, ngayRa, boQuaThuePhongId: thuePhongId,
  });
  if (trungGiuong) {
    throw loiChongLan(
      `Giường này đã có ${trungGiuong.cong_nhan_ten} ở trong khoảng thời gian đó`,
    );
  }

  const result = await db.query(
    `UPDATE thue_phong SET ngay_vao = $1 WHERE id = $2 RETURNING *`,
    [ngayVao, thuePhongId],
  );
  return result.rows[0] || null;
}

// Hết 1 lượt ở (trả phòng hoặc gỡ): nếu CN không còn chỗ ở nào đang mở — kể cả
// bên phòng trọ — thì đưa về "chưa có phòng".
async function dongBoTrangThaiNoiO(congNhanId, exec = db) {
  const conKtx = await exec.query(
    `SELECT 1 FROM thue_phong WHERE cong_nhan_id = $1 AND ngay_ra IS NULL LIMIT 1`,
    [congNhanId],
  );
  const conTro = await exec.query(
    `SELECT 1 FROM thue_phong_tro WHERE cong_nhan_id = $1 AND ngay_ra IS NULL LIMIT 1`,
    [congNhanId],
  );
  if (!conKtx.rows.length && !conTro.rows.length) {
    await exec.query(
      `UPDATE cong_nhan SET trang_thai_noi_o = 'chua_co_phong' WHERE id = $1`,
      [congNhanId],
    );
  }
}

async function traPhong(thuephongId, ngayRa) {
  return db.withTransaction(async (client) => {
    const cur = await client.query(
      `SELECT * FROM thue_phong WHERE id = $1 AND ngay_ra IS NULL FOR UPDATE`,
      [thuephongId],
    );
    const rec = cur.rows[0];
    if (!rec) return null;
    const ngayVao = toIso(rec.ngay_vao);
    if (ngayRa < ngayVao) {
      throw loiKtx(400, 'NGAY_RA_TRUOC_NGAY_VAO',
        `Ngày ra không được trước ngày vào (${ddmmyyyy(ngayVao)})`);
    }
    const result = await client.query(
      `UPDATE thue_phong SET ngay_ra = $1 WHERE id = $2 RETURNING *`,
      [ngayRa, thuephongId],
    );
    await dongBoTrangThaiNoiO(rec.cong_nhan_id, client);
    // Rời KTX → chốt luôn tiền KTX của tháng đó (không chặn trả phòng nếu lỗi)
    const chotTien = await chotTienKtxModel.chotTienAnToan(rec.cong_nhan_id, client);
    return { ...result.rows[0], chot_tien: chotTien };
  });
}

// Công nhân nghỉ việc / bị xoá: đóng mọi lượt ở đang mở (KTX và phòng trọ) để
// giường, phòng được giải phóng và họ thôi bị chia tiền điện nước.
// Ngày ra = ngày nghỉ việc (hoặc hôm nay nếu chưa có), không sớm hơn ngày vào.
// @param ids  mảng id công nhân
// @param ngayRa 'YYYY-MM-DD' | null — null thì lấy ngay_nghi_viec của từng người
async function dongLuotOKtxKhiNghi(ids, ngayRa = null, exec = db) {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const result = await exec.query(
    `UPDATE thue_phong tp
        SET ngay_ra = GREATEST(tp.ngay_vao, COALESCE($2::date, cn.ngay_nghi_viec, CURRENT_DATE))
       FROM cong_nhan cn
      WHERE cn.id = tp.cong_nhan_id
        AND tp.cong_nhan_id = ANY($1::int[])
        AND tp.ngay_ra IS NULL
      RETURNING tp.*`,
    [ids, ngayRa],
  );
  const tro = await exec.query(
    `UPDATE thue_phong_tro tpt
        SET ngay_ra = GREATEST(tpt.ngay_vao, COALESCE($2::date, cn.ngay_nghi_viec, CURRENT_DATE))
       FROM cong_nhan cn
      WHERE cn.id = tpt.cong_nhan_id
        AND tpt.cong_nhan_id = ANY($1::int[])
        AND tpt.ngay_ra IS NULL
      RETURNING tpt.cong_nhan_id`,
    [ids, ngayRa],
  );
  const roiKtx = [...new Set(result.rows.map((r) => r.cong_nhan_id))];
  const daDong = [...new Set([...roiKtx, ...tro.rows.map((r) => r.cong_nhan_id)])];
  for (const id of daDong) {
    await dongBoTrangThaiNoiO(id, exec);
  }
  // Chốt tiền KTX tháng nghỉ cho từng người vừa trả giường KTX. Lỗi khi chốt
  // tiền không được chặn việc báo nghỉ: ghi log, người dùng bấm "Tính lại" sau.
  for (const id of roiKtx) {
    await chotTienKtxModel.chotTienAnToan(id, exec);
  }
  return result.rows;
}

// Gỡ hẳn 1 lượt ở xếp nhầm giường: XOÁ bản ghi, khác "trả phòng" (giữ lịch sử
// để tính tiền). Chỉ gỡ được lượt ĐANG ở — lượt đã trả phòng là dữ liệu tính
// tiền của tháng trước, xoá đi sẽ làm hoá đơn cũ lệch.
// Không bảng nào tham chiếu thue_phong nên DELETE không vướng khoá ngoại.
async function xoaThuePhong(thuePhongId) {
  return db.withTransaction(async (client) => {
    const cur = await client.query(`SELECT * FROM thue_phong WHERE id = $1`, [thuePhongId]);
    const rec = cur.rows[0];
    if (!rec) return null;
    if (rec.ngay_ra) {
      const e = new Error('Chỉ gỡ được công nhân đang ở. Lượt đã trả phòng là lịch sử tính tiền.');
      e.statusCode = 400;
      e.code = 'ALREADY_CHECKED_OUT';
      throw e;
    }
    await client.query(`DELETE FROM thue_phong WHERE id = $1`, [thuePhongId]);
    await dongBoTrangThaiNoiO(rec.cong_nhan_id, client);
    return rec;
  });
}

async function findThuephongByCongNhan(congNhanId) {
  const result = await db.query(
    `SELECT tp.*, g.so_thu_tu, p.ten_phong, k.ten AS ktx_ten
     FROM thue_phong tp
     JOIN giuong g ON g.id = tp.giuong_id
     JOIN phong p  ON p.id = g.phong_id
     JOIN ky_tuc_xa k ON k.id = p.ktx_id
     WHERE tp.cong_nhan_id = $1
     ORDER BY tp.ngay_vao DESC`,
    [congNhanId],
  );
  return result.rows;
}

async function findUngVienXepPhong({ search, limit = 100 }) {
  const params = [];
  const conditions = [
    `cn.deleted_at IS NULL`,
    `cn.trang_thai IN ('dang_lam', 'moi_vao')`,
    `cn.trang_thai_noi_o = 'chua_co_phong'`,
    `NOT EXISTS (
      SELECT 1 FROM thue_phong tp
      WHERE tp.cong_nhan_id = cn.id AND tp.ngay_ra IS NULL
    )`,
    `NOT EXISTS (
      SELECT 1 FROM thue_phong_tro tpt
      WHERE tpt.cong_nhan_id = cn.id AND tpt.ngay_ra IS NULL
    )`,
  ];

  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(
      cn.ho_ten ILIKE $${params.length}
      OR cn.cccd ILIKE $${params.length}
      OR cn.so_dien_thoai ILIKE $${params.length}
    )`);
  }

  params.push(Math.min(Math.max(Number(limit) || 100, 1), 200));
  const result = await db.query(
    `SELECT cn.id, cn.ho_ten, cn.cccd, cn.so_dien_thoai, cn.trang_thai,
            cn.trang_thai_noi_o, ct.ten_cong_ty
     FROM cong_nhan cn
     LEFT JOIN cong_ty ct ON ct.id = cn.cong_ty_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY cn.ho_ten ASC
     LIMIT $${params.length}`,
    params,
  );

  return result.rows;
}

// ─── CHUYEN_PHONG ──────────────────────────────────────────
// Lượt cũ kết thúc NGÀY TRƯỚC ngày chuyển, lượt mới bắt đầu từ ngày chuyển.
// Số ngày ở được tính gồm cả hai đầu mút, nên nếu lượt cũ cũng ra đúng ngày
// chuyển thì ngày đó bị tính tiền ở cả hai phòng (và kiểm tra chồng lấn khi sửa
// ngày vào sau này sẽ luôn báo lỗi). Chuyển ngay trong ngày vào → chỉ đổi giường.
async function chuyenPhong(congNhanId, giuongMoiId, ngayChuyen) {
  try {
    return await db.withTransaction(async (client) => {
      const cnLock = await client.query(
        `SELECT id FROM cong_nhan WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
        [congNhanId],
      );
      if (!cnLock.rows[0]) throw loiKtx(404, 'NOT_FOUND', 'Không tìm thấy công nhân');

      const cur = await client.query(
        `SELECT tp.id, tp.ngay_vao, tp.giuong_id,
                p.tien_phong, p.ten_phong,
                k.ten AS ten_ktx
           FROM thue_phong tp
           JOIN giuong g  ON g.id = tp.giuong_id
           JOIN phong  p  ON p.id = g.phong_id
           JOIN ky_tuc_xa k ON k.id = p.ktx_id
          WHERE tp.cong_nhan_id = $1 AND tp.ngay_ra IS NULL
          FOR UPDATE OF tp`,
        [congNhanId],
      );
      if (!cur.rows[0]) throw loiKtx(400, 'KHONG_O_KTX', 'Công nhân hiện không ở phòng KTX nào');
      const cu = cur.rows[0];
      const ngayVaoCu = toIso(cu.ngay_vao);

      if (cu.giuong_id === giuongMoiId) {
        throw loiKtx(400, 'CUNG_GIUONG', 'Giường mới phải khác giường hiện tại');
      }
      if (ngayChuyen < ngayVaoCu) {
        throw loiKtx(400, 'NGAY_CHUYEN_TRUOC_NGAY_VAO',
          `Ngày chuyển không được trước ngày vào phòng hiện tại (${ddmmyyyy(ngayVaoCu)})`);
      }

      await khoaVaKiemTraGiuong(client, giuongMoiId, ngayChuyen, { giuongDangO: cu.giuong_id });

      // Chuyển ngay trong ngày vào: chưa ở ngày nào ở giường cũ → đổi giường tại chỗ
      if (ngayChuyen === ngayVaoCu) {
        const moved = await client.query(
          `UPDATE thue_phong SET giuong_id = $1 WHERE id = $2 RETURNING *`,
          [giuongMoiId, cu.id],
        );
        return {
          phong_cu:       { ten_phong: cu.ten_phong, ten_ktx: cu.ten_ktx, tien_phong: cu.tien_phong },
          thue_phong_cu:  { id: cu.id, ngay_vao: cu.ngay_vao, ngay_ra: null, so_ngay: 0 },
          thue_phong_moi: moved.rows[0],
        };
      }

      const dong = await client.query(
        `UPDATE thue_phong SET ngay_ra = $1::date - 1 WHERE id = $2 RETURNING ngay_ra`,
        [ngayChuyen, cu.id],
      );
      const ngayRaCu = toIso(dong.rows[0].ngay_ra);

      const trung = await timChongLanNoiO({ congNhanId, ngayVao: ngayChuyen }, client);
      if (trung) {
        const noi = trung.nguon === 'ktx' ? 'KTX' : 'phòng trọ';
        throw loiChongLan(`Ngày chuyển trùng với lượt ở ${noi} khác của công nhân (${trung.mo_ta})`);
      }

      const newRec = await client.query(
        `INSERT INTO thue_phong (cong_nhan_id, giuong_id, ngay_vao) VALUES ($1,$2,$3) RETURNING *`,
        [congNhanId, giuongMoiId, ngayChuyen],
      );

      // Số ngày ở phòng cũ = từ ngày vào tới hết ngày trước ngày chuyển
      const soNgay = Math.max(0, Math.round((new Date(ngayChuyen) - new Date(ngayVaoCu)) / 86_400_000));
      return {
        phong_cu:       { ten_phong: cu.ten_phong, ten_ktx: cu.ten_ktx, tien_phong: cu.tien_phong },
        thue_phong_cu:  { id: cu.id, ngay_vao: cu.ngay_vao, ngay_ra: ngayRaCu, so_ngay: soNgay },
        thue_phong_moi: newRec.rows[0],
      };
    });
  } catch (err) {
    throw doiLoiTrungThuePhong(err);
  }
}

// ─── HOA_DON_KTX ───────────────────────────────────────────
async function findHoaDonByPhong(phongId) {
  const result = await db.query(
    `SELECT *,
            (dien_moi - dien_cu) * don_gia_dien AS tien_dien,
            (nuoc_moi - nuoc_cu) * don_gia_nuoc AS tien_nuoc
     FROM hoa_don_ktx
     WHERE phong_id = $1
     ORDER BY nam DESC, thang DESC`,
    [phongId],
  );
  return result.rows;
}

async function findHoaDonThang(phongId, thang, nam) {
  const result = await db.query(
    `SELECT *,
            (dien_moi - dien_cu) * don_gia_dien AS tien_dien,
            (nuoc_moi - nuoc_cu) * don_gia_nuoc AS tien_nuoc
     FROM hoa_don_ktx WHERE phong_id = $1 AND thang = $2 AND nam = $3`,
    [phongId, thang, nam],
  );
  return result.rows[0] || null;
}

// Lấy số điện/nước tháng trước để điền sẵn
async function findSoThangTruoc(phongId, thang, nam) {
  let thangTruoc = thang - 1, namTruoc = nam;
  if (thangTruoc === 0) { thangTruoc = 12; namTruoc -= 1; }
  const result = await db.query(
    `SELECT dien_moi, nuoc_moi FROM hoa_don_ktx
     WHERE phong_id = $1 AND thang = $2 AND nam = $3`,
    [phongId, thangTruoc, namTruoc],
  );
  return result.rows[0] || null;
}

async function createHoaDon(data) {
  const result = await db.query(
    `INSERT INTO hoa_don_ktx
       (phong_id, thang, nam, dien_cu, dien_moi, don_gia_dien,
        nuoc_cu, nuoc_moi, don_gia_nuoc, tien_phong, ghi_chu)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (phong_id, thang, nam) DO UPDATE SET
       dien_cu = EXCLUDED.dien_cu, dien_moi = EXCLUDED.dien_moi,
       don_gia_dien = EXCLUDED.don_gia_dien,
       nuoc_cu = EXCLUDED.nuoc_cu, nuoc_moi = EXCLUDED.nuoc_moi,
       don_gia_nuoc = EXCLUDED.don_gia_nuoc,
       tien_phong = EXCLUDED.tien_phong, ghi_chu = EXCLUDED.ghi_chu
     RETURNING *,
       (dien_moi - dien_cu) * don_gia_dien AS tien_dien,
       (nuoc_moi - nuoc_cu) * don_gia_nuoc AS tien_nuoc`,
    [data.phong_id, data.thang, data.nam,
     data.dien_cu ?? 0, data.dien_moi ?? 0, data.don_gia_dien ?? 0,
     data.nuoc_cu ?? 0, data.nuoc_moi ?? 0, data.don_gia_nuoc ?? 0,
     data.tien_phong ?? 0, data.ghi_chu ?? null],
  );
  // Người đã nghỉ trong tháng này ở phòng này → tính lại tiền chốt với hoá đơn mới.
  try {
    await chotTienKtxModel.tinhLaiTheoPhongThang(data.phong_id, data.thang, data.nam);
  } catch (err) {
    console.warn('[ktx] Không tính lại được tiền chốt sau khi lưu hoá đơn:', err.message);
  }
  return result.rows[0];
}

// ─── BÁO CÁO HÓA ĐƠN KTX THEO THÁNG ────────────────────────
// Kỳ tính CỐ ĐỊNH từ ngày đầu tháng → ngày cuối tháng; người còn đang ở chốt tới
// cuối tháng. Tiền phòng tính theo số ngày ở, theo cách tính của từng phòng
// (theo phòng: mỗi ngày chia đều cho người ở hôm đó; theo đầu người: giá/người).
// Điện nước của phòng chia theo tỉ lệ số ngày ở. Xem utils/tinhTienKtx.js.
// Trả mảng phẳng (1 dòng / lượt ở) để xuất Excel.
async function findHoaDonKtxReport(thang, nam) {
  const { startISO, endISO } = kyThang(thang, nam);

  // Công nhân có thời gian ở KTX GIAO với [đầu tháng, cuối tháng]
  const occ = await db.query(
    `SELECT k.id AS ktx_id, k.ten AS ktx_ten, p.id AS phong_id, p.ten_phong, p.tang,
            p.tien_phong AS phong_tien_phong, p.cach_tinh_tien,
            cn.ho_ten AS cong_nhan_ten, cn.cccd,
            tp.ngay_vao, tp.ngay_ra
       FROM thue_phong tp
       JOIN giuong g     ON g.id = tp.giuong_id
       JOIN phong p      ON p.id = g.phong_id
       JOIN ky_tuc_xa k  ON k.id = p.ktx_id
       JOIN cong_nhan cn ON cn.id = tp.cong_nhan_id AND cn.deleted_at IS NULL
      WHERE tp.ngay_vao <= $2
        AND (tp.ngay_ra IS NULL OR tp.ngay_ra >= $1)
      ORDER BY k.ten, p.tang, p.ten_phong, cn.ho_ten`,
    [startISO, endISO],
  );

  // Hoá đơn (điện/nước/tiền phòng) của từng phòng trong tháng
  const hd = await db.query(
    `SELECT phong_id, dien_cu, dien_moi, don_gia_dien,
            nuoc_cu, nuoc_moi, don_gia_nuoc, tien_phong
       FROM hoa_don_ktx WHERE thang = $1 AND nam = $2`,
    [thang, nam],
  );
  const hoaDonByPhong = new Map(hd.rows.map((h) => [h.phong_id, h]));

  // Gom công nhân theo phòng để phân bổ
  const byPhong = new Map();
  for (const r of occ.rows) {
    if (!byPhong.has(r.phong_id)) byPhong.set(r.phong_id, []);
    byPhong.get(r.phong_id).push(r);
  }

  const rows = [];
  for (const [phongId, occupants] of byPhong) {
    const h = hoaDonByPhong.get(phongId);
    const cachTinh = occupants[0].cach_tinh_tien || 'theo_phong';
    const tien = tinhTienPhong({
      cachTinh,
      giaPhong: h ? Number(h.tien_phong) : Number(occupants[0].phong_tien_phong || 0),
      ...tienDienNuoc(h),
      occupants,
      startISO,
      endISO,
    });

    // Chỉ số công tơ của cả phòng — lặp lại trên mỗi dòng công nhân của phòng đó.
    // Phòng chưa nhập hoá đơn → null để file Excel bỏ trống thay vì hiện số 0 giả.
    const chiSo = {
      dien_cu:      h ? Number(h.dien_cu) : null,
      dien_moi:     h ? Number(h.dien_moi) : null,
      don_gia_dien: h ? Number(h.don_gia_dien) : null,
      nuoc_cu:      h ? Number(h.nuoc_cu) : null,
      nuoc_moi:     h ? Number(h.nuoc_moi) : null,
      don_gia_nuoc: h ? Number(h.don_gia_nuoc) : null,
    };

    occupants.forEach((o, i) => {
      rows.push({
        ktx_id:        o.ktx_id,
        ktx_ten:       o.ktx_ten,
        ten_phong:     o.ten_phong,
        tang:          o.tang,
        cong_nhan_ten: o.cong_nhan_ten,
        cccd:          o.cccd,
        tu_ngay:       tien[i].tu_ngay,
        den_ngay:      tien[i].den_ngay,
        so_ngay:       tien[i].so_ngay,
        cach_tinh_tien: cachTinh,
        ...chiSo,
        tien_dien:     tien[i].tien_dien,
        tien_nuoc:     tien[i].tien_nuoc,
        tien_phong:    tien[i].tien_phong,
        tong:          tien[i].tong,
        co_hoa_don:    !!h,
      });
    });
  }
  return { rows, startISO, endISO };
}

// ─── QUICK ACCESS (màn hình nhanh trên điện thoại) ───────────
// Tìm công nhân theo tên / CCCD / SĐT, kèm chỗ ở hiện tại để thao tác 1 chạm.
async function timNhanh(q, limit = 20) {
  const tuKhoa = String(q || '').trim();
  if (tuKhoa.length < 2) return [];
  const so = tuKhoa.replace(/\D/g, '');
  const result = await db.query(
    `SELECT cn.id, cn.ho_ten, cn.cccd, cn.so_dien_thoai, cn.trang_thai, cn.trang_thai_noi_o,
            cn.ho_so_tam, ct.ten_cong_ty,
            tp.id AS thue_phong_id, tp.ngay_vao, tp.giuong_id, g.so_thu_tu AS so_giuong,
            p.id AS phong_id, p.ten_phong, p.tang, k.id AS ktx_id, k.ten AS ktx_ten,
            pt.ten AS phong_tro_ten
       FROM cong_nhan cn
       LEFT JOIN cong_ty ct   ON ct.id = cn.cong_ty_id
       LEFT JOIN thue_phong tp ON tp.cong_nhan_id = cn.id AND tp.ngay_ra IS NULL
       LEFT JOIN giuong g     ON g.id = tp.giuong_id
       LEFT JOIN phong p      ON p.id = g.phong_id
       LEFT JOIN ky_tuc_xa k  ON k.id = p.ktx_id
       LEFT JOIN thue_phong_tro tpt ON tpt.cong_nhan_id = cn.id AND tpt.ngay_ra IS NULL
       LEFT JOIN phong_tro pt ON pt.id = tpt.phong_tro_id
      WHERE cn.deleted_at IS NULL
        AND (cn.ho_ten ILIKE $1
             OR ($2 <> '' AND (cn.cccd LIKE $3 OR regexp_replace(COALESCE(cn.so_dien_thoai,''), '\\D', '', 'g') LIKE $3)))
      ORDER BY (tp.id IS NOT NULL) DESC, (cn.trang_thai = 'nghi_viec'), cn.ho_ten
      LIMIT $4`,
    [`%${tuKhoa}%`, so, `%${so}%`, Math.min(Math.max(Number(limit) || 20, 1), 50)],
  );
  return result.rows;
}

// Mọi giường còn trống trong các phòng đang hoạt động (phòng còn nhiều chỗ lên trước).
async function giuongTrong(ktxId = null) {
  const result = await db.query(
    `WITH dang_o AS (
       SELECT g.phong_id, COUNT(*)::int AS so_dang_o
         FROM thue_phong tp JOIN giuong g ON g.id = tp.giuong_id
        WHERE tp.ngay_ra IS NULL GROUP BY g.phong_id
     )
     SELECT g.id AS giuong_id, g.so_thu_tu, p.id AS phong_id, p.ten_phong, p.tang, p.suc_chua,
            COALESCE(d.so_dang_o, 0) AS so_dang_o, k.id AS ktx_id, k.ten AS ktx_ten
       FROM giuong g
       JOIN phong p     ON p.id = g.phong_id AND p.active = TRUE
       JOIN ky_tuc_xa k ON k.id = p.ktx_id AND k.active = TRUE
       LEFT JOIN dang_o d ON d.phong_id = p.id
      WHERE ($1::int IS NULL OR k.id = $1)
        AND g.so_thu_tu <= p.suc_chua
        AND COALESCE(d.so_dang_o, 0) < p.suc_chua
        AND NOT EXISTS (SELECT 1 FROM thue_phong tp WHERE tp.giuong_id = g.id AND tp.ngay_ra IS NULL)
      ORDER BY k.ten, (p.suc_chua - COALESCE(d.so_dang_o, 0)) DESC, p.tang, p.ten_phong, g.so_thu_tu`,
    [ktxId],
  );
  return result.rows;
}

module.exports = {
  findAllKtx, findKtxById, createKtx, updateKtx,
  findPhongByKtx, findPhongById, createPhong, updatePhong, deletePhong,
  findGiuongByPhong, findGiuongById, updateGiuong,
  xepGiuong, traPhong, chuyenPhong, findThuephongByCongNhan, findUngVienXepPhong,
  dongLuotOKtxKhiNghi, timNhanh, giuongTrong, xepGiuongTrongGiaoDich, dongBoTrangThaiNoiO,
  suaNgayVaoThuePhong, xoaThuePhong,
  khoaVaKiemTraGiuong, doiLoiTrungThuePhong, loiKtx,
  findHoaDonByPhong, findHoaDonThang, findSoThangTruoc, createHoaDon,
  findHoaDonKtxReport,
};

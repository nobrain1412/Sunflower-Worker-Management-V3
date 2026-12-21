/**
 * Thông báo cho vendor và quản lý về công nhân của họ.
 *
 * Ai nhận thông báo về 1 công nhân (bám đúng quyền xem dữ liệu của app):
 *   - Người tuyển (cong_nhan.nguoi_tuyen_id) nếu là vender / cộng tác viên / quản lý.
 *   - Quản lý (vai_tro = quan_ly) phụ trách công ty của công nhân (bảng quan_ly_cong_ty).
 *   Chỉ tài khoản đang hoạt động. Người vừa thao tác không tự nhận thông báo của mình.
 *
 * Mỗi thông báo được lưu vào bảng thong_bao (hộp thư trong app, xem được cả danh
 * sách công nhân) rồi đẩy lên các thiết bị đã bật thông báo của người nhận.
 * Thông báo đẩy chỉ hiện vài dòng, chi tiết nằm ở trang /thong-bao.
 *
 * Mọi lỗi gửi đều được nuốt + ghi log ở nơi gọi: thông báo không bao giờ được làm
 * hỏng nghiệp vụ chính (báo nghỉ, tải bảng vân tay, cập nhật đồng phục).
 */
const db = require('../utils/db');
const logger = require('../utils/logger');
const pushService = require('./pushService');

const VAI_TRO_NGUOI_TUYEN = new Set(['vender', 'cong_tac_vien', 'quan_ly']);
// Tải lại cùng 1 bảng vân tay trong khoảng này → không báo lại lần nữa
const PHUT_CHONG_TRUNG = 30;
// "Chưa trả đồng phục" = đã nghỉ việc trong N ngày gần đây mà chưa trả
const SO_NGAY_CHUA_TRA = () => {
  const n = parseInt(process.env.DONG_PHUC_CHUA_TRA_SO_NGAY, 10);
  return Number.isInteger(n) && n > 0 ? n : 120;
};
const TEN_TOI_DA_TRONG_TIN = 5;

// Cho phép test thay hàm gửi đẩy (không cần khoá VAPID / mạng)
let guiDay = (userId, payload) => pushService.guiChoUser(userId, payload);
function _datHamGuiDay(fn) { guiDay = fn || ((u, p) => pushService.guiChoUser(u, p)); }

// ─── Hàm thuần (test được không cần DB) ─────────────────────────────

function isoNgay(d) {
  if (!d) return null;
  if (typeof d === 'string') return d.slice(0, 10);
  // Cột DATE do pg trả về là Date lúc 00:00 giờ máy → lấy theo giờ máy để không lệch ngày
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ngayVN(d) {
  const s = isoNgay(d);
  if (!s) return '';
  const [y, m, dd] = s.split('-');
  return `${dd}/${m}/${y}`;
}

// "A, B, C và 4 người khác"
function lietKeTen(dsTen, toiDa = TEN_TOI_DA_TRONG_TIN) {
  if (dsTen.length <= toiDa) return dsTen.join(', ');
  return `${dsTen.slice(0, toiDa).join(', ')} và ${dsTen.length - toiDa} người khác`;
}

/**
 * Gom công nhân theo người nhận.
 * @param congNhans [{ id, nguoi_tuyen_id, cong_ty_id, ... }]
 * @param nguoiTuyenHopLe Set<userId> người tuyển đang hoạt động + đúng vai trò
 * @param quanLyTheoCongTy Map<congTyId, userId[]>
 * @param boQua Set<userId> (người vừa thao tác)
 * @returns Map<userId, congNhan[]> (mỗi CN chỉ xuất hiện 1 lần / người nhận)
 */
function nhomTheoNguoiNhan(congNhans, nguoiTuyenHopLe, quanLyTheoCongTy, boQua = new Set()) {
  const out = new Map();
  const them = (uid, cn) => {
    if (uid == null || boQua.has(uid)) return;
    if (!out.has(uid)) out.set(uid, []);
    const ds = out.get(uid);
    if (!ds.some((x) => x.id === cn.id)) ds.push(cn);
  };
  for (const cn of congNhans) {
    if (cn.nguoi_tuyen_id != null && nguoiTuyenHopLe.has(cn.nguoi_tuyen_id)) them(cn.nguoi_tuyen_id, cn);
    for (const uid of quanLyTheoCongTy.get(cn.cong_ty_id) || []) them(uid, cn);
  }
  return out;
}

// Thông tin gọn của 1 CN để lưu trong thông báo (không có CCCD / SĐT)
function gonCongNhan(cn) {
  return {
    id: cn.id,
    ho_ten: cn.ho_ten,
    cong_ty: cn.ten_cong_ty || null,
    ma_van_tay: cn.ma_van_tay || null,
    ngay_nghi_viec: isoNgay(cn.ngay_nghi_viec),
    da_tra_dong_phuc: !!cn.da_tra_dong_phuc,
  };
}

function soanTinNghiViec(ds) {
  if (ds.length === 1) {
    const cn = ds[0];
    const cty = cn.ten_cong_ty ? ` (${cn.ten_cong_ty})` : '';
    const ngay = cn.ngay_nghi_viec ? ` từ ngày ${ngayVN(cn.ngay_nghi_viec)}` : '';
    const dp = cn.da_tra_dong_phuc ? '' : ' Chưa trả đồng phục.';
    return {
      tieu_de: 'Công nhân nghỉ việc',
      noi_dung: `${cn.ho_ten}${cty} đã nghỉ việc${ngay}.${dp}`,
      url: `/cong-nhan/${cn.id}`,
    };
  }
  const chuaTra = ds.filter((cn) => !cn.da_tra_dong_phuc).length;
  return {
    tieu_de: `${ds.length} công nhân nghỉ việc`,
    noi_dung: `${ds.length} công nhân của bạn đã nghỉ việc: ${lietKeTen(ds.map((c) => c.ho_ten))}.`
      + (chuaTra > 0 ? ` ${chuaTra} người chưa trả đồng phục.` : ''),
    url: null,
  };
}

function soanTinBangVanTay(ds, { tenCongTy, thang, nam }) {
  const cty = tenCongTy ? ` ${tenCongTy}` : '';
  return {
    tieu_de: `Đã có bảng vân tay T${thang}/${nam}`,
    noi_dung: `Bảng vân tay${cty} tháng ${thang}/${nam} vừa cập nhật, có ${ds.length} công nhân của bạn: `
      + `${lietKeTen(ds.map((c) => c.ho_ten))}.`,
    url: null,
  };
}

function soanTinDongPhuc(moiTra, chuaTra) {
  const phan = [];
  if (moiTra.length > 0) phan.push(`${moiTra.length} người vừa trả đồng phục (${lietKeTen(moiTra.map((c) => c.ho_ten), 3)})`);
  if (chuaTra.length > 0) phan.push(`${chuaTra.length} người đã nghỉ nhưng chưa trả (${lietKeTen(chuaTra.map((c) => c.ho_ten), 3)})`);
  return {
    tieu_de: 'Cập nhật trả đồng phục',
    noi_dung: `${phan.join('. ')}.`,
    url: null,
  };
}

// ─── Truy vấn ────────────────────────────────────────────────────────

const COT_CONG_NHAN = `
  cn.id, cn.ho_ten, cn.cong_ty_id, ct.ten_cong_ty, cn.nguoi_tuyen_id, cn.ma_van_tay,
  cn.trang_thai, cn.ngay_nghi_viec, cn.da_tra_dong_phuc, cn.ngay_tra_dong_phuc`;

async function layCongNhan(ids) {
  if (!ids || ids.length === 0) return [];
  const { rows } = await db.query(
    `SELECT ${COT_CONG_NHAN}
       FROM cong_nhan cn LEFT JOIN cong_ty ct ON ct.id = cn.cong_ty_id
      WHERE cn.id = ANY($1::int[]) AND cn.deleted_at IS NULL
      ORDER BY cn.ho_ten`,
    [ids],
  );
  return rows;
}

// Tra người nhận hợp lệ cho 1 nhóm công nhân
async function layNguoiNhan(congNhans) {
  const nguoiTuyenIds = [...new Set(congNhans.map((c) => c.nguoi_tuyen_id).filter((x) => x != null))];
  const congTyIds = [...new Set(congNhans.map((c) => c.cong_ty_id).filter((x) => x != null))];
  const [nt, ql] = await Promise.all([
    nguoiTuyenIds.length === 0 ? { rows: [] } : db.query(
      `SELECT id FROM users WHERE id = ANY($1::int[]) AND active = TRUE AND vai_tro = ANY($2::text[])`,
      [nguoiTuyenIds, [...VAI_TRO_NGUOI_TUYEN]],
    ),
    congTyIds.length === 0 ? { rows: [] } : db.query(
      `SELECT qct.cong_ty_id, qct.user_id
         FROM quan_ly_cong_ty qct JOIN users u ON u.id = qct.user_id
        WHERE qct.cong_ty_id = ANY($1::int[]) AND u.active = TRUE AND u.vai_tro = 'quan_ly'`,
      [congTyIds],
    ),
  ]);
  const nguoiTuyenHopLe = new Set(nt.rows.map((r) => r.id));
  const quanLyTheoCongTy = new Map();
  for (const r of ql.rows) {
    if (!quanLyTheoCongTy.has(r.cong_ty_id)) quanLyTheoCongTy.set(r.cong_ty_id, []);
    quanLyTheoCongTy.get(r.cong_ty_id).push(r.user_id);
  }
  return { nguoiTuyenHopLe, quanLyTheoCongTy };
}

async function daGuiGanDay(userId, khoa) {
  if (!khoa) return false;
  const { rows } = await db.query(
    `SELECT 1 FROM thong_bao
      WHERE user_id = $1 AND khoa = $2 AND created_at > NOW() - ($3 || ' minutes')::interval
      LIMIT 1`,
    [userId, khoa, String(PHUT_CHONG_TRUNG)],
  );
  return rows.length > 0;
}

/**
 * Lưu 1 thông báo cho 1 người rồi đẩy lên thiết bị của họ.
 * @returns { id, so_thiet_bi } hoặc null nếu bỏ qua vì trùng
 */
async function guiMot(userId, { loai, tieu_de, noi_dung, url, du_lieu, khoa }) {
  if (khoa && await daGuiGanDay(userId, khoa)) return null;
  const { rows } = await db.query(
    `INSERT INTO thong_bao (user_id, loai, tieu_de, noi_dung, url, khoa, du_lieu)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb) RETURNING id`,
    [userId, loai, tieu_de, noi_dung, url || null, khoa || null, JSON.stringify(du_lieu || {})],
  );
  const id = rows[0].id;
  let soThietBi = 0;
  try {
    soThietBi = await guiDay(userId, {
      title: tieu_de,
      body: noi_dung.length > 220 ? `${noi_dung.slice(0, 217)}...` : noi_dung,
      url: url || `/thong-bao?id=${id}`,
      tag: `${loai}-${id}`,
    });
    if (soThietBi > 0) await db.query('UPDATE thong_bao SET so_thiet_bi = $2 WHERE id = $1', [id, soThietBi]);
  } catch (err) {
    logger.warn({ message: err.message, userId }, 'Đẩy thông báo thất bại (vẫn lưu trong hộp thư)');
  }
  return { id, so_thiet_bi: soThietBi };
}

function tongKet(ketQua) {
  const da = ketQua.filter(Boolean);
  return {
    so_nguoi_nhan: da.length,
    so_thiet_bi: da.reduce((s, r) => s + (r.so_thiet_bi || 0), 0),
  };
}

// ─── 3 sự kiện ──────────────────────────────────────────────────────

/** Báo vendor / quản lý khi công nhân của họ nghỉ việc. */
async function baoNghiViec(congNhanIds, actorId = null) {
  const ds = await layCongNhan(congNhanIds);
  if (ds.length === 0) return { so_nguoi_nhan: 0, so_thiet_bi: 0 };
  const { nguoiTuyenHopLe, quanLyTheoCongTy } = await layNguoiNhan(ds);
  const nhom = nhomTheoNguoiNhan(ds, nguoiTuyenHopLe, quanLyTheoCongTy, new Set([actorId]));
  const ketQua = [];
  for (const [uid, cns] of nhom) {
    const tin = soanTinNghiViec(cns);
    ketQua.push(await guiMot(uid, {
      loai: 'nghi_viec', ...tin,
      du_lieu: { cong_nhan: cns.map(gonCongNhan) },
    }));
  }
  return tongKet(ketQua);
}

/**
 * Báo vendor / quản lý có công nhân xuất hiện trong bảng vân tay vừa tải lên.
 * Khớp theo mã vân tay của công nhân đang thuộc công ty đó.
 */
async function baoBangVanTay({ congTyId, thang, nam, maSet, actorId = null }) {
  const maList = [...(maSet || [])].map((m) => String(m).trim()).filter(Boolean);
  if (maList.length === 0) return { so_nguoi_nhan: 0, so_thiet_bi: 0, so_cong_nhan: 0 };
  const { rows: ds } = await db.query(
    `SELECT ${COT_CONG_NHAN}
       FROM cong_nhan cn LEFT JOIN cong_ty ct ON ct.id = cn.cong_ty_id
      WHERE cn.cong_ty_id = $1 AND cn.deleted_at IS NULL
        AND cn.ma_van_tay IS NOT NULL AND TRIM(cn.ma_van_tay) = ANY($2::text[])
      ORDER BY cn.ho_ten`,
    [congTyId, maList],
  );
  if (ds.length === 0) return { so_nguoi_nhan: 0, so_thiet_bi: 0, so_cong_nhan: 0 };
  const tenCongTy = ds[0].ten_cong_ty;
  const { nguoiTuyenHopLe, quanLyTheoCongTy } = await layNguoiNhan(ds);
  const nhom = nhomTheoNguoiNhan(ds, nguoiTuyenHopLe, quanLyTheoCongTy, new Set([actorId]));
  const ketQua = [];
  for (const [uid, cns] of nhom) {
    const tin = soanTinBangVanTay(cns, { tenCongTy, thang, nam });
    ketQua.push(await guiMot(uid, {
      loai: 'bang_van_tay', ...tin,
      khoa: `bang_van_tay:${congTyId}:${thang}:${nam}`,
      du_lieu: { cong_ty_id: congTyId, ten_cong_ty: tenCongTy, thang, nam, cong_nhan: cns.map(gonCongNhan) },
    }));
  }
  return { ...tongKet(ketQua), so_cong_nhan: ds.length };
}

/**
 * Sau khi cập nhật danh sách trả đồng phục: báo mỗi vendor / quản lý
 *   - ai trong số công nhân của họ vừa được ghi nhận đã trả (moiTraIds), và
 *   - ai đã nghỉ việc (trong SO_NGAY_CHUA_TRA ngày) mà vẫn chưa trả.
 */
async function baoTraDongPhuc({ moiTraIds = [], dotId = null, actorId = null }) {
  const moiTra = await layCongNhan(moiTraIds);
  const { rows: chuaTra } = await db.query(
    `SELECT ${COT_CONG_NHAN}
       FROM cong_nhan cn LEFT JOIN cong_ty ct ON ct.id = cn.cong_ty_id
      WHERE cn.deleted_at IS NULL
        AND cn.da_tra_dong_phuc = FALSE
        AND (cn.trang_thai = 'nghi_viec' OR cn.ngay_nghi_viec IS NOT NULL)
        AND COALESCE(cn.ngay_nghi_viec, cn.updated_at::date) >= CURRENT_DATE - $1::int
      ORDER BY cn.ngay_nghi_viec DESC NULLS LAST, cn.ho_ten`,
    [SO_NGAY_CHUA_TRA()],
  );
  const tatCa = [...moiTra, ...chuaTra];
  if (tatCa.length === 0) return { so_nguoi_nhan: 0, so_thiet_bi: 0 };
  const { nguoiTuyenHopLe, quanLyTheoCongTy } = await layNguoiNhan(tatCa);
  const boQua = new Set([actorId]);
  const nhomMoi = nhomTheoNguoiNhan(moiTra, nguoiTuyenHopLe, quanLyTheoCongTy, boQua);
  const nhomChua = nhomTheoNguoiNhan(chuaTra, nguoiTuyenHopLe, quanLyTheoCongTy, boQua);
  const nguoiNhan = new Set([...nhomMoi.keys(), ...nhomChua.keys()]);
  const ketQua = [];
  for (const uid of nguoiNhan) {
    const a = nhomMoi.get(uid) || [];
    const b = nhomChua.get(uid) || [];
    const tin = soanTinDongPhuc(a, b);
    ketQua.push(await guiMot(uid, {
      loai: 'tra_dong_phuc', ...tin,
      du_lieu: {
        dot_id: dotId,
        so_ngay_chua_tra: SO_NGAY_CHUA_TRA(),
        moi_tra: a.map(gonCongNhan),
        chua_tra: b.map(gonCongNhan),
      },
    }));
  }
  return tongKet(ketQua);
}

/** Gọi kiểu "bắn rồi quên" từ nghiệp vụ chính: không chờ, không ném lỗi. */
function baoNghiViecNen(congNhanIds, actorId) {
  baoNghiViec(congNhanIds, actorId).catch((err) => {
    logger.warn({ message: err.message }, 'Gửi thông báo nghỉ việc thất bại');
  });
}

// ─── Hộp thư ─────────────────────────────────────────────────────────

async function danhSach(userId, { page = 1, limit = 30 } = {}) {
  const offset = (page - 1) * limit;
  const [ds, dem] = await Promise.all([
    db.query(
      `SELECT id, loai, tieu_de, noi_dung, url, du_lieu, da_doc_at, created_at
         FROM thong_bao WHERE user_id = $1
        ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
      [userId, limit, offset],
    ),
    db.query(
      `SELECT COUNT(*)::int AS tong, COUNT(*) FILTER (WHERE da_doc_at IS NULL)::int AS chua_doc
         FROM thong_bao WHERE user_id = $1`,
      [userId],
    ),
  ]);
  return { rows: ds.rows, tong: dem.rows[0].tong, chua_doc: dem.rows[0].chua_doc };
}

async function demChuaDoc(userId) {
  const { rows } = await db.query(
    'SELECT COUNT(*)::int AS n FROM thong_bao WHERE user_id = $1 AND da_doc_at IS NULL', [userId],
  );
  return rows[0].n;
}

async function danhDauDaDoc(userId, id) {
  const { rows } = await db.query(
    `UPDATE thong_bao SET da_doc_at = COALESCE(da_doc_at, NOW())
      WHERE id = $1 AND user_id = $2 RETURNING id`,
    [id, userId],
  );
  return rows[0] || null;
}

async function danhDauDocHet(userId) {
  const { rowCount } = await db.query(
    'UPDATE thong_bao SET da_doc_at = NOW() WHERE user_id = $1 AND da_doc_at IS NULL', [userId],
  );
  return rowCount;
}

module.exports = {
  baoNghiViec, baoNghiViecNen, baoBangVanTay, baoTraDongPhuc,
  danhSach, demChuaDoc, danhDauDaDoc, danhDauDocHet,
  // cho test
  nhomTheoNguoiNhan, soanTinNghiViec, soanTinBangVanTay, soanTinDongPhuc, lietKeTen, ngayVN,
  _datHamGuiDay,
};

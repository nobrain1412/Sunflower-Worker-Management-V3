/**
 * Cập nhật danh sách công nhân đã trả đồng phục từ file Excel.
 *
 * File không cần theo mẫu cố định: tìm dòng tiêu đề trong 10 dòng đầu, nhận các cột
 *   - CCCD / CMND / Căn cước          (khớp chắc nhất)
 *   - Mã vân tay / Mã thẻ / Mã chấm công / Mã NV (khớp trong công ty đã chọn)
 *   - Họ tên                          (chỉ dùng khi tên là duy nhất)
 *   - Ngày trả (không bắt buộc)
 *   - Trạng thái / Đã trả (không bắt buộc): dòng ghi "chưa", "không", "0" bị bỏ qua
 * Mỗi dòng còn lại = 1 người đã trả đồng phục.
 *
 * preview(): chỉ đọc + khớp, KHÔNG ghi gì.
 * commit():  đánh dấu đã trả, ghi 1 đợt cập nhật, rồi báo vendor / quản lý.
 */
const ExcelJS = require('exceljs');
const db = require('../utils/db');
const logger = require('../utils/logger');
const thongBao = require('./thongBaoService');

function badRequest(message, code) {
  const e = new Error(message);
  e.statusCode = 400; e.code = code;
  return e;
}

function normalizeKey(raw) {
  if (raw == null) return '';
  return String(raw)
    .toLowerCase()
    .normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function textOf(value) {
  if (value == null) return null;
  if (value instanceof Date) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value.richText)) return value.richText.map((p) => p?.text ?? '').join('');
  if ('result' in value) return textOf(value.result);
  if ('text' in value) return textOf(value.text);
  return null;
}

function cellString(value) {
  const v = textOf(value);
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).replace(/\s+/g, ' ').trim();
}

function parseNgay(value) {
  const v = textOf(value);
  if (v == null || v === '') return null;
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null;
    return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, '0')}-${String(v.getUTCDate()).padStart(2, '0')}`;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return null;
}

// Phân loại 1 tiêu đề cột → loại cột (hoặc null)
function loaiCot(header) {
  const k = normalizeKey(header);
  if (!k) return null;
  if (/\b(cccd|cmnd|can cuoc|cmt)\b/.test(k) || k === 'so cccd') return 'cccd';
  if (/^ma (van tay|the|cham cong|nv|nhan vien)\b/.test(k) || k === 'ma vt' || k === 'ma') return 'ma';
  if (k === 'ho ten' || k === 'ho va ten' || k === 'ten' || k.startsWith('ho ten') || k === 'ten cong nhan') return 'ten';
  if (k.startsWith('ngay tra') || k === 'ngay') return 'ngay';
  if (k === 'trang thai' || k.startsWith('da tra') || k === 'tra' || k === 'tinh trang') return 'trang_thai';
  return null;
}

// "chưa", "không", "0", "no", "x" rỗng... → coi là CHƯA trả
function laChuaTra(raw) {
  const k = normalizeKey(raw);
  if (!k) return false; // ô trống → mặc định danh sách là người đã trả
  return /^(chua|khong|ko|k|0|no|false|chua tra)\b/.test(k);
}

/** Đọc buffer .xlsx → { cot, dong: [{ dong, cccd, ma, ten, ngay }], bo_qua } */
async function docFile(buffer) {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch {
    throw badRequest('Không đọc được file Excel (.xlsx)', 'FILE_KHONG_HOP_LE');
  }
  const ws = wb.worksheets[0];
  if (!ws) throw badRequest('File Excel không có sheet nào', 'EMPTY_WORKBOOK');

  // Tìm dòng tiêu đề: dòng đầu tiên (trong 10 dòng) có cột CCCD / mã / họ tên
  let dongTieuDe = null;
  let cot = null;
  for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
    const map = {};
    ws.getRow(r).eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const loai = loaiCot(cellString(cell.value));
      if (loai && !map[loai]) map[loai] = colNumber;
    });
    if (map.cccd || map.ma || map.ten) { dongTieuDe = r; cot = map; break; }
  }
  if (!dongTieuDe) {
    throw badRequest('Không thấy cột CCCD, Mã vân tay hoặc Họ tên trong 10 dòng đầu của file', 'THIEU_COT');
  }

  const dong = [];
  let boQua = 0;
  for (let r = dongTieuDe + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const lay = (loai) => (cot[loai] ? row.getCell(cot[loai]).value : null);
    let cccd = cellString(lay('cccd')).replace(/\D/g, '');
    // Excel lưu CCCD dạng số sẽ mất số 0 đầu (12 chữ số → 11)
    if (cccd.length === 11) cccd = `0${cccd}`;
    const ma = cellString(lay('ma'));
    const ten = cellString(lay('ten'));
    if (!cccd && !ma && !ten) continue;
    if (cot.trang_thai && laChuaTra(cellString(lay('trang_thai')))) { boQua += 1; continue; }
    dong.push({ dong: r, cccd: cccd || null, ma: ma || null, ten: ten || null, ngay: parseNgay(lay('ngay')) });
  }
  if (dong.length === 0) throw badRequest('File không có dòng dữ liệu nào', 'FILE_TRONG');
  return { cot: Object.keys(cot), dong, bo_qua: boQua };
}

/**
 * Khớp từng dòng với hồ sơ công nhân (chưa xoá).
 * Thứ tự: CCCD → mã vân tay (trong công ty đã chọn, hoặc duy nhất toàn hệ thống) → họ tên duy nhất.
 */
async function khop(dong, congTyId = null) {
  const cccds = [...new Set(dong.map((d) => d.cccd).filter(Boolean))];
  const mas = [...new Set(dong.map((d) => d.ma).filter(Boolean))];
  const tens = [...new Set(dong.map((d) => normalizeKey(d.ten)).filter(Boolean))];

  const cot = `cn.id, cn.ho_ten, cn.cccd, cn.ma_van_tay, cn.cong_ty_id, ct.ten_cong_ty,
               cn.trang_thai, cn.ngay_nghi_viec, cn.da_tra_dong_phuc, cn.nguoi_tuyen_id`;
  const tu = 'FROM cong_nhan cn LEFT JOIN cong_ty ct ON ct.id = cn.cong_ty_id WHERE cn.deleted_at IS NULL';
  const [theoCccd, theoMa, tatCaTen] = await Promise.all([
    cccds.length ? db.query(`SELECT ${cot} ${tu} AND cn.cccd = ANY($1::text[])`, [cccds]) : { rows: [] },
    mas.length ? db.query(
      `SELECT ${cot} ${tu} AND TRIM(cn.ma_van_tay) = ANY($1::text[])
         AND ($2::int IS NULL OR cn.cong_ty_id = $2)`,
      [mas, congTyId],
    ) : { rows: [] },
    tens.length ? db.query(
      `SELECT ${cot} ${tu} AND ($1::int IS NULL OR cn.cong_ty_id = $1)`, [congTyId],
    ) : { rows: [] },
  ]);

  const mapCccd = new Map(theoCccd.rows.map((r) => [r.cccd, r]));
  const mapMa = new Map();
  for (const r of theoMa.rows) {
    const k = String(r.ma_van_tay).trim();
    if (!mapMa.has(k)) mapMa.set(k, []);
    mapMa.get(k).push(r);
  }
  const mapTen = new Map();
  for (const r of tatCaTen.rows) {
    const k = normalizeKey(r.ho_ten);
    if (!tens.includes(k)) continue;
    if (!mapTen.has(k)) mapTen.set(k, []);
    mapTen.get(k).push(r);
  }

  const daKhop = [];
  const khongKhop = [];
  const trungNhieu = [];
  const daThay = new Set();
  for (const d of dong) {
    let cn = null;
    let theo = null;
    let nhieu = false;
    if (d.cccd && mapCccd.has(d.cccd)) { cn = mapCccd.get(d.cccd); theo = 'cccd'; }
    if (!cn && d.ma && mapMa.has(d.ma)) {
      const ds = mapMa.get(d.ma);
      if (ds.length === 1) { cn = ds[0]; theo = 'ma_van_tay'; } else nhieu = true;
    }
    if (!cn && d.ten && mapTen.has(normalizeKey(d.ten))) {
      const ds = mapTen.get(normalizeKey(d.ten));
      if (ds.length === 1) { cn = ds[0]; theo = 'ho_ten'; } else nhieu = true;
    }
    const giaTri = d.cccd || d.ma || d.ten;
    if (!cn) {
      (nhieu ? trungNhieu : khongKhop).push({ dong: d.dong, gia_tri: giaTri, ten: d.ten });
      continue;
    }
    if (daThay.has(cn.id)) continue; // 1 người ghi 2 lần trong file
    daThay.add(cn.id);
    daKhop.push({
      dong: d.dong,
      theo,
      ngay_tra: d.ngay,
      cong_nhan_id: cn.id,
      ho_ten: cn.ho_ten,
      cong_ty: cn.ten_cong_ty,
      da_tra_truoc: !!cn.da_tra_dong_phuc,
      da_nghi: cn.trang_thai === 'nghi_viec' || !!cn.ngay_nghi_viec,
    });
  }
  return { da_khop: daKhop, khong_khop: khongKhop, trung_nhieu: trungNhieu };
}

async function preview(buffer, { congTyId = null } = {}) {
  const f = await docFile(buffer);
  const k = await khop(f.dong, congTyId);
  return {
    so_dong: f.dong.length,
    so_dong_bo_qua: f.bo_qua,
    cot_nhan_dien: f.cot,
    so_moi_tra: k.da_khop.filter((x) => !x.da_tra_truoc).length,
    ...k,
  };
}

async function commit(buffer, { congTyId = null, tenFile = null, actorId = null, thongBao: coThongBao = true } = {}) {
  const f = await docFile(buffer);
  const k = await khop(f.dong, congTyId);
  const moi = k.da_khop.filter((x) => !x.da_tra_truoc);

  const dot = await db.withTransaction(async (client) => {
    for (const x of moi) {
      await client.query(
        `UPDATE cong_nhan
            SET da_tra_dong_phuc = TRUE,
                ngay_tra_dong_phuc = COALESCE($2::date, CURRENT_DATE)
          WHERE id = $1 AND deleted_at IS NULL AND da_tra_dong_phuc = FALSE`,
        [x.cong_nhan_id, x.ngay_tra],
      );
    }
    const { rows } = await client.query(
      `INSERT INTO dot_tra_dong_phuc (ten_file, so_dong, so_khop, so_moi_tra, created_by)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [tenFile ? String(tenFile).slice(0, 300) : null, f.dong.length, k.da_khop.length, moi.length, actorId],
    );
    return rows[0];
  });

  try {
    await db.query(
      `INSERT INTO hoat_dong_log (loai, du_lieu, ghi_chu, created_by, muc_do)
       VALUES ('tra_dong_phuc', $1::jsonb, $2, $3, 'thuong')`,
      [JSON.stringify({ dot_id: dot.id, so_moi_tra: moi.length }),
        `Cập nhật trả đồng phục: ${moi.length} người mới trả`, actorId],
    );
  } catch { /* log không được chặn nghiệp vụ */ }

  let tb = { so_nguoi_nhan: 0, so_thiet_bi: 0 };
  if (coThongBao) {
    try {
      tb = await thongBao.baoTraDongPhuc({ moiTraIds: moi.map((x) => x.cong_nhan_id), dotId: dot.id, actorId });
      await db.query('UPDATE dot_tra_dong_phuc SET so_nguoi_nhan = $2 WHERE id = $1', [dot.id, tb.so_nguoi_nhan]);
    } catch (err) {
      logger.warn({ message: err.message }, 'Gửi thông báo trả đồng phục thất bại');
    }
  }

  return {
    dot_id: dot.id,
    so_dong: f.dong.length,
    so_khop: k.da_khop.length,
    so_moi_tra: moi.length,
    khong_khop: k.khong_khop,
    trung_nhieu: k.trung_nhieu,
    thong_bao: tb,
  };
}

module.exports = { docFile, khop, preview, commit, loaiCot, laChuaTra };

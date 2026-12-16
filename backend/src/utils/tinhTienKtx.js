/**
 * Tính tiền KTX của các người ở trong 1 phòng, trong 1 kỳ (thường là 1 tháng).
 * Hàm thuần, không đụng DB: dùng chung cho báo cáo tháng và chốt tiền khi nghỉ.
 *
 * Tiền phòng luôn tính theo số ngày ở. Hai cách:
 *  - 'theo_phong'     : giaPhong là giá cả phòng / tháng. Mỗi ngày trong kỳ,
 *                       giaPhong / số ngày của kỳ được chia đều cho những người ở
 *                       hôm đó. Ngày phòng trống không ai trả.
 *  - 'theo_dau_nguoi' : giaPhong là giá mỗi người / tháng → giá × số ngày ở / số ngày của kỳ.
 * Điện, nước: tổng của phòng chia cho mọi người theo tỉ lệ số ngày ở (như trước đây).
 */

const MOT_NGAY = 86_400_000;

function toUtc(d) {
  if (!d) return null;
  const s = d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);
  const [y, m, dd] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, dd);
}
const toISO = (ms) => new Date(ms).toISOString().slice(0, 10);

// Làm tròn từng phần sao cho tổng các phần đúng bằng tổng đã làm tròn (phần dư lớn nhất được +1).
function lamTronGiuTong(values) {
  const target = Math.round(values.reduce((s, v) => s + v, 0));
  const floors = values.map((v) => Math.floor(v));
  let du = target - floors.reduce((s, v) => s + v, 0);
  const thuTu = values.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < thuTu.length && du > 0; k++, du--) floors[thuTu[k][1]] += 1;
  return floors;
}

// Phân bổ 1 khoản theo tỉ lệ trọng số; tổng các phần đúng bằng khoản đã làm tròn.
function phanBoTheoTiLe(total, weights) {
  const sum = weights.reduce((s, w) => s + w, 0);
  const T = Math.round(Number(total) || 0);
  if (sum <= 0) return weights.map(() => 0);
  return lamTronGiuTong(weights.map((w) => (T * w) / sum));
}

/**
 * @param {object} p
 * @param {'theo_phong'|'theo_dau_nguoi'} p.cachTinh
 * @param {number} p.giaPhong   tiền phòng của kỳ (hoá đơn tháng nếu có, không thì giá phòng)
 * @param {number} p.tienDien   tổng tiền điện của phòng trong kỳ
 * @param {number} p.tienNuoc   tổng tiền nước của phòng trong kỳ
 * @param {Array<{ngay_vao, ngay_ra}>} p.occupants  các lượt ở giao với kỳ
 * @param {string} p.startISO   ngày đầu kỳ (YYYY-MM-DD)
 * @param {string} p.endISO     ngày cuối kỳ (YYYY-MM-DD); lượt còn ở được chốt tới ngày này
 * @returns {Array<{tu_ngay, den_ngay, so_ngay, tien_phong, tien_dien, tien_nuoc, tong}>}
 */
function tinhTienPhong({ cachTinh = 'theo_phong', giaPhong = 0, tienDien = 0, tienNuoc = 0, occupants, startISO, endISO }) {
  const startMs = toUtc(startISO);
  const endMs = toUtc(endISO);
  const soNgayKy = Math.floor((endMs - startMs) / MOT_NGAY) + 1;

  const khoang = occupants.map((o) => {
    const a = Math.max(toUtc(o.ngay_vao), startMs);
    const b = Math.min(o.ngay_ra ? toUtc(o.ngay_ra) : endMs, endMs);
    return { a, b, soNgay: Math.max(0, Math.floor((b - a) / MOT_NGAY) + 1) };
  });

  const gia = Number(giaPhong) || 0;
  let tienPhong;
  if (cachTinh === 'theo_dau_nguoi') {
    tienPhong = khoang.map((k) => Math.round((gia * k.soNgay) / soNgayKy));
  } else {
    const giaNgay = gia / soNgayKy;
    const raw = khoang.map(() => 0);
    for (let d = startMs; d <= endMs; d += MOT_NGAY) {
      const coMat = [];
      khoang.forEach((k, i) => { if (k.soNgay > 0 && k.a <= d && d <= k.b) coMat.push(i); });
      for (const i of coMat) raw[i] += giaNgay / coMat.length;
    }
    tienPhong = lamTronGiuTong(raw);
  }

  const soNgayArr = khoang.map((k) => k.soNgay);
  const dien = phanBoTheoTiLe(tienDien, soNgayArr);
  const nuoc = phanBoTheoTiLe(tienNuoc, soNgayArr);

  return khoang.map((k, i) => ({
    tu_ngay: toISO(k.a),
    den_ngay: toISO(k.b),
    so_ngay: k.soNgay,
    tien_phong: tienPhong[i],
    tien_dien: dien[i],
    tien_nuoc: nuoc[i],
    tong: tienPhong[i] + dien[i] + nuoc[i],
  }));
}

function kyThang(thang, nam) {
  return {
    startISO: toISO(Date.UTC(nam, thang - 1, 1)),
    endISO: toISO(Date.UTC(nam, thang, 0)),
  };
}

function tienDienNuoc(h) {
  if (!h) return { tienDien: 0, tienNuoc: 0 };
  return {
    tienDien: Math.max(0, (Number(h.dien_moi) - Number(h.dien_cu)) * Number(h.don_gia_dien)),
    tienNuoc: Math.max(0, (Number(h.nuoc_moi) - Number(h.nuoc_cu)) * Number(h.don_gia_nuoc)),
  };
}

module.exports = { tinhTienPhong, kyThang, tienDienNuoc, lamTronGiuTong };
